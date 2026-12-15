const mongoose = require('mongoose');
const JobCard = require('../db/models/jobCard.model');
const JobPrintLog = require('../db/models/jobPrintLog.model');
const PrintConfig = require('../db/models/printConfig.model');
const PrintMachineState = require('../db/models/printMachineState.model');
const PrintShiftChecklist = require('../db/models/printShiftChecklist.model');
const { postToEdpPrintingGroup } = require('../services/edpPrintingBot.service');
const logger = require('../config/logger');

const VALID_MACHINE_STATUSES = ['Running', 'Head Cleaning', 'Maintenance', 'Idle'];
const VALID_PRIORITIES = ['Rush', 'High', 'Normal', 'Low'];
const PRIORITY_WEIGHT = { Rush: 0, High: 1, Normal: 2, Low: 3 };

function parsePassNumber(passStr) {
  const s = String(passStr || '').toUpperCase();
  if (!s) return 1;
  if (s.includes('2P') || s.includes('2 PASS') || s.includes('4 PASS')) return 2;
  const match = s.match(/(\d+)\s*P/);
  if (match) return Math.max(1, parseInt(match[1], 10));
  return 1;
}

function computeEstimatedMinutes({ pendingMtr = 0, pass = '1P', speed1PMtrPerHr = 80, speed2PMtrPerHr = 45 }) {
  const mtr = Math.max(0, Number(pendingMtr) || 0);
  if (mtr <= 0) return 0;
  const passCount = parsePassNumber(pass);
  const speed = passCount >= 2 ? Math.max(1, Number(speed2PMtrPerHr) || 45) : Math.max(1, Number(speed1PMtrPerHr) || 80);
  return Math.max(1, Math.round((mtr / speed) * 60));
}

function computeMeterUnits(meterObj = {}) {
  const start = meterObj?.startKwh;
  const end = meterObj?.endKwh;
  if (start === null || start === undefined || start === '' || end === null || end === undefined || end === '') {
    return 0;
  }
  const sNum = Number(start);
  const eNum = Number(end);
  if (!Number.isFinite(sNum) || !Number.isFinite(eNum)) return 0;
  return Math.max(0, Number((eNum - sNum).toFixed(2)));
}

function validateChecklistPhotosForAction(payload = {}, action = 'save') {
  const missing = [];
  const elec = payload.electricity || {};
  const grandoStart = elec.grando?.startPhotoUrl;
  const printdotStart = elec.printdot?.startPhotoUrl;
  const grandoEnd = elec.grando?.endPhotoUrl;
  const printdotEnd = elec.printdot?.endPhotoUrl;
  const inkLockOff = payload.printdotChecks?.inkLock?.photoUrl;

  if (action === 'submit_start') {
    if (!grandoStart) missing.push('Machine 1 (GRANDO) Start Electricity Meter Photo');
    if (!printdotStart) missing.push('Machine 2 (PRINTDOT) Start Electricity Meter Photo');
  } else if (action === 'submit_end') {
    if (!grandoEnd) missing.push('Machine 1 (GRANDO) End Electricity Meter Photo');
    if (!printdotEnd) missing.push('Machine 2 (PRINTDOT) End Electricity Meter Photo');
    if (!inkLockOff) missing.push('Ink Lock OFF Photo (Machine Off Verification)');
  }
  return missing;
}

function getIstDateBounds(dateStr) {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || '').trim())
    ? String(dateStr).trim()
    : new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
  const startUtc = new Date(`${base}T00:00:00.000+05:30`);
  const endUtc = new Date(startUtc.getTime() + 24 * 60 * 60 * 1000 - 1);
  return { ymd: base, startUtc, endUtc };
}

