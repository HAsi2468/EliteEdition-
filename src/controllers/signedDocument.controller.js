const FabricChallan = require('../db/models/fabricChallan.model');
const BillingInvoice = require('../db/models/billingInvoice.model');
const BillingPurchase = require('../db/models/billingPurchase.model');
const logger = require('../config/logger');
const { emitSocketEvent } = require('../utils/socketEmitHelper');

/**
 * 1. Upload signed copy / purchase soft copy (photo or PDF, up to 2 files)
 * Automatically sets status to 'PENDING'
 */
const uploadSignedCopy = async (req, res) => {
  try {
    const { docType, docId, images } = req.body;

    if (!docType || !['challan', 'invoice', 'purchase'].includes(docType)) {
      return res.status(400).json({ error: "Invalid docType. Must be 'challan', 'invoice', or 'purchase'" });
    }

    if (!docId) {
      return res.status(400).json({ error: 'Document ID is required' });
    }

    if (!Array.isArray(images) || images.length === 0) {
      return res.status(400).json({ error: 'Please provide at least 1 photo or PDF' });
    }

    if (images.length > 2) {
      return res.status(400).json({ error: 'Maximum 2 files allowed' });
    }

    const uploaderName = req.user?.name || req.headers['x-user-name'] || 'Staff User';
    const uploaderId = String(req.user?.id || req.user?._id || 'user');

    let doc = null;
    if (docType === 'challan') {
      doc = await FabricChallan.findById(docId);
    } else if (docType === 'purchase') {
      doc = await BillingPurchase.findById(docId);
    } else {
      doc = await BillingInvoice.findById(docId);
    }

    if (!doc) {
      return res.status(404).json({ error: `${docType === 'challan' ? 'Challan' : docType === 'purchase' ? 'Purchase' : 'Invoice'} not found` });
    }

    doc.signedCopy = {
      images: images.slice(0, 2),
      status: 'PENDING',
      uploadedAt: new Date(),
      uploadedBy: uploaderId,
      uploadedByName: uploaderName,
      approvedAt: null,
      approvedBy: '',
      approvedByName: '',
      rejectionReason: ''
    };

    await doc.save();

    emitSocketEvent(req, 'signed-document-updated', {
      action: 'UPLOADED',
      docType,
      docId,
      status: 'PENDING',
      uploaderName
    });

    logger.info(`[SignedDocument] ${uploaderName} uploaded signed copy for ${docType} ${docId}`);

    return res.json({
      success: true,
      message: 'Signed copy uploaded successfully and submitted for Admin approval',
      signedCopy: doc.signedCopy
    });
  } catch (err) {
    logger.error('uploadSignedCopy error: %o', err);
    return res.status(500).json({ error: 'Internal Server Error: ' + err.message });
  }
};

/**
 * 2. Get Signed Documents for Admin Review Queue
 */
