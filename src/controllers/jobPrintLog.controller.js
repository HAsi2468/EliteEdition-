const JobPrintLog = require('../db/models/jobPrintLog.model');
const JobCard = require('../db/models/jobCard.model');
const { emitSocketEvent } = require('../utils/socketEmitHelper');

function invalidateDigitalPrintCaches() {
  try {
    const jc = require('./jobCard.controller');
    if (typeof jc.invalidateJobStatsCache === 'function') jc.invalidateJobStatsCache();
  } catch (_) {}
  try {
    const dp = require('./digitalPrintDashboard.controller');
    if (typeof dp.invalidateOpsSummaryCache === 'function') dp.invalidateOpsSummaryCache();
  } catch (_) {}
}

function emitPrintLogRealtime(req, summary, extra = {}) {
  const card = summary && summary.jobCard;
  if (!card || !card._id) return;
  const dept = card.department || 'digital_print';
  emitSocketEvent(req, 'job-updated', {
    _id: String(card._id),
    id: String(card._id),
    jobNo: card.jobNo,
    party: card.party,
    designNo: card.designNo,
    totalMtr: card.totalMtr,
    printMtr: card.printMtr,
    pendingPrintMtr: card.pendingPrintMtr,
    printStatus: card.printStatus,
    printDate: card.printDate,
    operatorName: card.operatorName,
    machineName: card.machineName,
    pass: card.pass,
    status: card.status,
    department: dept,
    companyId: dept,
    actionType: extra.actionType || 'print-log',
    logData: extra.logData || null,
    deletedLogId: extra.deletedLogId || null,
    modified_date_time: card.modified_date_time || new Date()
  });

  if (summary.prevPrintStatus && card.printStatus && summary.prevPrintStatus !== card.printStatus) {
    emitSocketEvent(req, 'job-stage-updated', {
      jobCardId: String(card._id),
      jobNo: card.jobNo,
      newStage: card.printStatus,
      prevStage: summary.prevPrintStatus,
      department: dept,
      companyId: dept
    });
  }
}

