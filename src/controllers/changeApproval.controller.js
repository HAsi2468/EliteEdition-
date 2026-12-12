const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const config = require('../config/config');
const { ChangeApprovalRequest, ...models } = require('../db/models');
const logger = require('../config/logger');
const { getApprovalSettings, setApprovalSettings } = require('../middlewares/approvalInterceptor.middleware');
const TtlCache = require('../utils/ttlCache');

const approvalStatsCache = new TtlCache({ maxEntries: 20, defaultTtlMs: 8000 });

const MASTER_ADMIN_EMAIL = 'harshitsidapara2468@gmail.com';

/**
 * List Approval Requests with filters & pagination
 */
const getApprovalRequests = async (req, res) => {
  try {
    const { status = 'PENDING', module: moduleFilter, companyEntity: companyFilter, search = '', page = 1, limit = 50 } = req.query;

    const query = {};

    const requesterEmail = (req.user?.email || '').toLowerCase();
    const isMasterAdmin = requesterEmail === MASTER_ADMIN_EMAIL;
    const isMainAdmin = req.user?.isMainAdmin === true || isMasterAdmin;
    const isCompanyAdmin = req.user?.role === 'admin' && !isMainAdmin;

    // Scope to company
    if (isCompanyAdmin) {
      const allowed = Array.isArray(req.user?.allowedCompanies) ? req.user.allowedCompanies : [];
      if (companyFilter && companyFilter !== 'ALL' && companyFilter !== 'All') {
        if (!allowed.includes(companyFilter)) {
          return res.status(403).json({ success: false, message: 'Access denied to company approval queue' });
        }
        query.companyEntity = companyFilter;
      } else {
        query.companyEntity = { $in: allowed };
      }
    } else if (companyFilter && companyFilter !== 'ALL' && companyFilter !== 'All') {
      query.companyEntity = companyFilter;
    }

    if (status && status !== 'ALL') {
      query.status = status.toUpperCase();
    }

    if (moduleFilter && moduleFilter !== 'ALL' && moduleFilter !== 'All') {
      query.module = moduleFilter;
    }

    if (search && search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      query.$or = [
        { targetIdentifier: regex },
        { 'requestedBy.name': regex },
        { module: regex },
        { targetId: regex },
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const [items, totalCount, pendingCount] = await Promise.all([
      ChangeApprovalRequest.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      ChangeApprovalRequest.countDocuments(query),
      ChangeApprovalRequest.countDocuments({ ...query, status: 'PENDING' }),
    ]);

    return res.status(200).json({
      success: true,
      data: items,
      meta: {
        total: totalCount,
        pending: pendingCount,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(totalCount / limitNum) || 1,
      },
    });
  } catch (err) {
    logger.error('[ChangeApprovalController] getApprovalRequests error: %o', err);
    return res.status(500).json({ success: false, message: 'Failed to fetch approval requests', error: err.message });
  }
};

/**
 * Get summary stats for Admin dashboard
 */
const getApprovalStats = async (req, res) => {
  try {
    const { companyEntity: companyFilter } = req.query;
    const baseQuery = {};

    const requesterEmail = (req.user?.email || '').toLowerCase();
    const isMasterAdmin = requesterEmail === MASTER_ADMIN_EMAIL;
    const isMainAdmin = req.user?.isMainAdmin === true || isMasterAdmin;
    const isCompanyAdmin = req.user?.role === 'admin' && !isMainAdmin;

    if (isCompanyAdmin) {
      const allowed = Array.isArray(req.user?.allowedCompanies) ? req.user.allowedCompanies : [];
      if (companyFilter && companyFilter !== 'ALL' && companyFilter !== 'All') {
        baseQuery.companyEntity = companyFilter;
      } else {
        baseQuery.companyEntity = { $in: allowed };
      }
    } else if (companyFilter && companyFilter !== 'ALL' && companyFilter !== 'All') {
      baseQuery.companyEntity = companyFilter;
    }

    const statsCacheKey = `stats:${requesterEmail}:${isMainAdmin}:${companyFilter || 'ALL'}`;
    const statsData = await approvalStatsCache.withCache(statsCacheKey, 8000, async () => {
      const countsByStatus = await ChangeApprovalRequest.aggregate([
        { $match: baseQuery },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]);

      const countMap = {};
      let total = 0;
      countsByStatus.forEach((row) => {
        countMap[row._id] = row.count;
        total += row.count;
      });

      return {
        pending: countMap.PENDING || 0,
        approved: countMap.APPROVED || 0,
        rejected: countMap.REJECTED || 0,
        total,
      };
    });

    return res.status(200).json({
      success: true,
      data: statsData,
    });
  } catch (err) {
    logger.error('[ChangeApprovalController] getApprovalStats error: %o', err);
    return res.status(500).json({ success: false, message: 'Failed to fetch stats', error: err.message });
  }
};

/**
 * Helper: Replay & Execute the approved change
 */
const executeApprovedAction = async (approval, adminUser) => {
  const port = process.env.PORT || 3001;
  const url = `http://127.0.0.1:${port}${approval.targetEndpoint}`;

  // Generate short-lived Admin JWT for internal authenticated replay
  let adminToken = '';
  try {
    adminToken = jwt.sign(
      {
        userId: String(adminUser?._id || adminUser?.id || 'admin'),
        role: 'admin',
        isAdmin: true,
      },
      config.jwt.secret,
      { expiresIn: '5m' }
    );
  } catch (tokErr) {
    logger.warn('[ChangeApprovalController] Could not sign internal JWT: %s', tokErr.message);
  }

  // 1. Primary execution: Replay original HTTP request to API with Admin privileges
  try {
    const { signInternalApproval } = require('../utils/internalApprovalSig');
    const internalSig = signInternalApproval(approval._id);
    const fetchOptions = {
      method: approval.httpMethod,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': adminToken ? `Bearer ${adminToken}` : '',
        'Cookie': adminToken ? `accessToken=${adminToken}` : '',
        'X-Company-Entity': approval.companyEntity || 'Elite Digital Print',
        'X-Approval-Execution': 'true',
        'X-Approval-Id': internalSig.id,
        'X-Approval-Ts': internalSig.ts,
        'X-Internal-Approval-Sig': internalSig.sig,
        'X-User-Id': String(adminUser?._id || adminUser?.id || 'admin'),
        'X-User-Name': adminUser?.name || 'Admin',
        'X-User-Role': 'admin',
        'X-Is-Admin': 'true',
        'X-Operator-Override': 'true',
        'X-Internal-Service': 'approval-executor',
      },
    };

    if (!['GET', 'HEAD', 'DELETE'].includes(approval.httpMethod)) {
      fetchOptions.body = JSON.stringify(approval.requestBody || {});
    }

    const response = await fetch(url, fetchOptions);
    const contentType = response.headers.get('content-type') || '';

    let resBody = null;
    if (contentType.includes('application/json')) {
      resBody = await response.json();
    } else {
      resBody = await response.text();
    }

    if (response.ok) {
      return { success: true, method: 'API_REPLAY', data: resBody };
    }

    logger.warn('[ChangeApprovalController] API replay returned %d: %j', response.status, resBody);
  } catch (netErr) {
    logger.warn('[ChangeApprovalController] API replay fetch failed, attempting model fallback: %s', netErr.message);
  }

  // 2. Fail-safe Fallback: Direct Mongoose Model update / delete
  try {
    let targetModel = models[approval.module];
    if (!targetModel) {
      if (approval.module === 'Fabric' || approval.module === 'FabricTransaction') {
        targetModel = models.FabricTransaction || models.Fabric;
      } else if (approval.module === 'RawMaterial') {
        targetModel = models.RawMaterialTransaction;
      } else if (approval.module === 'Stitching') {
        targetModel = models.StitchingChallan;
      } else if (approval.module === 'WhiteFabricLog') {
        targetModel = models.WhiteFabricLog;
      } else if (approval.module === 'MonthlyCosting') {
        targetModel = models.MonthlyCosting;
      } else if (approval.module === 'Returns' || approval.module === 'ReturnRecord') {
        targetModel = models.ReturnRecord;
      } else if (approval.module === 'SaleOrder' || approval.module === 'SalesList') {
        targetModel = models.SaleOrder || models.SalesList;
      } else if (approval.module === 'DeliveryChallan' || approval.module === 'Delivery-challan' || approval.module === 'Delivery-challans') {
        targetModel = models.DeliveryChallan;
      } else if (approval.module === 'Expense' || approval.module === 'Expenses') {
        targetModel = models.Expense;
      } else if (approval.module === 'Complaint' || approval.module === 'Complaints') {
        targetModel = models.Complaint;
      } else if (approval.module === 'BillingPurchase') {
        targetModel = models.BillingPurchase;
      } else if (approval.module === 'BillingInvoice') {
        targetModel = models.BillingInvoice;
      } else if (approval.module === 'BillingCustomer') {
        targetModel = models.BillingCustomer;
      } else if (approval.module === 'BillingVendor') {
        targetModel = models.BillingVendor;
      } else if (approval.module === 'BillingItem') {
        targetModel = models.BillingItem;
      } else if (approval.module === 'DesignerTask') {
        targetModel = models.DesignerTask;
      }
    }

    const isCreateAction = approval.action === 'CREATE' || (approval.httpMethod === 'POST' && !approval.targetId);

    // 2A. Direct Controller or Model Creation for CREATE actions
    if (isCreateAction && targetModel) {
      if (approval.module === 'FabricChallan') {
        const fabricChallanController = require('./fabricChallan.controller');
        const mockReq = {
          body: {
            ...approval.requestBody,
            adminOverride: true,
            submitForApproval: false,
            allowOverrun: true,
            allowNegativeStock: true
          },
          user: {
            ...(adminUser || {}),
            role: 'admin',
            isAdmin: true,
            isMainAdmin: true
          },
          headers: {
            'x-approval-execution': 'true',
            'x-operator-override': 'true',
            'x-is-admin': 'true',
            'x-admin-override': 'true'
          }
        };
        let createdResult = null;
        let createError = null;
        const mockRes = {
          status(c) { this._status = c; return this; },
          json(d) {
            if (this._status && this._status >= 400) {
              createError = new Error(d.error || d.message || 'Challan creation failed');
            } else {
              createdResult = d.data || d;
            }
            return this;
          },
          send(s) { createdResult = s; return this; }
        };
        await fabricChallanController.createChallan(mockReq, mockRes);
        if (createError) throw createError;
        return { success: true, method: 'DIRECT_CONTROLLER_CREATE', data: createdResult };
      } else {
        const payload = { ...approval.requestBody };
        delete payload._id;
        delete payload.__v;
        delete payload.createdAt;
        const created = await targetModel.create(payload);
        return { success: true, method: 'DIRECT_MODEL_CREATE', data: created };
      }
    }

    // 2B. Direct Model update / delete for existing records
    const targetKey = approval.targetId || approval.requestBody?.jobNo || approval.requestBody?.id || approval.requestBody?._id;
    if (targetModel && (targetKey || approval.targetIdentifier)) {
      let idQuery;
      if (mongoose.Types.ObjectId.isValid(targetKey)) {
        idQuery = { _id: targetKey };
      } else {
        const queryOr = [
          { id: targetKey },
          { jobNo: targetKey },
          { invoiceNo: targetKey },
          { lotNo: targetKey },
          { code: targetKey },
        ];
        if (targetKey && !isNaN(Number(targetKey)) && String(Number(targetKey)) === String(targetKey).trim()) {
          queryOr.push({ challanNo: Number(targetKey) });
        }
        if (approval.targetIdentifier) {
          const cleanIdent = String(approval.targetIdentifier).replace(/^Job #|^Lot #|^Invoice #|^Challan #/i, '').trim();
          queryOr.push({ jobNo: cleanIdent }, { lotNo: cleanIdent });
          if (!isNaN(Number(cleanIdent)) && String(Number(cleanIdent)) === cleanIdent) {
            queryOr.push({ challanNo: Number(cleanIdent) });
          }
        }
        idQuery = { $or: queryOr };
      }

      if (approval.httpMethod === 'DELETE') {
        const deleted = await targetModel.findOneAndDelete(idQuery);
        return { success: true, method: 'DIRECT_MODEL_DELETE', data: deleted };
      } else {
        const payload = { ...approval.requestBody };
        // Strip immutable Mongo fields that cause MongoServerError: Mod on _id not allowed
        delete payload._id;
        delete payload.__v;
        delete payload.createdAt;

        // Special handling for tpDetails: sanitize before applying
        if (Array.isArray(payload.tpDetails)) {
          payload.tpDetails = payload.tpDetails
            .filter(r => r.tpMeter != null && r.tpMeter !== '')
            .map((r, idx) => ({
              tpNo: Number(r.tpNo) || idx + 1,
              tpMeter: parseFloat(r.tpMeter) || 0,
              notes: r.notes || '',
            }));
          if (payload.totalTp === undefined) {
            payload.totalTp = payload.tpDetails.filter(r => parseFloat(r.tpMeter) > 0).length;
          }
        }

        const updated = await targetModel.findOneAndUpdate(
          idQuery,
          { $set: payload },
          { new: true, runValidators: false }
        );

        // Broadcast real-time module-specific socket event so screens update immediately
        try {
          const io = global.io;
          if (io && updated) {
            if (approval.module === 'Fabric' || approval.module === 'FabricTransaction') {
              io.emit('fabric-updated', { type: 'transaction-updated', data: updated });
            } else if (approval.module === 'JobCard') {
              io.emit('jobCardUpdated', updated);
            }
          }
        } catch (sockErr) {
          logger.warn('[ChangeApprovalController] Real-time fallback broadcast failed: %s', sockErr.message);
        }

        return { success: true, method: 'DIRECT_MODEL_UPDATE', data: updated };
      }
    }
  } catch (modelErr) {
    logger.error('[ChangeApprovalController] Direct model fallback failed: %o', modelErr);
    throw new Error(`Failed to apply changes: ${modelErr.message}`);
  }

  return { success: false, method: 'UNMAPPED', error: `No execution handler mapped for ${approval.module}` };
};

/**
 * Broadcast real-time updates across the ERP when an approval request is approved or rejected
 */
const broadcastApprovalResolution = (req, approval, status, executionResult = null) => {
  try {
    const io = global.io || (req?.app && req.app.get('io'));
    const moduleName = approval.module || '';
    const modLower = moduleName.toLowerCase();
    const action = approval.action === 'DELETE' ? 'deleted' : 'updated';
    const targetId = approval.targetId || approval._id;
    const targetIdentifier = approval.targetIdentifier || '';
    const payload = executionResult?.data || approval.requestBody || {};

    if (io) {
      // 1. Core approval status change event
      io.emit('approval-status-changed', {
        id: approval._id,
        status,
        module: moduleName,
        action: approval.action,
        targetId,
        targetIdentifier,
        requestedBy: approval.requestedBy,
        reviewedBy: approval.reviewedBy,
        executionResult,
        timestamp: Date.now(),
      });

      // 2. Direct user notification ONLY to the user who requested the change approval
      if (approval.requestedBy?.userId) {
        const requesterId = String(approval.requestedBy.userId);
        const userMsg = status === 'APPROVED'
          ? `Your edit on ${targetIdentifier || moduleName} has been approved by Admin and updated.`
          : `Your edit on ${targetIdentifier || moduleName} was rejected: ${approval.rejectionReason || 'No reason provided'}`;

        io.to(`user:${requesterId}`).emit('approval-result-notify', {
          id: approval._id,
          status,
          module: moduleName,
          targetId,
          targetIdentifier,
          message: userMsg,
          requestedBy: approval.requestedBy,
          timestamp: Date.now()
        });

        // Also send a targeted Web Push ONLY to the requesting user
        try {
          const webPushService = require('../services/webPush.service');
          if (webPushService && typeof webPushService.sendPushToUsers === 'function') {
            webPushService.sendPushToUsers([requesterId], {
              title: status === 'APPROVED' ? '✅ Edit Approved by Admin' : '❌ Edit Request Rejected',
              body: userMsg,
              tag: `approval-${approval._id}`,
              data: { url: '/', approvalId: String(approval._id), status }
            }).catch(() => {});
          }
        } catch (pushErr) {}
      }

      // If approved, trigger instant data refresh across the whole system
      if (status === 'APPROVED') {
        const targetRooms = approval.companyId
          ? [`company:${approval.companyId}`]
          : ['company:digital_print', 'company:elite_edition', 'company:elite_fabtex', 'company:stitching', 'company:elite_online'];

        targetRooms.forEach((r) => {
          io.to(r).emit('data-changed', {
            eventId: Date.now(),
            type: `${modLower}:${action}`,
            entity: modLower,
            action,
            id: targetId,
            targetIdentifier,
            payload,
            timestamp: Date.now(),
          });

          if (modLower.includes('jobcard') || modLower.includes('job')) {
            io.to(r).emit('job-updated', payload);
            io.to(r).emit('jobCardUpdated', payload);
            if (payload && (payload.newStage || payload.stage) && String(payload.newStage || payload.stage) !== 'undefined') {
              io.to(r).emit('job-stage-updated', payload);
            }
          }
          if (modLower.includes('fabric')) {
            io.to(r).emit('fabric-updated', { type: 'transaction-updated', data: payload });
            io.to(r).emit('fabric-challan-updated', payload);
          }
          if (modLower.includes('billing') || modLower.includes('invoice')) {
            io.to(r).emit('invoice-updated', payload);
            io.to(r).emit('billing-updated', payload);
          }
          if (modLower.includes('inventory') || modLower.includes('rawmaterial')) {
            io.to(r).emit('inventory-updated', payload);
          }
          if (modLower.includes('design')) {
            io.to(r).emit('design-updated', payload);
            io.to(r).emit('catalog-updated', payload);
          }
          if (modLower.includes('expense') || modLower.includes('costing')) {
            io.to(r).emit('expense-updated', payload);
            io.to(r).emit('costing-updated', payload);
          }
          if (modLower.includes('stitching')) {
            io.to(r).emit('stitching-updated', payload);
            io.to(r).emit('stitching-challan-updated', payload);
          }
          if (modLower.includes('complaint')) {
            io.to(r).emit('complaint-updated', payload);
          }
          if (modLower.includes('product')) {
            io.to(r).emit('product-updated', payload);
          }
        });
      }
    }

    // Publish to central eventBus service
    try {
      const eventBus = require('../services/eventBus.service');
      if (eventBus && typeof eventBus.publishDataChange === 'function' && status === 'APPROVED') {
        eventBus.publishDataChange({
          entity: modLower || 'general',
          id: targetId,
          action,
          immediate: true,
          payload,
        });
      }
    } catch (ebErr) {
      logger.warn('[ChangeApprovalController] EventBus publish error: %s', ebErr.message);
    }
  } catch (err) {
    logger.error('[ChangeApprovalController] broadcastApprovalResolution failed: %o', err);
  }
};

/**
 * Approve a pending change request and execute it
 */
const approveRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const { notes = '' } = req.body;

    const approval = await ChangeApprovalRequest.findById(id);
    if (!approval) {
      return res.status(404).json({ success: false, message: 'Approval request not found' });
    }

    if (approval.status !== 'PENDING') {
      return res.status(400).json({
        success: false,
        message: `This request is already marked as ${approval.status}`,
      });
    }

    // Role check: Company Admin can only approve requests for their company (with alias & wildcard normalization)
    const normalizeApprovalCo = (val) => {
      const k = String(val || '').trim().toLowerCase().replace(/[^a-z0-9*]/g, '');
      if (k === '*' || k === 'all') return '*';
      if (k === 'edp' || k === 'digitalprint' || k === 'elitedigitalprint' || k === 'elitedigitalprints') return 'elitedigitalprint';
      if (k === 'eo' || k === 'eliteonline') return 'eliteonline';
      if (k === 'stitching' || k === 'elitestitching') return 'elitestitching';
      if (k === 'fabtex' || k === 'elitefabtex') return 'elitefabtex';
      if (k === 'eliteedition' || k === 'ee') return 'eliteedition';
      return k;
    };
    const canActOnApprovalCompany = (user, companyEntity) => {
      const email = (user?.email || '').toLowerCase();
      if (user?.isMainAdmin === true || email === MASTER_ADMIN_EMAIL) return true;
      if (user?.role !== 'admin') return true;
      const targetNorm = normalizeApprovalCo(companyEntity);
      if (!targetNorm) return true;
      const allowedRaw = Array.isArray(user?.allowedCompanies) ? user.allowedCompanies : [];
      const allowedNorm = new Set(allowedRaw.map(normalizeApprovalCo));
      return allowedNorm.has('*') || allowedNorm.has(targetNorm);
    };

    if (!canActOnApprovalCompany(req.user, approval.companyEntity)) {
      return res.status(403).json({ success: false, message: 'You can only approve changes for your assigned company.' });
    }

    // Execute the approved changes
    const executionResult = await executeApprovedAction(approval, req.user);
    if (executionResult && executionResult.success === false) {
      return res.status(422).json({
        success: false,
        message: executionResult.error || 'Could not apply approved change to database.',
      });
    }

    approval.status = 'APPROVED';
    approval.reviewedBy = {
      userId: String(req.user?._id || req.user?.id || 'admin'),
      name: req.user?.name || req.user?.username || 'Admin',
      email: req.user?.email || '',
    };
    approval.reviewedAt = new Date();
    approval.adminNotes = notes || 'Approved by Admin';
    approval.executionResult = executionResult;

    await approval.save();
    approvalStatsCache.clear();

    // Broadcast real-time status & instant data refresh across the system
    broadcastApprovalResolution(req, approval, 'APPROVED', executionResult);

    return res.status(200).json({
      success: true,
      message: 'Changes approved and successfully applied to the database.',
      data: approval,
    });
  } catch (err) {
    logger.error('[ChangeApprovalController] approveRequest error: %o', err);
    return res.status(500).json({ success: false, message: 'Failed to approve request', error: err.message });
  }
};