const getSignedDocuments = async (req, res) => {
  try {
    const { status = 'PENDING', docType = 'all', search = '' } = req.query;

    const statusFilter = status && status !== 'ALL' ? status : { $in: ['PENDING', 'APPROVED', 'REJECTED'] };

    // Queries
    const challanFilter = { 'signedCopy.status': statusFilter };
    const invoiceFilter = { 'signedCopy.status': statusFilter };
    const purchaseFilter = { 'signedCopy.status': statusFilter };

    if (search && search.trim()) {
      const sRegex = new RegExp(search.trim(), 'i');
      challanFilter.$or = [
        { partyName: sRegex },
        { jobNo: sRegex },
        { 'signedCopy.uploadedByName': sRegex }
      ];
      invoiceFilter.$or = [
        { invoiceNo: sRegex },
        { 'customer.name': sRegex },
        { ourChallanNo: sRegex },
        { 'signedCopy.uploadedByName': sRegex }
      ];
      purchaseFilter.$or = [
        { purchaseNo: sRegex },
        { billNo: sRegex },
        { vendorName: sRegex },
        { 'vendor.businessName': sRegex },
        { 'signedCopy.uploadedByName': sRegex }
      ];
    }

    let challans = [];
    let invoices = [];
    let purchases = [];

    if (docType === 'all' || docType === 'challan') {
      challans = await FabricChallan.find(challanFilter)
        .select('_id challanNo date partyName jobNo totalMtr signedCopy createdAt')
        .sort({ 'signedCopy.uploadedAt': -1 })
        .lean();
    }

    if (docType === 'all' || docType === 'invoice') {
      invoices = await BillingInvoice.find(invoiceFilter)
        .select('_id invoiceNo invoiceDate customer grandTotal ourChallanNo signedCopy created_at')
        .sort({ 'signedCopy.uploadedAt': -1 })
        .lean();
    }

    if (docType === 'all' || docType === 'purchase') {
      purchases = await BillingPurchase.find(purchaseFilter)
        .select('_id purchaseNo billNo date vendor vendorName grandTotal totalAmount signedCopy createdAt')
        .sort({ 'signedCopy.uploadedAt': -1 })
        .lean();
    }

    // Unify format
    const unified = [
      ...challans.map(c => ({
        _id: c._id,
        docType: 'challan',
        docNumber: `CH-${c.challanNo}`,
        partyName: c.partyName || '—',
        jobNo: c.jobNo || '',
        date: c.date,
        amountOrMtr: c.totalMtr ? `${c.totalMtr} mtr` : '—',
        signedCopy: c.signedCopy,
        createdAt: c.createdAt
      })),
      ...invoices.map(i => ({
        _id: i._id,
        docType: 'invoice',
        docNumber: i.invoiceNo,
        partyName: i.customer?.businessName || i.customer?.name || '—',
        jobNo: i.ourChallanNo || '',
        date: i.invoiceDate,
        amountOrMtr: `₹${(i.grandTotal || 0).toLocaleString('en-IN')}`,
        signedCopy: i.signedCopy,
        createdAt: i.created_at
      })),
      ...purchases.map(p => ({
        _id: p._id,
        docType: 'purchase',
        docNumber: p.purchaseNo || p.billNo || 'Purchase',
        partyName: p.vendor?.businessName || p.vendorName || '—',
        jobNo: p.billNo ? `Bill: ${p.billNo}` : '',
        date: p.date,
        amountOrMtr: `₹${(p.grandTotal || p.totalAmount || 0).toLocaleString('en-IN')}`,
        signedCopy: p.signedCopy,
        createdAt: p.createdAt
      }))
    ];

    // Sort combined records by uploadedAt descending
    unified.sort((a, b) => {
      const timeA = new Date(a.signedCopy?.uploadedAt || a.createdAt).getTime();
      const timeB = new Date(b.signedCopy?.uploadedAt || b.createdAt).getTime();
      return timeB - timeA;
    });

    // Counts for tabs/badges
    const [
      pendingChallans, pendingInvoices, pendingPurchases,
      approvedChallans, approvedInvoices, approvedPurchases,
      rejectedChallans, rejectedInvoices, rejectedPurchases
    ] = await Promise.all([
      FabricChallan.countDocuments({ 'signedCopy.status': 'PENDING' }),
      BillingInvoice.countDocuments({ 'signedCopy.status': 'PENDING' }),
      BillingPurchase.countDocuments({ 'signedCopy.status': 'PENDING' }),
      FabricChallan.countDocuments({ 'signedCopy.status': 'APPROVED' }),
      BillingInvoice.countDocuments({ 'signedCopy.status': 'APPROVED' }),
      BillingPurchase.countDocuments({ 'signedCopy.status': 'APPROVED' }),
      FabricChallan.countDocuments({ 'signedCopy.status': 'REJECTED' }),
      BillingInvoice.countDocuments({ 'signedCopy.status': 'REJECTED' }),
      BillingPurchase.countDocuments({ 'signedCopy.status': 'REJECTED' })
    ]);

    const stats = {
      pending: pendingChallans + pendingInvoices + pendingPurchases,
      approved: approvedChallans + approvedInvoices + approvedPurchases,
      rejected: rejectedChallans + rejectedInvoices + rejectedPurchases,
      total: (pendingChallans + pendingInvoices + pendingPurchases) + (approvedChallans + approvedInvoices + approvedPurchases) + (rejectedChallans + rejectedInvoices + rejectedPurchases)
    };

    return res.json({
      data: unified,
      stats
    });
  } catch (err) {
    logger.error('getSignedDocuments error: %o', err);
    return res.status(500).json({ error: 'Internal Server Error: ' + err.message });
  }
};

/**
 * 3. Approve or Reject Signed Copy (Admin only)
 */