async function hydrateShiftProduction(dateStr, shift) {
  const { ymd, startUtc, endUtc } = getIstDateBounds(dateStr);
  const filter = { date: { $gte: startUtc, $lte: endUtc } };
  if (shift === 'Morning' || shift === 'Night') {
    filter.shift = shift;
  }
  const logs = await JobPrintLog.find(filter).sort({ created_date_time: 1 }).lean();

  const grandoMap = new Map();
  const printdotMap = new Map();

  logs.forEach((log) => {
    const mach = String(log.machineName || '').toUpperCase();
    const jobNo = String(log.jobNo || '').trim() || 'UNSPECIFIED';
    const meters = Number(log.meters) || 0;
    const targetMap = mach.includes('PRINTDOT') ? printdotMap : grandoMap;
    const existing = targetMap.get(jobNo) || { jobNo, totalMtr: 0, party: '', pass: log.pass || '' };
    existing.totalMtr = Number((existing.totalMtr + meters).toFixed(2));
    if (!existing.pass && log.pass) existing.pass = log.pass;
    targetMap.set(jobNo, existing);
  });

  const grandoJobs = Array.from(grandoMap.values());
  const printdotJobs = Array.from(printdotMap.values());
  const grandoTotalMtr = Number(grandoJobs.reduce((s, r) => s + (Number(r.totalMtr) || 0), 0).toFixed(2));
  const printdotTotalMtr = Number(printdotJobs.reduce((s, r) => s + (Number(r.totalMtr) || 0), 0).toFixed(2));

  return {
    ymd,
    production: {
      grandoJobs,
      grandoTotalMtr,
      printdotJobs,
      printdotTotalMtr,
      combinedTotalMtr: Number((grandoTotalMtr + printdotTotalMtr).toFixed(2)),
    },
  };
}

async function resolveConfiguredMachines() {
  const cfg = await PrintConfig.findOne({ isConfig: true, companyEntity: { $in: ['Elite Digital Print', 'Elite Digital Prints', 'EDP', 'Elite Online'] } }).lean()
    || await PrintConfig.findOne({ isConfig: true }).lean();
  const names = (cfg?.machines || []).map((m) => String(m?.name || m || '').trim()).filter(Boolean);
  if (names.length === 0) return ['GRANDO', 'PRINTDOT'];
  return Array.from(new Set(names));
}

function getPendingMtr(job) {
  if (job.pendingPrintMtr != null && Number(job.pendingPrintMtr) > 0) return Number(job.pendingPrintMtr);
  const total = Number(job.totalMtr) || 0;
  const printed = Number(job.printMtr) || 0;
  return Math.max(0, total - printed);
}