// Helper to recalculate JobCard totals & status based on print logs (uses indexed jobCardId + atomic update)
async function syncJobCardPrintTotals(jobCardId, jobNo, preloadedJobCard = null) {
  if (!jobCardId && !jobNo) return null;
  let jobCard = preloadedJobCard || null;
  if (!jobCard && jobCardId) {
    jobCard = await JobCard.findById(jobCardId).select('-auditTrail').lean();
  }
  if (!jobCard && jobNo) {
    jobCard = await JobCard.findOne({ jobNo: String(jobNo).trim() }).select('-auditTrail').lean();
    if (!jobCard) {
      const cleanNo = String(jobNo).replace(/^JOB\s*(NO\.?)?\s*-\s*/i, '').trim();
      jobCard = await JobCard.findOne({ jobNo: new RegExp(cleanNo, 'i') }).select('-auditTrail').lean();
    }
  }
  if (!jobCard) return null;

  const prevPrintStatus = jobCard.printStatus || 'Printing Pending';

  // Fast indexed query by jobCardId first; regex fallback only if empty
  let logs = await JobPrintLog.find({ jobCardId: jobCard._id })
    .select('meters operatorName machineName pass date created_date_time')
    .sort({ date: -1, created_date_time: -1 })
    .lean();

  if (logs.length === 0 && jobCard.jobNo) {
    const cleanNo = String(jobCard.jobNo).replace(/^JOB\s*(NO\.?)?\s*-\s*/i, '').trim();
    logs = await JobPrintLog.find({
      $or: [
        { jobNo: jobCard.jobNo },
        ...(cleanNo ? [{ jobNo: new RegExp(cleanNo, 'i') }] : [])
      ]
    })
      .select('meters operatorName machineName pass date created_date_time')
      .sort({ date: -1, created_date_time: -1 })
      .lean();
  }

  const totalPrintedMtr = logs.reduce((sum, log) => sum + (Number(log.meters) || 0), 0);

  // Parse target meters from Job Card totalMtr or consumption
  const targetStr = jobCard.totalMtr || jobCard.consumption || '0';
  const targetMatch = String(targetStr).match(/[\d.]+/);
  const targetMtr = targetMatch ? parseFloat(targetMatch[0]) : 0;

  const pendingPrintMtr = targetMtr > 0 ? Math.max(0, targetMtr - totalPrintedMtr) : 0;
  let nextPrintStatus = 'Printing Pending';
  let nextStatus = jobCard.status;
  if (totalPrintedMtr > 0) {
    nextPrintStatus = (targetMtr > 0 && totalPrintedMtr >= (targetMtr - 1.0)) ? 'Printing Done' : 'Printing In Progress';
    if (nextStatus === 'Pending') nextStatus = 'In Progress';
  }

  const updateSet = {
    printMtr: `${totalPrintedMtr.toFixed(2)} mtr`,
    pendingPrintMtr: Number(pendingPrintMtr.toFixed(2)),
    printStatus: nextPrintStatus,
    status: nextStatus
  };

  if (logs.length > 0) {
    const latestLog = logs[0];
    if (latestLog.operatorName) updateSet.operatorName = latestLog.operatorName;
    if (latestLog.machineName) updateSet.machineName = latestLog.machineName;
    if (latestLog.pass) updateSet.pass = latestLog.pass;
    if (latestLog.date) {
      const dt = new Date(latestLog.date);
      const yr = dt.getFullYear();
      const mo = String(dt.getMonth() + 1).padStart(2, '0');
      const dy = String(dt.getDate()).padStart(2, '0');
      updateSet.printDate = `${yr}-${mo}-${dy}`;
    }
  }

  const updateDoc = { $set: updateSet };
  if (logs.length > 0) {
    const latestLog = logs[0];
    updateDoc.$push = {
      auditTrail: {
        performedBy: latestLog.operatorName || 'Printing Operator',
        performedByName: latestLog.operatorName || 'Printing Operator',
        action: 'PRINT_ENTRY',
        timestamp: new Date(),
        details: `Print Run Logged: ${latestLog.meters}m on ${latestLog.machineName} (${latestLog.pass || '4 Pass'}) [Cumulative: ${totalPrintedMtr.toFixed(1)}m]`,
        changesSummary: `Print Status: ${nextPrintStatus}; Total Printed: ${totalPrintedMtr.toFixed(1)}m`
      }
    };
  }

  const updatedJobCard = await JobCard.findByIdAndUpdate(jobCard._id, updateDoc, { new: true })
    .select('-auditTrail')
    .lean();

  return {
    jobCard: updatedJobCard || { ...jobCard, ...updateSet },
    prevPrintStatus,
    totalPrintedMtr,
    targetMtr,
    logsCount: logs.length
  };
}