const updateApprovalStatus = async (req, res) => {
  try {
    const { docType, id } = req.params;
    const { action, rejectionReason } = req.body; // action: 'APPROVED' | 'REJECTED'

    // Strict Admin Authorization Check
    const userRole = String(req.user?.role || '').toLowerCase();
    const isMainAdmin = Boolean(req.user?.isMainAdmin);
    if (userRole !== 'admin' && !isMainAdmin) {
      return res.status(403).json({ error: 'Access Denied: Only administrators can approve or reject signed documents.' });
    }

    if (!['APPROVED', 'REJECTED'].includes(action)) {
      return res.status(400).json({ error: "Invalid action. Must be 'APPROVED' or 'REJECTED'" });
    }

    const adminName = req.user?.name || req.headers['x-user-name'] || 'Admin';
    const adminId = String(req.user?.id || req.user?._id || 'admin');

    let doc = null;
    if (docType === 'challan') {
      doc = await FabricChallan.findById(id);
    } else if (docType === 'invoice') {
      doc = await BillingInvoice.findById(id);
    } else if (docType === 'purchase') {
      doc = await BillingPurchase.findById(id);
    } else {
      return res.status(400).json({ error: "Invalid docType. Must be 'challan', 'invoice', or 'purchase'" });
    }

    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    if (!doc.signedCopy || !doc.signedCopy.images || doc.signedCopy.images.length === 0) {
      return res.status(400).json({ error: 'No signed copy uploaded for this document yet' });
    }

    if (action === 'APPROVED') {
      doc.signedCopy.status = 'APPROVED';
      doc.signedCopy.approvedAt = new Date();
      doc.signedCopy.approvedBy = adminId;
      doc.signedCopy.approvedByName = adminName;
      doc.signedCopy.rejectionReason = '';
    } else {
      doc.signedCopy.status = 'REJECTED';
      doc.signedCopy.approvedAt = null;
      doc.signedCopy.approvedBy = adminId;
      doc.signedCopy.approvedByName = adminName;
      doc.signedCopy.rejectionReason = rejectionReason || 'Document rejected by administrator';
    }

    await doc.save();

    emitSocketEvent(req, 'signed-document-updated', {
      action,
      docType,
      docId: id,
      status: doc.signedCopy.status,
      adminName
    });

    logger.info(`[SignedDocument] ${adminName} ${action} signed copy for ${docType} ${id}`);

    if (action === 'REJECTED') {
      try {
        const { notifySignedCopyRejection } = require('../services/signedCopyBot.service');
        const io = req.app.get('io') || req.app.get('socketio') || global.io;
        notifySignedCopyRejection({
          docType,
          invoiceNo: doc.invoiceNo,
          docNo: doc.challanNo || doc.purchaseNo || doc.billNo,
          companyEntity: doc.companyEntity,
          partyName: doc.customer?.businessName || doc.customer?.name || doc.partyName || doc.vendorName || '',
          rejectionReason: doc.signedCopy.rejectionReason,
          adminName,
          io
        }).catch(() => {});
      } catch (notifyErr) {
        logger.warn('[SignedDocument] notifySignedCopyRejection warning:', notifyErr.message);
      }
    }

    return res.json({
      success: true,
      message: `Signed copy has been ${action === 'APPROVED' ? 'approved' : 'rejected'} successfully`,
      signedCopy: doc.signedCopy
    });
  } catch (err) {
    logger.error('updateApprovalStatus error: %o', err);
    return res.status(500).json({ error: 'Internal Server Error: ' + err.message });
  }
};

/**
 * 4. Bulk Approve or Reject multiple signed documents (Admin only)
 */
