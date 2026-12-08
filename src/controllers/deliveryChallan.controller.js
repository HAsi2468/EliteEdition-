const mongoose = require('mongoose');
const db = require('../db/models');
const DeliveryChallan = db.DeliveryChallan;
const BillingInvoice = db.BillingInvoice;
const BillingCustomer = db.BillingCustomer;
const logger = require('../config/logger');
const PDFDocument = require('pdfkit');

// Helper to determine prefix based on companyEntity
const getCompanyPrefix = (entity = 'Sobise') => {
  const norm = String(entity || '').trim().toLowerCase();
  if (norm.includes('exedp') || norm === 'ex-edp' || norm === 'ex_edp') return 'EXEDP-';
  if (norm.includes('ethno') || norm === 'ew') return 'EWC-';
  if (norm.includes('yamunaji') || norm === 'yj') return 'YJ-';
  if (norm.includes('sobise')) return 'SO-';
  if (norm.includes('fabtex')) return 'EF-';
  if (norm.includes('edition')) return 'EE-';
  return 'DC-';
};

// ── GET /delivery-challans/next-no ────────────────────────────────────────────
const getNextChallanNo = async (req, res) => {
  try {
    const companyEntity = req.query.companyEntity || 'Sobise';
    const prefix = getCompanyPrefix(companyEntity);
    const isEthno = prefix === 'EWC-';

    // Find the latest challan with this prefix or companyEntity
    const last = await DeliveryChallan.findOne({
      $or: [
        { companyEntity },
        { challanNo: { $regex: `^${prefix}`, $options: 'i' } }
      ]
    })
      .sort({ challanSeq: -1, createdAt: -1 })
      .lean();

    let nextSeq = isEthno ? 1 : 1000;
    if (last && last.challanSeq) {
      nextSeq = Math.max(last.challanSeq + 1, isEthno ? 1 : 1000);
    } else if (last && last.challanNo) {
      const match = String(last.challanNo).match(/\d+/);
      if (match) {
        nextSeq = Math.max(parseInt(match[0], 10) + 1, isEthno ? 1 : 1000);
      }
    }

    const nextNo = isEthno ? `${prefix}${String(nextSeq).padStart(2, '0')}` : `${prefix}${nextSeq}`;
    res.json({ success: true, nextNo, nextSeq, prefix });
  } catch (error) {
    logger.error('deliveryChallan.getNextChallanNo error: %o', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── GET /delivery-challans ────────────────────────────────────────────────────
const getChallans = async (req, res) => {
  try {
    const { companyEntity, status, search, startDate, endDate } = req.query;
    const query = {};

    if (companyEntity) {
      const norm = String(companyEntity).trim().toLowerCase();
      if (norm === 'exedp' || norm === 'ex-edp' || norm === 'ex_edp') {
        query.companyEntity = { $in: ['EXEDP', 'EX-EDP', 'exedp'] };
      } else if (norm === 'edp' || norm.includes('digitalprint') || norm === 'elite digital print') {
        query.companyEntity = { $in: ['Elite Digital Print', 'Elite Digital Prints', 'EDP', 'edp'] };
      } else {
        query.companyEntity = companyEntity;
      }
    }

    if (status && status !== 'ALL') {
      if (status === 'PENDING_INVOICE') {
        query.invoiced = false;
        query.status = { $ne: 'CANCELLED' };
      } else {
        query.status = status;
      }
    }

    if (startDate || endDate) {
      query.challanDate = {};
      if (startDate) query.challanDate.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        query.challanDate.$lte = end;
      }
    }

    if (search && search.trim()) {
      const term = search.trim();
      const sRegex = new RegExp(term, 'i');
      query.$or = [
        { challanNo: sRegex },
        { 'customer.name': sRegex },
        { 'customer.businessName': sRegex },
        { 'customer.phone': sRegex },
        { 'dispatchDetails.vehicleNo': sRegex },
        { 'dispatchDetails.transporter': sRegex },
        { 'items.itemName': sRegex }
      ];
    }

    const challans = await DeliveryChallan.find(query)
      .sort({ challanDate: -1, challanSeq: -1 })
      .lean();

    // Compute stats scoped to same company query
    const statsQuery = query.companyEntity ? { companyEntity: query.companyEntity } : {};
    const allForCompany = await DeliveryChallan.find(statsQuery).lean();
    let totalChallans = allForCompany.length;
    let totalDelivered = 0;
    let pendingInvoice = 0;
    let invoicedCount = 0;
    let totalDispatchedQty = 0;

    for (const ch of allForCompany) {
      if (ch.status === 'DELIVERED') totalDelivered++;
      if (ch.invoiced || ch.status === 'INVOICED') invoicedCount++;
      if (!ch.invoiced && ch.status !== 'CANCELLED') pendingInvoice++;
      totalDispatchedQty += (ch.totalQty || 0);
    }

    res.json({
      success: true,
      data: challans,
      stats: {
        totalChallans,
        totalDelivered,
        pendingInvoice,
        invoicedCount,
        totalDispatchedQty: parseFloat(totalDispatchedQty.toFixed(2))
      }
    });
  } catch (error) {
    logger.error('deliveryChallan.getChallans error: %o', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── GET /delivery-challans/:id ────────────────────────────────────────────────
const getChallanById = async (req, res) => {
  try {
    const challan = await DeliveryChallan.findById(req.params.id).lean();
    if (!challan) {
      return res.status(404).json({ success: false, error: 'Delivery Challan not found' });
    }
    res.json({ success: true, data: challan });
  } catch (error) {
    logger.error('deliveryChallan.getChallanById error: %o', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── Helper to calculate item & document totals ───────────────────────────────
const calculateChallanTotals = (data) => {
  let subtotal = 0;
  let taxTotal = 0;
  let totalQty = 0;

  const items = (data.items || []).map((it) => {
    const qty = parseFloat(it.qty) || 0;
    const unitPrice = parseFloat(it.unitPrice) || 0;
    const taxRate = parseFloat(it.taxRate) || 0;
    const lineSubtotal = parseFloat((qty * unitPrice).toFixed(2));
    const taxAmount = parseFloat(((lineSubtotal * taxRate) / 100).toFixed(2));
    const totalAmount = parseFloat((lineSubtotal + taxAmount).toFixed(2));

    subtotal += lineSubtotal;
    taxTotal += taxAmount;
    totalQty += qty;

    return {
      ...it,
      qty,
      unitPrice,
      taxRate,
      taxAmount,
      totalAmount
    };
  });

  const grandTotal = parseFloat((subtotal + taxTotal).toFixed(2));

  return {
    items,
    totalQty: parseFloat(totalQty.toFixed(2)),
    subtotal: parseFloat(subtotal.toFixed(2)),
    taxTotal: parseFloat(taxTotal.toFixed(2)),
    grandTotal
  };
};

// ── POST /delivery-challans ───────────────────────────────────────────────────
const createChallan = async (req, res) => {
  try {
    const body = { ...req.body };
    const { checkBooksLock } = require('../utils/booksLockGuard');
    const lockRes = await checkBooksLock(body.challanDate || body.date || new Date(), req.user);
    if (lockRes.locked) return res.status(403).json({ success: false, code: 'BOOKS_LOCKED', error: lockRes.message });
    const companyEntity = body.companyEntity || 'Sobise';
    const prefix = getCompanyPrefix(companyEntity);
    const isEthno = prefix === 'EWC-';

    // Auto-generate sequential challan number if not explicitly set
    if (!body.challanNo || !body.challanSeq) {
      const last = await DeliveryChallan.findOne({
        $or: [
          { companyEntity },
          { challanNo: { $regex: `^${prefix}`, $options: 'i' } }
        ]
      })
        .sort({ challanSeq: -1, createdAt: -1 })
        .lean();

      let nextSeq = isEthno ? 1 : 1000;
      if (last && last.challanSeq) {
        nextSeq = Math.max(last.challanSeq + 1, isEthno ? 1 : 1000);
      } else if (last && last.challanNo) {
        const match = String(last.challanNo).match(/\d+/);
        if (match) nextSeq = Math.max(parseInt(match[0], 10) + 1, isEthno ? 1 : 1000);
      }

      body.challanSeq = nextSeq;
      body.challanNo = isEthno ? `${prefix}${String(nextSeq).padStart(2, '0')}` : `${prefix}${nextSeq}`;
    } else {
      const match = String(body.challanNo).match(/\d+/);
      body.challanSeq = match ? parseInt(match[0], 10) : (isEthno ? 1 : 1000);
    }

    body.challanPrefix = prefix;

    // Calculate totals
    const computed = calculateChallanTotals(body);
    Object.assign(body, computed);

    if (!body.status) {
      body.status = 'PENDING';
    }

    // Overrun guard: check if challan meters exceed job target by >20%
    const targetJobNo = body.jobNo || (body.items && body.items[0] && body.items[0].jobNo);
    const targetJobId = body.jobCardId || (body.items && body.items[0] && body.items[0].jobCardId);
    if ((targetJobId || targetJobNo) && !body.allowOverrun && !body.overrideTarget) {
      let jc = null;
      if (targetJobId && mongoose.Types.ObjectId.isValid(targetJobId)) {
        jc = await db.JobCard.findById(targetJobId).lean();
      }
      if (!jc && targetJobNo) {
        jc = await db.JobCard.findOne({ jobNo: String(targetJobNo).trim() }).lean();
      }
      if (jc) {
        const jcTarget = parseFloat(String(jc.totalMtr || jc.consumption || 0).replace(/[^\d.]/g, '')) || 0;
        const challanMtr = parseFloat(body.totalMtr || body.totalQty || (computed && computed.totalQty) || 0);
        if (jcTarget > 0 && challanMtr > (jcTarget * 1.25)) {
          return res.status(400).json({
            success: false,
            error: `Delivery Challan Overrun: Challan quantity (${challanMtr}m) exceeds Job Card #${jc.jobNo} target (${jcTarget}m) by ${(((challanMtr - jcTarget) / jcTarget) * 100).toFixed(1)}%. Explicit supervisor approval required.`
          });
        }
      }
    }

    // Anti-duplicate burst submission guard (within 3 seconds)
    const recentDuplicate = await DeliveryChallan.findOne({
      partyName: body.partyName,
      companyEntity,
      totalQty: computed.totalQty,
      createdAt: { $gte: new Date(Date.now() - 3000) }
    });
    if (recentDuplicate) {
      return res.status(200).json({ success: true, data: recentDuplicate, deduplicated: true });
    }

    const doc = new DeliveryChallan(body);
    await doc.save();

    // Update linked JobCard stage: must NOT jump to "Done" or "Dispatched" without QA and Invoicing
    if (targetJobId || targetJobNo) {
      try {
        let jcDoc = targetJobId && mongoose.Types.ObjectId.isValid(targetJobId)
          ? await db.JobCard.findById(targetJobId)
          : await db.JobCard.findOne({ jobNo: String(targetJobNo).trim() });
        if (jcDoc) {
          jcDoc.deliveryStatus = 'Delivery Done';
          const isQaPassed = jcDoc.qaStatus === 'Passed' || jcDoc.qcStatus === 'Passed';
          if (!isQaPassed) {
            jcDoc.status = 'Pending QA';
            jcDoc.productionStage = 'QA Inspection';
          } else if (jcDoc.billingStatus !== 'Invoiced') {
            jcDoc.status = 'Ready For Billing';
            jcDoc.productionStage = 'Billing & Invoice';
          }
          await jcDoc.save();
        }
      } catch (jcErr) {
        logger.warn('Failed to update JobCard stage after delivery challan: %s', jcErr.message);
      }
    }

    // Auto-sync to Sister Company's Raw Material Inward if buyer is a sister company
    try {
      const { syncDeliveryChallanToSisterRawMaterial } = require('../utils/sisterCompanySync');
      await syncDeliveryChallanToSisterRawMaterial(doc);
    } catch (syncErr) {
      logger.warn('[deliveryChallan.createChallan] Sister company sync warning: %s', syncErr.message);
    }

    res.status(201).json({ success: true, data: doc });
  } catch (error) {
    logger.error('deliveryChallan.createChallan error: %o', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── PUT /delivery-challans/:id ────────────────────────────────────────────────
const updateChallan = async (req, res) => {
  try {
    const existing = await DeliveryChallan.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Delivery Challan not found' });
    }

    const body = { ...req.body };
    delete body._id;
    const { checkBooksLock } = require('../utils/booksLockGuard');
    const lockRes = await checkBooksLock(body.challanDate || existing.challanDate, req.user);
    if (lockRes.locked) return res.status(403).json({ success: false, code: 'BOOKS_LOCKED', error: lockRes.message });
    if (body.items !== undefined) {
      const computed = calculateChallanTotals(body);
      Object.assign(body, computed);
    }

    const editorName = req.user?.name || req.body.updatedBy || req.headers['x-user-name'] || 'Staff User';
    const editorId = req.user?._id || req.body.updatedById || req.headers['x-user-id'] || '';

    // Track field-by-field diffs for Audit Trail
    const changesArr = [];
    const fieldsToTrack = [
      ['partyName', 'Party Name'],
      ['companyEntity', 'Company Entity'],
      ['status', 'Status'],
      ['totalQty', 'Total Qty'],
      ['grandTotal', 'Grand Total'],
      ['notes', 'Notes']
    ];
    fieldsToTrack.forEach(([field, label]) => {
      if (body[field] !== undefined && String(body[field]).trim() !== String(existing[field] || '').trim()) {
        changesArr.push(`${label}: '${existing[field] || 'None'}' ➔ '${body[field]}'`);
      }
    });

    const auditEntry = {
      performedBy: editorName,
      performedByName: editorName,
      performedById: String(editorId),
      action: 'UPDATE',
      timestamp: new Date(),
      details: changesArr.length > 0 ? `Changed: ${changesArr.join('; ')}` : 'Delivery Challan updated',
      changesSummary: changesArr.join('; ')
    };

    body.auditTrail = Array.isArray(existing.auditTrail) ? [...existing.auditTrail, auditEntry] : [auditEntry];

    const updated = await DeliveryChallan.findByIdAndUpdate(req.params.id, body, {
      new: true,
      runValidators: true
    });

    // Auto-sync updated challan to Sister Company's Raw Material Inward
    try {
      const { syncDeliveryChallanToSisterRawMaterial } = require('../utils/sisterCompanySync');
      await syncDeliveryChallanToSisterRawMaterial(updated);
    } catch (syncErr) {
      logger.warn('[deliveryChallan.updateChallan] Sister company sync warning: %s', syncErr.message);
    }

    res.json({ success: true, data: updated });
  } catch (error) {
    logger.error('deliveryChallan.updateChallan error: %o', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── DELETE /delivery-challans/:id ─────────────────────────────────────────────
const deleteChallan = async (req, res) => {
  try {
    const doc = await DeliveryChallan.findById(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Delivery Challan not found' });
    }

    if (doc.invoiced) {
      return res.status(400).json({
        success: false,
        error: `Cannot delete Challan ${doc.challanNo} because it has already been converted to Tax Invoice ${doc.invoiceNo}.`
      });
    }

    await DeliveryChallan.findByIdAndDelete(req.params.id);

    // Clean up sister company inward records for this deleted challan
    try {
      const RawMaterialTransaction = require('../db/models/rawMaterialTransaction.model');
      await RawMaterialTransaction.deleteMany({ sourceDocId: doc._id, sourceDocType: 'DELIVERY_CHALLAN' });
    } catch (delSyncErr) {
      logger.warn('[deliveryChallan.deleteChallan] Clean up sister raw materials warning: %s', delSyncErr.message);
    }

    res.json({ success: true, message: `Challan ${doc.challanNo} deleted successfully.` });
  } catch (error) {
    logger.error('deliveryChallan.deleteChallan error: %o', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── POST /delivery-challans/:id/convert-to-invoice ────────────────────────────
// 1-Click Convert Delivery Challan directly to Billing Tax Invoice
const convertToInvoice = async (req, res) => {
  try {
    const challan = await DeliveryChallan.findById(req.params.id);
    if (!challan) {
      return res.status(404).json({ success: false, error: 'Delivery Challan not found' });
    }

    if (challan.invoiced && challan.invoiceId) {
      const existingInv = await BillingInvoice.findById(challan.invoiceId);
      if (existingInv) {
        return res.json({
          success: true,
          message: `Already converted to Invoice ${existingInv.invoiceNo}`,
          data: existingInv,
          alreadyInvoiced: true
        });
      }
    }

    const { checkBooksLock } = require('../utils/booksLockGuard');
    const lockRes = await checkBooksLock(challan.challanDate || new Date(), req.user);
    if (lockRes.locked) return res.status(403).json({ success: false, code: 'BOOKS_LOCKED', error: lockRes.message });

    const companyEntity = challan.companyEntity || 'Sobise';

    // Generate Next Sequential Invoice No for the company
    let invPrefix = 'SO/26-27/';
    if (companyEntity === 'Elite Edition') invPrefix = 'EE/26-27/';
    else if (companyEntity === 'Elite Fabtex') invPrefix = 'EF/26-27/';
    else if (companyEntity === 'Elite Digital Print' || companyEntity === 'Elite Digital Prints') invPrefix = 'EDP/26-27/';
    else if (companyEntity === 'Ethno wear') invPrefix = 'EW/26-27/';
    else if (companyEntity === 'Yamunaji') invPrefix = 'YJ/26-27/';
    else if (companyEntity === 'Elite Stitching') invPrefix = 'ES/26-27/';
    else if (companyEntity === 'Elite Online') invPrefix = 'EO/26-27/';
    else if (companyEntity === 'EXEDP') invPrefix = 'EXEDP/26-27/';

    const lastInv = await BillingInvoice.findOne({
      companyEntity,
      invoiceNo: { $regex: `^${invPrefix.replace('/', '\\/')}`, $options: 'i' }
    })
      .sort({ invoiceSeq: -1, createdAt: -1 })
      .lean();

    let nextInvSeq = lastInv && lastInv.invoiceSeq ? lastInv.invoiceSeq + 1 : 1;
    const nextInvNo = `${invPrefix}${nextInvSeq}`;

    // Map items from Challan to Invoice line items
    const invoiceItems = (challan.items || []).map((it) => ({
      itemName: it.itemName,
      description: it.description || '',
      hsnCode: it.hsnCode || '6204',
      qty: it.qty || 1,
      unit: it.unit || 'Pcs',
      unitPrice: it.unitPrice || 0,
      taxRate: it.taxRate || 5,
      taxAmount: it.taxAmount || 0,
      totalAmount: it.totalAmount || 0,
      ourChallanNo: challan.challanNo,
      partyChallan: challan.challanNo,
      challanId: String(challan._id),
      jobNo: it.jobNo || challan.jobNo || '',
      designNo: it.designNo || challan.designNo || '',
      fabric: it.fabric || it.fabricName || challan.fabric || '',
      lotNo: it.lotNo || challan.lotNo || '',
      imageUrl: it.imageUrl || it.image || it.designImage || challan.designImage || challan.imageUrl || ''
    }));

    // Tax computation (CGST+SGST vs IGST based on State)
    const isInterstate = (challan.customer?.stateCode && String(challan.customer.stateCode) !== '24') ||
      (challan.customer?.state && challan.customer.state.toLowerCase() !== 'gujarat');

    let subtotal = challan.subtotal || 0;
    let totalTax = challan.taxTotal || 0;
    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;

    if (isInterstate) {
      igstAmount = totalTax;
    } else {
      cgstAmount = parseFloat((totalTax / 2).toFixed(2));
      sgstAmount = parseFloat((totalTax - cgstAmount).toFixed(2));
    }

    const grandTotal = parseFloat((subtotal + totalTax).toFixed(2));

    const invoicePayload = {
      companyEntity,
      invoiceNo: nextInvNo,
      invoicePrefix: invPrefix,
      invoiceSeq: nextInvSeq,
      ourChallanNo: challan.challanNo,
      linkedChallanNos: [challan.challanNo],
      linkedChallanIds: [String(challan._id)],
      invoiceDate: new Date(),
      customer: challan.customer,
      items: invoiceItems,
      subtotal,
      taxType: isInterstate ? 'IGST' : 'CGST_SGST',
      cgstAmount,
      sgstAmount,
      igstAmount,
      totalTax,
      roundOff: 0,
      grandTotal,
      paidAmount: 0,
      balanceDue: grandTotal,
      paymentStatus: 'UNPAID',
      invoiceStatus: 'FINAL',
      terms: challan.terms || '1. Goods once sold will not be taken back.'
    };

    const newInvoice = new BillingInvoice(invoicePayload);
    await newInvoice.save();

    // Mark Challan as INVOICED
    challan.invoiced = true;
    challan.status = 'INVOICED';
    challan.invoiceId = newInvoice._id;
    challan.invoiceNo = newInvoice.invoiceNo;
    challan.invoicedAt = new Date();
    await challan.save();

    res.status(201).json({
      success: true,
      message: `Successfully converted Challan ${challan.challanNo} to Invoice ${newInvoice.invoiceNo}`,
      data: newInvoice,
      challan
    });
  } catch (error) {
    logger.error('deliveryChallan.convertToInvoice error: %o', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── GET /delivery-challans/:id/pdf ────────────────────────────────────────────
// Generate printable vector PDF for Delivery Challan
// Page 1: Original in Company Brand Color; Page 2: Duplicate in 50% Lighter Company Brand Color
const downloadChallanPdf = async (req, res) => {
  try {
    const challan = await DeliveryChallan.findById(req.params.id).lean();
    if (!challan) {
      return res.status(404).send('Delivery Challan not found');
    }

    const {
      getCompanyBrandColor,
      tintColor,
      getDuplicateLighterColor,
      isMeaningfulValue
    } = require('../utils/departmentThemeHelper');
    const resolvedCompany = challan.companyEntity || 'Sobise';
    const companyBrandColor = getCompanyBrandColor(resolvedCompany);
    const duplicateBrandColor = getDuplicateLighterColor(companyBrandColor);

    const doc = new PDFDocument({ margin: 36, size: 'A4', autoFirstPage: true });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="Challan_${challan.challanNo}.pdf"`);

    doc.pipe(res);

    const renderChallanPage = (isColor) => {
      // Original uses 100% department brand color; Duplicate uses exact same department color at 50% lighter
      const primaryColor = isColor ? companyBrandColor : duplicateBrandColor;
      const lightTint = isColor ? tintColor(companyBrandColor, 0.08) : tintColor(duplicateBrandColor, 0.06);
      const borderTint = tintColor(primaryColor, 0.30);
      const textColor = isColor ? '#0f172a' : '#334155';
      const mutedColor = isColor ? '#64748b' : '#64748b';
      const copyBadge = isColor ? 'ORIGINAL FOR CONSIGNEE' : 'DUPLICATE FOR TRANSPORTER';

      // Header Title
      doc.fillColor(primaryColor).fontSize(20).font('Helvetica-Bold').text(resolvedCompany.toUpperCase(), 36, 36);

      // Copy label & Document Badge
      doc.fillColor(primaryColor).fontSize(7.5).font('Helvetica-Bold').text(copyBadge, 360, 24, { width: 200, align: 'right' });
      doc.roundedRect(420, 36, 140, 26, 4).fillAndStroke(lightTint, primaryColor);
      doc.fillColor(primaryColor).fontSize(11).font('Helvetica-Bold').text('DELIVERY CHALLAN', 432, 44);

      doc.moveDown(2);

      // Challan Meta Box
      const metaY = 82;
      doc.rect(36, metaY, 523, 78).stroke(borderTint);

      // Left Column: Customer details (only populated fields)
      doc.fillColor(primaryColor).fontSize(9).font('Helvetica-Bold').text('CONSIGNEE / DELIVER TO:', 46, metaY + 8);
      let leftMetaY = metaY + 22;
      const custName = challan.customer?.name || challan.customer?.businessName || challan.partyName || '';
      if (isMeaningfulValue(custName)) {
        doc.fillColor(textColor).fontSize(10).font('Helvetica-Bold').text(String(custName).trim(), 46, leftMetaY);
        leftMetaY += 12;
      }
      if (isMeaningfulValue(challan.customer?.businessName) && challan.customer.businessName !== custName) {
        doc.fillColor(mutedColor).fontSize(8.5).font('Helvetica').text(challan.customer.businessName, 46, leftMetaY);
        leftMetaY += 12;
      }
      const custAddr = challan.customer?.shippingAddress || challan.customer?.billingAddress || '';
      if (isMeaningfulValue(custAddr)) {
        doc.fillColor(mutedColor).fontSize(8).font('Helvetica').text(String(custAddr).slice(0, 65), 46, leftMetaY);
        leftMetaY += 11;
      }
      if (isMeaningfulValue(challan.customer?.gstin)) {
        doc.fillColor(textColor).fontSize(8).font('Helvetica-Bold').text(`GSTIN: ${challan.customer.gstin}`, 46, leftMetaY);
      }

      // Right Column: Challan & Dispatch Details (only populated fields)
      const rightX = 330;
      const rightRows = [];
      if (isMeaningfulValue(challan.challanNo)) rightRows.push({ label: 'Challan No:', value: String(challan.challanNo), bold: true });
      if (isMeaningfulValue(challan.challanDate)) {
        rightRows.push({ label: 'Date:', value: new Date(challan.challanDate).toLocaleDateString('en-IN') });
      }
      if (isMeaningfulValue(challan.dispatchDetails?.vehicleNo)) {
        rightRows.push({ label: 'Vehicle No:', value: String(challan.dispatchDetails.vehicleNo), bold: true });
      }
      if (isMeaningfulValue(challan.dispatchDetails?.transporter)) {
        rightRows.push({ label: 'Transporter:', value: String(challan.dispatchDetails.transporter) });
      }
      const extraDispatch = [
        isMeaningfulValue(challan.dispatchDetails?.lrNo) ? `LR: ${challan.dispatchDetails.lrNo}` : '',
        isMeaningfulValue(challan.dispatchDetails?.eWayBillNo) ? `E-Way: ${challan.dispatchDetails.eWayBillNo}` : ''
      ].filter(Boolean).join(' | ');
      if (extraDispatch) rightRows.push({ label: 'Ref:', value: extraDispatch });

      let rightMetaY = metaY + 8;
      rightRows.forEach(r => {
        doc.fillColor(mutedColor).fontSize(8).font('Helvetica').text(r.label, rightX, rightMetaY);
        doc.fillColor(textColor).fontSize(r.bold ? 9 : 8.5).font(r.bold ? 'Helvetica-Bold' : 'Helvetica').text(r.value, rightX + 65, rightMetaY);
        rightMetaY += 13;
      });

      // Line Items Table Header
      const tableY = metaY + 90;
      doc.rect(36, tableY, 523, 22).fill(lightTint).stroke(borderTint);
      doc.fillColor(primaryColor).fontSize(8.5).font('Helvetica-Bold');
      doc.text('#', 44, tableY + 6);
      doc.text('Item Description', 70, tableY + 6);
      doc.text('HSN Code', 260, tableY + 6);
      doc.text('Qty', 330, tableY + 6, { width: 40, align: 'right' });
      doc.text('Unit', 380, tableY + 6);
      doc.text('Rate (₹)', 420, tableY + 6, { width: 55, align: 'right' });
      doc.text('Total (₹)', 485, tableY + 6, { width: 65, align: 'right' });

      let rowY = tableY + 22;
      (challan.items || []).forEach((it, idx) => {
        doc.rect(36, rowY, 523, 20).stroke(tintColor(primaryColor, 0.85));
        doc.fillColor(textColor).fontSize(8.5).font('Helvetica');
        doc.text(String(idx + 1), 44, rowY + 5);
        if (isMeaningfulValue(it.itemName)) {
          doc.text(String(it.itemName), 70, rowY + 5, { width: 180, ellipsis: true });
        }
        if (isMeaningfulValue(it.hsnCode)) {
          doc.text(String(it.hsnCode), 260, rowY + 5);
        }
        doc.text(Number(it.qty || 0).toLocaleString('en-IN'), 330, rowY + 5, { width: 40, align: 'right' });
        if (isMeaningfulValue(it.unit)) {
          doc.text(String(it.unit), 380, rowY + 5);
        }
        doc.text(Number(it.unitPrice || 0).toFixed(2), 420, rowY + 5, { width: 55, align: 'right' });
        doc.text(Number(it.totalAmount || 0).toFixed(2), 485, rowY + 5, { width: 65, align: 'right' });
        rowY += 20;
      });

      // Summary Box
      const sumY = Math.max(rowY + 10, 480);
      if (isMeaningfulValue(challan.terms || challan.notes)) {
        doc.rect(36, sumY, 320, 75).stroke(borderTint);
        doc.fillColor(primaryColor).fontSize(8).font('Helvetica-Bold').text('TERMS / REMARKS:', 44, sumY + 8);
        doc.fillColor(mutedColor).fontSize(7.5).font('Helvetica').text(String(challan.terms || challan.notes), 44, sumY + 22, { width: 300 });
      }

      // Totals Box (only show Taxes row if taxTotal > 0)
      const hasTax = Number(challan.taxTotal || 0) > 0;
      doc.rect(370, sumY, 189, 75).fill(lightTint).stroke(borderTint);
      doc.fillColor(textColor).fontSize(8.5).font('Helvetica');
      doc.text('Total Quantity:', 380, sumY + 12);
      doc.font('Helvetica-Bold').text(`${challan.totalQty || 0}`, 480, sumY + 12, { align: 'right', width: 70 });

      if (hasTax) {
        doc.font('Helvetica').text('Subtotal:', 380, sumY + 28);
        doc.font('Helvetica-Bold').text(`₹ ${(challan.subtotal || 0).toFixed(2)}`, 480, sumY + 28, { align: 'right', width: 70 });

        doc.font('Helvetica').text('Taxes (GST):', 380, sumY + 44);
        doc.font('Helvetica-Bold').text(`₹ ${(challan.taxTotal || 0).toFixed(2)}`, 480, sumY + 44, { align: 'right', width: 70 });
      }

      doc.rect(370, sumY + 58, 189, 17).fill(primaryColor);
      doc.fillColor('#ffffff').fontSize(9).font('Helvetica-Bold').text('Grand Total:', 380, sumY + 62);
      doc.text(`₹ ${(challan.grandTotal || challan.subtotal || 0).toFixed(2)}`, 480, sumY + 62, { align: 'right', width: 70 });

      // Signatures
      const sigY = sumY + 110;
      doc.fillColor(mutedColor).fontSize(8).font('Helvetica');
      doc.text("Receiver's Signature & Stamp", 50, sigY);
      doc.fillColor(primaryColor).font('Helvetica-Bold').text(`For ${resolvedCompany.toUpperCase()}`, 430, sigY);
      doc.fillColor(mutedColor).font('Helvetica').text('Authorized Signatory', 430, sigY + 30);
    };

    // Page 1: Original in 100% Company Brand Color
    renderChallanPage(true);

    // Page 2: Duplicate in 50% Lighter Company Brand Color
    doc.addPage({ margin: 36, size: 'A4' });
    renderChallanPage(false);

    doc.end();
  } catch (error) {
    logger.error('deliveryChallan.downloadChallanPdf error: %o', error);
    res.status(500).send('Error generating PDF');
  }
};

const getChallanAuditTrail = async (req, res) => {
  try {
    const challan = await DeliveryChallan.findById(req.params.id)
      .select('_id challanNo auditTrail createdAt createdBy updatedAt')
      .lean();
    if (!challan) {
      return res.status(404).json({ success: false, error: 'Delivery Challan not found' });
    }
    res.json({
      success: true,
      challanNo: challan.challanNo,
      createdAt: challan.createdAt,
      createdBy: challan.createdBy,
      updatedAt: challan.updatedAt,
      auditTrail: Array.isArray(challan.auditTrail) ? challan.auditTrail : []
    });
  } catch (error) {
    logger.error('deliveryChallan.getChallanAuditTrail error: %o', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

module.exports = {
  getNextChallanNo,
  getChallans,
  getChallanById,
  getChallanAuditTrail,
  createChallan,
  updateChallan,
  deleteChallan,
  convertToInvoice,
  downloadChallanPdf
};