// ── 1. GET MACHINE QUEUE & LIVE BOARD ──────────────────────────────────────────
const getMachineBoard = async (req, res) => {
  try {
    const machineNames = await resolveConfiguredMachines();
    const existingStates = await PrintMachineState.find({ machineName: { $in: machineNames } }).lean();
    const stateMap = new Map(existingStates.map((s) => [s.machineName.toUpperCase(), s]));

    // Ensure every configured machine has a live state record
    const missingStates = machineNames.filter((n) => !stateMap.has(n.toUpperCase()));
    if (missingStates.length > 0) {
      await PrintMachineState.bulkWrite(
        missingStates.map((name) => ({
          updateOne: {
            filter: { machineName: name },
            update: { $setOnInsert: { machineName: name, status: 'Idle', speed1PMtrPerHr: 80, speed2PMtrPerHr: 45 } },
            upsert: true,
          },
        }))
      );
    }

    const allStates = await PrintMachineState.find({ machineName: { $in: machineNames } }).lean();
    const finalStateMap = new Map(allStates.map((s) => [s.machineName.toUpperCase(), s]));

    // Pending print Job Cards
    const pendingJobs = await JobCard.find({
      department: { $in: ['digital_print', 'Elite Digital Print', ''] },
      printStatus: { $ne: 'Printing Done' },
    })
      .select('jobNo designNo designName party fabric panna pass totalMtr printMtr pendingPrintMtr machineName queuePriority queueOrder scheduledShift printStatus date targetDeliveryDate imageUrl1 note1 emergencyNotes created_date_time')
      .lean();

    const sortedJobs = pendingJobs.sort((a, b) => {
      const orderA = Number(a.queueOrder) || 0;
      const orderB = Number(b.queueOrder) || 0;
      if (orderA !== orderB) {
        if (orderA > 0 && orderB > 0) return orderA - orderB;
        if (orderA > 0) return -1;
        if (orderB > 0) return 1;
      }
      const pA = PRIORITY_WEIGHT[a.queuePriority] ?? 2;
      const pB = PRIORITY_WEIGHT[b.queuePriority] ?? 2;
      if (pA !== pB) return pA - pB;
      return new Date(a.created_date_time || 0) - new Date(b.created_date_time || 0);
    });

    const queuesByMachine = {};
    machineNames.forEach((m) => { queuesByMachine[m] = []; });
    const unassignedJobs = [];

    sortedJobs.forEach((job) => {
      const rawMach = String(job.machineName || '').trim();
      const matchedName = machineNames.find((m) => m.toUpperCase() === rawMach.toUpperCase());
      const st = matchedName ? finalStateMap.get(matchedName.toUpperCase()) : null;
      const pendingMtr = getPendingMtr(job);
      const estimatedMinutes = computeEstimatedMinutes({
        pendingMtr,
        pass: job.pass,
        speed1PMtrPerHr: st?.speed1PMtrPerHr || 80,
        speed2PMtrPerHr: st?.speed2PMtrPerHr || 45,
      });
      const enriched = {
        ...job,
        pendingMtr,
        estimatedMinutes,
        queuePriority: job.queuePriority || 'Normal',
        scheduledShift: job.scheduledShift || 'Any',
      };
      if (matchedName) {
        queuesByMachine[matchedName].push(enriched);
      } else {
        unassignedJobs.push(enriched);
      }
    });

    // Today's IST shift totals per machine
    const { startUtc, endUtc } = getIstDateBounds();
    const todayLogs = await JobPrintLog.find({ date: { $gte: startUtc, $lte: endUtc } }).lean();
    const todayStats = {};
    todayLogs.forEach((l) => {
      const m = String(l.machineName || '').trim().toUpperCase();
      if (!todayStats[m]) todayStats[m] = { totalMtr: 0, morningMtr: 0, nightMtr: 0, runs: 0 };
      const mtr = Number(l.meters) || 0;
      todayStats[m].totalMtr += mtr;
      todayStats[m].runs += 1;
      if (l.shift === 'Morning') todayStats[m].morningMtr += mtr;
      if (l.shift === 'Night') todayStats[m].nightMtr += mtr;
    });

    res.json({
      success: true,
      data: {
        machines: machineNames,
        machineStates: allStates,
        queuesByMachine,
        unassignedJobs,
        todayStats,
      },
    });
  } catch (err) {
    logger.error('getMachineBoard error: %s', err.stack || err.message);
    res.status(500).json({ success: false, error: err.message });
  }
};

