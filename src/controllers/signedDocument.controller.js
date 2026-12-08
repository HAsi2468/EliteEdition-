const mongoose = require('mongoose');
const FabricChallan = require('../db/models/fabricChallan.model');
const DeliveryChallan = require('../db/models/deliveryChallan.model');
const JobChallan = require('../db/models/jobChallan.model');
const BillingInvoice = require('../db/models/billingInvoice.model');
const BillingPurchase = require('../db/models/billingPurchase.model');
const logger = require('../config/logger');
const { emitSocketEvent } = require('../utils/socketEmitHelper');

const DOC_MODEL_MAP = {
  challan: FabricChallan,
  delivery_challan: DeliveryChallan,
  job_challan: JobChallan,
  invoice: BillingInvoice,
  purchase: BillingPurchase,
};

const VALID_DOC_TYPES = Object.keys(DOC_MODEL_MAP);
const MAX_SIGNED_FILES = 6;

/**
 * 1. Upload signed copy / purchase soft copy (photo or PDF, up to 6 files)
 * Automatically sets status to 'PENDING'
 */
const uploadSignedCopy = async (req, res) => {
  try {
    const { docType, docId, images } = req.body;

    if (!docType || !DOC_MODEL_MAP[docType]) {
      return res.status(400).json({ error: `Invalid docType. Must be one of: ${VALID_DOC_TYPES.join(', ')}` });
    }

    if (!docId) {
      return res.status(400).json({ error: 'Document ID is required' });
    }

    if (!Array.isArray(images) || images.length === 0) {
      return res.status(400).json({ error: 'Please provide at least 1 photo or PDF' });
    }

    if (images.length > MAX_SIGNED_FILES) {
      return res.status(400).json({ error: `Maximum ${MAX_SIGNED_FILES} files allowed` });
    }

    const uploaderName = req.user?.name || req.headers['x-user-name'] || 'Staff User';
    const uploaderId = String(req.user?.id || req.user?._id || 'user');

    const TargetModel = DOC_MODEL_MAP[docType];
    const doc = await TargetModel.findById(docId);

    if (!doc) {
      return res.status(404).json({ error: `${docType} document not found` });
    }

    doc.signedCopy = {
      images: images.slice(0, MAX_SIGNED_FILES),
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
    let deliveryChallans = [];
    let jobChallans = [];
    let invoices = [];
    let purchases = [];

    const searchRegex = search && search.trim() ? new RegExp(search.trim(), 'i') : null;
    const dcFilter = { 'signedCopy.status': statusFilter };
    const jcFilter = { 'signedCopy.status': statusFilter };
    if (searchRegex) {
      dcFilter.$or = [{ challanNo: searchRegex }, { 'customer.businessName': searchRegex }, { 'customer.name': searchRegex }, { 'signedCopy.uploadedByName': searchRegex }];
      jcFilter.$or = [{ challanNo: searchRegex }, { 'party.name': searchRegex }, { refLotNo: searchRegex }, { 'signedCopy.uploadedByName': searchRegex }];
    }

    if (docType === 'all' || docType === 'challan') {
      challans = await FabricChallan.find(challanFilter)
        .select('_id challanNo date partyName jobNo totalMtr signedCopy createdAt')
        .sort({ 'signedCopy.uploadedAt': -1 })
        .lean();
    }

    if (docType === 'all' || docType === 'delivery_challan') {
      deliveryChallans = await DeliveryChallan.find(dcFilter)
        .select('_id challanNo challanDate companyEntity customer grandTotal totalQty signedCopy createdAt')
        .sort({ 'signedCopy.uploadedAt': -1 })
        .lean();
    }

    if (docType === 'all' || docType === 'job_challan') {
      jobChallans = await JobChallan.find(jcFilter)
        .select('_id challanNo challanDate companyName companyEntity party totalQty totalValue refLotNo signedCopy createdAt')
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
      ...deliveryChallans.map(d => ({
        _id: d._id,
        docType: 'delivery_challan',
        docNumber: d.challanNo,
        partyName: d.customer?.businessName || d.customer?.name || '—',
        jobNo: d.companyEntity || '',
        date: d.challanDate || d.createdAt,
        amountOrMtr: d.grandTotal ? `₹${Number(d.grandTotal).toLocaleString('en-IN')}` : `${d.totalQty || 0} Pcs`,
        signedCopy: d.signedCopy,
        createdAt: d.createdAt
      })),
      ...jobChallans.map(j => ({
        _id: j._id,
        docType: 'job_challan',
        docNumber: j.challanNo,
        partyName: j.party?.name || '—',
        jobNo: j.refLotNo || j.companyName || '',
        date: j.challanDate || j.createdAt,
        amountOrMtr: j.totalValue ? `₹${Number(j.totalValue).toLocaleString('en-IN')}` : `${j.totalQty || 0} Pcs`,
        signedCopy: j.signedCopy,
        createdAt: j.createdAt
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
    const countStatus = (st) => Promise.all(
      Object.values(DOC_MODEL_MAP).map((M) => M.countDocuments({ 'signedCopy.status': st }))
    ).then((counts) => counts.reduce((acc, c) => acc + c, 0));

    const [pendingTotal, approvedTotal, rejectedTotal] = await Promise.all([
      countStatus('PENDING'),
      countStatus('APPROVED'),
      countStatus('REJECTED'),
    ]);

    const stats = {
      pending: pendingTotal,
      approved: approvedTotal,
      rejected: rejectedTotal,
      total: pendingTotal + approvedTotal + rejectedTotal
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

    const TargetModel = DOC_MODEL_MAP[docType];
    if (!TargetModel) {
      return res.status(400).json({ error: `Invalid docType. Must be one of: ${VALID_DOC_TYPES.join(', ')}` });
    }
    const doc = await TargetModel.findById(id);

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
          companyEntity: doc.companyEntity || doc.companyName,
          partyName: doc.customer?.businessName || doc.customer?.name || doc.party?.name || doc.partyName || doc.vendorName || '',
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

    for (const dt of VALID_DOC_TYPES) {
      const ids = items.filter((i) => i.docType === dt).map((i) => i.id).filter(Boolean);
      if (ids.length > 0) {
        await DOC_MODEL_MAP[dt].updateMany(
          { _id: { $in: ids }, 'signedCopy.images.0': { $exists: true } },
          { $set: updateFields }
        );
      }
    }

    emitSocketEvent(req, 'signed-document-updated', {
      action: `BULK_${action}`,
      count: items.length,
      status: action,
      adminName
    });

    logger.info(`[SignedDocument] ${adminName} bulk ${action} ${items.length} signed documents`);

    if (action === 'REJECTED') {
      try {
        const { notifySignedCopyRejection } = require('../services/signedCopyBot.service');
        const io = req.app.get('io') || req.app.get('socketio') || global.io;
        for (const dt of VALID_DOC_TYPES) {
          const ids = items.filter((i) => i.docType === dt).map((i) => i.id).filter(Boolean);
          if (ids.length === 0) continue;
          const rejDocs = await DOC_MODEL_MAP[dt].find({ _id: { $in: ids } }).lean();
          for (const d of rejDocs) {
            notifySignedCopyRejection({
              docType: dt,
              invoiceNo: d.invoiceNo,
              docNo: dt === 'purchase' ? (d.billNo ? `Bill #${d.billNo} (${d.purchaseNo})` : d.purchaseNo) : (d.challanNo ? `${d.challanNo}` : ''),
              companyEntity: d.companyEntity || d.companyName || '',
              partyName: d.customer?.businessName || d.customer?.name || d.party?.name || d.partyName || d.vendorName || '',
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

/**
 * 5. Resolve a document by docType + id for deep-linking from chat cards
 */
const resolveSignedDocument = async (req, res) => {
  try {
    const { docType, id } = req.params;
    const TargetModel = DOC_MODEL_MAP[docType];
    if (!TargetModel) {
      return res.status(400).json({ success: false, error: `Invalid docType. Must be one of: ${VALID_DOC_TYPES.join(', ')}` });
    }
    if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
      return res.status(400).json({ success: false, error: 'Valid document ID is required' });
    }

    const doc = await TargetModel.findById(id).lean();
    if (!doc) {
      return res.status(404).json({ success: false, error: `${docType} document not found` });
    }

    const defaultCompany =
      docType === 'delivery_challan'
        ? 'Sobise'
        : docType === 'job_challan'
          ? 'Elite Stitching'
          : 'Elite Digital Prints';
    const companyEntity = doc.companyEntity || doc.companyName || defaultCompany;
    const docNumber =
      doc.invoiceNo ||
      doc.purchaseNo ||
      doc.billNo ||
      (doc.challanNo ? String(doc.challanNo) : '') ||
      String(doc._id);

    return res.json({
      success: true,
      docType,
      companyEntity,
      docNumber,
      doc,
    });
  } catch (err) {
    logger.error('resolveSignedDocument error: %o', err);
    return res.status(500).json({ success: false, error: 'Internal Server Error: ' + err.message });
  }
};

module.exports = {
  uploadSignedCopy,
  getSignedDocuments,
  updateApprovalStatus,
  bulkUpdateApprovalStatus,
  resolveSignedDocument,
};
