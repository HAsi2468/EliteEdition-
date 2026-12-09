const ActivityLog = require('../db/models/activityLog.model');
const BillingInvoice = require('../db/models/billingInvoice.model');
const JobCard = require('../db/models/jobCard.model');
const GarmentJobCard = require('../db/models/garmentJobCard.model');
const {
  COMPANIES,
  normalizeCompanyId,
  getCompanyEntityName,
  getCompanyById,
  buildCompanyFilter,
} = require('../config/company.constants');
const { isUserSuperAdmin, isCompanyPermittedForUser } = require('../middlewares/companyScope');

/**
 * Switch active company
 * Verifies permission and logs company switch to the activity log
 */
const switchCompany = async (req, res) => {
  try {
    const { company_id } = req.body;
    const canonicalId = normalizeCompanyId(company_id);

    if (!canonicalId) {
      return res.status(400).json({ success: false, message: 'Invalid company_id provided' });
    }

    const companyName = getCompanyEntityName(canonicalId);
    const hasPermission = isCompanyPermittedForUser(req.user, canonicalId);

    if (!hasPermission) {
      await ActivityLog.create({
        company_id: canonicalId,
        companyName,
        userId: req.user?._id ? String(req.user._id) : '',
        userName: req.user?.name || 'User',
        userRole: req.user?.role || 'user',
        action: 'ACCESS_DENIED',
        details: `Denied company switch to '${companyName}' (${canonicalId})`,
        ip: req.ip || '',
        userAgent: req.headers['user-agent'] || '',
      });

      return res.status(403).json({
        success: false,
        message: `Access denied: You do not have permission to access data for ${companyName}.`,
      });
    }

    // Log the successful company switch
    await ActivityLog.create({
      company_id: canonicalId,
      companyName,
      userId: req.user?._id ? String(req.user._id) : '',
      userName: req.user?.name || 'User',
      userRole: req.user?.role || 'user',
      action: 'COMPANY_SWITCH',
      details: `Switched active company to ${companyName}`,
      ip: req.ip || '',
      userAgent: req.headers['user-agent'] || '',
    });

    return res.json({
      success: true,
      company_id: canonicalId,
      companyName,
      message: `Active company switched to ${companyName}`,
    });
  } catch (err) {
    console.error('[switchCompany] Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Get permitted companies for current user
 */
const getPermittedCompanies = async (req, res) => {
  try {
    const superAdmin = isUserSuperAdmin(req.user);

    if (superAdmin) {
      return res.json({
        success: true,
        isSuperAdmin: true,
        companies: COMPANIES,
      });
    }

    // Filter permitted companies
    const permitted = COMPANIES.filter((c) => isCompanyPermittedForUser(req.user, c.id));

    return res.json({
      success: true,
      isSuperAdmin: false,
      companies: permitted,
    });
  } catch (err) {
    console.error('[getPermittedCompanies] Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Super Admin Summary: per-company totals (sales, outstanding, delayed jobs)
 */
const getSuperAdminSummary = async (req, res) => {
  try {
    const superAdmin = isUserSuperAdmin(req.user);
    if (!superAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Super Admin privilege required for cross-company summary.',
      });
    }

    const now = new Date();

    // Parallelize DB-side aggregations across companies (zero full collection memory loads)
    const summary = await Promise.all(
      COMPANIES.map(async (comp) => {
        const compFilter = buildCompanyFilter(comp.id);

        const [invAgg, jobsAgg] = await Promise.all([
          BillingInvoice.aggregate([
            { $match: { ...compFilter, invoiceStatus: { $ne: 'CANCELLED' } } },
            {
              $group: {
                _id: null,
                sales: { $sum: { $ifNull: ['$grandTotal', { $ifNull: ['$totalAmount', 0] }] } },
                outstanding: {
                  $sum: {
                    $cond: [
                      { $ne: ['$paymentStatus', 'Paid'] },
                      {
                        $max: [
                          0,
                          {
                            $ifNull: [
                              '$balanceDue',
                              { $ifNull: ['$dueAmount', { $ifNull: ['$balanceAmount', { $ifNull: ['$grandTotal', { $ifNull: ['$totalAmount', 0] }] }] }] }
                            ]
                          }
                        ]
                      },
                      0
                    ]
                  }
                }
              }
            }
          ]),
          comp.id === 'stitching'
            ? GarmentJobCard.aggregate([
                { $match: { status: { $nin: ['Done', 'Completed'] } } },
                {
                  $group: {
                    _id: null,
                    activeJobs: { $sum: 1 },
                    delayedJobs: {
                      $sum: {
                        $cond: [
                          {
                            $and: [
                              { $ne: [{ $ifNull: ['$targetDate', '$deliveryDate'] }, null] },
                              { $lt: [{ $ifNull: ['$targetDate', '$deliveryDate'] }, now] }
                            ]
                          },
                          1,
                          0
                        ]
                      }
                    }
                  }
                }
              ])
            : JobCard.aggregate([
                { $match: { ...compFilter, status: { $ne: 'Done' } } },
                {
                  $group: {
                    _id: null,
                    activeJobs: { $sum: 1 },
                    delayedJobs: {
                      $sum: {
                        $cond: [
                          {
                            $and: [
                              { $ne: ['$expTime', null] },
                              { $lt: [{ $toDate: '$expTime' }, now] }
                            ]
                          },
                          1,
                          0
                        ]
                      }
                    }
                  }
                }
              ]).catch(() =>
                JobCard.find({ ...compFilter, status: { $ne: 'Done' } }, 'expTime').lean().then((jobs) => ([{
                  activeJobs: jobs.length,
                  delayedJobs: jobs.filter((jc) => jc.expTime && !isNaN(new Date(jc.expTime).getTime()) && new Date(jc.expTime) < now).length
                }]))
              ),
        ]);

        const invRow = invAgg[0] || {};
        const jobRow = jobsAgg[0] || {};

        return {
          company_id: comp.id,
          code: comp.code,
          name: comp.name,
          type: comp.type,
          sales: Math.round((Number(invRow.sales) || 0) * 100) / 100,
          outstanding: Math.round((Number(invRow.outstanding) || 0) * 100) / 100,
          activeJobs: Number(jobRow.activeJobs) || 0,
          delayedJobs: Number(jobRow.delayedJobs) || 0,
        };
      })
    );

    return res.json({
      success: true,
      summary,
    });
  } catch (err) {
    console.error('[getSuperAdminSummary] Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Get Activity Logs for the active company
 */
const getActivityLogs = async (req, res) => {
  try {
    const { company_id } = req;
    const limit = Math.min(100, parseInt(req.query.limit, 10) || 50);
    const logs = await ActivityLog.find({ company_id })
      .sort({ created_date_time: -1 })
      .limit(limit)
      .lean();

    return res.json({
      success: true,
      company_id,
      logs,
    });
  } catch (err) {
    console.error('[getActivityLogs] Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

module.exports = {
  switchCompany,
  getPermittedCompanies,
  getSuperAdminSummary,
  getActivityLogs,
};