// ── 2. UPDATE MACHINE LIVE STATUS / SPEEDS / ACTIVE JOB ───────────────────────
const updateMachineStatus = async (req, res) => {
  try {
    const machineName = String(req.params.machineName || '').trim();
    if (!machineName) {
      return res.status(400).json({ success: false, error: 'Machine name is required.' });
    }

    const {
      status,
      activeJobCardId,
      activeJobNo,
      activeParty,
      activeDesignNo,
      currentOperator,
      speed1PMtrPerHr,
      speed2PMtrPerHr,
      notes,
    } = req.body || {};

    const update = {
      statusUpdatedAt: new Date(),
      updatedBy: req.user?.name || req.user?.username || 'Operator',
    };

    if (status !== undefined) {
      if (!VALID_MACHINE_STATUSES.includes(status)) {
        return res.status(400).json({ success: false, error: `Invalid status. Must be one of: ${VALID_MACHINE_STATUSES.join(', ')}` });
      }
      update.status = status;
      if (status === 'Idle') {
        update.activeJobCardId = null;
        update.activeJobNo = '';
        update.activeParty = '';
        update.activeDesignNo = '';
      }
    }

    if (activeJobCardId !== undefined) {
      update.activeJobCardId = activeJobCardId && mongoose.Types.ObjectId.isValid(activeJobCardId) ? activeJobCardId : null;
    }
    if (activeJobNo !== undefined) update.activeJobNo = String(activeJobNo || '').trim();
    if (activeParty !== undefined) update.activeParty = String(activeParty || '').trim();
    if (activeDesignNo !== undefined) update.activeDesignNo = String(activeDesignNo || '').trim();
    if (currentOperator !== undefined) update.currentOperator = String(currentOperator || '').trim();
    if (notes !== undefined) update.notes = String(notes || '').trim();

    if (speed1PMtrPerHr !== undefined && Number(speed1PMtrPerHr) > 0) {
      update.speed1PMtrPerHr = Number(speed1PMtrPerHr);
    }
    if (speed2PMtrPerHr !== undefined && Number(speed2PMtrPerHr) > 0) {
      update.speed2PMtrPerHr = Number(speed2PMtrPerHr);
    }

    // If assigning a job and starting it on this machine, also keep JobCard machineName synced
    if (update.activeJobCardId) {
      const cardUpdate = { machineName };
      if (update.status === 'Running') {
        cardUpdate.printStatus = 'Printing In Progress';
      }
      await JobCard.findByIdAndUpdate(update.activeJobCardId, { $set: cardUpdate }).catch(() => {});
    }

    const updated = await PrintMachineState.findOneAndUpdate(
      { machineName },
      { $set: update, $setOnInsert: { machineName } },
      { new: true, upsert: true }
    ).lean();

    global.io?.emit('print-machine-board-updated', { machineName, state: updated });
    res.json({ success: true, data: updated });
  } catch (err) {
    logger.error('updateMachineStatus error: %s', err.stack || err.message);
    res.status(500).json({ success: false, error: err.message });
  }
};

// ── 3. REORDER / ASSIGN MACHINE QUEUE ──────────────────────────────────────────
const reorderMachineQueue = async (req, res) => {
  try {
    const updates = Array.isArray(req.body?.updates) ? req.body.updates : [];
    if (updates.length === 0) {
      return res.status(400).json({ success: false, error: 'updates array is required.' });
    }

    const ops = [];
    updates.forEach((item, idx) => {
      if (!item?.jobCardId || !mongoose.Types.ObjectId.isValid(item.jobCardId)) return;
      const $set = {};
      if (item.machineName !== undefined) $set.machineName = String(item.machineName || '').trim();
      if (item.queueOrder !== undefined) $set.queueOrder = Number(item.queueOrder) || (idx + 1);
      if (item.queuePriority && VALID_PRIORITIES.includes(item.queuePriority)) $set.queuePriority = item.queuePriority;
      if (item.scheduledShift && ['Morning', 'Night', 'Any', ''].includes(item.scheduledShift)) $set.scheduledShift = item.scheduledShift;
      if (Object.keys($set).length > 0) {
        ops.push({
          updateOne: {
            filter: { _id: new mongoose.Types.ObjectId(item.jobCardId) },
            update: { $set },
          },
        });
      }
    });

    if (ops.length > 0) {
      await JobCard.bulkWrite(ops);
    }

    global.io?.emit('print-machine-board-updated', { reordered: ops.length });
    res.json({ success: true, updatedCount: ops.length });
  } catch (err) {
    logger.error('reorderMachineQueue error: %s', err.stack || err.message);
    res.status(500).json({ success: false, error: err.message });
  }
};