// 1. Create a Print Log entry
const createPrintLog = async (req, res) => {
  try {
    const { jobCardId, jobNo, machineName, pass, meters, date, operatorName, shift, notes } = req.body;

    if (!jobNo && !jobCardId) {
      return res.status(400).json({ success: false, error: 'Job Card Number or ID is required.' });
    }
    if (!machineName || !String(machineName).trim()) {
      return res.status(400).json({ success: false, error: 'Machine Name is required.' });
    }

    const numMeters = Number(meters);
    if (meters === undefined || meters === null || isNaN(numMeters) || numMeters < 0.01 || numMeters > 50000) {
      return res.status(400).json({ success: false, error: 'Printed Meters must be a valid number between 0.01 and 50,000.' });
    }

    // Reject future dates (allow 2 minutes clock skew)
    let logDate = new Date();
    if (date) {
      const parsed = parseFlexibleDate(date);
      if (!parsed || isNaN(parsed.getTime())) {
        return res.status(400).json({ success: false, error: 'Invalid print log date format.' });
      }
      if (parsed.getTime() > Date.now() + 2 * 60 * 1000) {
        return res.status(400).json({ success: false, error: 'Print log date cannot be in the future.' });
      }
      logDate = parsed;
    }

    // Resolve Job Card and verify it exists and is active
    let targetJob = null;
    if (jobCardId) {
      targetJob = await JobCard.findById(jobCardId);
    }
    if (!targetJob && jobNo) {
      targetJob = await JobCard.findOne({ jobNo: String(jobNo).trim() });
    }

    if (!targetJob) {
      return res.status(404).json({ success: false, error: `Job Card #${jobNo || jobCardId} not found.` });
    }
    if (targetJob.status === 'Cancelled' || targetJob.status === 'Archived') {
      return res.status(400).json({
        success: false,
        error: `Job Card #${targetJob.jobNo} is ${targetJob.status}. Cannot log printing on inactive job card.`
      });
    }

    // Target Overrun Guard: Prevent logging massive overruns (e.g. 1000m on 100m target or any meters on 0m target)
    const targetStr = targetJob.totalMtr || targetJob.consumption || '0';
    const targetMatch = String(targetStr).match(/[\d.]+/);
    const targetMtr = targetMatch ? parseFloat(targetMatch[0]) : 0;
    if (!req.body.overrideTarget) {
      if (targetMtr <= 0) {
        return res.status(400).json({
          success: false,
          error: `Print Overrun Blocked: Job Card #${targetJob.jobNo} has a 0m target. Cannot log print meters on a zero-target job without supervisor override.`
        });
      }
      const existingLogs = await JobPrintLog.find({ jobCardId: targetJob._id }).select('meters').lean();
      const alreadyPrinted = existingLogs.reduce((sum, l) => sum + (Number(l.meters) || 0), 0);
      const projectedTotal = alreadyPrinted + numMeters;
      const maxAllowable = targetMtr * 1.5; // Up to 50% extra allowance for sampling/wastage
      if (projectedTotal > maxAllowable) {
        return res.status(400).json({
          success: false,
          error: `Print Overrun Blocked: Job Card #${targetJob.jobNo} target is ${targetMtr}m (max allowable: ${maxAllowable.toFixed(1)}m). Projected print reaches ${projectedTotal.toFixed(1)}m (${alreadyPrinted.toFixed(1)}m already logged + ${numMeters}m requested). Override required.`
        });
      }
    }

    const printLog = new JobPrintLog({
      jobCardId: targetJob._id,
      jobNo: targetJob.jobNo,
      machineName: String(machineName).trim(),
      pass: pass || targetJob.pass || '4 Pass',
      meters: numMeters,
      date: logDate,
      operatorName: operatorName || req.user?.name || '',
      shift: shift || 'General',
      notes: notes || ''
    });

    await printLog.save();

    // Recalculate Job Card Rollup stats (reuse already-loaded targetJob)
    const summary = await syncJobCardPrintTotals(targetJob._id, targetJob.jobNo, targetJob.toObject ? targetJob.toObject() : targetJob);
    invalidateDigitalPrintCaches();
    emitPrintLogRealtime(req, summary, { actionType: 'print-log-created', logData: printLog });

    res.status(201).json({
      success: true,
      message: `Logged ${numMeters} mtr print run for Job #${targetJob.jobNo} on ${machineName}`,
      data: printLog,
      summary
    });
  } catch (error) {
    console.error('Error in createPrintLog:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

function parseFlexibleDate(dateInput, isEnd = false) {
  if (!dateInput) return null;
  if (dateInput instanceof Date) return dateInput;
  const str = String(dateInput).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const [y, m, d] = str.split('T')[0].split('-');
    if (isEnd) return new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), 23, 59, 59, 999));
    return new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), 0, 0, 0, 0));
  }
  if (/^\d{1,2}\/\d{1,2}\/\d{4}/.test(str)) {
    const [d, m, y] = str.split('/');
    if (isEnd) return new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), 23, 59, 59, 999));
    return new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), 0, 0, 0, 0));
  }
  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? null : parsed;
}