/**
 * Reject a pending change request
 */
const rejectRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason = '' } = req.body;

    const approval = await ChangeApprovalRequest.findById(id);
    if (!approval) {
      return res.status(404).json({ success: false, message: 'Approval request not found' });
    }

    if (approval.status !== 'PENDING') {
      return res.status(400).json({
        success: false,
        message: `This request is already marked as ${approval.status}`,
      });
    }

    // Role check: Company Admin can only reject requests for their company (with alias & wildcard normalization)
    const requesterEmail = (req.user?.email || '').toLowerCase();
    const isMasterAdmin = requesterEmail === MASTER_ADMIN_EMAIL;
    const isMainAdmin = req.user?.isMainAdmin === true || isMasterAdmin;
    const isCompanyAdmin = req.user?.role === 'admin' && !isMainAdmin;

    if (isCompanyAdmin && approval.companyEntity) {
      const normCo = (val) => {
        const k = String(val || '').trim().toLowerCase().replace(/[^a-z0-9*]/g, '');
        if (k === '*' || k === 'all') return '*';
        if (k === 'edp' || k === 'digitalprint' || k === 'elitedigitalprint' || k === 'elitedigitalprints') return 'elitedigitalprint';
        if (k === 'eo' || k === 'eliteonline') return 'eliteonline';
        return k;
      };
      const allowed = new Set((Array.isArray(req.user?.allowedCompanies) ? req.user.allowedCompanies : []).map(normCo));
      if (!allowed.has('*') && !allowed.has(normCo(approval.companyEntity))) {
        return res.status(403).json({ success: false, message: 'You can only reject changes for your assigned company.' });
      }
    }

    approval.status = 'REJECTED';
    approval.rejectionReason = reason || 'Rejected by Administrator';
    approval.reviewedBy = {
      userId: String(req.user?._id || req.user?.id || 'admin'),
      name: req.user?.name || req.user?.username || 'Admin',
      email: req.user?.email || '',
    };
    approval.reviewedAt = new Date();

    await approval.save();
    approvalStatsCache.clear();

    // Broadcast rejection status
    broadcastApprovalResolution(req, approval, 'REJECTED');

    return res.status(200).json({
      success: true,
      message: 'Change request rejected.',
      data: approval,
    });
  } catch (err) {
    logger.error('[ChangeApprovalController] rejectRequest error: %o', err);
    return res.status(500).json({ success: false, message: 'Failed to reject request', error: err.message });
  }
};