// ── 4. GET SHIFT CHECKLISTS & AUTO-HYDRATED DRAFT ──────────────────────────────
const getShiftChecklists = async (req, res) => {
  try {
    const { date, shift, limit = 20 } = req.query;
    let activeChecklist = null;

    if (date && (shift === 'Morning' || shift === 'Night')) {
      const { ymd, production } = await hydrateShiftProduction(date, shift);
      const existing = await PrintShiftChecklist.findOne({ date: ymd, shift }).lean();
      if (existing) {
        activeChecklist = {
          ...existing,
          autoProduction: production,
        };
      } else {
        const dayOfWeek = new Date(`${ymd}T12:00:00+05:30`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'Asia/Kolkata' });
        activeChecklist = {
          date: ymd,
          dayOfWeek,
          shift,
          stage: 'draft',
          mainSwitch: { grando: false, printdot: false },
          machine1Power: { ups: false, h1: false, h2: false },
          machine2Power: { ups: false, h1: false, h2: false },
          utilities: { airCompressor: false, ac1: false, ac2: false },
          grandoChecks: { inkTubeClip: false, headClean: false, testPrint: false, testPrintPhotoUrl: '', hiter1: false, deperClean: false, hiter2: false },
          printdotChecks: {
            wastageClipOpen: false,
            testPrint: false,
            testPrintPhotoUrl: '',
            negativePressure: '',
            negativePressurePhotoUrl: '',
            hiter: false,
            hiterFan: false,
            westInkDiba: false,
            inkLock: { c: false, m: false, y: false, k: false, isLockedOff: false, photoUrl: '' },
          },
          electricity: {
            grando: { startKwh: null, startPhotoUrl: '', endKwh: null, endPhotoUrl: '', unitsUsed: 0 },
            printdot: { startKwh: null, startPhotoUrl: '', endKwh: null, endPhotoUrl: '', unitsUsed: 0 },
          },
          stocks: {
            paper: { '58': {}, '56': {}, '44': {}, '38': {} },
            consumables: {},
            ink: { grando: {}, printdot: {} },
          },
          production,
          autoProduction: production,
          cleaning: { machineAndPcClean: false, machineRoomClean: false },
        };
      }
    }

    const history = await PrintShiftChecklist.find({})
      .sort({ date: -1, created_at: -1 })
      .limit(Math.min(50, Math.max(1, parseInt(limit, 10) || 20)))
      .lean();

    res.json({
      success: true,
      data: {
        activeChecklist,
        history,
      },
    });
  } catch (err) {
    logger.error('getShiftChecklists error: %s', err.stack || err.message);
    res.status(500).json({ success: false, error: err.message });
  }
};

function formatToggle(val, onText = 'ON', offText = 'OFF') {
  return val ? `✅ ${onText}` : `⬜ ${offText}`;
}

function formatStockVal(v) {
  const s = String(v ?? '').trim();
  return s || '-';
}

function formatProductionList(rows = []) {
  if (!Array.isArray(rows) || rows.length === 0) return 'None';
  return rows
    .map((r) => `#${r.jobNo}${r.pass ? ` (${r.pass})` : ''}: ${Number(r.totalMtr || 0).toFixed(1)}m`)
    .join(', ');
}