// 2. Get all Print Logs with server-side pagination & MongoDB $facet aggregate KPIs (D-P1 Fix)
const getPrintLogs = async (req, res) => {
  try {
    const {
      jobNo,
      search,
      machine,
      machineName,
      operatorName,
      shift,
      startDate,
      endDate,
      dateStart,
      dateEnd,
      page = 1,
      limit = 50,
      sortField = 'date',
      sortOrder = 'desc'
    } = req.query;

    const parsedLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const parsedPage = Math.max(Number(page) || 1, 1);
    const skip = (parsedPage - 1) * parsedLimit;

    const filter = {};

    // Search query across Job No, Machine Name, Operator, Notes
    const searchQuery = search || jobNo;
    if (searchQuery && String(searchQuery).trim()) {
      const q = String(searchQuery).trim();
      filter.$or = [
        { jobNo: { $regex: q, $options: 'i' } },
        { machineName: { $regex: q, $options: 'i' } },
        { operatorName: { $regex: q, $options: 'i' } },
        { notes: { $regex: q, $options: 'i' } }
      ];
    }

    const machInput = machineName || machine;
    if (machInput) {
      const machines = String(machInput).split(',').map(m => m.trim()).filter(Boolean);
      if (machines.length > 1) {
        filter.machineName = { $in: machines.map(m => new RegExp(`^${m.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&')}$`, 'i')) };
      } else if (machines.length === 1) {
        filter.machineName = { $regex: machines[0], $options: 'i' };
      }
    }

    if (operatorName) {
      const operators = String(operatorName).split(',').map(o => o.trim()).filter(Boolean);
      if (operators.length > 1) {
        filter.operatorName = { $in: operators.map(o => new RegExp(`^${o.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&')}$`, 'i')) };
      } else if (operators.length === 1) {
        filter.operatorName = { $regex: operators[0], $options: 'i' };
      }
    }

    if (shift) {
      const shifts = String(shift).split(',').map(s => s.trim()).filter(Boolean);
      if (shifts.length > 1) {
        filter.shift = { $in: shifts.map(s => new RegExp(`^${s.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&')}$`, 'i')) };
      } else if (shifts.length === 1) {
        filter.shift = { $regex: shifts[0], $options: 'i' };
      }
    }

    const startVal = dateStart || startDate;
    const endVal = dateEnd || endDate;
    if (startVal || endVal) {
      const dsStr = startVal ? String(startVal).split('T')[0] : '';
      const deStr = endVal ? String(endVal).split('T')[0] : '';

      let minTime = null;
      let maxTime = null;

      if (dsStr) {
        const utcStart = new Date(`${dsStr}T00:00:00.000Z`).getTime();
        const istStart = new Date(`${dsStr}T00:00:00.000+05:30`).getTime();
        minTime = Math.min(utcStart, istStart);
      }

      if (deStr) {
        const utcEnd = new Date(`${deStr}T23:59:59.999Z`).getTime();
        const istEnd = new Date(`${deStr}T23:59:59.999+05:30`).getTime();
        maxTime = Math.max(utcEnd, istEnd);
      }

      const dateQuery = {};
      if (minTime !== null) dateQuery.$gte = new Date(minTime);
      if (maxTime !== null) dateQuery.$lte = new Date(maxTime);

      const dateFilterCondition = [
        { date: dateQuery },
        { createdAt: dateQuery }
      ];

      if (filter.$or) {
        filter.$and = [
          { $or: filter.$or },
          { $or: dateFilterCondition }
        ];
        delete filter.$or;
      } else {
        filter.$or = dateFilterCondition;
      }
    }

    // Dynamic Sorting (D-P2 Fix)
    const allowedSortFields = {
      date: 'date',
      meters: 'meters',
      jobNo: 'jobNo',
      machine: 'machineName',
      machineName: 'machineName',
      operator: 'operatorName',
      operatorName: 'operatorName',
      shift: 'shift',
      created_date_time: 'created_date_time'
    };
    const sField = allowedSortFields[sortField] || 'date';
    const sDirection = String(sortOrder).toLowerCase() === 'asc' ? 1 : -1;
    const sortStage = { [sField]: sDirection };
    if (sField !== 'created_date_time' && sField !== 'date') {
      sortStage.date = -1;
    }

    // Execute aggregation with $facet for pagination + uncorrupted KPIs across full filtered set
    const results = await JobPrintLog.aggregate([
      { $match: filter },
      {
        $facet: {
          logs: [
            { $sort: sortStage },
            { $skip: skip },
            { $limit: parsedLimit }
          ],
          totalCount: [{ $count: 'count' }],
          aggregates: [
            {
              $group: {
                _id: null,
                totalMeters: { $sum: '$meters' },
                totalJobs: { $addToSet: '$jobNo' },
                morningMeters: {
                  $sum: {
                    $cond: [{ $eq: ['$shift', 'Morning'] }, '$meters', 0]
                  }
                },
                nightMeters: {
                  $sum: {
                    $cond: [{ $eq: ['$shift', 'Night'] }, '$meters', 0]
                  }
                }
              }
            }
          ]
        }
      }
    ]);

    const facetData = results[0] || {};
    const logs = facetData.logs || [];
    const total = facetData.totalCount && facetData.totalCount[0] ? facetData.totalCount[0].count : 0;
    const agg = facetData.aggregates && facetData.aggregates[0] ? facetData.aggregates[0] : {};
    const totalMeters = agg.totalMeters || 0;
    const morningMeters = agg.morningMeters || 0;
    const nightMeters = agg.nightMeters || 0;
    const totalUniqueJobs = agg.totalJobs ? agg.totalJobs.length : 0;

    res.status(200).json({
      success: true,
      total,
      page: parsedPage,
      limit: parsedLimit,
      pages: Math.ceil(total / parsedLimit) || 1,
      totalMeters: Number(totalMeters.toFixed(2)),
      kpis: {
        totalMeters: Number(totalMeters.toFixed(2)),
        morningMeters: Number(morningMeters.toFixed(2)),
        nightMeters: Number(nightMeters.toFixed(2)),
        uniqueJobsCount: totalUniqueJobs,
        totalLogs: total
      },
      data: logs
    });
  } catch (error) {
    console.error('Error in getPrintLogs:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// 3. Get all Print Logs for a specific Job Card
const getJobCardPrintLogs = async (req, res) => {
  try {
    const { jobNoOrId } = req.params;

    let targetJob = null;
    if (jobNoOrId.match(/^[0-9a-fA-F]{24}$/)) {
      targetJob = await JobCard.findById(jobNoOrId);
    }
    if (!targetJob) {
      targetJob = await JobCard.findOne({ jobNo: jobNoOrId.trim() });
    }

    if (!targetJob) {
      return res.status(404).json({ success: false, error: `Job Card #${jobNoOrId} not found.` });
    }

    const cleanNo = targetJob.jobNo.replace(/^JOB\s*(NO\.?)?\s*-\s*/i, '').trim();
    const logs = await JobPrintLog.find({
      $or: [
        { jobCardId: targetJob._id },
        { jobNo: targetJob.jobNo },
        { jobNo: new RegExp(cleanNo, 'i') }
      ]
    })
      .sort({ date: -1, created_date_time: -1 })
      .lean();

    const totalPrintedMtr = logs.reduce((sum, l) => sum + (Number(l.meters) || 0), 0);
    const targetMatch = String(targetJob.totalMtr || targetJob.consumption || '0').match(/[\d.]+/);
    const targetMtr = targetMatch ? parseFloat(targetMatch[0]) : 0;
    const remainingMtr = Math.max(0, targetMtr - totalPrintedMtr);
    const progressPct = targetMtr > 0 ? Math.min(100, Math.round((totalPrintedMtr / targetMtr) * 100)) : 0;

    res.status(200).json({
      success: true,
      jobCard: targetJob,
      summary: {
        targetMtr,
        totalPrintedMtr,
        remainingMtr,
        progressPct,
        logsCount: logs.length
      },
      data: logs
    });
  } catch (error) {
    console.error('Error in getJobCardPrintLogs:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// 4. Update a Print Log entry
const updatePrintLog = async (req, res) => {
  try {
    const { id } = req.params;
    const { machineName, pass, meters, date, operatorName, shift, notes, jobNo, jobCardId } = req.body;

    const log = await JobPrintLog.findById(id);
    if (!log) {
      return res.status(404).json({ success: false, error: 'Print Log entry not found.' });
    }

    const oldJobCardId = log.jobCardId;
    const oldJobNo = log.jobNo;

    if (machineName !== undefined) log.machineName = String(machineName).trim();
    if (pass !== undefined) log.pass = pass;
    if (meters !== undefined) {
      const numMeters = Number(meters);
      if (isNaN(numMeters) || numMeters < 0.01 || numMeters > 50000) {
        return res.status(400).json({ success: false, error: 'Printed Meters must be a valid number between 0.01 and 50,000.' });
      }
      log.meters = numMeters;
    }
    if (date !== undefined) {
      const parsed = parseFlexibleDate(date);
      if (!parsed || isNaN(parsed.getTime())) {
        return res.status(400).json({ success: false, error: 'Invalid print log date format.' });
      }
      if (parsed.getTime() > Date.now() + 2 * 60 * 1000) {
        return res.status(400).json({ success: false, error: 'Print log date cannot be in the future.' });
      }
      log.date = parsed;
    }
    if (operatorName !== undefined) log.operatorName = operatorName;
    if (shift !== undefined) {
      const s = String(shift).trim();
      log.shift = ['Morning', 'Night', 'General', 'Day'].includes(s) ? s : 'General';
    }
    if (notes !== undefined) log.notes = notes;

    if (jobCardId) {
      log.jobCardId = jobCardId;
    }
    if (jobNo && jobNo !== log.jobNo) {
      log.jobNo = String(jobNo).trim();
      const targetJob = await JobCard.findOne({ jobNo: log.jobNo });
      if (targetJob) {
        log.jobCardId = targetJob._id;
      }
    } else if (!log.jobCardId && log.jobNo) {
      const targetJob = await JobCard.findOne({ jobNo: log.jobNo });
      if (targetJob) {
        log.jobCardId = targetJob._id;
      }
    }

    await log.save();

    // Sync Job Card totals
    const summary = await syncJobCardPrintTotals(log.jobCardId, log.jobNo);
    let oldSummary = null;

    // If job card was changed, also sync old job card
    if (oldJobCardId && String(oldJobCardId) !== String(log.jobCardId)) {
      oldSummary = await syncJobCardPrintTotals(oldJobCardId, oldJobNo);
    }

    invalidateDigitalPrintCaches();
    emitPrintLogRealtime(req, summary, { actionType: 'print-log-updated', logData: log });
    if (oldSummary) emitPrintLogRealtime(req, oldSummary, { actionType: 'print-log-updated' });

    res.status(200).json({
      success: true,
      message: 'Print Log updated successfully.',
      data: log,
      summary
    });
  } catch (error) {
    console.error('Error in updatePrintLog:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// 5. Delete a Print Log entry
const deletePrintLog = async (req, res) => {
  try {
    const { id } = req.params;

    const log = await JobPrintLog.findById(id);
    if (!log) {
      return res.status(404).json({ success: false, error: 'Print Log entry not found.' });
    }

    const jobCardId = log.jobCardId;
    const jobNo = log.jobNo;
    await JobPrintLog.findByIdAndDelete(id);

    // Sync Job Card totals
    const summary = await syncJobCardPrintTotals(jobCardId, jobNo);
    invalidateDigitalPrintCaches();
    emitPrintLogRealtime(req, summary, { actionType: 'print-log-deleted', deletedLogId: id });

    res.status(200).json({
      success: true,
      message: 'Print Log deleted and Job Card progress updated.',
      summary
    });
  } catch (error) {
    console.error('Error in deletePrintLog:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

module.exports = {
  createPrintLog,
  getPrintLogs,
  getJobCardPrintLogs,
  updatePrintLog,
  deletePrintLog
};