/**
 * Bulk Approve multiple pending requests
 */
const bulkApprove = async (req, res) => {
  try {
    const { ids = [], notes = 'Bulk approved by Admin' } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'IDs array required' });
    }

    const requesterEmail = (req.user?.email || '').toLowerCase();
    const isMasterAdmin = requesterEmail === MASTER_ADMIN_EMAIL;
    const isMainAdmin = req.user?.isMainAdmin === true || isMasterAdmin;
    const isCompanyAdmin = req.user?.role === 'admin' && !isMainAdmin;

    const findFilter = {
      _id: { $in: ids },
      status: 'PENDING',
    };
    if (isCompanyAdmin) {
      const allowed = Array.isArray(req.user?.allowedCompanies) ? req.user.allowedCompanies : [];
      findFilter.companyEntity = { $in: allowed };
    }

    const pendingRequests = await ChangeApprovalRequest.find(findFilter);

    const results = [];
    for (const reqItem of pendingRequests) {
      try {
        const execRes = await executeApprovedAction(reqItem, req.user);
        reqItem.status = 'APPROVED';
        reqItem.reviewedBy = {
          userId: String(req.user?._id || req.user?.id || 'admin'),
          name: req.user?.name || req.user?.username || 'Admin',
        };
        reqItem.reviewedAt = new Date();
        reqItem.adminNotes = notes;
        reqItem.executionResult = execRes;
        await reqItem.save();
      approvalStatsCache.clear();
        
        // Broadcast each approved item
        broadcastApprovalResolution(req, reqItem, 'APPROVED', execRes);
        results.push({ id: reqItem._id, success: true });
      } catch (e) {
        results.push({ id: reqItem._id, success: false, error: e.message });
      }
    }

    return res.status(200).json({
      success: true,
      message: `Processed ${results.filter(r => r.success).length} approvals successfully.`,
      results,
    });
  } catch (err) {
    logger.error('[ChangeApprovalController] bulkApprove error: %o', err);
    return res.status(500).json({ success: false, message: 'Bulk approval failed', error: err.message });
  }
};

/**
 * Bulk Reject multiple requests
 */
const bulkReject = async (req, res) => {
  try {
    const { ids = [], reason = 'Bulk rejected by Admin' } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'IDs array required' });
    }

    const requesterEmail = (req.user?.email || '').toLowerCase();
    const isMasterAdmin = requesterEmail === MASTER_ADMIN_EMAIL;
    const isMainAdmin = req.user?.isMainAdmin === true || isMasterAdmin;
    const isCompanyAdmin = req.user?.role === 'admin' && !isMainAdmin;

    const findFilter = {
      _id: { $in: ids },
      status: 'PENDING',
    };
    if (isCompanyAdmin) {
      const allowed = Array.isArray(req.user?.allowedCompanies) ? req.user.allowedCompanies : [];
      findFilter.companyEntity = { $in: allowed };
    }

    const pendingRequests = await ChangeApprovalRequest.find(findFilter);

    for (const reqItem of pendingRequests) {
      reqItem.status = 'REJECTED';
      reqItem.rejectionReason = reason;
      reqItem.reviewedBy = {
        userId: String(req.user?._id || req.user?.id || 'admin'),
        name: req.user?.name || req.user?.username || 'Admin',
      };
      reqItem.reviewedAt = new Date();
      await reqItem.save();
      approvalStatsCache.clear();
      broadcastApprovalResolution(req, reqItem, 'REJECTED');
    }

    return res.status(200).json({
      success: true,
      message: `Rejected ${pendingRequests.length} requests.`,
    });
  } catch (err) {
    logger.error('[ChangeApprovalController] bulkReject error: %o', err);
    return res.status(500).json({ success: false, message: 'Bulk reject failed', error: err.message });
  }
};

/**
 * Get and Update Approval Settings (Master & Company Level Decentralized Policies)
 */