function buildShiftChecklistChatSummary(doc, actionLabel) {
  const gElec = doc.electricity?.grando || {};
  const pElec = doc.electricity?.printdot || {};
  const gUnits = Number(gElec.unitsUsed || 0);
  const pUnits = Number(pElec.unitsUsed || 0);
  const m1 = doc.machine1Power || {};
  const m2 = doc.machine2Power || {};
  const util = doc.utilities || {};
  const grando = doc.grandoChecks || {};
  const pd = doc.printdotChecks || {};
  const inkLock = pd.inkLock || {};
  const lockColors = ['c', 'm', 'y', 'k'].map((ch) => `${ch.toUpperCase()}:${inkLock[ch] ? 'ON' : 'OFF'}`).join(' ');
  const paper = doc.stocks?.paper || {};
  const cons = doc.stocks?.consumables || {};
  const gInk = doc.stocks?.ink?.grando || {};
  const pInk = doc.stocks?.ink?.printdot || {};
  const prod = doc.production || {};
  const clean = doc.cleaning || {};

  const paperLines = ['58', '56', '44', '38'].map((w) => {
    const row = paper[w] || {};
    return `   • ${w}": A++: ${formatStockVal(row.aPlusPlus)} | A+: ${formatStockVal(row.aPlus)} | A: ${formatStockVal(row.a)}`;
  });

  const lines = [
    `📋 **DIGITAL PRINTING ${String(doc.shift || '').toUpperCase()} SHIFT CHECKLIST — ${actionLabel}**`,
    `📅 ${doc.date} (${doc.dayOfWeek || ''}) · 👷 ${doc.operatorName || 'Operator'} · ⏰ Start: ${doc.startTime || '--:--'} | End: ${doc.endTime || '--:--'}`,
    '',
    `🔌 **Main Switch & Utilities:**`,
    `   • GRANDO Main: ${formatToggle(doc.mainSwitch?.grando)} | UPS:${m1.ups ? '✅' : '⬜'} H1:${m1.h1 ? '✅' : '⬜'} H2:${m1.h2 ? '✅' : '⬜'}`,
    `   • PRINTDOT Main: ${formatToggle(doc.mainSwitch?.printdot)} | UPS:${m2.ups ? '✅' : '⬜'} H1:${m2.h1 ? '✅' : '⬜'} H2:${m2.h2 ? '✅' : '⬜'}`,
    `   • Plant: Compressor:${util.airCompressor ? '✅' : '⬜'} AC1:${util.ac1 ? '✅' : '⬜'} AC2:${util.ac2 ? '✅' : '⬜'}`,
    '',
    `⚡ **Electricity Meters:**`,
    `   • GRANDO: Start ${gElec.startKwh ?? '-'}${gElec.startPhotoUrl ? ' (📸)' : ''} → End ${gElec.endKwh ?? '-'}${gElec.endPhotoUrl ? ' (📸)' : ''} | Used: **${gUnits} kWh**`,
    `   • PRINTDOT: Start ${pElec.startKwh ?? '-'}${pElec.startPhotoUrl ? ' (📸)' : ''} → End ${pElec.endKwh ?? '-'}${pElec.endPhotoUrl ? ' (📸)' : ''} | Used: **${pUnits} kWh**`,
    '',
    `🖨️ **Machine 1 — GRANDO:**`,
    `   • Ink Tube Clip:${grando.inkTubeClip ? '✅' : '⬜'} Head Clean:${grando.headClean ? '✅' : '⬜'} Test Print*:${grando.testPrint ? '✅' : '⬜'}${grando.testPrintPhotoUrl ? ' (📸)' : ''}`,
    `   • Hiter 1:${grando.hiter1 ? '✅' : '⬜'} Deper Clean:${grando.deperClean ? '✅' : '⬜'} Hiter 2:${grando.hiter2 ? '✅' : '⬜'}`,
    '',
    `🖨️ **Machine 2 — PRINTDOT:**`,
    `   • Wastage Clip: ${pd.wastageClipOpen ? 'OPEN' : 'CLOSE'} | Test Print*:${pd.testPrint ? '✅' : '⬜'}${pd.testPrintPhotoUrl ? ' (📸)' : ''} | Hiter:${pd.hiter ? '✅' : '⬜'} Fan:${pd.hiterFan ? '✅' : '⬜'} West Ink Diba:${pd.westInkDiba ? '✅' : '⬜'}`,
    `   • Negative Pressure*: ${formatStockVal(pd.negativePressure)}${pd.negativePressurePhotoUrl ? ' (📸)' : ''}`,
    `   • Ink Lock*: ${lockColors} | ${inkLock.isLockedOff ? '🔒 LOCKED OFF' : 'OPEN'}${inkLock.photoUrl ? ' (📸)' : ''}`,
    '',
    `📦 **Stocks & Consumables:**`,
    ...paperLines,
    `   • Consumables: Paper Tap: ${formatStockVal(cons.paperTap)} | Tissue: ${formatStockVal(cons.tissue)} | CS: ${formatStockVal(cons.cs)} | Water: ${formatStockVal(cons.water)}`,
    `   • Ink GRANDO: C:${formatStockVal(gInk.c)} M:${formatStockVal(gInk.m)} Y:${formatStockVal(gInk.y)} K:${formatStockVal(gInk.k)}`,
    `   • Ink PRINTDOT: C:${formatStockVal(pInk.c)} M:${formatStockVal(pInk.m)} Y:${formatStockVal(pInk.y)} K:${formatStockVal(pInk.k)}`,
    '',
    `📊 **Production (*):**`,
    `   • GRANDO (${Number(prod.grandoTotalMtr || 0).toFixed(1)} m): ${formatProductionList(prod.grandoJobs)}`,
    `   • PRINTDOT (${Number(prod.printdotTotalMtr || 0).toFixed(1)} m): ${formatProductionList(prod.printdotJobs)}`,
    `   • **Combined Total:** ${Number(prod.combinedTotalMtr || 0).toFixed(1)} m`,
    '',
    `🧹 **Cleaning:** Machine & PC: ${clean.machineAndPcClean ? '✅' : '⬜'} | Machine Room: ${clean.machineRoomClean ? '✅' : '⬜'}`,
  ];

  if (doc.notes) {
    lines.push(`📝 **Notes:** ${doc.notes}`);
  }

  return lines.join('\n');
}