const bulkUpdateApprovalStatus = async (req, res) => {
  try {
    const { items, action, rejectionReason } = req.body; // items: [{ docType: 'challan'|'invoice', id: '...' }]

    // Strict Admin Authorization Check
    const userRole = String(req.user?.role || '').toLowerCase();
    const isMainAdmin = Boolean(req.user?.isMainAdmin);
    if (userRole !== 'admin' && !isMainAdmin) {
      return res.status(403).json({ error: 'Access Denied: Only administrators can approve or reject signed documents.' });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Please provide items to update' });
    }

    if (!['APPROVED', 'REJECTED'].includes(action)) {
      return res.status(400).json({ error: "Invalid action. Must be 'APPROVED' or 'REJECTED'" });
    }

    const adminName = req.user?.name || req.headers['x-user-name'] || 'Admin';
    const adminId = String(req.user?.id || req.user?._id || 'admin');

    const challanIds = items.filter(i => i.docType === 'challan').map(i => i.id);
    const invoiceIds = items.filter(i => i.docType === 'invoice').map(i => i.id);
    const purchaseIds = items.filter(i => i.docType === 'purchase').map(i => i.id);

    const updateFields = action === 'APPROVED' ? {
      'signedCopy.status': 'APPROVED',
      'signedCopy.approvedAt': new Date(),
      'signedCopy.approvedBy': adminId,
      'signedCopy.approvedByName': adminName,
      'signedCopy.rejectionReason': ''
    } : {
      'signedCopy.status': 'REJECTED',
      'signedCopy.approvedAt': null,
      'signedCopy.approvedBy': adminId,
      'signedCopy.approvedByName': adminName,
      'signedCopy.rejectionReason': rejectionReason || 'Rejected by administrator'
    };

    if (challanIds.length > 0) {
      await FabricChallan.updateMany(
        { _id: { $in: challanIds }, 'signedCopy.images.0': { $exists: true } },
        { $set: updateFields }
      );
    }

    if (invoiceIds.length > 0) {
      await BillingInvoice.updateMany(
        { _id: { $in: invoiceIds }, 'signedCopy.images.0': { $exists: true } },
        { $set: updateFields }
      );
    }

    if (purchaseIds.length > 0) {
      await BillingPurchase.updateMany(
        { _id: { $in: purchaseIds }, 'signedCopy.images.0': { $exists: true } },
        { $set: updateFields }
      );
    }

    emitSocketEvent(req, 'signed-document-updated', {
      action: `BULK_${action}`,
      count: items.length,
      status: action,
      adminName
    });

    logger.info(`[SignedDocument] ${adminName} bulk ${action} ${items.length} signed documents`);

    if (action === 'REJECTED' && (invoiceIds.length > 0 || purchaseIds.length > 0 || challanIds.length > 0)) {
      try {
        const { notifySignedCopyRejection } = require('../services/signedCopyBot.service');
        const io = req.app.get('io') || req.app.get('socketio') || global.io;
        if (invoiceIds.length > 0) {
          const rejInvs = await BillingInvoice.find({ _id: { $in: invoiceIds } })
            .select('invoiceNo companyEntity customer.businessName customer.name')
            .lean();
          for (const inv of rejInvs) {
            notifySignedCopyRejection({
              docType: 'invoice',
              invoiceNo: inv.invoiceNo,
              companyEntity: inv.companyEntity,
              partyName: inv.customer?.businessName || inv.customer?.name || '',
              rejectionReason: rejectionReason || 'Rejected by administrator',
              adminName,
              io
            }).catch(() => {});
          }
        }
        if (purchaseIds.length > 0) {
          const rejPurs = await BillingPurchase.find({ _id: { $in: purchaseIds } })
            .select('purchaseNo billNo companyEntity vendorName')
            .lean();
          for (const pur of rejPurs) {
            notifySignedCopyRejection({
              docType: 'purchase',
              docNo: pur.billNo ? `Bill #${pur.billNo} (${pur.purchaseNo})` : pur.purchaseNo,
              companyEntity: pur.companyEntity,
              partyName: pur.vendorName || '',
              rejectionReason: rejectionReason || 'Rejected by administrator',
              adminName,
              io
            }).catch(() => {});
          }
        }
        if (challanIds.length > 0) {
          const rejChals = await FabricChallan.find({ _id: { $in: challanIds } })
            .select('challanNo companyEntity partyName')
            .lean();
          for (const chal of rejChals) {
            notifySignedCopyRejection({
              docType: 'challan',
              docNo: `Challan #${chal.challanNo}`,
              companyEntity: chal.companyEntity,
              partyName: chal.partyName || '',
              rejectionReason: rejectionReason || 'Rejected by administrator',
              adminName,
              io
            }).catch(() => {});
          }
        }
      } catch (notifyErr) {
        logger.warn('[SignedDocument] bulk notifySignedCopyRejection warning:', notifyErr.message);
      }
    }

    return res.json({
      success: true,
      message: `Successfully ${action === 'APPROVED' ? 'approved' : 'rejected'} ${items.length} signed documents`
    });
  } catch (err) {
    logger.error('bulkUpdateApprovalStatus error: %o', err);
    return res.status(500).json({ error: 'Internal Server Error: ' + err.message });
  }
};

module.exports = {
  uploadSignedCopy,
  getSignedDocuments,
  updateApprovalStatus,
  bulkUpdateApprovalStatus
};