const getSettings = async (req, res) => {
  try {
    const { companyEntity } = req.query;
    if (companyEntity && companyEntity !== 'ALL' && models.CompanyApprovalPolicy) {
      let policy = await models.CompanyApprovalPolicy.findOne({ companyEntity }).lean();
      if (!policy) {
        policy = { companyEntity, enabled: true, interceptEdit: true, interceptDelete: true };
      }
      return res.status(200).json({ success: true, data: policy });
    }
    if (models.CompanyApprovalPolicy) {
      const dbGlobal = await models.CompanyApprovalPolicy.findOne({ companyEntity: '__GLOBAL__' }).lean();
      if (dbGlobal) {
        return res.status(200).json({ success: true, data: dbGlobal });
      }
    }
    const settings = getApprovalSettings();
    return res.status(200).json({ success: true, data: settings });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

const updateSettings = async (req, res) => {
  try {
    const { companyEntity, enabled, interceptEdit, interceptDelete } = req.body;
    if (companyEntity && companyEntity !== 'ALL' && models.CompanyApprovalPolicy) {
      const policy = await models.CompanyApprovalPolicy.findOneAndUpdate(
        { companyEntity },
        {
          $set: {
            enabled: enabled !== undefined ? Boolean(enabled) : true,
            interceptEdit: interceptEdit !== undefined ? Boolean(interceptEdit) : true,
            interceptDelete: interceptDelete !== undefined ? Boolean(interceptDelete) : true,
            updatedBy: req.user?.name || req.user?.username || 'Admin',
            updatedByEmail: req.user?.email || '',
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      return res.status(200).json({ success: true, message: `Approval policy for ${companyEntity} updated`, data: policy });
    }

    const updated = setApprovalSettings(req.body);
    if (models.CompanyApprovalPolicy) {
      await models.CompanyApprovalPolicy.findOneAndUpdate(
        { companyEntity: '__GLOBAL__' },
        {
          $set: {
            enabled: updated.enabled !== false,
            interceptEdit: updated.interceptEdit !== false,
            interceptDelete: updated.interceptDelete !== false,
            updatedBy: req.user?.name || req.user?.username || 'Admin',
            updatedByEmail: req.user?.email || '',
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    }
    return res.status(200).json({ success: true, message: 'Approval settings updated', data: updated });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Review Screen: Fetch all data entries across the ERP created by users
 */
const getUserDataEntries = async (req, res) => {
  try {
    const {
      user = 'ALL',
      module: moduleFilter = 'ALL',
      company: rawCompanyFilter = 'ALL',
      department: departmentFilter = 'ALL',
      startDate = '',
      endDate = '',
      search = '',
      page = 1,
      limit = 40
    } = req.query;

    const requesterEmail = (req.user?.email || '').toLowerCase();
    const isMasterAdmin = requesterEmail === MASTER_ADMIN_EMAIL;
    const isMainAdmin = req.user?.isMainAdmin === true || isMasterAdmin;
    const isCompanyAdmin = req.user?.role === 'admin' && !isMainAdmin;

    let companyFilter = rawCompanyFilter;
    if (isCompanyAdmin) {
      const allowed = Array.isArray(req.user?.allowedCompanies) ? req.user.allowedCompanies : [];
      if (rawCompanyFilter && rawCompanyFilter !== 'ALL' && rawCompanyFilter !== 'All') {
        if (!allowed.includes(rawCompanyFilter)) {
          return res.status(403).json({ success: false, message: 'Access denied to company data entries' });
        }
        companyFilter = rawCompanyFilter;
      } else {
        companyFilter = allowed[0] || 'Elite Digital Print';
      }
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(250, Math.max(1, parseInt(limit, 10) || 50));

    // Construct Date Range Objects & Strings (IST +05:30 accurate day boundaries)
    let dateStartObj = null;
    let dateEndObj = null;
    let startDateStr = '';
    let endDateStr = '';

    if (startDate) {
      startDateStr = String(startDate).split('T')[0];
      dateStartObj = /^\d{4}-\d{2}-\d{2}$/.test(startDateStr)
        ? new Date(`${startDateStr}T00:00:00+05:30`)
        : new Date(startDate);
    }
    if (endDate) {
      endDateStr = String(endDate).split('T')[0];
      dateEndObj = /^\d{4}-\d{2}-\d{2}$/.test(endDateStr)
        ? new Date(`${endDateStr}T23:59:59.999+05:30`)
        : new Date(endDate);
    }
    const hasDate = Boolean(dateStartObj || dateEndObj);

    // Escape special regex chars
    const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    // Always resolve the TRUE database creation timestamp (never date-only 00:00:00Z -> 5:30:00 am IST)
    const getRealCreatedAt = (doc) => {
      if (doc.createdAt) return doc.createdAt;
      if (doc.created_at) return doc.created_at;
      if (doc.created_date_time) return doc.created_date_time;
      if (doc._id && typeof doc._id.getTimestamp === 'function') return doc._id.getTimestamp();
      return doc.date ? new Date(doc.date) : new Date();
    };

    // Resolve the business/form date filled by the user inside the form (separate from true createdAt timestamp)
    const getFormDate = (doc) => {
      const raw = doc.date || doc.invoiceDate || doc.challanDate || doc.orderDate || doc.fusingDate || doc.printDate || doc.dueDate || doc.targetDate || null;
      if (!raw) return null;
      const d = new Date(raw);
      return isNaN(d.getTime()) ? null : d.toISOString();
    };

    // Normalize company name (e.g. handle 'Elite Digital Prints' vs 'Elite Digital Print')
    const normalizeCompany = (c) => (c || '').replace(/Prints$/i, 'Print').trim();

    // Construct User Filter matching actual staff name and known code variants
    let userRegex = null;
    if (user && user !== 'ALL' && user !== 'All') {
      const trimmed = user.trim();
      const aliases = {
        'Harshit Sidapara (HASI)': ['Harshit Sidapara (HASI)', 'Harshit Sidapara', 'HASI', 'Harshit'],
        'Dev Patel': ['Dev Patel', 'DEV'],
        'Rushabh Patel': ['Rushabh Patel', 'RUSHABH', 'Rushabh'],
        'Raj Dave': ['Raj Dave', 'RAJ'],
        'Jay Patel': ['Jay Patel', 'JAY'],
        'Ram Patel': ['Ram Patel', 'RAM'],
        'Devansu': ['Devansu', 'DEVANSU'],
        'Durgesh Yadav': ['Durgesh Yadav', 'Durgesh', 'DURGESH'],
        'Ajay Bind': ['Ajay Bind', 'Ajay', 'AJAY'],
        'Dhruv Patel': ['Dhruv Patel', 'Dhruv', 'DHRUV'],
        'Jay Asodariya': ['Jay Asodariya', 'Jay A', 'JAY A'],
        'Parth Asodariya': ['Parth Asodariya', 'Parth', 'PARTH'],
        'Kaushik Nakum': ['Kaushik Nakum', 'Kaushik', 'KAUSHIK'],
      };
      const nameVariants = aliases[trimmed] || [trimmed];
      const pattern = nameVariants.map(escapeRegex).join('|');
      userRegex = new RegExp(`^(${pattern})$`, 'i');
    }

    // Construct Search Regex
    const searchRegex = (search && search.trim())
      ? new RegExp(search.trim(), 'i')
      : null;

    // Filter helper to determine if a module should be queried
    const shouldFetch = (modName, defaultCompany, defaultDept) => {
      if (moduleFilter !== 'ALL' && moduleFilter !== 'All' && moduleFilter !== modName) {
        return false;
      }
      if (companyFilter && companyFilter !== 'ALL' && companyFilter !== 'All') {
        const normFilter = normalizeCompany(companyFilter).toLowerCase();
        const normComp = normalizeCompany(defaultCompany).toLowerCase();
        // If default company doesn't match and module doesn't hold multi-company records, skip
        if (normComp !== normFilter && !['BillingInvoice', 'Expense', 'BillingCustomer'].includes(modName)) {
          return false;
        }
      }
      if (departmentFilter && departmentFilter !== 'ALL' && departmentFilter !== 'All') {
        const filterClean = departmentFilter.toLowerCase().replace(/[^a-z0-9]/g, '');
        const deptClean = defaultDept.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!deptClean.includes(filterClean) && !filterClean.includes(deptClean)) {
          // Special alias: 'print' / 'printing' matches 'digitalprinting' / 'digitalprint'
          const isPrintFilter = filterClean.includes('print');
          const isPrintDept = deptClean.includes('print');
          if (!(isPrintFilter && isPrintDept)) {
            return false;
          }
        }
      }
      return true;
    };

    // Resolve any matching User ObjectIds for populated references
    let matchedUserIds = [];
    if (userRegex && models.user) {
      try {
        const matched = await models.user.find({ name: userRegex }, '_id').lean();
        matchedUserIds = matched.map(u => u._id);
      } catch (e) {}
    }

    const promises = [];
    const maxFetch = limitNum * pageNum + 80;

    // 1. Job Cards (Digital Printing)
    if (shouldFetch('JobCard', 'Elite Digital Print', 'Digital Printing') && models.JobCard) {
      const q = {};
      if (hasDate) {
        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;

        const strCond = {};
        if (startDateStr) strCond.$gte = startDateStr;
        if (endDateStr) strCond.$lte = endDateStr;

        q.$or = [
          { created_date_time: dateCond },
          { date: strCond },
          { createdAt: dateCond },
        ];
      }
      if (userRegex) {
        const userOr = [
          { createdByName: userRegex },
          { createdBy: userRegex },
          { updatedByName: userRegex },
          { updatedBy: userRegex },
          { 'auditTrail.performedByName': userRegex },
          { 'auditTrail.performedBy': userRegex },
          { fusingOperator: userRegex },
          { printOperator: userRegex },
          { designer: userRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: userOr }] : (q.$or ? [{ $or: q.$or }, { $or: userOr }] : [{ $or: userOr }]);
        delete q.$or;
      }
      if (searchRegex) {
        const searchOr = [
          { jobNo: searchRegex },
          { party: searchRegex },
          { partyName: searchRegex },
          { clientName: searchRegex },
          { fabric: searchRegex },
          { fabricName: searchRegex },
          { designNo: searchRegex },
          { designName: searchRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        models.JobCard.find(q)
          .sort({ created_date_time: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const rawParty = doc.partyName || doc.party || doc.clientName || 'Internal';
            const rawFabric = doc.fabric || doc.fabricName || doc.fabricType || 'Fabric';
            const rawMtr = doc.totalMtr || doc.freshMtr || doc.fusingMtr || 0;
            const parsedDate = getRealCreatedAt(doc);
            const actualEdits = Array.isArray(doc.auditTrail)
              ? doc.auditTrail.filter(at => at.action === 'EDIT' || at.action === 'UPDATE')
              : [];
            const lastActualEdit = actualEdits.length > 0 ? actualEdits[actualEdits.length - 1] : null;
            const editorName = lastActualEdit ? (lastActualEdit.performedByName || lastActualEdit.performedBy || doc.updatedByName || doc.updatedBy || '') : '';
            const editorDate = lastActualEdit ? (lastActualEdit.timestamp || doc.modified_date_time || doc.updatedAt) : null;

            return {
              id: doc._id,
              module: 'JobCard',
              moduleLabel: 'Job Card',
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Digital Print'),
              department: 'Digital Printing',
              identifier: doc.jobNo || `#${String(doc._id).slice(-6)}`,
              party: rawParty,
              details: `${rawMtr} Mtr • ${rawFabric} • Design: ${doc.designNo || doc.designName || 'N/A'}${doc.fusingMtr ? ` • Fused: ${doc.fusingMtr}m` : ''}${doc.printMtr ? ` • Print: ${doc.printMtr}m` : ''}`,
              amountOrQuantity: `${rawMtr} Mtr`,
              status: doc.fusingStatus || doc.printStatus || doc.status || doc.productionStage || 'Production',
              createdBy: doc.createdByName || doc.createdBy || 'Staff User',
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: editorName,
              updatedByName: editorName,
              updatedAt: editorDate,
              auditTrail: doc.auditTrail || [],
              rawDoc: doc,
            };
          }))
      );
    }

    // 1b. Daily Printing Machine Production Logs (JobPrintLog)
    if (shouldFetch('JobPrintLog', 'Elite Digital Print', 'Digital Printing') && models.JobPrintLog) {
      const q = {};
      if (hasDate) {
        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;
        q.$or = [
          { date: dateCond },
          { created_date_time: dateCond },
          { createdAt: dateCond },
        ];
      }
      if (userRegex) {
        q.operatorName = userRegex;
      }
      if (searchRegex) {
        const searchOr = [
          { jobNo: searchRegex },
          { machineName: searchRegex },
          { operatorName: searchRegex },
          { pass: searchRegex },
          { shift: searchRegex },
          { notes: searchRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        models.JobPrintLog.find(q)
          .sort({ date: -1, created_date_time: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const parsedDate = getRealCreatedAt(doc);
            const meters = doc.meters || 0;
            const isEdited = doc.modified_date_time && Math.abs(new Date(doc.modified_date_time).getTime() - new Date(doc.created_date_time || parsedDate).getTime()) > 5000;
            return {
              id: doc._id,
              module: 'JobPrintLog',
              moduleLabel: 'Printing Machine Log',
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Digital Print'),
              department: 'Digital Printing',
              identifier: doc.jobNo ? `${doc.jobNo} • ${doc.machineName || 'Machine'}` : `Print Log #${String(doc._id).slice(-6)}`,
              party: doc.machineName ? `Machine: ${doc.machineName}` : 'Printing Unit',
              details: `${meters} Mtr • ${doc.pass || '4 Pass'} • Shift: ${doc.shift || 'General'}${doc.notes ? ` • ${doc.notes}` : ''}`,
              amountOrQuantity: `${meters} Mtr`,
              status: `${doc.shift || 'General'} Shift`,
              createdBy: doc.operatorName || 'Printing Operator',
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: isEdited ? (doc.operatorName || 'Operator') : '',
              updatedByName: isEdited ? (doc.operatorName || 'Operator') : '',
              updatedAt: isEdited ? doc.modified_date_time : null,
              rawDoc: doc,
            };
          }))
      );
    }

    // 1c. Daily Fusing Machine Production Logs (JobFusingLog)
    if (shouldFetch('JobFusingLog', 'Elite Digital Print', 'Digital Printing') && models.JobFusingLog) {
      const q = {};
      if (hasDate) {
        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;
        q.$or = [
          { date: dateCond },
          { created_date_time: dateCond },
          { createdAt: dateCond },
        ];
      }
      if (userRegex) {
        q.operatorName = userRegex;
      }
      if (searchRegex) {
        const searchOr = [
          { jobNo: searchRegex },
          { fusingMachine: searchRegex },
          { operatorName: searchRegex },
          { shift: searchRegex },
          { notes: searchRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        models.JobFusingLog.find(q)
          .sort({ date: -1, created_date_time: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const parsedDate = getRealCreatedAt(doc);
            const fresh = doc.freshMtr || 0;
            const waste = doc.totalWastageMtr || 0;
            const isEdited = doc.modified_date_time && Math.abs(new Date(doc.modified_date_time).getTime() - new Date(doc.created_date_time || parsedDate).getTime()) > 5000;
            return {
              id: doc._id,
              module: 'JobFusingLog',
              moduleLabel: 'Fusing Machine Log',
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Digital Print'),
              department: 'Digital Printing',
              identifier: doc.jobNo ? `${doc.jobNo} • ${doc.fusingMachine || 'Fusing'}` : `Fusing Log #${String(doc._id).slice(-6)}`,
              party: doc.fusingMachine ? `Machine: ${doc.fusingMachine}` : 'Fusing Unit',
              details: `${fresh}m Fresh${waste > 0 ? ` • ${waste}m Waste` : ''} • Temp: ${doc.fusingTemp || '210°C'} • Speed: ${doc.fusingSpeed || '80'} • Shift: ${doc.shift || 'General'}${doc.notes ? ` • ${doc.notes}` : ''}`,
              amountOrQuantity: `${fresh} Mtr Fresh`,
              status: `${doc.rollCompleted || 'Complete'}`,
              createdBy: doc.operatorName || 'Fusing Operator',
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: isEdited ? (doc.operatorName || 'Operator') : '',
              updatedByName: isEdited ? (doc.operatorName || 'Operator') : '',
              updatedAt: isEdited ? doc.modified_date_time : null,
              rawDoc: doc,
            };
          }))
      );
    }

    // 2. Projects & Tasks
    if (shouldFetch('Task', 'Elite Edition', 'Projects & Tasks') && models.Task) {
      const q = {};
      if (hasDate) {
        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;
        q.$or = [{ createdAt: dateCond }, { updatedAt: dateCond }, { dueDate: dateCond }];
      }
      if (userRegex) {
        const userOr = [
          { 'auditLogs.userName': userRegex },
          { 'comments.senderName': userRegex },
        ];
        if (matchedUserIds.length > 0) {
          userOr.push({ createdBy: { $in: matchedUserIds } });
          userOr.push({ assignees: { $in: matchedUserIds } });
        }
        q.$and = q.$and ? [...q.$and, { $or: userOr }] : (q.$or ? [{ $or: q.$or }, { $or: userOr }] : [{ $or: userOr }]);
        delete q.$or;
      }
      if (searchRegex) {
        const searchOr = [
          { title: searchRegex },
          { projectRef: searchRegex },
          { clientName: searchRegex },
          { department: searchRegex },
          { description: searchRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        models.Task.find(q)
          .populate('createdBy', 'name username')
          .populate('assignees', 'name username')
          .sort({ updatedAt: -1, createdAt: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const parsedDate = getRealCreatedAt(doc);
            const lastAudit = Array.isArray(doc.auditLogs) && doc.auditLogs.length > 0
              ? doc.auditLogs[doc.auditLogs.length - 1]
              : null;
            const editorName = lastAudit?.userName || '';
            const editorDate = lastAudit?.timestamp || doc.updatedAt || null;
            const creatorName = doc.createdBy?.name || doc.createdBy?.username || 'Staff User';
            const projTitle = doc.projectRef ? `[${doc.projectRef}] ${doc.title}` : doc.title;
            const assigneeNames = Array.isArray(doc.assignees) ? doc.assignees.map(a => a.name || a.username).filter(Boolean).join(', ') : '';

            return {
              id: doc._id,
              module: 'Task',
              moduleLabel: 'Project / Task',
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Edition'),
              department: doc.department && doc.department !== 'General' ? doc.department : 'Projects & Tasks',
              identifier: projTitle,
              party: doc.clientName || doc.projectRef || 'General Project',
              project: doc.projectRef || '',
              details: `Dept: ${doc.department || 'General'} • Priority: ${doc.priority || 'medium'}${assigneeNames ? ` • Assigned: ${assigneeNames}` : ''}${doc.auditLogs?.length ? ` • ${doc.auditLogs.length} updates logged` : ''}`,
              amountOrQuantity: doc.estimatedHours ? `${doc.estimatedHours} hrs` : (doc.status || 'Active'),
              status: doc.status || 'To Do',
              createdBy: creatorName,
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: editorName,
              updatedByName: editorName,
              updatedAt: editorDate,
              auditTrail: (doc.auditLogs || []).map(al => ({
                performedByName: al.userName || 'Staff',
                action: 'UPDATE',
                details: `${al.fieldChanged}: '${al.oldValue || ''}' ➔ '${al.newValue || ''}'`,
                timestamp: al.timestamp
              })),
              rawDoc: doc,
            };
          }))
      );
    }

    // 3. Fabric Inward & Outward Transactions
    if (shouldFetch('FabricTransaction', 'Elite Digital Print', 'Fabric & Stock') && (models.FabricTransaction || models.Fabric) && !userRegex) {
      const targetModel = models.FabricTransaction || models.Fabric;
      const q = {};
      if (hasDate) {
        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;
        q.$or = [{ date: dateCond }, { createdAt: dateCond }];
      }
      if (companyFilter && companyFilter !== 'ALL' && companyFilter !== 'All') {
        q.companyEntity = new RegExp(`^${escapeRegex(companyFilter)}`, 'i');
      }
      if (searchRegex) {
        const searchOr = [
          { fabricQuality: searchRegex },
          { vendorName: searchRegex },
          { partyName: searchRegex },
          { billTo: searchRegex },
          { notes: searchRegex },
        ];
        const numVal = Number(search.trim());
        if (!isNaN(numVal) && numVal > 0) {
          searchOr.push({ lotNo: numVal });
        }
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        targetModel.find(q)
          .sort({ date: -1, createdAt: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const parsedDate = getRealCreatedAt(doc);
            const rawParty = doc.partyName || doc.vendorName || (doc.type === 'INWARD' ? 'Vendor Inward' : 'Party Outward');
            const rolls = doc.totalTp || (doc.tpDetails?.length || 0);
            return {
              id: doc._id,
              module: 'FabricTransaction',
              moduleLabel: `Fabric ${doc.type === 'INWARD' ? 'Inward' : 'Outward'}`,
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Digital Print'),
              department: 'Fabric & Stock',
              identifier: doc.type === 'INWARD' ? `Lot #${doc.lotNo || '—'}` : (doc.jobNo ? `Job #${doc.jobNo}` : `Outward Lot #${doc.lotNo || '—'}`),
              party: rawParty,
              details: `${doc.qty || 0} Mtr (${rolls} Rolls) • ${doc.fabricQuality || 'Fabric'}${doc.panna ? ` • Panna: ${doc.panna}` : ''}${doc.challanNo ? ` • Challan: ${doc.challanNo}` : ''}`,
              amountOrQuantity: `${doc.qty || 0} Mtr`,
              status: doc.type === 'INWARD' ? 'Stock Inward' : 'Stock Outward',
              createdBy: doc.companyEntity || 'Fabric Dept',
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: '',
              updatedByName: '',
              updatedAt: doc.updatedAt || null,
              rawDoc: doc,
            };
          }))
      );
    }

    // 4. Raw Material Transactions
    if (shouldFetch('RawMaterialTransaction', 'Elite Digital Print', 'Fabric & Stock') && models.RawMaterialTransaction) {
      const q = {};
      if (hasDate) {
        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;
        q.$or = [{ date: dateCond }, { createdAt: dateCond }];
      }
      if (companyFilter && companyFilter !== 'ALL' && companyFilter !== 'All') {
        q.companyEntity = new RegExp(`^${escapeRegex(companyFilter)}`, 'i');
      }
      if (userRegex) {
        const userOr = [
          { createdByName: userRegex },
          { createdBy: userRegex },
          { updatedByName: userRegex },
          { updatedBy: userRegex },
          { receivedBy: userRegex },
          { issuedTo: userRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: userOr }] : [{ $or: userOr }];
      }
      if (searchRegex) {
        const searchOr = [
          { materialName: searchRegex },
          { vendorName: searchRegex },
          { receivedBy: searchRegex },
          { issuedTo: searchRegex },
          { challanNo: searchRegex },
          { jobNo: searchRegex },
          { purpose: searchRegex },
          { remarks: searchRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        models.RawMaterialTransaction.find(q)
          .sort({ date: -1, createdAt: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const parsedDate = getRealCreatedAt(doc);
            const partyStr = doc.type === 'INWARD' ? (doc.vendorName || 'Supplier Inward') : (doc.issuedTo || 'Internal Issue');
            const editorName = doc.updatedByName || doc.updatedBy || '';
            return {
              id: doc._id,
              module: 'RawMaterialTransaction',
              moduleLabel: `Raw Material (${doc.type || 'INWARD'})`,
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Digital Print'),
              department: 'Fabric & Stock',
              identifier: doc.type === 'INWARD'
                ? (doc.challanNo ? `Challan #${doc.challanNo}` : (doc.lotNo ? `Lot #${doc.lotNo}` : 'RM Inward'))
                : (doc.jobNo ? `Job #${doc.jobNo}` : 'RM Outward'),
              party: partyStr,
              details: `${doc.materialName} • ${doc.qty} ${doc.unit || 'Rolls'}${doc.purpose ? ` • ${doc.purpose}` : ''}${doc.remarks ? ` • ${doc.remarks}` : ''}`,
              amountOrQuantity: `${doc.qty} ${doc.unit || 'Rolls'}`,
              status: doc.type === 'INWARD' ? 'RM Inward' : 'RM Outward',
              createdBy: doc.createdByName || doc.createdBy || doc.receivedBy || 'Staff User',
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: editorName,
              updatedByName: editorName,
              updatedAt: doc.updatedAt || null,
              rawDoc: doc,
            };
          }))
      );
    }

    // 5. Catalog Designs
    if (shouldFetch('Design', 'Elite Digital Print', 'Design & Pre-Press') && models.Design) {
      const q = {};
      if (hasDate) {
        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;
        q.$or = [{ created_date_time: dateCond }, { createdAt: dateCond }];
      }
      if (userRegex) {
        const userOr = [{ designerName: userRegex }];
        q.$and = q.$and ? [...q.$and, { $or: userOr }] : (q.$or ? [{ $or: q.$or }, { $or: userOr }] : [{ $or: userOr }]);
        delete q.$or;
      }
      if (searchRegex) {
        const searchOr = [
          { designName: searchRegex },
          { designerName: searchRegex },
          { fabricName: searchRegex },
          { category: searchRegex },
          { parties: searchRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        models.Design.find(q)
          .sort({ created_date_time: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const parsedDate = getRealCreatedAt(doc);
            const partyStr = Array.isArray(doc.parties) && doc.parties.length ? doc.parties.join(', ') : 'Catalog';
            return {
              id: doc._id,
              module: 'Design',
              moduleLabel: 'Catalog Design',
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Digital Print'),
              department: 'Design & Pre-Press',
              identifier: doc.designName || 'Design',
              party: partyStr,
              details: `Category: ${doc.category || 'General'} • Fabric: ${doc.fabricName || '—'}${doc.colors ? ` • Colors: ${doc.colors}` : ''}${doc.panna ? ` • Panna: ${doc.panna}` : ''}`,
              amountOrQuantity: doc.category || 'Design',
              status: doc.status || 'Active',
              createdBy: doc.designerName || 'Design Team',
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: '',
              updatedByName: '',
              updatedAt: doc.modified_date_time || doc.updatedAt || null,
              rawDoc: doc,
            };
          }))
      );
    }

    // 6. Designer Tasks
    if (shouldFetch('DesignerTask', 'Elite Digital Print', 'Design & Pre-Press') && models.DesignerTask) {
      const q = {};
      if (hasDate) {
        const strCond = {};
        if (startDateStr) strCond.$gte = startDateStr;
        if (endDateStr) strCond.$lte = endDateStr;
        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;
        q.$or = [{ date: strCond }, { createdAt: dateCond }];
      }
      if (userRegex) {
        const userOr = [
          { designerName: userRegex },
          { createdByName: userRegex },
          { createdBy: userRegex },
          { updatedByName: userRegex },
          { updatedBy: userRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: userOr }] : [{ $or: userOr }];
      }
      if (searchRegex) {
        const searchOr = [
          { taskNo: searchRegex },
          { designName: searchRegex },
          { clientName: searchRegex },
          { designerName: searchRegex },
          { category: searchRegex },
          { notes: searchRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        models.DesignerTask.find(q)
          .sort({ date: -1, createdAt: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const parsedDate = getRealCreatedAt(doc);
            const editorName = doc.updatedByName || doc.updatedBy || '';
            return {
              id: doc._id,
              module: 'DesignerTask',
              moduleLabel: 'Designer Task',
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Digital Print'),
              department: 'Design & Pre-Press',
              identifier: doc.taskNo ? `Task #${doc.taskNo}` : (doc.designName || 'Designer Task'),
              party: doc.clientName || 'In-House Pre-Press',
              details: `Designer: ${doc.designerName || 'Unassigned'} • Category: ${doc.category || 'General'} • Priority: ${doc.priority || 'Normal'}`,
              amountOrQuantity: doc.category || 'Design Task',
              status: doc.status || 'Pending',
              createdBy: doc.createdByName || doc.createdBy || doc.designerName || 'Design Team',
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: editorName,
              updatedByName: editorName,
              updatedAt: doc.updatedAt || null,
              rawDoc: doc,
            };
          }))
      );
    }

    // 7. Garment Job Cards
    if (shouldFetch('GarmentJobCard', 'Elite Stitching', 'Stitching & Garments') && models.GarmentJobCard) {
      const q = {};
      if (hasDate) {
        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;
        q.$or = [{ created_date_time: dateCond }, { createdAt: dateCond }, { targetDate: dateCond }];
      }
      if (userRegex) {
        const userOr = [
          { createdByName: userRegex },
          { createdBy: userRegex },
          { updatedByName: userRegex },
          { updatedBy: userRegex },
          { designer: userRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: userOr }] : (q.$or ? [{ $or: q.$or }, { $or: userOr }] : [{ $or: userOr }]);
        delete q.$or;
      }
      if (searchRegex) {
        const searchOr = [
          { jobNo: searchRegex },
          { clientName: searchRegex },
          { partyName: searchRegex },
          { styleNo: searchRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        models.GarmentJobCard.find(q)
          .sort({ created_date_time: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const pcs = doc.totalPieces || doc.pieces || 0;
            const parsedDate = getRealCreatedAt(doc);
            const editorName = doc.updatedByName || doc.updatedBy || '';
            const editorDate = doc.modified_date_time || doc.updatedAt || null;
            return {
              id: doc._id,
              module: 'GarmentJobCard',
              moduleLabel: 'Garment Job Card',
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Stitching'),
              department: 'Stitching & Garments',
              identifier: doc.jobNo ? `Garment #${doc.jobNo}` : 'Garment Job',
              party: doc.clientName || doc.partyName || 'Client',
              details: `${pcs} Pcs • Style: ${doc.styleNo || 'N/A'} • Status: ${doc.status || 'Active'}`,
              amountOrQuantity: `${pcs} Pcs`,
              status: doc.status || 'Active',
              createdBy: doc.createdByName || doc.createdBy || 'Staff User',
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: editorName,
              updatedByName: editorName,
              updatedAt: editorDate,
              rawDoc: doc,
            };
          }))
      );
    }

    // 8. Billing Invoices
    if (shouldFetch('BillingInvoice', 'Elite Digital Print', 'Billing & Accounts') && models.BillingInvoice) {
      const q = {};
      if (hasDate) {
        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;
        q.$or = [
          { invoiceDate: dateCond },
          { created_at: dateCond },
          { createdAt: dateCond },
        ];
      }
      if (companyFilter && companyFilter !== 'ALL' && companyFilter !== 'All') {
        q.companyEntity = new RegExp(`^${escapeRegex(companyFilter)}`, 'i');
      }
      if (userRegex) {
        const userOr = [
          { createdByName: userRegex },
          { createdBy: userRegex },
          { updatedByName: userRegex },
          { updatedBy: userRegex },
          { uploadedByName: userRegex },
          { approvedByName: userRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: userOr }] : (q.$or ? [{ $or: q.$or }, { $or: userOr }] : [{ $or: userOr }]);
        delete q.$or;
      }
      if (searchRegex) {
        const searchOr = [
          { invoiceNo: searchRegex },
          { 'customer.name': searchRegex },
          { 'customer.businessName': searchRegex },
          { customerName: searchRegex },
          { partyName: searchRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        models.BillingInvoice.find(q)
          .sort({ invoiceDate: -1, created_at: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const rawParty = doc.customer?.name || doc.customer?.businessName || doc.customerName || doc.partyName || 'Customer';
            const total = Number(doc.grandTotal || doc.totalAmount || 0);
            const paid = Number(doc.paidAmount || 0);
            const due = Number(doc.balanceDue || (total - paid));
            const parsedDate = getRealCreatedAt(doc);
            const editorName = doc.uploadedByName || doc.approvedByName || doc.updatedByName || doc.updatedBy || '';
            const editorDate = doc.approvedAt || doc.updated_at || doc.updatedAt || null;
            return {
              id: doc._id,
              module: 'BillingInvoice',
              moduleLabel: 'Tax Invoice',
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Digital Print'),
              department: 'Billing & Accounts',
              identifier: doc.invoiceNo || (doc.invoicePrefix ? `${doc.invoicePrefix}${doc.invoiceSeq}` : 'Invoice'),
              party: rawParty,
              details: `Total: ₹${total.toLocaleString('en-IN')} • Paid: ₹${paid.toLocaleString('en-IN')} • Due: ₹${due.toLocaleString('en-IN')} • ${doc.items?.length || 0} Items`,
              amountOrQuantity: `₹${total.toLocaleString('en-IN')}`,
              status: `${doc.paymentStatus || 'UNPAID'} (${doc.invoiceStatus || 'FINAL'})`,
              createdBy: doc.createdByName || doc.createdBy || 'Billing Team',
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: editorName,
              updatedByName: editorName,
              updatedAt: editorDate,
              rawDoc: doc,
            };
          }))
      );
    }

    // 9. Billing Purchases
    if (shouldFetch('BillingPurchase', 'Elite Digital Print', 'Billing & Accounts') && models.BillingPurchase && !userRegex) {
      const q = {};
      if (hasDate) {
        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;
        q.$or = [{ date: dateCond }, { createdAt: dateCond }];
      }
      if (companyFilter && companyFilter !== 'ALL' && companyFilter !== 'All') {
        q.companyEntity = new RegExp(`^${escapeRegex(companyFilter)}`, 'i');
      }
      if (searchRegex) {
        const searchOr = [
          { purchaseNo: searchRegex },
          { vendorName: searchRegex },
          { itemName: searchRegex },
          { notes: searchRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        models.BillingPurchase.find(q)
          .sort({ date: -1, createdAt: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const amt = Number(doc.totalAmount || 0);
            const parsedDate = getRealCreatedAt(doc);
            return {
              id: doc._id,
              module: 'BillingPurchase',
              moduleLabel: 'Purchase Bill',
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Digital Print'),
              department: 'Billing & Accounts',
              identifier: doc.purchaseNo ? `PO #${doc.purchaseNo}` : 'Purchase Bill',
              party: doc.vendorName || 'Vendor',
              details: `${doc.items?.length || 1} Items • Taxable: ₹${Number(doc.taxableAmount || 0).toLocaleString('en-IN')}${doc.notes ? ` • ${doc.notes}` : ''}`,
              amountOrQuantity: `₹${amt.toLocaleString('en-IN')}`,
              status: 'Purchase Bill',
              createdBy: 'Accounts / Purchase',
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: '',
              updatedByName: '',
              updatedAt: doc.updatedAt || null,
              rawDoc: doc,
            };
          }))
      );
    }

    // 10. Expenses
    if (shouldFetch('Expense', 'Elite Digital Print', 'Billing & Accounts') && models.Expense) {
      const q = {};
      if (hasDate) {
        const strCond = {};
        if (startDateStr) strCond.$gte = startDateStr;
        if (endDateStr) strCond.$lte = endDateStr;

        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;

        q.$or = [
          { date: strCond },
          { createdAt: dateCond },
        ];
      }
      if (companyFilter && companyFilter !== 'ALL' && companyFilter !== 'All') {
        q.companyEntity = new RegExp(`^${escapeRegex(companyFilter)}`, 'i');
      }
      if (userRegex) {
        const userOr = [
          { createdByName: userRegex },
          { createdBy: userRegex },
          { updatedByName: userRegex },
          { updatedBy: userRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: userOr }] : (q.$or ? [{ $or: q.$or }, { $or: userOr }] : [{ $or: userOr }]);
        delete q.$or;
      }
      if (searchRegex) {
        const searchOr = [
          { voucherNo: searchRegex },
          { category: searchRegex },
          { title: searchRegex },
          { partyName: searchRegex },
          { vendorName: searchRegex },
          { paidToOrReceivedFrom: searchRegex },
          { description: searchRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        models.Expense.find(q)
          .sort({ date: -1, createdAt: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const rawParty = doc.paidToOrReceivedFrom || doc.partyName || doc.vendorName || doc.title || 'General';
            const amt = Number(doc.amount || 0);
            const parsedDate = getRealCreatedAt(doc);
            const editorName = doc.updatedByName || doc.updatedBy || '';
            const editorDate = doc.updatedAt || null;
            return {
              id: doc._id,
              module: 'Expense',
              moduleLabel: `Expense (${doc.type || 'OUT'})`,
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Digital Print'),
              department: 'Billing & Accounts',
              identifier: doc.voucherNo || doc.title || 'Expense',
              party: rawParty,
              details: `${doc.category || 'General'} • Mode: ${doc.paymentMode || 'Cash'} ${doc.description ? `• ${doc.description}` : ''}`,
              amountOrQuantity: `₹${amt.toLocaleString('en-IN')}`,
              status: doc.type === 'IN' ? 'Cash IN' : 'Cash OUT',
              createdBy: doc.createdByName || doc.createdBy || 'Staff User',
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: editorName,
              updatedByName: editorName,
              updatedAt: editorDate,
              rawDoc: doc,
            };
          }))
      );
    }

    // 11. Complaints & Quality Management
    if (shouldFetch('Complaint', 'Elite Digital Print', 'Quality & Complaints') && models.Complaint) {
      const q = {};
      if (hasDate) {
        const strCond = {};
        if (startDateStr) strCond.$gte = startDateStr;
        if (endDateStr) strCond.$lte = endDateStr;
        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;
        q.$or = [{ date: strCond }, { createdAt: dateCond }, { resolvedDate: dateCond }];
      }
      if (companyFilter && companyFilter !== 'ALL' && companyFilter !== 'All') {
        q.companyEntity = new RegExp(`^${escapeRegex(companyFilter)}`, 'i');
      }
      if (userRegex) {
        const userOr = [
          { createdByName: userRegex },
          { createdBy: userRegex },
          { updatedByName: userRegex },
          { updatedBy: userRegex },
          { assignedTo: userRegex },
          { responsiblePerson: userRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: userOr }] : [{ $or: userOr }];
      }
      if (searchRegex) {
        const searchOr = [
          { complaintNo: searchRegex },
          { partyName: searchRegex },
          { jobCardNo: searchRegex },
          { invoiceNo: searchRegex },
          { category: searchRegex },
          { description: searchRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        models.Complaint.find(q)
          .sort({ createdAt: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const parsedDate = getRealCreatedAt(doc);
            const editorName = doc.updatedByName || doc.updatedBy || '';
            return {
              id: doc._id,
              module: 'Complaint',
              moduleLabel: 'Quality Complaint',
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Digital Print'),
              department: 'Quality & Complaints',
              identifier: doc.complaintNo ? `#${doc.complaintNo}` : 'Complaint',
              party: doc.partyName || 'Party',
              details: `${doc.category || 'Printing Defect'} • Defective: ${doc.defectiveMeters || 0}m • Priority: ${doc.priority || 'Medium'}${doc.jobCardNo ? ` • Job: #${doc.jobCardNo}` : ''}${doc.responsiblePerson ? ` • Resp: ${doc.responsiblePerson}` : ''}`,
              amountOrQuantity: doc.defectiveMeters ? `${doc.defectiveMeters} Mtr` : (doc.expectedAmount ? `₹${doc.expectedAmount}` : 'Complaint'),
              status: doc.status || 'Open',
              createdBy: doc.createdByName || doc.createdBy || 'Staff User',
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: editorName,
              updatedByName: editorName,
              updatedAt: doc.updatedAt || null,
              rawDoc: doc,
            };
          }))
      );
    }

    // 12. Fabric Challans
    if (shouldFetch('FabricChallan', 'Elite Digital Print', 'Fabric & Stock') && models.FabricChallan) {
      const q = {};
      if (hasDate) {
        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;
        q.$or = [{ date: dateCond }, { createdAt: dateCond }];
      }
      if (companyFilter && companyFilter !== 'ALL' && companyFilter !== 'All') {
        q.companyEntity = new RegExp(`^${escapeRegex(companyFilter)}`, 'i');
      }
      if (userRegex) {
        const userOr = [
          { createdByName: userRegex },
          { createdBy: userRegex },
          { updatedByName: userRegex },
          { updatedBy: userRegex },
          { deliveryBy: userRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: userOr }] : (q.$or ? [{ $or: q.$or }, { $or: userOr }] : [{ $or: userOr }]);
        delete q.$or;
      }
      if (searchRegex) {
        const numVal = Number(search.trim());
        const searchOr = [
          { partyName: searchRegex },
          { fabricName: searchRegex },
          { lotNo: searchRegex },
          { vendorChallanNo: searchRegex },
        ];
        if (!isNaN(numVal) && numVal > 0) {
          searchOr.push({ challanNo: numVal });
        }
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        models.FabricChallan.find(q)
          .sort({ date: -1, createdAt: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const mtr = doc.totalMtr || doc.totalMeters || doc.freshMtr || 0;
            const rolls = doc.totalRolls || (doc.tpDetails?.length || 0);
            const parsedDate = getRealCreatedAt(doc);
            const editorName = doc.updatedByName || doc.updatedBy || '';
            const editorDate = doc.updatedAt || null;
            return {
              id: doc._id,
              module: 'FabricChallan',
              moduleLabel: 'Fabric Challan',
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Digital Print'),
              department: 'Fabric & Stock',
              identifier: doc.challanNo ? `Challan #${doc.challanNo}` : 'Fabric Challan',
              party: doc.partyName || 'Party',
              details: `${mtr} Mtr (${rolls} Rolls) • ${doc.fabricName || 'Fabric'} • Lot: ${doc.lotNo || 'N/A'}`,
              amountOrQuantity: `${mtr} Mtr`,
              status: doc.status || 'Active',
              createdBy: doc.createdByName || doc.createdBy || doc.deliveryBy || 'Staff User',
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: editorName,
              updatedByName: editorName,
              updatedAt: editorDate,
              rawDoc: doc,
            };
          }))
      );
    }

    // 13. Stitching Challans
    if (shouldFetch('StitchingChallan', 'Elite Stitching', 'Stitching & Garments') && models.StitchingChallan) {
      const q = {};
      if (hasDate) {
        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;
        q.$or = [{ created_date_time: dateCond }, { date: dateCond }, { createdAt: dateCond }];
      }
      if (userRegex) {
        const userOr = [
          { createdByName: userRegex },
          { createdBy: userRegex },
          { updatedByName: userRegex },
          { updatedBy: userRegex },
          { workerName: userRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: userOr }] : (q.$or ? [{ $or: q.$or }, { $or: userOr }] : [{ $or: userOr }]);
        delete q.$or;
      }
      if (searchRegex) {
        const numVal = Number(search.trim());
        const searchOr = [
          { partyName: searchRegex },
          { workerName: searchRegex },
          { jobNo: searchRegex },
        ];
        if (!isNaN(numVal) && numVal > 0) {
          searchOr.push({ challanNo: numVal });
        }
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        models.StitchingChallan.find(q)
          .sort({ created_date_time: -1, date: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const pcs = doc.totalPieces || doc.pieces || 0;
            const parsedDate = getRealCreatedAt(doc);
            const editorName = doc.updatedByName || doc.updatedBy || '';
            const editorDate = doc.updatedAt || null;
            return {
              id: doc._id,
              module: 'StitchingChallan',
              moduleLabel: 'Stitching Challan',
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Stitching'),
              department: 'Stitching & Garments',
              identifier: doc.challanNo ? `Stitching #${doc.challanNo}` : 'Stitching Challan',
              party: doc.partyName || doc.workerName || 'Worker',
              details: `${pcs} Pcs • Job #${doc.jobNo || 'N/A'} • Worker: ${doc.workerName || 'N/A'}`,
              amountOrQuantity: `${pcs} Pcs`,
              status: doc.status || 'Active',
              createdBy: doc.createdByName || doc.createdBy || doc.workerName || 'Staff User',
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: editorName,
              updatedByName: editorName,
              updatedAt: editorDate,
              rawDoc: doc,
            };
          }))
      );
    }

    // 14. Inventory Inward/Stock
    if (shouldFetch('Inventory', 'Elite Edition', 'Inventory & Warehouse') && models.Inventory) {
      const q = {};
      if (hasDate) {
        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;
        q.$or = [{ created_date_time: dateCond }, { createdAt: dateCond }];
      }
      if (userRegex) {
        const userOr = [
          { createdByName: userRegex },
          { createdBy: userRegex },
          { updatedByName: userRegex },
          { updatedBy: userRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: userOr }] : (q.$or ? [{ $or: q.$or }, { $or: userOr }] : [{ $or: userOr }]);
        delete q.$or;
      }
      if (searchRegex) {
        const searchOr = [
          { productName: searchRegex },
          { itemName: searchRegex },
          { vendorName: searchRegex },
          { supplier: searchRegex },
          { category: searchRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        models.Inventory.find(q)
          .sort({ created_date_time: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const parsedDate = getRealCreatedAt(doc);
            const qty = doc.quantity || 0;
            const unit = doc.unit || 'Units';
            const editorName = doc.updatedByName || doc.updatedBy || '';
            const editorDate = doc.updatedAt || null;
            return {
              id: doc._id,
              module: 'Inventory',
              moduleLabel: 'Inventory Item',
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Edition'),
              department: 'Inventory & Warehouse',
              identifier: doc.productName || doc.itemName || 'Inventory Item',
              party: doc.vendorName || doc.supplier || 'Stock',
              details: `${qty} ${unit} • ${doc.category || doc.type || 'Stock'}${doc.sku ? ` • SKU: ${doc.sku}` : ''}`,
              amountOrQuantity: `${qty} ${unit}`,
              status: doc.type || doc.category || 'In Stock',
              createdBy: doc.createdByName || doc.createdBy || 'Staff User',
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: editorName,
              updatedByName: editorName,
              updatedAt: editorDate,
              rawDoc: doc,
            };
          }))
      );
    }

    // 15. Stock Out Dispatches
    if (shouldFetch('StockOut', 'Elite Edition', 'Inventory & Warehouse') && models.StockOut && !userRegex) {
      const q = {};
      if (hasDate) {
        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;
        q.$or = [{ created_date_time: dateCond }, { createdAt: dateCond }];
      }
      if (searchRegex) {
        const searchOr = [
          { skuCode: searchRegex },
          { party: searchRegex },
          { facility: searchRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        models.StockOut.find(q)
          .sort({ created_date_time: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const parsedDate = getRealCreatedAt(doc);
            return {
              id: doc._id,
              module: 'StockOut',
              moduleLabel: 'Stock Out Dispatch',
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Edition'),
              department: 'Inventory & Warehouse',
              identifier: doc.skuCode ? `SKU: ${doc.skuCode}` : 'Stock Out',
              party: doc.party || 'Customer / Dispatch',
              details: `Qty Out: ${doc.qtyOut || 1} • Facility: ${doc.facility || 'Warehouse'}`,
              amountOrQuantity: `${doc.qtyOut || 1} Units`,
              status: 'Dispatched',
              createdBy: doc.facility || 'Warehouse Staff',
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: '',
              updatedByName: '',
              updatedAt: doc.modified_date_time || doc.updatedAt || null,
              rawDoc: doc,
            };
          }))
      );
    }

    // 16. Sale Orders (Online)
    if (shouldFetch('SaleOrder', 'Elite Online', 'E-Commerce & Orders') && models.SaleOrder && !userRegex) {
      const q = {};
      if (hasDate) {
        const dateCond = {};
        if (dateStartObj) dateCond.$gte = dateStartObj;
        if (dateEndObj) dateCond.$lte = dateEndObj;
        q.$or = [{ createdAt: dateCond }, { orderDate: dateCond }];
      }
      if (searchRegex) {
        const searchOr = [
          { displayOrderCode: searchRegex },
          { saleOrderItemCode: searchRegex },
          { shippingAddressName: searchRegex },
          { billingAddressName: searchRegex },
          { itemSKUCode: searchRegex },
          { itemTypeName: searchRegex },
        ];
        q.$and = q.$and ? [...q.$and, { $or: searchOr }] : [{ $or: searchOr }];
      }

      promises.push(
        models.SaleOrder.find(q)
          .sort({ createdAt: -1, _id: -1 })
          .limit(maxFetch)
          .lean()
          .then(docs => docs.map(doc => {
            const parsedDate = getRealCreatedAt(doc);
            const cust = doc.shippingAddressName || doc.billingAddressName || 'Online Order';
            const price = doc.totalPrice ? `₹${Number(doc.totalPrice).toLocaleString('en-IN')}` : 'Order Item';
            return {
              id: doc._id,
              module: 'SaleOrder',
              moduleLabel: 'Sale Order',
              companyEntity: normalizeCompany(doc.companyEntity || 'Elite Online'),
              department: 'E-Commerce & Orders',
              identifier: doc.displayOrderCode || doc.saleOrderItemCode || 'Order',
              party: cust,
              details: `SKU: ${doc.itemSKUCode || '—'} • ${doc.itemTypeName || 'Garment'} • City: ${doc.shippingAddressCity || '—'}`,
              amountOrQuantity: price,
              status: doc.saleOrderItemStatus || doc.saleOrderStatus || 'Pending',
              createdBy: 'Marketplace / Web',
              createdAt: parsedDate,
              formDate: getFormDate(doc),
              updatedBy: '',
              updatedByName: '',
              updatedAt: doc.updatedAt || null,
              rawDoc: doc,
            };
          }))
      );
    }

    const resultsArray = await Promise.all(promises);
    let allEntries = resultsArray.flat();

    // Post-filter by company if specified
    if (companyFilter && companyFilter !== 'ALL' && companyFilter !== 'All') {
      const normFilter = normalizeCompany(companyFilter).toLowerCase();
      allEntries = allEntries.filter(e => normalizeCompany(e.companyEntity).toLowerCase() === normFilter);
    }

    // Post-filter by department if specified
    if (departmentFilter && departmentFilter !== 'ALL' && departmentFilter !== 'All') {
      const filterClean = departmentFilter.toLowerCase().replace(/[^a-z0-9]/g, '');
      allEntries = allEntries.filter(e => {
        const deptClean = (e.department || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        if (deptClean.includes(filterClean) || filterClean.includes(deptClean)) return true;
        const isPrintFilter = filterClean.includes('print');
        const isPrintDept = deptClean.includes('print');
        return isPrintFilter && isPrintDept;
      });
    }

    // Sort by createdAt descending
    allEntries.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const totalCount = allEntries.length;
    const startIndex = (pageNum - 1) * limitNum;
    const paginatedItems = allEntries.slice(startIndex, startIndex + limitNum);

    return res.status(200).json({
      success: true,
      data: paginatedItems,
      meta: {
        total: totalCount,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(totalCount / limitNum) || 1,
      },
    });
  } catch (err) {
    logger.error('[ChangeApprovalController] getUserDataEntries error: %o', err);
    return res.status(500).json({ success: false, message: 'Failed to fetch user entries', error: err.message });
  }
};

/**
 * Get distinct user list who have created, updated, or audited data
 */
const getEntryUsersList = async (req, res) => {
  try {
    const userSet = new Set();

    // Directly fetch all current registered user accounts in models.user
    if (models.user) {
      const dbUsers = await models.user.find({}, 'name role email').sort({ name: 1 }).lean();
      dbUsers.forEach(u => {
        const name = (u.name || '').trim();
        if (name) {
          userSet.add(name);
        }
      });
    }

    const sortedUsers = Array.from(userSet).filter(Boolean).sort((a, b) => a.localeCompare(b));

    return res.status(200).json({
      success: true,
      data: sortedUsers,
      count: sortedUsers.length,
    });
  } catch (err) {
    logger.error('[ChangeApprovalController] getEntryUsersList error: %o', err);
    return res.status(500).json({ success: false, message: 'Failed to fetch user list', error: err.message });
  }
};


module.exports = {
  getApprovalRequests,
  getApprovalStats,
  approveRequest,
  rejectRequest,
  bulkApprove,
  bulkReject,
  getSettings,
  updateSettings,
  getUserDataEntries,
  getEntryUsersList,
};