// ── 5. SAVE / SUBMIT SHIFT CHECKLIST + AUTO-POST TO CHAT GROUP ─────────────────
const saveShiftChecklist = async (req, res) => {
  try {
    const payload = req.body || {};
    const action = payload.action || 'save'; // 'save' | 'submit_start' | 'submit_end'
    const shift = payload.shift === 'Night' ? 'Night' : 'Morning';
    const { ymd, production: liveProduction } = await hydrateShiftProduction(payload.date, shift);

    const missing = validateChecklistPhotosForAction(payload, action);
    if (missing.length > 0) {
      return res.status(400).json({
        success: false,
        code: 'MISSING_REQUIRED_PHOTOS',
        error: `Please upload required photos before submitting: ${missing.join(', ')}`,
        missing,
      });
    }

    const grandoElec = { ...(payload.electricity?.grando || {}) };
    const printdotElec = { ...(payload.electricity?.printdot || {}) };
    grandoElec.unitsUsed = computeMeterUnits(grandoElec);
    printdotElec.unitsUsed = computeMeterUnits(printdotElec);

    const dayOfWeek = payload.dayOfWeek || new Date(`${ymd}T12:00:00+05:30`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'Asia/Kolkata' });

    const existing = await PrintShiftChecklist.findOne({ date: ymd, shift }).lean();
    let nextStage = payload.stage || existing?.stage || 'draft';
    if (action === 'submit_start' && nextStage === 'draft') nextStage = 'start_submitted';
    if (action === 'submit_end') nextStage = 'completed';

    const updateDoc = {
      date: ymd,
      dayOfWeek,
      shift,
      operatorName: String(payload.operatorName || req.user?.name || '').trim(),
      startTime: String(payload.startTime || '').trim(),
      endTime: String(payload.endTime || '').trim(),
      stage: nextStage,
      mainSwitch: payload.mainSwitch || {},
      machine1Power: payload.machine1Power || {},
      machine2Power: payload.machine2Power || {},
      utilities: payload.utilities || {},
      grandoChecks: payload.grandoChecks || {},
      printdotChecks: payload.printdotChecks || {},
      electricity: { grando: grandoElec, printdot: printdotElec },
      stocks: payload.stocks || {},
      production: payload.useCustomProduction && payload.production ? payload.production : liveProduction,
      cleaning: payload.cleaning || {},
      notes: String(payload.notes || '').trim(),
      submittedBy: req.user?.name || req.user?.username || payload.operatorName || '',
    };

    if (action === 'submit_start' && !existing?.startSubmittedAt) {
      updateDoc.startSubmittedAt = new Date();
    }
    if (action === 'submit_end') {
      updateDoc.endSubmittedAt = new Date();
    }

    const saved = await PrintShiftChecklist.findOneAndUpdate(
      { date: ymd, shift },
      { $set: updateDoc },
      { new: true, upsert: true }
    );

    // Auto-post checklist summary & new proof photos to EDP | Printing Department group
    if (action === 'submit_start' || action === 'submit_end') {
      const actionLabel = action === 'submit_start' ? 'START SHIFT' : 'END SHIFT / MACHINE OFF';
      const summaryText = buildShiftChecklistChatSummary(saved, actionLabel);
      await postToEdpPrintingGroup({ content: summaryText, io: global.io });

      const proofPhotos = [
        { url: grandoElec.startPhotoUrl, label: `⚡ GRANDO Start Meter (${grandoElec.startKwh ?? '-'} kWh) — ${ymd} ${shift}` },
        { url: printdotElec.startPhotoUrl, label: `⚡ PRINTDOT Start Meter (${printdotElec.startKwh ?? '-'} kWh) — ${ymd} ${shift}` },
        { url: grandoElec.endPhotoUrl, label: `⚡ GRANDO End Meter (${grandoElec.endKwh ?? '-'} kWh | Used: ${grandoElec.unitsUsed} u) — ${ymd} ${shift}` },
        { url: printdotElec.endPhotoUrl, label: `⚡ PRINTDOT End Meter (${printdotElec.endKwh ?? '-'} kWh | Used: ${printdotElec.unitsUsed} u) — ${ymd} ${shift}` },
        { url: saved.printdotChecks?.inkLock?.photoUrl, label: `🔒 Ink Lock OFF Proof — ${ymd} ${shift}` },
        { url: saved.grandoChecks?.testPrintPhotoUrl, label: `🖨️ GRANDO Test Print (*) — ${ymd} ${shift}` },
        { url: saved.printdotChecks?.testPrintPhotoUrl, label: `🖨️ PRINTDOT Test Print (*) — ${ymd} ${shift}` },
        { url: saved.printdotChecks?.negativePressurePhotoUrl, label: `📉 PRINTDOT Negative Pressure (${saved.printdotChecks?.negativePressure || '-'}) (*) — ${ymd} ${shift}` },
      ].filter((p) => Boolean(p.url));

      const alreadyPosted = new Set(existing?.postedPhotoUrls || []);
      const newlyPosted = [];
      for (const p of proofPhotos) {
        if (!alreadyPosted.has(p.url)) {
          await postToEdpPrintingGroup({
            content: p.label,
            attachment: {
              fileUrl: p.url,
              fileName: `${p.label.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48)}.jpg`,
              fileType: 'image',
              mimeType: 'image/jpeg',
            },
            io: global.io,
          });
          alreadyPosted.add(p.url);
          newlyPosted.push(p.url);
        }
      }

      saved.chatPostedAt = new Date();
      if (newlyPosted.length > 0) {
        saved.postedPhotoUrls = Array.from(alreadyPosted);
      }
      await saved.save();
    }

    global.io?.emit('print-shift-checklist-updated', { date: ymd, shift, checklist: saved });
    res.json({ success: true, data: saved });
  } catch (err) {
    logger.error('saveShiftChecklist error: %s', err.stack || err.message);
    res.status(500).json({ success: false, error: err.message });
  }
};

module.exports = {
  parsePassNumber,
  computeEstimatedMinutes,
  computeMeterUnits,
  validateChecklistPhotosForAction,
  buildShiftChecklistChatSummary,
  getMachineBoard,
  updateMachineStatus,
  reorderMachineQueue,
  getShiftChecklists,
  saveShiftChecklist,
};
