const RawMaterialTransaction = require('../db/models/rawMaterialTransaction.model');
const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');

const formatMaterialDetails = (t) => {
  if (!t.materialName) return '-';
  const nameLower = t.materialName.toLowerCase();
  const isPaper = ['a++', 'a+', 'a'].includes(nameLower) ||
                  nameLower.includes('sublimation') ||
                  nameLower.includes('paper') ||
                  nameLower.includes('butter');
  if (isPaper) {
    const details = [];
    if (t.panna) details.push(`Panna: ${t.panna}`);
    if (t.paperQuality && t.paperQuality !== t.materialName) details.push(`Qual: ${t.paperQuality}`);
    if (t.metersPerRoll) details.push(`${t.metersPerRoll}m`);
    const prefix = ['a++', 'a+', 'a'].includes(nameLower) ? `Sublimation Paper (${t.materialName})` : t.materialName;
    return details.length > 0 ? `${prefix} (${details.join(', ')})` : prefix;
  } else if (nameLower.includes('ink')) {
    const details = [];
    if (t.color) details.push(t.color);
    if (t.canSize) details.push(`${t.canSize} Ltr`);
    return details.length > 0 ? `${t.materialName} - ${details.join(' ')}` : t.materialName;
  }
  return t.materialName;
};

// Create a new INWARD transaction
const createInward = async (req, res) => {
  try {
    const rawComp = (req.body && !Array.isArray(req.body) ? req.body.companyEntity : null) || req.query.companyEntity || '';
    const compEntity = resolveRawCompany({ query: { companyEntity: rawComp || req.query.companyEntity }, headers: req.headers });
    if (Array.isArray(req.body)) {
      const docs = req.body.map((item) => {
        const {
          challanNo, vendorName, materialName, qty, quantity, unit, date, notes,
          panna, paperQuality, color, canSize, metersPerRoll, companyEntity,
          category, shade, hsnCode, location, reorderLevel, unitPrice, totalAmount
        } = item;
        const effectiveQty = qty != null ? Number(qty) : Number(quantity);
        if (!materialName || String(materialName).trim().length === 0) {
          throw new Error('Material Name is required.');
        }
        if (String(materialName).trim().length > 120) {
          throw new Error('Material Name cannot exceed 120 characters.');
        }
        if (isNaN(effectiveQty) || effectiveQty <= 0 || effectiveQty > 1000000) {
          throw new Error('Quantity must be greater than 0 and not exceed 1,000,000.');
        }
        const resolvedItemComp = companyEntity
          ? resolveRawCompany({ query: { companyEntity }, headers: req.headers })
          : compEntity;
        return {
          type: 'INWARD',
          companyEntity: resolvedItemComp,
          challanNo,
          vendorName,
          materialName: String(materialName).trim(),
          qty: effectiveQty,
          unit: unit || 'Meters',
          date: date ? new Date(date) : new Date(),
          notes,
          panna,
          paperQuality,
          color,
          canSize,
          metersPerRoll,
          category: category || 'Fabric',
          shade,
          hsnCode,
          location,
          reorderLevel: Number(reorderLevel) || 0,
          unitPrice: Number(unitPrice) || 0,
          totalAmount: Number(totalAmount) || 0
        };
      });
      const transactions = await RawMaterialTransaction.insertMany(docs);
      return res.status(201).json({ success: true, data: transactions });
    }

    const {
      challanNo, vendorName, materialName, qty, quantity, unit, date, notes,
      panna, paperQuality, color, canSize, metersPerRoll, companyEntity,
      category, shade, hsnCode, location, reorderLevel, unitPrice, totalAmount
    } = req.body;
    const effectiveQty = qty != null ? Number(qty) : Number(quantity);

    if (!materialName || String(materialName).trim().length === 0) {
      return res.status(400).json({ success: false, error: 'Material Name is required.' });
    }
    if (String(materialName).trim().length > 120) {
      return res.status(400).json({ success: false, error: 'Material Name cannot exceed 120 characters.' });
    }
    if (isNaN(effectiveQty) || effectiveQty <= 0 || effectiveQty > 1000000) {
      return res.status(400).json({ success: false, error: 'Quantity must be greater than 0 and not exceed 1,000,000.' });
    }

    const transaction = new RawMaterialTransaction({
      type: 'INWARD',
      companyEntity: companyEntity || compEntity,
      challanNo,
      vendorName,
      materialName: String(materialName).trim(),
      qty: effectiveQty,
      unit: unit || 'Meters',
      date: date ? new Date(date) : new Date(),
      notes,
      panna,
      paperQuality,
      color,
      canSize,
      metersPerRoll,
      category: category || 'Fabric',
      shade,
      hsnCode,
      location,
      reorderLevel: Number(reorderLevel) || 0,
      unitPrice: Number(unitPrice) || 0,
      totalAmount: Number(totalAmount) || 0
    });

    await transaction.save();
    res.status(201).json({ success: true, data: transaction });
  } catch (error) {
    console.error('Error creating inward raw material transaction:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── Helper to validate stock sufficiency for outward raw materials ──
const checkRawMaterialStockSufficiency = async (companyEntity, items) => {
  const normComp = (companyEntity || 'Elite Digital Print').trim();
  const baseFilter = buildRawCompFilter(normComp);
  baseFilter.$and = baseFilter.$and || [];
  baseFilter.$and.push({
    $or: [
      { isSisterTransfer: { $ne: true } },
      { verificationStatus: 'VERIFIED' }
    ]
  });
  baseFilter.verificationStatus = { $ne: 'REJECTED' };

  // Fetch all transactions for this company to get true cumulative available stock
  const allTxs = await RawMaterialTransaction.find(baseFilter).lean();

  // Aggregate current available stock by normalized key
  const availableMap = {};
  for (const t of allTxs) {
    const matName = (t.materialName || '').trim();
    const isInk = matName.toLowerCase().includes('ink');
    const isPaper = ['a++', 'a+', 'a'].includes(matName.toLowerCase()) ||
                    matName.toLowerCase().includes('paper') ||
                    matName.toLowerCase().includes('sublimation') ||
                    matName.toLowerCase().includes('butter');

    let normPanna = '';
    if (isPaper || t.panna) {
      normPanna = normalizePannaStr(t.panna) || '58" Panna';
    }

    let groupMat = matName.toLowerCase();
    let groupColor = (t.color || '').trim().toLowerCase();

    if (isInk) {
      const isGrando = matName.toLowerCase().includes('grando');
      const isPrintdot = matName.toLowerCase().includes('printdot');
      const brand = isGrando ? 'grando' : (isPrintdot ? 'printdot' : matName.toLowerCase());
      const cCombined = `${groupColor} ${matName}`.toLowerCase();
      let colorKey = 'cyan';
      if (cCombined.includes('magenta') || groupColor === 'm') colorKey = 'magenta';
      else if (cCombined.includes('yellow') || groupColor === 'y') colorKey = 'yellow';
      else if (cCombined.includes('black') || groupColor === 'k') colorKey = 'black';
      else if (cCombined.includes('clean') || groupColor === 'c.s.' || groupColor === 'cs') colorKey = 'clean';
      groupMat = `${brand}_${colorKey}`;
      groupColor = colorKey;
    } else if (isPaper) {
      const isButter = matName.toLowerCase().includes('butter');
      if (isButter) groupMat = 'butter_paper';
      else {
        const combined = `${matName} ${t.paperQuality || ''}`.toLowerCase();
        let paperGrade = 'a++';
        if (combined.includes('a++')) paperGrade = 'a++';
        else if (combined.includes('a+')) paperGrade = 'a+';
        else if (/\ba\b/.test(combined) || combined.includes('(a)')) paperGrade = 'a';
        groupMat = `sublimation_${paperGrade}`;
      }
    }

    const key = isInk ? groupMat : (isPaper ? `${groupMat}___${normPanna}` : `${groupMat}___${(t.unit || 'meters').toLowerCase()}___${normPanna}`);
    if (!availableMap[key]) availableMap[key] = { in: 0, out: 0, balance: 0, name: matName, unit: t.unit || 'Units' };
    const qty = Number(t.qty) || 0;
    if (t.type === 'INWARD') {
      availableMap[key].in += qty;
    } else {
      availableMap[key].out += qty;
    }
  }

  // Calculate true physical on-hand balances (never negative)
  for (const k of Object.keys(availableMap)) {
    availableMap[k].balance = Math.max(0, availableMap[k].in - availableMap[k].out);
  }

  // Validate each requested item and deduct sequentially
  for (const item of items) {
    const matName = (item.materialName || '').trim();
    const isInk = matName.toLowerCase().includes('ink');
    const isPaper = ['a++', 'a+', 'a'].includes(matName.toLowerCase()) ||
                    matName.toLowerCase().includes('paper') ||
                    matName.toLowerCase().includes('sublimation') ||
                    matName.toLowerCase().includes('butter');

    let normPanna = '';
    if (isPaper || item.panna) {
      normPanna = normalizePannaStr(item.panna) || '58" Panna';
    }

    let groupMat = matName.toLowerCase();
    let groupColor = (item.color || '').trim().toLowerCase();

    if (isInk) {
      const isGrando = matName.toLowerCase().includes('grando');
      const isPrintdot = matName.toLowerCase().includes('printdot');
      const brand = isGrando ? 'grando' : (isPrintdot ? 'printdot' : matName.toLowerCase());
      const cCombined = `${groupColor} ${matName}`.toLowerCase();
      let colorKey = 'cyan';
      if (cCombined.includes('magenta') || groupColor === 'm') colorKey = 'magenta';
      else if (cCombined.includes('yellow') || groupColor === 'y') colorKey = 'yellow';
      else if (cCombined.includes('black') || groupColor === 'k') colorKey = 'black';
      else if (cCombined.includes('clean') || groupColor === 'c.s.' || groupColor === 'cs') colorKey = 'clean';
      groupMat = `${brand}_${colorKey}`;
      groupColor = colorKey;
    } else if (isPaper) {
      const isButter = matName.toLowerCase().includes('butter');
      if (isButter) groupMat = 'butter_paper';
      else {
        const combined = `${matName} ${item.paperQuality || ''}`.toLowerCase();
        let paperGrade = 'a++';
        if (combined.includes('a++')) paperGrade = 'a++';
        else if (combined.includes('a+')) paperGrade = 'a+';
        else if (/\ba\b/.test(combined) || combined.includes('(a)')) paperGrade = 'a';
        groupMat = `sublimation_${paperGrade}`;
      }
    }

    const key = isInk ? groupMat : (isPaper ? `${groupMat}___${normPanna}` : `${groupMat}___${(item.unit || 'meters').toLowerCase()}___${normPanna}`);
    const available = availableMap[key] ? availableMap[key].balance : 0;
    const requested = Number(item.qty) || 0;

    if (requested > available) {
      return {
        valid: false,
        error: `Insufficient stock for "${item.materialName}${item.color ? ' (' + item.color + ')' : ''}". Available: ${available} ${item.unit || 'Units'}, Requested: ${requested} ${item.unit || 'Units'}. Negative stock is not permitted.`
      };
    }

    // Deduct in-memory so multiple items in the same request cannot exceed available balance
    if (availableMap[key]) {
      availableMap[key].balance -= requested;
    }
  }

  return { valid: true };
};

// Create a new OUTWARD transaction
const createOutward = async (req, res) => {
  try {
    const rawComp = (req.body && !Array.isArray(req.body) ? req.body.companyEntity : null) || req.query.companyEntity || '';
    const compEntity = resolveRawCompany({ query: { companyEntity: rawComp || req.query.companyEntity }, headers: req.headers });
    if (Array.isArray(req.body)) {
      if (req.body.length === 0) {
        return res.status(400).json({ success: false, error: 'At least one outward item is required.' });
      }

      // 1. Sanitize & validate each item in array
      const itemsToValidate = [];
      const docs = req.body.map(item => {
        const {
          jobNo, partyName, materialName, qty, unit, date, notes,
          panna, paperQuality, color, canSize, metersPerRoll, companyEntity,
          category, shade, location
        } = item;
        const numQty = Number(qty);
        if (!materialName || String(materialName).trim().length === 0) {
          throw new Error('Material Name is required.');
        }
        if (String(materialName).trim().length > 120) {
          throw new Error('Material Name cannot exceed 120 characters.');
        }
        if (isNaN(numQty) || numQty <= 0 || numQty > 1000000) {
          throw new Error('Quantity must be greater than 0 and not exceed 1,000,000.');
        }

        const resolvedItemComp = companyEntity
          ? resolveRawCompany({ query: { companyEntity }, headers: req.headers })
          : compEntity;
        const doc = {
          type: 'OUTWARD',
          companyEntity: resolvedItemComp,
          jobNo,
          partyName,
          materialName: String(materialName).trim(),
          qty: numQty,
          unit: unit || 'Meters',
          date: date ? new Date(date) : new Date(),
          notes,
          panna,
          paperQuality,
          color,
          canSize,
          metersPerRoll,
          category: category || 'Fabric',
          shade,
          location
        };
        itemsToValidate.push(doc);
        return doc;
      });

      // 2. Strict Stock Sufficiency Validation for Array Payload
      const stockCheck = await checkRawMaterialStockSufficiency(compEntity, itemsToValidate);
      if (!stockCheck.valid) {
        return res.status(400).json({ success: false, error: stockCheck.error });
      }

      const transactions = await RawMaterialTransaction.insertMany(docs);
      return res.status(201).json({ success: true, data: transactions });
    }

    const {
      jobNo, partyName, materialName, qty, unit, date, notes,
      panna, paperQuality, color, canSize, metersPerRoll, companyEntity,
      category, shade, location
    } = req.body;

    const numQty = Number(qty);
    if (!materialName || String(materialName).trim().length === 0) {
      return res.status(400).json({ success: false, error: 'Material Name is required.' });
    }
    if (String(materialName).trim().length > 120) {
      return res.status(400).json({ success: false, error: 'Material Name cannot exceed 120 characters.' });
    }
    if (isNaN(numQty) || numQty <= 0 || numQty > 1000000) {
      return res.status(400).json({ success: false, error: 'Quantity must be greater than 0 and not exceed 1,000,000.' });
    }

    // ── Stock Sufficiency Validation for Single Item ──
    const targetComp = companyEntity || compEntity;
    const stockCheck = await checkRawMaterialStockSufficiency(targetComp, [{
      materialName: String(materialName).trim(),
      color,
      panna,
      qty: numQty,
      unit: unit || 'Meters',
      paperQuality
    }]);

    if (!stockCheck.valid) {
      return res.status(400).json({ success: false, error: stockCheck.error });
    }

    const transaction = new RawMaterialTransaction({
      type: 'OUTWARD',
      companyEntity: targetComp,
      jobNo,
      partyName,
      materialName: String(materialName).trim(),
      qty: numQty,
      unit: unit || 'Meters',
      date: date ? new Date(date) : new Date(),
      notes,
      panna,
      paperQuality,
      color,
      canSize,
      metersPerRoll,
      category: category || 'Fabric',
      shade,
      location
    });

    await transaction.save();
    res.status(201).json({ success: true, data: transaction });
  } catch (error) {
    console.error('Error creating outward raw material transaction:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

const resolveRawCompany = (req) => {
  const rawVal = req.query?.companyEntity || req.headers?.['x-company-id'] || req.companyEntity || req.query?.department || '';
  const str = String(rawVal || '').trim();
  if (!str || str.toLowerCase() === 'undefined' || str.toLowerCase() === 'null') return 'Elite Digital Print';
  const clean = str.toLowerCase();
  if (clean === 'elite_online' || clean === 'eon' || clean === 'elite online') return 'Elite Online';
  if (clean === 'elite_edition' || clean === 'ee' || clean === 'elite edition') return 'Elite Edition';
  if (clean === 'elite_fabtex' || clean === 'ef' || clean === 'elite fabtex') return 'Elite Fabtex';
  if (clean === 'sobise' || clean === 'so') return 'Sobise';
  if (clean === 'stitching' || clean === 'elite_stitching' || clean === 'es' || clean === 'elite stitching') return 'Elite Stitching';
  if (clean === 'ethno_wear' || clean === 'ew' || clean === 'ethno wear') return 'Ethno wear';
  if (clean === 'yamunaji' || clean === 'yj' || clean === 'yamuna ji') return 'Yamunaji';
  if (clean === 'exedp' || clean === 'ex-edp') return 'EXEDP';
  if (clean === 'all') return 'All';
  return str;
};

const buildRawCompFilter = (companyEntity) => {
  const norm = companyEntity ? String(companyEntity).trim() : 'Elite Digital Print';
  if (norm.toLowerCase() === 'all') {
    return {};
  }
  if (['Elite Digital Print', 'Elite Digital Prints', 'EDP'].some(c => c.toLowerCase() === norm.toLowerCase())) {
    return {
      $or: [
        { companyEntity: { $regex: /^(Elite Digital Print|Elite Digital Prints|EDP)$/i } },
        { companyEntity: { $exists: false } },
        { companyEntity: null },
        { companyEntity: '' }
      ]
    };
  }
  // Garment companies: strict companyEntity isolation and block any digital print consumables
  const escaped = norm.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
  return {
    companyEntity: { $regex: new RegExp(`^${escaped}$`, 'i') },
    materialName: { $not: /(ink|sublimation|butter\s*paper|butterpaper|grando|printdot|cmyk)/i }
  };
};

// Get all transactions
const getTransactions = async (req, res) => {
  try {
    const { dateStart, dateEnd } = req.query;
    const filter = buildRawCompFilter(resolveRawCompany(req));
    if (dateStart || dateEnd) {
      filter.date = {};
      if (dateStart) filter.date.$gte = new Date(dateStart);
      if (dateEnd) {
        const end = new Date(dateEnd);
        end.setHours(23, 59, 59, 999);
        filter.date.$lte = end;
      }
    }
    const transactions = await RawMaterialTransaction.find(filter)
      .sort({ date: -1, createdAt: -1 })
      .limit(Number(req.query.limit) > 0 ? Math.min(Number(req.query.limit), 2000) : 1000)
      .lean();
    res.status(200).json({ success: true, data: transactions });
  } catch (error) {
    console.error('Error fetching raw material transactions:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

const normalizePannaStr = (val) => {
  if (!val) return '';
  const num = String(val).replace(/[^0-9]/g, '');
  return num ? `${num}" Panna` : String(val).trim();
};

// Get current stock overview grouped by material name and panna
const getStockOverview = async (req, res) => {
  try {
    const { dateStart, dateEnd } = req.query;
    const targetComp = resolveRawCompany(req);
    const matchStage = buildRawCompFilter(targetComp);

    if (dateStart || dateEnd) {
      matchStage.date = {};
      if (dateStart) {
        const dsStr = String(dateStart).trim();
        const ds = /^\d{4}-\d{2}-\d{2}$/.test(dsStr) ? new Date(`${dsStr}T00:00:00.000`) : new Date(dateStart);
        if (!isNaN(ds.getTime())) {
          ds.setHours(0, 0, 0, 0);
          matchStage.date.$gte = ds;
        }
      }
      if (dateEnd) {
        const deStr = String(dateEnd).trim();
        const de = /^\d{4}-\d{2}-\d{2}$/.test(deStr) ? new Date(`${deStr}T23:59:59.999`) : new Date(dateEnd);
        if (!isNaN(de.getTime())) {
          de.setHours(23, 59, 59, 999);
          matchStage.date.$lte = de;
        }
      }
    }

    // Stock guarantee: Only include verified materials (or legacy records) in active available stock
    matchStage.$and = matchStage.$and || [];
    matchStage.$and.push({
      $or: [
        { isSisterTransfer: { $ne: true } },
        { verificationStatus: 'VERIFIED' }
      ]
    });
    matchStage.$and.push({
      verificationStatus: { $ne: 'REJECTED' }
    });

    const txs = await RawMaterialTransaction.find(matchStage).lean();
    const map = {};

    for (const t of txs) {
      const matName = (t.materialName || '').trim();
      const isInk = matName.toLowerCase().includes('ink');
      const isPaper = ['a++', 'a+', 'a'].includes(matName.toLowerCase()) ||
                      matName.toLowerCase().includes('paper') ||
                      matName.toLowerCase().includes('sublimation') ||
                      matName.toLowerCase().includes('butter');

      let normPanna = '';
      if (isPaper || t.panna) {
        normPanna = normalizePannaStr(t.panna) || '58" Panna';
      }

      let groupMatName = matName;
      let groupColor = (t.color || '').trim();
      let paperGrade = (t.paperQuality || '').trim();

      if (isInk) {
        const isGrando = matName.toLowerCase().includes('grando');
        const isPrintdot = matName.toLowerCase().includes('printdot');
        const brand = isGrando ? 'Grando Ink' : (isPrintdot ? 'Printdot Ink' : matName);

        const cCombined = `${groupColor} ${matName}`.toLowerCase();
        let colorKey = 'Cyan';
        let colorCode = 'C';
        if (cCombined.includes('magenta') || groupColor === 'M') {
          colorKey = 'Magenta';
          colorCode = 'M';
        } else if (cCombined.includes('yellow') || groupColor === 'Y') {
          colorKey = 'Yellow';
          colorCode = 'Y';
        } else if (cCombined.includes('black') || groupColor === 'K') {
          colorKey = 'Black';
          colorCode = 'K';
        } else if (cCombined.includes('clean') || groupColor === 'C.S.' || groupColor === 'CS') {
          colorKey = 'Cleaning Solution';
          colorCode = 'C.S.';
        } else {
          colorKey = 'Cyan';
          colorCode = 'C';
        }

        groupMatName = `${brand} - ${colorKey} (${colorCode})`;
        groupColor = colorKey;
      } else if (isPaper) {
        const isButter = matName.toLowerCase().includes('butter');
        if (isButter) {
          groupMatName = 'Butter Paper';
          paperGrade = '';
        } else {
          const combined = `${matName} ${t.paperQuality || ''}`.toLowerCase();
          if (combined.includes('a++')) paperGrade = 'A++';
          else if (combined.includes('a+')) paperGrade = 'A+';
          else if (/\ba\b/.test(combined) || combined.includes('(a)')) paperGrade = 'A';
          else paperGrade = paperGrade || 'A++';

          groupMatName = `Sublimation Paper (${paperGrade})`;
        }
      }

      const itemCategory = t.category || (
        isInk ? 'Inks & Consumables' :
        isPaper ? 'Paper & Films' :
        /thread|yarn|dori|cord/i.test(matName) ? 'Trims & Thread' :
        /button|zipper|chain|hook|eyelet|snap/i.test(matName) ? 'Buttons & Fasteners' :
        /elastic|lace|tape|ribbon|piping/i.test(matName) ? 'Elastics & Laces' :
        /fusing|interlining|buckram/i.test(matName) ? 'Interlining & Fusing' :
        /label|tag|barcode|sticker/i.test(matName) ? 'Labels & Tags' :
        /bag|carton|box|packing|poly/i.test(matName) ? 'Packing Material' : 'Fabric'
      );

      // Group key: Inks group by brand + color, Papers by materialName + panna, General garment by materialName + unit + panna
      const key = isInk
        ? `${groupMatName}___${groupColor}`
        : (isPaper ? `${groupMatName}___${normPanna}` : `${groupMatName}___${t.unit || 'Meters'}___${normPanna}`);

      if (!map[key]) {
        map[key] = {
          materialName: groupMatName,
          category: itemCategory,
          panna: normPanna,
          paperQuality: paperGrade,
          color: groupColor,
          shade: t.shade || groupColor,
          hsnCode: t.hsnCode || '',
          location: t.location || '',
          notes: t.notes || '',
          reorderLevel: t.reorderLevel || 0,
          canSize: t.canSize || (isInk ? (groupColor === 'Cleaning Solution' ? 1 : 5) : null),
          metersPerRoll: t.metersPerRoll || (isPaper ? 1000 : null),
          totalInward: 0,
          totalOutward: 0,
          totalInwardMtr: 0,
          totalOutwardMtr: 0,
          unit: t.unit || (isInk ? 'Liters' : (isPaper ? 'Rolls' : 'Meters'))
        };
      } else {
        if (!map[key].hsnCode && t.hsnCode) map[key].hsnCode = t.hsnCode;
        if (!map[key].location && t.location) map[key].location = t.location;
        if (!map[key].notes && t.notes) map[key].notes = t.notes;
      }

      const rawQty = Number(t.qty) || 0;
      const absQty = Math.abs(rawQty);
      const mtr = absQty * (Number(t.metersPerRoll) || 0);

      // Reversal safety: negative qtys adjust the opposing flow instead of producing negative KPIs (C-038)
      if (t.type === 'INWARD') {
        if (rawQty >= 0) {
          map[key].totalInward += absQty;
          map[key].totalInwardMtr += mtr;
        } else {
          map[key].totalOutward += absQty;
          map[key].totalOutwardMtr += mtr;
        }
      } else {
        if (rawQty >= 0) {
          map[key].totalOutward += absQty;
          map[key].totalOutwardMtr += mtr;
        } else {
          map[key].totalInward += absQty;
          map[key].totalInwardMtr += mtr;
        }
      }
    }

    // If date filtering is active, compute actual cumulative on-hand stock up to dateEnd
    if (dateStart || dateEnd) {
      try {
        const cumulativeStage = buildRawCompFilter(targetComp);
        cumulativeStage.$and = cumulativeStage.$and || [];
        cumulativeStage.$and.push({
          $or: [
            { isSisterTransfer: { $ne: true } },
            { verificationStatus: 'VERIFIED' }
          ]
        });
        cumulativeStage.verificationStatus = { $ne: 'REJECTED' };
        if (dateEnd) {
          const deStr = String(dateEnd).trim();
          const de = /^\d{4}-\d{2}-\d{2}$/.test(deStr) ? new Date(`${deStr}T23:59:59.999`) : new Date(dateEnd);
          if (!isNaN(de.getTime())) {
            de.setHours(23, 59, 59, 999);
            cumulativeStage.date = { $lte: de };
          }
        }
        const cumTxs = await RawMaterialTransaction.find(cumulativeStage).lean();
        const cumMap = {};
        for (const ct of cumTxs) {
          const cMatName = (ct.materialName || '').trim();
          const cIsInk = cMatName.toLowerCase().includes('ink');
          const cIsPaper = ['a++', 'a+', 'a'].includes(cMatName.toLowerCase()) ||
                          cMatName.toLowerCase().includes('paper') ||
                          cMatName.toLowerCase().includes('sublimation') ||
                          cMatName.toLowerCase().includes('butter');
          let cNormPanna = '';
          if (cIsPaper || ct.panna) {
            cNormPanna = normalizePannaStr(ct.panna) || '58" Panna';
          }
          let cGroupMat = cMatName;
          let cGroupColor = (ct.color || '').trim();
          if (cIsInk) {
            const isGrando = cMatName.toLowerCase().includes('grando');
            const isPrintdot = cMatName.toLowerCase().includes('printdot');
            const brand = isGrando ? 'Grando Ink' : (isPrintdot ? 'Printdot Ink' : cMatName);
            const cCombined = `${cGroupColor} ${cMatName}`.toLowerCase();
            let colorKey = 'Cyan';
            let colorCode = 'C';
            if (cCombined.includes('magenta') || cGroupColor === 'M') { colorKey = 'Magenta'; colorCode = 'M'; }
            else if (cCombined.includes('yellow') || cGroupColor === 'Y') { colorKey = 'Yellow'; colorCode = 'Y'; }
            else if (cCombined.includes('black') || cGroupColor === 'K') { colorKey = 'Black'; colorCode = 'K'; }
            else if (cCombined.includes('clean') || cGroupColor === 'C.S.' || cGroupColor === 'CS') { colorKey = 'Cleaning Solution'; colorCode = 'C.S.'; }
            cGroupMat = `${brand} - ${colorKey} (${colorCode})`;
            cGroupColor = colorKey;
          } else if (cIsPaper) {
            const isButter = cMatName.toLowerCase().includes('butter');
            if (isButter) cGroupMat = 'Butter Paper';
            else {
              const combined = `${cMatName} ${ct.paperQuality || ''}`.toLowerCase();
              let paperGrade = 'A++';
              if (combined.includes('a++')) paperGrade = 'A++';
              else if (combined.includes('a+')) paperGrade = 'A+';
              else if (/\ba\b/.test(combined) || combined.includes('(a)')) paperGrade = 'A';
              cGroupMat = `Sublimation Paper (${paperGrade})`;
            }
          }
          const cKey = cIsInk
            ? `${cGroupMat}___${cGroupColor}`
            : (cIsPaper ? `${cGroupMat}___${cNormPanna}` : `${cGroupMat}___${ct.unit || 'Meters'}___${cNormPanna}`);
          if (!cumMap[cKey]) cumMap[cKey] = { in: 0, out: 0, inMtr: 0, outMtr: 0 };
          const rawCQty = Number(ct.qty) || 0;
          const absCQty = Math.abs(rawCQty);
          const cMtr = absCQty * (Number(ct.metersPerRoll) || 0);
          if (ct.type === 'INWARD') {
            if (rawCQty >= 0) {
              cumMap[cKey].in += absCQty;
              cumMap[cKey].inMtr += cMtr;
            } else {
              cumMap[cKey].out += absCQty;
              cumMap[cKey].outMtr += cMtr;
            }
          } else {
            if (rawCQty >= 0) {
              cumMap[cKey].out += absCQty;
              cumMap[cKey].outMtr += cMtr;
            } else {
              cumMap[cKey].in += absCQty;
              cumMap[cKey].inMtr += cMtr;
            }
          }
        }
        for (const [k, v] of Object.entries(map)) {
          if (cumMap[k]) {
            v.currentStock = Math.max(0, cumMap[k].in - cumMap[k].out);
            v.currentStockMtr = Math.max(0, cumMap[k].inMtr - cumMap[k].outMtr);
          }
        }
      } catch (cumErr) {
        console.warn('Failed to calculate cumulative stock overview:', cumErr.message);
      }
    }

    const stock = Object.values(map).map(item => {
      if (item.currentStock === undefined) {
        item.currentStock = Math.max(0, item.totalInward - item.totalOutward);
      }
      if (item.currentStockMtr === undefined) {
        item.currentStockMtr = Math.max(0, item.totalInwardMtr - item.totalOutwardMtr);
      }
      return item;
    }).sort((a, b) => {
      if (a.materialName !== b.materialName) return a.materialName.localeCompare(b.materialName);
      return (a.panna || '').localeCompare(b.panna || '');
    });

    res.status(200).json({ success: true, data: stock });
  } catch (error) {
    console.error('Error calculating raw material stock:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// Delete a single transaction by ID
const deleteTransaction = async (req, res) => {
  try {
    const { id } = req.params;
    const record = await RawMaterialTransaction.findByIdAndDelete(id);
    if (!record) {
      return res.status(404).json({ success: false, error: 'Transaction not found.' });
    }
    res.status(200).json({ success: true, message: 'Transaction deleted successfully.' });
  } catch (error) {
    console.error('Error deleting raw material transaction:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// Delete all transactions and catalog stock for a specific raw material by name
const deleteMaterialByName = async (req, res) => {
  try {
    const { materialName, companyEntity } = req.query;
    if (!materialName || !String(materialName).trim()) {
      return res.status(400).json({ success: false, error: 'Material Name is required to delete.' });
    }
    const resolvedComp = resolveRawCompany({ query: { companyEntity }, headers: req.headers });
    const filter = buildRawCompFilter(resolvedComp);
    filter.materialName = { $regex: new RegExp(`^${materialName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') };

    const deleteRes = await RawMaterialTransaction.deleteMany(filter);
    res.json({
      success: true,
      message: `Successfully deleted material "${materialName}" (${deleteRes.deletedCount} transaction records removed).`,
      deletedCount: deleteRes.deletedCount
    });
  } catch (error) {
    console.error('Error deleting raw material:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// Generate Raw Material Ledger PDF
const downloadLedgerPdf = async (req, res) => {
  try {
    const { dateStart, dateEnd, materialName, type, search } = req.query;

    const matchStage = buildRawCompFilter(resolveRawCompany(req));
    if (dateStart || dateEnd) {
      matchStage.date = {};
      if (dateStart) {
        const dsStr = String(dateStart).trim();
        const ds = /^\d{4}-\d{2}-\d{2}$/.test(dsStr) ? new Date(`${dsStr}T00:00:00.000`) : new Date(dateStart);
        if (!isNaN(ds.getTime())) {
          ds.setHours(0, 0, 0, 0);
          matchStage.date.$gte = ds;
        }
      }
      if (dateEnd) {
        const deStr = String(dateEnd).trim();
        const de = /^\d{4}-\d{2}-\d{2}$/.test(deStr) ? new Date(`${deStr}T23:59:59.999`) : new Date(dateEnd);
        if (!isNaN(de.getTime())) {
          de.setHours(23, 59, 59, 999);
          matchStage.date.$lte = de;
        }
      }
    }

    if (type && type !== 'All') {
      matchStage.type = new RegExp('^' + type.trim() + '$', 'i');
    }

    if (materialName && materialName !== 'All') {
      const target = String(materialName).trim();
      const lower = target.toLowerCase();
      if (lower === 'ink' || lower.includes('all inks') || lower === 'all inks') {
        matchStage.materialName = new RegExp('ink', 'i');
      } else if (lower === 'paper' || lower.includes('all papers') || lower === 'all papers') {
        matchStage.materialName = new RegExp('paper', 'i');
      } else if (target !== '') {
        const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        matchStage.materialName = new RegExp(escaped, 'i');
      }
    }

    if (search && String(search).trim()) {
      const sEsc = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const sRegex = new RegExp(sEsc, 'i');
      matchStage.$or = [
        { materialName: sRegex },
        { vendorName: sRegex },
        { partyName: sRegex },
        { challanNo: sRegex },
        { jobNo: sRegex },
        { panna: sRegex },
        { paperQuality: sRegex },
        { color: sRegex },
        { notes: sRegex }
      ];
    }

    const transactions = await RawMaterialTransaction.find(matchStage).sort({ date: 1, createdAt: 1 });

    const doc = new PDFDocument({ margin: 40, size: 'A4' });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename=raw-materials-ledger.pdf');
    doc.pipe(res);

    const toSafeText = (val) => {
      if (val == null || val === undefined) return '';
      return String(val)
        .replace(/[—–]/g, '-')
        .replace(/’/g, "'")
        .replace(/[“”]/g, '"')
        .replace(/[^\x00-\x7F]/g, '')
        .trim();
    };

    const digitalLogoPath = path.join(__dirname, 'DigitalLogo.png');
    const logoPath = path.join(__dirname, 'Logo.png');
    const activeLogo = fs.existsSync(digitalLogoPath) ? digitalLogoPath : (fs.existsSync(logoPath) ? logoPath : null);

    const titleType = type && type !== 'All' ? `${type.toUpperCase()} ` : '';
    const compName = resolveRawCompany(req) || req.query.companyEntity || 'Elite Digital Print';

    // Header drawing
    if (activeLogo) {
      try {
        doc.image(activeLogo, 40, 22, { width: 105 });
      } catch (e) {
        console.warn('Failed to embed logo in raw material PDF:', e);
      }
    }

    const textX = activeLogo ? 155 : 40;
    const textW = activeLogo ? 400 : 515;

    doc.fontSize(14).font('Helvetica-Bold').fillColor('#111827').text(`${compName}`, textX, 24, { width: textW, align: activeLogo ? 'left' : 'center' });
    doc.fontSize(10.5).font('Helvetica-Bold').fillColor('#374151').text(`Raw Materials ${titleType}Ledger`, textX, 41, { width: textW, align: activeLogo ? 'left' : 'center' });

    const dateLabel = dateStart || dateEnd
      ? `Period: ${dateStart || 'Start'} to ${dateEnd || 'Today'}`
      : 'Period: All Transactions';
    const matLabel = materialName && materialName !== 'All' ? ` | Material: ${materialName}` : '';
    const searchLabel = search ? ` | Search: "${search}"` : '';

    doc.fontSize(8.5).font('Helvetica').fillColor('#6b7280').text(`${dateLabel}${matLabel}${searchLabel}`, textX, 56, { width: textW, align: activeLogo ? 'left' : 'center' });

    doc.moveTo(40, 75).lineTo(555, 75).strokeColor('#d1d5db').lineWidth(0.8).stroke();
    doc.y = 85;

    // Table header configuration
    const colX = [40, 88, 131, 189, 282, 365, 408, 448];
    const colWidths = [45, 40, 55, 90, 80, 40, 37, 107];
    const headers = ['Date', 'Type', 'Challan/Job', 'Material Name', 'Vendor/Party', 'Qty', 'Unit', 'Notes'];

    const renderTableHeader = () => {
      const py = doc.y;
      doc.fontSize(8).font('Helvetica-Bold').fillColor('#111827');
      headers.forEach((h, i) => {
        doc.text(h, colX[i], py, { width: colWidths[i], align: i === 5 ? 'right' : 'left' });
      });
      doc.moveDown(0.8);
      doc.moveTo(40, doc.y).lineTo(555, doc.y).strokeColor('#9ca3af').lineWidth(0.75).stroke();
      doc.moveDown(0.4);
    };

    renderTableHeader();

    // Rows
    doc.font('Helvetica').fontSize(7);
    let totalIn = 0, totalOut = 0;
    if (transactions.length === 0) {
      doc.fontSize(9).font('Helvetica-Oblique').fillColor('#666666').text('No matching transactions found for the selected filters.', 40, doc.y);
      doc.moveDown(1);
    } else {
      for (const t of transactions) {
        if (doc.y > 730) {
          doc.addPage();
          if (activeLogo) {
            try {
              doc.image(activeLogo, 40, 18, { width: 75 });
            } catch (e) { }
          }
          doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#111827').text(`${compName} - Raw Materials ${titleType}Ledger`, activeLogo ? 125 : 40, 20);
          doc.moveTo(40, 36).lineTo(555, 36).strokeColor('#e5e7eb').lineWidth(0.5).stroke();
          doc.y = 42;
          renderTableHeader();
          doc.font('Helvetica').fontSize(7);
        }

        const isIn = t.type === 'INWARD';
        const qtyNum = Number(t.qty || 0);
        if (isIn) totalIn += qtyNum; else totalOut += qtyNum;

        const dateStr = t.date ? new Date(t.date).toLocaleDateString('en-IN') : '-';
        const row = [
          toSafeText(dateStr) || '-',
          toSafeText(t.type) || '-',
          toSafeText(isIn ? (t.challanNo || '-') : (t.jobNo || '-')) || '-',
          toSafeText(formatMaterialDetails(t)) || '-',
          toSafeText(isIn ? (t.vendorName || '-') : (t.partyName || '-')) || '-',
          toSafeText(`${isIn ? '+' : '-'}${qtyNum}`) || '-',
          toSafeText(t.unit) || '-',
          toSafeText(t.notes) || '-'
        ];

        const startY = doc.y;
        let maxHeight = 0;

        row.forEach((cell, i) => {
          doc.fillColor(isIn ? '#1a472a' : '#7f1d1d');
          const opts = { width: colWidths[i], align: i === 5 ? 'right' : 'left' };
          doc.text(String(cell), colX[i], startY, opts);
          const cellH = doc.heightOfString(String(cell), opts);
          if (cellH > maxHeight) maxHeight = cellH;
        });

        doc.y = startY + maxHeight + 3;
      }
    }

    // Summary
    if (doc.y > 700) doc.addPage();
    doc.moveDown(0.5);
    doc.moveTo(40, doc.y).lineTo(555, doc.y).stroke();
    doc.moveDown(0.5);
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('black');
    doc.text(`Total Inward: +${totalIn}`, 40);
    doc.text(`Total Outward: -${totalOut}`);
    doc.text(`Net Stock Change: ${totalIn - totalOut}`);

    doc.end();
  } catch (error) {
    console.error('Error generating raw materials ledger PDF:', error);
    if (!res.headersSent) res.status(500).json({ success: false, error: error.message });
  }
};

const importStock = async (req, res) => {
  try {
    const rows = req.body;
    if (!Array.isArray(rows)) {
      return res.status(400).json({ success: false, error: 'Request body must be an array of rows.' });
    }

    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const endOfPrevMonth = new Date(startOfMonth.getTime() - 1000);
    const createdTransactions = [];

    for (const row of rows) {
      const materialName = String(row.materialName || '').trim();
      if (!materialName) continue;

      const panna = String(row.panna || '').trim();
      const paperQuality = String(row.paperQuality || '').trim();
      const color = String(row.color || '').trim();
      const canSize = row.canSize !== undefined && row.canSize !== null && row.canSize !== '' ? parseFloat(row.canSize) : null;
      const metersPerRoll = row.metersPerRoll !== undefined && row.metersPerRoll !== null && row.metersPerRoll !== '' ? parseFloat(row.metersPerRoll) : null;

      // Construct a query to match exact material specifications
      const query = {
        materialName: new RegExp(`^${materialName}$`, 'i')
      };

      if (panna) {
        query.panna = new RegExp(`^${panna}$`, 'i');
      } else {
        query.panna = { $in: [null, '', undefined] };
      }

      if (paperQuality) {
        query.paperQuality = new RegExp(`^${paperQuality}$`, 'i');
      } else {
        query.paperQuality = { $in: [null, '', undefined] };
      }

      if (color) {
        query.color = new RegExp(`^${color}$`, 'i');
      } else {
        query.color = { $in: [null, '', undefined] };
      }

      if (canSize !== null && !isNaN(canSize)) {
        query.canSize = canSize;
      } else {
        query.canSize = { $in: [null, undefined] };
      }

      if (metersPerRoll !== null && !isNaN(metersPerRoll)) {
        query.metersPerRoll = metersPerRoll;
      } else {
        query.metersPerRoll = { $in: [null, undefined] };
      }

      const txs = await RawMaterialTransaction.find(query);

      let dbOpeningStock = 0;
      let dbInward = 0;
      let dbOutward = 0;
      let dbUnit = 'Rolls'; // default

      txs.forEach(t => {
        const tDate = new Date(t.date);
        const isPrev = tDate < startOfMonth;
        const isAdj = t.notes && t.notes.includes('Adjustment');

        if (t.unit) dbUnit = t.unit;

        if (isPrev) {
          if (t.type === 'INWARD') dbOpeningStock += t.qty;
          else dbOpeningStock -= t.qty;
        } else {
          if (t.type === 'INWARD') {
            if (!isAdj) dbInward += t.qty;
          } else {
            if (!isAdj) dbOutward += t.qty;
          }
        }
      });

      const csvOpening = (row.openingStock !== undefined && row.openingStock !== null && row.openingStock !== '') ? parseFloat(row.openingStock) : null;
      const csvInward = (row.inwardQty !== undefined && row.inwardQty !== null && row.inwardQty !== '') ? parseFloat(row.inwardQty) : null;
      const csvOutward = (row.outwardQty !== undefined && row.outwardQty !== null && row.outwardQty !== '') ? parseFloat(row.outwardQty) : null;
      const csvCurrent = (row.currentStock !== undefined && row.currentStock !== null && row.currentStock !== '') ? parseFloat(row.currentStock) : null;

      // Extract metadata fields
      const txDate = row.date ? new Date(row.date) : null;
      const challanNo = row.challanNo || undefined;
      const vendorName = row.vendorName || undefined;
      const jobNo = row.jobNo || undefined;
      const partyName = row.partyName || undefined;
      const notes = row.notes || undefined;

      // Adjust Opening Stock
      if (csvOpening !== null && !isNaN(csvOpening)) {
        const diff = csvOpening - dbOpeningStock;
        if (Math.abs(diff) > 0.01) {
          const t = new RawMaterialTransaction({
            type: diff > 0 ? 'INWARD' : 'OUTWARD',
            materialName,
            panna,
            paperQuality,
            color,
            canSize,
            metersPerRoll,
            unit: dbUnit,
            qty: Math.abs(diff),
            date: txDate || endOfPrevMonth,
            notes: notes || 'CSV Opening Stock Adjustment',
            challanNo,
            vendorName: diff > 0 ? vendorName : undefined,
            jobNo: diff < 0 ? jobNo : undefined,
            partyName: diff < 0 ? partyName : undefined
          });
          await t.save();
          createdTransactions.push(t);
          dbOpeningStock = csvOpening;
        }
      }

      // Adjust Inward
      if (csvInward !== null && !isNaN(csvInward)) {
        const diff = csvInward - dbInward;
        if (Math.abs(diff) > 0.01) {
          const t = new RawMaterialTransaction({
            type: diff > 0 ? 'INWARD' : 'OUTWARD',
            materialName,
            panna,
            paperQuality,
            color,
            canSize,
            metersPerRoll,
            unit: dbUnit,
            qty: Math.abs(diff),
            date: txDate || new Date(),
            notes: notes || 'CSV Inward Adjustment',
            challanNo,
            vendorName: diff > 0 ? vendorName : undefined,
            jobNo: diff < 0 ? jobNo : undefined,
            partyName: diff < 0 ? partyName : undefined
          });
          await t.save();
          createdTransactions.push(t);
          dbInward = csvInward;
        }
      }

      // Adjust Outward
      if (csvOutward !== null && !isNaN(csvOutward)) {
        const diff = csvOutward - dbOutward;
        if (Math.abs(diff) > 0.01) {
          const t = new RawMaterialTransaction({
            type: diff > 0 ? 'OUTWARD' : 'INWARD',
            materialName,
            panna,
            paperQuality,
            color,
            canSize,
            metersPerRoll,
            unit: dbUnit,
            qty: Math.abs(diff),
            date: txDate || new Date(),
            notes: notes || 'CSV Outward Adjustment',
            challanNo,
            vendorName: diff < 0 ? vendorName : undefined,
            jobNo: diff > 0 ? jobNo : undefined,
            partyName: diff > 0 ? partyName : undefined
          });
          await t.save();
          createdTransactions.push(t);
          dbOutward = csvOutward;
        }
      }

      // Adjust Current Stock if it still doesn't match
      if (csvCurrent !== null && !isNaN(csvCurrent)) {
        const computedCurrent = dbOpeningStock + dbInward - dbOutward;
        const diff = csvCurrent - computedCurrent;
        if (Math.abs(diff) > 0.01) {
          const t = new RawMaterialTransaction({
            type: diff > 0 ? 'INWARD' : 'OUTWARD',
            materialName,
            panna,
            paperQuality,
            color,
            canSize,
            metersPerRoll,
            unit: dbUnit,
            qty: Math.abs(diff),
            date: txDate || new Date(),
            notes: notes || 'CSV Current Stock Adjustment',
            challanNo,
            vendorName: diff > 0 ? vendorName : undefined,
            jobNo: diff < 0 ? jobNo : undefined,
            partyName: diff < 0 ? partyName : undefined
          });
          await t.save();
          createdTransactions.push(t);
        }
      }
    }

    res.status(200).json({ success: true, message: `Raw Material stock import completed. Created ${createdTransactions.length} adjustment records.`, count: createdTransactions.length });
  } catch (error) {
    console.error('Error in importStock for raw materials:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

// Update a transaction by ID
const updateTransaction = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      challanNo, vendorName, materialName, panna, qty, date, notes, jobNo, partyName,
      paperQuality, color, canSize, metersPerRoll, unit, category, shade, hsnCode,
      location, reorderLevel, unitPrice, totalAmount, companyEntity
    } = req.body;

    const RawMaterialTransaction = require('../db/models/rawMaterialTransaction.model');
    const transaction = await RawMaterialTransaction.findById(id);
    if (!transaction) {
      return res.status(404).json({ success: false, error: 'Transaction not found.' });
    }

    if (qty !== undefined) {
      const numQty = Number(qty);
      if (isNaN(numQty) || numQty <= 0 || numQty > 1000000) {
        return res.status(400).json({ success: false, error: 'Quantity must be greater than 0 and not exceed 1,000,000.' });
      }
      transaction.qty = numQty;
    }

    // Update fields
    if (challanNo !== undefined) transaction.challanNo = challanNo;
    if (vendorName !== undefined) transaction.vendorName = vendorName;
    if (materialName !== undefined) transaction.materialName = String(materialName).trim();
    if (panna !== undefined) transaction.panna = panna;
    if (date !== undefined) transaction.date = new Date(date);
    if (notes !== undefined) transaction.notes = notes;
    if (jobNo !== undefined) transaction.jobNo = jobNo;
    if (partyName !== undefined) transaction.partyName = partyName;
    if (paperQuality !== undefined) transaction.paperQuality = paperQuality;
    if (color !== undefined) transaction.color = color;
    if (canSize !== undefined) transaction.canSize = canSize ? Number(canSize) : undefined;
    if (metersPerRoll !== undefined) transaction.metersPerRoll = metersPerRoll ? Number(metersPerRoll) : undefined;
    if (unit !== undefined) transaction.unit = unit;
    if (category !== undefined) transaction.category = category;
    if (shade !== undefined) transaction.shade = shade;
    if (hsnCode !== undefined) transaction.hsnCode = hsnCode;
    if (location !== undefined) transaction.location = location;
    if (reorderLevel !== undefined) transaction.reorderLevel = Number(reorderLevel) || 0;
    if (unitPrice !== undefined) transaction.unitPrice = Number(unitPrice) || 0;
    if (totalAmount !== undefined) transaction.totalAmount = Number(totalAmount) || 0;
    if (companyEntity !== undefined) transaction.companyEntity = resolveRawCompany({ query: { companyEntity }, headers: req.headers });

    await transaction.save();
    res.status(200).json({ success: true, data: transaction });
  } catch (error) {
    console.error('Error updating raw material transaction:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * GET /raw-materials/sister-transfers
 * Fetch incoming transfers from sister companies with status filtering
 */
const getSisterTransfers = async (req, res) => {
  try {
    const { companyEntity, status, search, dateStart, dateEnd } = req.query;
    const filter = { isSisterTransfer: true };

    if (companyEntity && companyEntity !== 'all') {
      const { normalizeSisterCompany } = require('../utils/sisterCompanySync');
      const canonical = normalizeSisterCompany(companyEntity) || companyEntity;
      filter.companyEntity = canonical;
    }

    if (status && status !== 'ALL') {
      filter.verificationStatus = status;
    }

    if (dateStart || dateEnd) {
      filter.date = {};
      if (dateStart) filter.date.$gte = new Date(dateStart);
      if (dateEnd) {
        const end = new Date(dateEnd);
        end.setHours(23, 59, 59, 999);
        filter.date.$lte = end;
      }
    }

    if (search && search.trim()) {
      const term = search.trim();
      const sRegex = new RegExp(term, 'i');
      filter.$or = [
        { challanNo: sRegex },
        { sourceDocNo: sRegex },
        { materialName: sRegex },
        { sourceCompany: sRegex },
        { notes: sRegex }
      ];
    }

    const items = await RawMaterialTransaction.find(filter)
      .sort({ date: -1, createdAt: -1 })
      .lean();

    // Stats for badges & counters
    const baseCompanyFilter = (companyEntity && companyEntity !== 'all')
      ? { isSisterTransfer: true, companyEntity: filter.companyEntity }
      : { isSisterTransfer: true };

    const allSisterTxs = await RawMaterialTransaction.find(baseCompanyFilter, 'verificationStatus qty').lean();
    let totalCount = allSisterTxs.length;
    let pendingCount = 0;
    let verifiedCount = 0;
    let rejectedCount = 0;
    let pendingQty = 0;

    for (const t of allSisterTxs) {
      if (t.verificationStatus === 'PENDING_CHECK') {
        pendingCount++;
        pendingQty += (t.qty || 0);
      } else if (t.verificationStatus === 'VERIFIED') {
        verifiedCount++;
      } else if (t.verificationStatus === 'REJECTED') {
        rejectedCount++;
      }
    }

    res.json({
      success: true,
      data: items,
      stats: {
        totalCount,
        pendingCount,
        verifiedCount,
        rejectedCount,
        pendingQty: parseFloat(pendingQty.toFixed(2))
      }
    });
  } catch (error) {
    console.error('Error fetching sister transfers:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * PUT /raw-materials/sister-transfers/:id/verify
 * Review and verify or reject sister company transfer
 */
const verifySisterTransfer = async (req, res) => {
  try {
    const { id } = req.params;
    const { action, verifiedQty, verificationNotes, discrepancyReason } = req.body;

    if (!['VERIFY', 'REJECT'].includes(action)) {
      return res.status(400).json({ success: false, error: 'Action must be either VERIFY or REJECT' });
    }

    const tx = await RawMaterialTransaction.findById(id);
    if (!tx) {
      return res.status(404).json({ success: false, error: 'Raw material transaction not found' });
    }

    const userName = req.headers['x-user-name'] || req.user?.name || req.body.verifiedBy || 'Staff';

    if (action === 'VERIFY') {
      tx.verificationStatus = 'VERIFIED';
      tx.verifiedAt = new Date();
      tx.verifiedBy = userName;
      if (verifiedQty != null && parseFloat(verifiedQty) >= 0) {
        tx.verifiedQty = parseFloat(verifiedQty);
        tx.qty = parseFloat(verifiedQty); // Confirmed actual stock quantity
      }
      if (verificationNotes) tx.verificationNotes = verificationNotes.trim();
      tx.discrepancyReason = undefined;
    } else {
      tx.verificationStatus = 'REJECTED';
      tx.verifiedAt = new Date();
      tx.verifiedBy = userName;
      tx.discrepancyReason = (discrepancyReason || verificationNotes || 'Rejected during verification check').trim();
    }

    await tx.save();

    // Broadcast real-time update
    const io = req.app.get('io') || req.app.get('socketio') || global.io;
    if (io) {
      io.emit('sister-transfer-updated', {
        id: tx._id,
        companyEntity: tx.companyEntity,
        status: tx.verificationStatus,
        data: tx
      });
    }

    res.json({
      success: true,
      message: action === 'VERIFY' ? 'Inward material verified and added to stock.' : 'Inward material marked as rejected with discrepancy reason.',
      data: tx
    });
  } catch (error) {
    console.error('Error verifying sister transfer:', error);
    res.status(500).json({ success: false, error: error.message });
  }
};

module.exports = {
  createInward,
  createOutward,
  getTransactions,
  getStockOverview,
  deleteTransaction,
  deleteMaterialByName,
  updateTransaction,
  downloadLedgerPdf,
  importStock,
  getSisterTransfers,
  verifySisterTransfer
};
