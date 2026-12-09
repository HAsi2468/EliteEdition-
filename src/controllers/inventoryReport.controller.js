const path = require('path');
const os = require('os');
const fs = require('fs');
const db = require('../db/models');
const logger = require('../config/logger');
const PDFDocument = require('pdfkit');
const axios = require('axios');
const sharp = require('sharp');
const { extractBaseSku } = require('../utils/skuHelper');
const { asyncJobQueue } = require('../services/asyncJobQueue.service');
const { registerJobArtifact } = require('../routes/v1/jobs.route');

const ensureReportsDir = () => {
  const reportsDir = path.join(os.tmpdir(), 'elite-reports');
  if (!fs.existsSync(reportsDir)) {
    fs.mkdirSync(reportsDir, { recursive: true });
  }
  return reportsDir;
};

// ─────────────────────────────────────────────────────────────
// Image helper — fetches & converts any image to JPEG buffer
// ─────────────────────────────────────────────────────────────
const fetchImageBuffer = async (imageUrl) => {
  if (!imageUrl || imageUrl === 'null') return null;
  try {
    let url = imageUrl.trim();
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      const baseUrl = process.env.APP_URL || 'https://erp.eliteedition.in';
      url = `${baseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
    } else {
      url = url.replace(/http:\/\/3\.7\.174\.180(:3001)?/g, 'https://erp.eliteedition.in');
    }
    url = url
      .replace(/tr:f-webp,w-\d+/g, 'tr:f-jpg,w-400')
      .replace(/tr:f-webp/g, 'tr:f-jpg');

    const response = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: 2500,
      headers: { Accept: 'image/jpeg,image/png,image/*' },
      validateStatus: (status) => status === 200
    });
    if (!response.data || response.data.length === 0) return null;
    return await sharp(Buffer.from(response.data))
      .resize({ width: 300, height: 300, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
  } catch (err) {
    return null;
  }
};

// ─────────────────────────────────────────────────────────────
// Light colour palette (no dark heavy colours)
// ─────────────────────────────────────────────────────────────
const C = {
  headerBg:     '#DBEAFE',   // page top banner (light blue)
  headerText:   '#1E3A8A',   // dark blue text for readability
  accentBlue:   '#3B82F6',
  tableBg:      '#EFF6FF',   // soft blue table header
  tableText:    '#1E40AF',
  rowAlt:       '#F8FAFC',   // very light alternate row
  rowNormal:    '#FFFFFF',
  border:       '#E2E8F0',
  text:         '#1E293B',
  subText:      '#64748B',
  green:        '#16A34A',
  greenBg:      '#DCFCE7',
  red:          '#DC2626',
  redBg:        '#FEE2E2',
  summaryBg:    '#F8FAFC',
  sectionBg:    '#EFF6FF',
  sectionText:  '#1E40AF',
};

const PAGE_W  = 595.28;
const PAGE_H  = 841.89;
const M       = 36;
const CW      = PAGE_W - M * 2; // ≈ 523

const fmt   = (n) => `${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const fmtN  = (n) => Number(n || 0).toLocaleString('en-IN');

// ─────────────────────────────────────────────────────────────
// Draw punching guide on the left margin
// ─────────────────────────────────────────────────────────────
const drawPunchGuide = (doc) => {
  doc.save();
  const centerY = PAGE_H / 2;
  const holeDistance = 226.77; // 80mm standard
  const marginX = 14; 
  
  doc.lineWidth(1).strokeColor('#9ca3af');
  doc.circle(marginX, centerY - holeDistance / 2, 6).stroke(); // Top hole
  doc.circle(marginX, centerY + holeDistance / 2, 6).stroke(); // Bottom hole
  
  // Center Arrow
  doc.moveTo(marginX - 6, centerY).lineTo(marginX + 6, centerY).stroke();
  doc.moveTo(marginX + 2, centerY - 4).lineTo(marginX + 6, centerY).lineTo(marginX + 2, centerY + 4).stroke();
  
  // Text
  doc.fillColor('#9ca3af').font('Helvetica').fontSize(5)
     .text('PUNCH', marginX - 10, centerY + 8, { width: 20, align: 'center' });
  doc.restore();
};

// ─────────────────────────────────────────────────────────────
// Draw page header (repeats on every page)
// ─────────────────────────────────────────────────────────────
const drawPageHeader = (doc, reportTitle, dateStr, pageNum) => {
  doc.rect(0, 0, PAGE_W, 54).fill(C.headerBg);

  // Logo drawing next to title (increased size to 44x44, placed at y = 5)
  const path = require('path');
  const logoPath = path.join(__dirname, 'Logo_previous.png');
  try {
    doc.image(logoPath, M, 5, { width: 44, height: 44 });
  } catch (err) {
    logger.warn('Failed to draw logo: %s', err.message);
  }

  doc.fillColor(C.headerText).font('Helvetica-Bold').fontSize(16)
     .text(reportTitle, M + 54, 19);

  doc.fillColor(C.headerText).font('Helvetica').fontSize(8.5)
     .text(dateStr, M, 14, { width: CW, align: 'right' });
  doc.fillColor(C.headerText).font('Helvetica').fontSize(7.5)
     .text(`Page ${pageNum}`, M, 34, { width: CW, align: 'right' });

  doc.rect(0, 54, PAGE_W, 2).fill(C.accentBlue);
};

// ─────────────────────────────────────────────────────────────
// Summary stat cards below the header
// ─────────────────────────────────────────────────────────────
const drawSummaryCards = (doc, y, stats) => {
  const cardW = CW / stats.length;
  stats.forEach((stat, i) => {
    const x = M + i * cardW;
    doc.rect(x, y, cardW - 6, 46).fill(C.summaryBg);
    doc.rect(x, y, 3, 46).fill(C.accentBlue);
    doc.fillColor(C.subText).font('Helvetica').fontSize(7)
       .text(stat.label.toUpperCase(), x + 8, y + 8, { width: cardW - 20 });
    doc.fillColor(stat.color || C.text).font('Helvetica-Bold').fontSize(14)
       .text(stat.value, x + 8, y + 20, { width: cardW - 20 });
  });
  return y + 54;
};

// ─────────────────────────────────────────────────────────────
// Table header row
// ─────────────────────────────────────────────────────────────
const drawTableHeader = (doc, y, cols) => {
  const rowH = 22;
  doc.rect(M, y, CW, rowH).fill(C.tableBg);
  doc.rect(M, y, CW, 2).fill(C.accentBlue);
  let x = M;
  cols.forEach((col) => {
    doc.fillColor(C.tableText).font('Helvetica-Bold').fontSize(7.5)
       .text(col.label, x + 3, y + 6, { width: col.w - 6, align: 'center' });
    x += col.w;
  });
  return y + rowH;
};

// ─────────────────────────────────────────────────────────────
// Draw vertical dividers between table columns
// ─────────────────────────────────────────────────────────────
const drawDividers = (doc, y, rowH, cols) => {
  let x = M;
  cols.slice(0, -1).forEach((col) => {
    x += col.w;
    doc.moveTo(x, y + 3).lineTo(x, y + rowH - 3)
       .strokeColor(C.border).lineWidth(0.3).stroke();
  });
};

// ─────────────────────────────────────────────────────────────
// Draw page footer on all pages (with temporary margin override to prevent page break)
// ─────────────────────────────────────────────────────────────
const drawFooters = (doc) => {
  const { start, count } = doc.bufferedPageRange();
  const oldBottom = doc.page.margins.bottom;
  doc.page.margins.bottom = 0; // prevent page overflow when writing at bottom
  for (let p = 0; p < count; p++) {
    doc.switchToPage(start + p);
    doc.rect(0, PAGE_H - 26, PAGE_W, 26).fill(C.headerBg);
    doc.fillColor(C.headerText).font('Helvetica-Bold').fontSize(7.5)
       .text(`Elite Edition ERP  •  Generated: ${new Date().toLocaleString('en-IN')}  •  Page ${p + 1} of ${count}`,
         M, PAGE_H - 17, { width: CW, align: 'center' });
  }
  doc.page.margins.bottom = oldBottom;
};

// ─────────────────────────────────────────────────────────────
// Column definitions for different reports
// ─────────────────────────────────────────────────────────────
const COLS_VALUE = [
  { label: 'Photo',         w: 38  },
  { label: 'SKU / Item',    w: 85  },
  { label: 'Vendor',        w: 65  },
  { label: 'Sizes & Qty',   w: 85  },
  { label: 'Total',         w: 30  },
  { label: 'Pur. (Unit)',   w: 48  },
  { label: 'Pur. (Total)',  w: 62  },
  { label: 'Sale (Unit)',   w: 48  },
  { label: 'Sale (Total)',  w: 62  },
];

const COLS_INWARD = [
  { label: 'Photo',         w: 45  },
  { label: 'SKU / Item',    w: 110 },
  { label: 'Vendor',        w: 90  },
  { label: 'Sizes & Qty',   w: 110 },
  { label: 'Total',         w: 40  },
  { label: 'Pur. (Unit)',   w: 58  },
  { label: 'Pur. (Total)',  w: 70  },
];

const COLS_OUTWARD = [
  { label: 'Photo',         w: 38  },
  { label: 'SKU / Item',    w: 80  },
  { label: 'Vendor',        w: 60  },
  { label: 'Sizes & Qty',   w: 80  },
  { label: 'Total',         w: 28  },
  { label: 'Pur. (Unit)',   w: 43  },
  { label: 'Pur. (Total)',  w: 52  },
  { label: 'Sale (Unit)',   w: 43  },
  { label: 'Sale (Total)',  w: 52  },
  { label: 'Profit',        w: 47  },
];

const COLS_RETURNS = [
  { label: '#',         w: 25  },
  { label: 'Date',      w: 65  },
  { label: 'Party',     w: 95  },
  { label: 'Ref ID',    w: 70  },
  { label: 'SKU',       w: 80  },
  { label: 'Qty',       w: 35  },
  { label: 'Condition', w: 83  },
  { label: 'Status',    w: 70  },
];

const COLS_PRODUCTION = [
  { label: '#',         w: 25  },
  { label: 'Date',      w: 60  },
  { label: 'Job No',    w: 70  },
  { label: 'Design No', w: 80  },
  { label: 'Party',     w: 100 },
  { label: 'Machine',   w: 60  },
  { label: 'Total Mtr', w: 55  },
  { label: 'Status',    w: 73  },
];

// ─────────────────────────────────────────────────────────────
// Draw a single inventory item row
// ─────────────────────────────────────────────────────────────
const drawInventoryRow = (doc, y, item, imgBuf, alt, cols, type) => {
  const sizesText = (item.sizes || [])
    .sort((a, b) => a.size.localeCompare(b.size))
    .map(s => `${s.size}: ${s.qty}`)
    .join('\n');
  const linesCount = Math.max(1, (item.sizes || []).length);
  const rowH = Math.max(52, linesCount * 14 + 16);

  doc.rect(M, y, CW, rowH).fill(alt ? C.rowAlt : C.rowNormal);
  doc.moveTo(M, y + rowH).lineTo(M + CW, y + rowH)
     .strokeColor(C.border).lineWidth(0.4).stroke();
  drawDividers(doc, y, rowH, cols);

  const mid = y + rowH / 2;
  let x = M;

  // Photo
  const colPhoto = cols[0];
  const imgSize = Math.min(rowH - 10, colPhoto.w - 6);
  const ix = x + (colPhoto.w - imgSize) / 2;
  const iy = y + (rowH - imgSize) / 2;
  if (imgBuf) {
    try {
      doc.rect(ix - 1, iy - 1, imgSize + 2, imgSize + 2).strokeColor(C.border).lineWidth(0.5).stroke();
      doc.image(imgBuf, ix, iy, { width: imgSize, height: imgSize, cover: [imgSize, imgSize] });
    } catch (_) {
      doc.rect(ix, iy, imgSize, imgSize).fill('#F1F5F9');
    }
  } else {
    doc.rect(ix, iy, imgSize, imgSize).fill('#F1F5F9');
    doc.fillColor(C.subText).font('Helvetica').fontSize(6).text('No Photo', ix, iy + imgSize / 2 - 4, { width: imgSize, align: 'center' });
  }
  x += colPhoto.w;

  // SKU / Item
  const colSku = cols[1];
  doc.fillColor(C.tableText).font('Helvetica-Bold').fontSize(7.5)
     .text(item.sku || '-', x + 4, mid - 10, { width: colSku.w - 8, lineBreak: false, ellipsis: true });
  if (item.itemName && item.itemName !== item.sku) {
    doc.fillColor(C.subText).font('Helvetica').fontSize(6.5)
       .text(item.itemName, x + 4, mid + 2, { width: colSku.w - 8, lineBreak: false, ellipsis: true });
  }
  x += colSku.w;

  // Vendor
  const colVendor = cols[2];
  doc.fillColor(C.subText).font('Helvetica').fontSize(7)
     .text(item.party || '-', x + 4, mid - 5, { width: colVendor.w - 8, align: 'center' });
  x += colVendor.w;

  // Sizes & Qty
  const colSizes = cols[3];
  doc.fillColor(C.text).font('Helvetica').fontSize(7)
     .text(sizesText, x + 4, y + 8, { width: colSizes.w - 8, align: 'center', lineBreak: true });
  x += colSizes.w;

  // Total
  const colTotal = cols[4];
  doc.fillColor(C.text).font('Helvetica-Bold').fontSize(9)
     .text(fmtN(item.total), x + 2, mid - 7, { width: colTotal.w - 4, align: 'center' });
  x += colTotal.w;

  if (type === 'value') {
    // Pur. (Unit)
    doc.fillColor(C.subText).font('Helvetica').fontSize(7.5)
       .text(fmt(item.purchasePrice), x + 2, mid - 5, { width: cols[5].w - 4, align: 'center' });
    x += cols[5].w;

    // Pur. (Total)
    doc.fillColor(C.subText).font('Helvetica').fontSize(7.5)
       .text(fmt(item.totalPurchaseAmount), x + 2, mid - 5, { width: cols[6].w - 4, align: 'center' });
    x += cols[6].w;

    // Sale (Unit)
    doc.fillColor(C.accentBlue).font('Helvetica-Bold').fontSize(7.5)
       .text(fmt(item.salePrice), x + 2, mid - 5, { width: cols[7].w - 4, align: 'center' });
    x += cols[7].w;

    // Sale (Total)
    doc.fillColor(C.accentBlue).font('Helvetica-Bold').fontSize(7.5)
       .text(fmt(item.totalSellableAmount), x + 2, mid - 5, { width: cols[8].w - 4, align: 'center' });
  } 
  else if (type === 'inward') {
    // Pur. (Unit)
    doc.fillColor(C.subText).font('Helvetica').fontSize(7.5)
       .text(fmt(item.purchasePrice), x + 2, mid - 5, { width: cols[5].w - 4, align: 'center' });
    x += cols[5].w;

    // Pur. (Total)
    doc.fillColor(C.subText).font('Helvetica').fontSize(7.5)
       .text(fmt(item.totalPurchaseAmount), x + 2, mid - 5, { width: cols[6].w - 4, align: 'center' });
  } 
  else { // outward
    // Pur. (Unit)
    doc.fillColor(C.subText).font('Helvetica').fontSize(7.5)
       .text(fmt(item.purchasePrice), x + 2, mid - 5, { width: cols[5].w - 4, align: 'center' });
    x += cols[5].w;

    // Pur. (Total)
    doc.fillColor(C.subText).font('Helvetica').fontSize(7.5)
       .text(fmt(item.totalPurchaseAmount), x + 2, mid - 5, { width: cols[6].w - 4, align: 'center' });
    x += cols[6].w;

    // Sale (Unit)
    doc.fillColor(C.accentBlue).font('Helvetica-Bold').fontSize(7.5)
       .text(fmt(item.salePrice), x + 2, mid - 5, { width: cols[7].w - 4, align: 'center' });
    x += cols[7].w;

    // Sale (Total)
    doc.fillColor(C.accentBlue).font('Helvetica-Bold').fontSize(7.5)
       .text(fmt(item.totalSellableAmount), x + 2, mid - 5, { width: cols[8].w - 4, align: 'center' });
    x += cols[8].w;

    // Profit
    const profit = item.totalSellableAmount - item.totalPurchaseAmount;
    doc.fillColor(profit >= 0 ? C.green : C.red).font('Helvetica-Bold').fontSize(7.5)
       .text(fmt(profit), x + 2, mid - 5, { width: cols[9].w - 4, align: 'center' });
  }

  return rowH;
};

// ─────────────────────────────────────────────────────────────
// Draw a single Return item row
// ─────────────────────────────────────────────────────────────
const drawReturnRow = (doc, y, item, index, alt, cols) => {
  const rowH = 26; // Fixed row height for returns

  doc.rect(M, y, CW, rowH).fill(alt ? C.rowAlt : C.rowNormal);
  doc.moveTo(M, y + rowH).lineTo(M + CW, y + rowH)
     .strokeColor(C.border).lineWidth(0.4).stroke();
  drawDividers(doc, y, rowH, cols);

  const mid = y + rowH / 2;
  let x = M;

  // #
  doc.fillColor(C.text).font('Helvetica').fontSize(8)
     .text(index.toString(), x + 2, mid - 5, { width: cols[0].w - 4, align: 'center' });
  x += cols[0].w;

  // Date
  const dt = new Date(item.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  doc.fillColor(C.text).font('Helvetica').fontSize(8)
     .text(dt, x + 2, mid - 5, { width: cols[1].w - 4, align: 'center' });
  x += cols[1].w;

  // Party
  doc.fillColor(C.text).font('Helvetica-Bold').fontSize(8)
     .text(item.party, x + 4, mid - 5, { width: cols[2].w - 8, align: 'left' });
  x += cols[2].w;

  // Ref ID
  doc.fillColor(C.subText).font('Helvetica').fontSize(8)
     .text(item.referenceId, x + 4, mid - 5, { width: cols[3].w - 8, align: 'left', lineBreak: false });
  x += cols[3].w;

  // SKU
  doc.fillColor(C.text).font('Helvetica-Bold').fontSize(8)
     .text(item.sku, x + 4, mid - 5, { width: cols[4].w - 8, align: 'left', lineBreak: false });
  x += cols[4].w;

  // Qty
  doc.fillColor(C.accentBlue).font('Helvetica-Bold').fontSize(8)
     .text(fmtN(item.quantity), x + 2, mid - 5, { width: cols[5].w - 4, align: 'center' });
  x += cols[5].w;

  // Condition
  const condColor = item.condition === 'WRONG_ITEM' || item.condition === 'DAMAGED' ? C.red : (item.condition === 'INTACT' ? C.green : C.subText);
  doc.fillColor(condColor).font('Helvetica-Bold').fontSize(7.5)
     .text(item.condition.replace('_', ' '), x + 2, mid - 5, { width: cols[6].w - 4, align: 'center' });
  x += cols[6].w;

  // Status
  const statColor = item.status === 'STOCKED_IN' ? C.green : (item.status === 'DISPUTED' ? C.red : C.accentBlue);
  doc.fillColor(statColor).font('Helvetica-Bold').fontSize(7.5)
     .text(item.status.replace('_', ' '), x + 2, mid - 5, { width: cols[7].w - 4, align: 'center' });

  return rowH;
};

// ─────────────────────────────────────────────────────────────
// Render the paginated Returns report items
// ─────────────────────────────────────────────────────────────
const renderReturns = (doc, items, reportTitle, dateStr, startPageNum, cols) => {
  let y = doc.y + 15;
  let alt = false;
  let pageNum = startPageNum;

  // Table header
  y = drawTableHeader(doc, y, cols);

  items.forEach((item, index) => {
    const rowH = 26;
    if (y + rowH > PAGE_H - 45) {
      doc.addPage();
      pageNum++;
      drawPageHeader(doc, reportTitle, dateStr, pageNum);
      y = 65;
      y = drawTableHeader(doc, y, cols);
    }
    y += drawReturnRow(doc, y, item, index + 1, alt, cols);
    alt = !alt;
  });

  return y;
};

// ─────────────────────────────────────────────────────────────
// Draw a single Production item row
// ─────────────────────────────────────────────────────────────
const drawProductionRow = (doc, y, item, index, alt, cols) => {
  const rowH = 26;

  doc.rect(M, y, CW, rowH).fill(alt ? C.rowAlt : C.rowNormal);
  doc.moveTo(M, y + rowH).lineTo(M + CW, y + rowH)
     .strokeColor(C.border).lineWidth(0.4).stroke();
  drawDividers(doc, y, rowH, cols);

  const mid = y + rowH / 2;
  let x = M;

  // #
  doc.fillColor(C.text).font('Helvetica').fontSize(8)
     .text(index.toString(), x + 2, mid - 5, { width: cols[0].w - 4, align: 'center' });
  x += cols[0].w;

  // Date
  const dt = item.date || new Date(item.created_date_time).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  doc.fillColor(C.text).font('Helvetica').fontSize(8)
     .text(dt, x + 2, mid - 5, { width: cols[1].w - 4, align: 'center' });
  x += cols[1].w;

  // Job No
  doc.fillColor(C.text).font('Helvetica-Bold').fontSize(8)
     .text(item.jobNo, x + 4, mid - 5, { width: cols[2].w - 8, align: 'left', lineBreak: false });
  x += cols[2].w;

  // Design No
  doc.fillColor(C.subText).font('Helvetica').fontSize(8)
     .text(item.designNo || '-', x + 4, mid - 5, { width: cols[3].w - 8, align: 'left', lineBreak: false });
  x += cols[3].w;

  // Party
  doc.fillColor(C.text).font('Helvetica-Bold').fontSize(8)
     .text(item.party, x + 4, mid - 5, { width: cols[4].w - 8, align: 'left', lineBreak: false });
  x += cols[4].w;

  // Machine
  const machineColor = item.machineName === 'GRANDO' ? '#0b5394' : item.machineName === 'PRINTDOT' ? '#cc0000' : C.text;
  doc.fillColor(machineColor).font('Helvetica-Bold').fontSize(8)
     .text(item.machineName || 'N/A', x + 2, mid - 5, { width: cols[5].w - 4, align: 'center' });
  x += cols[5].w;

  // Total Mtr
  doc.fillColor(C.accentBlue).font('Helvetica-Bold').fontSize(8)
     .text(fmt(item.totalMtr), x + 2, mid - 5, { width: cols[6].w - 4, align: 'center' });
  x += cols[6].w;

  // Status
  const isDone = item.status === 'Done';
  doc.fillColor(isDone ? C.green : C.subText).font('Helvetica-Bold').fontSize(7.5)
     .text(item.status || 'Pending', x + 2, mid - 5, { width: cols[7].w - 4, align: 'center' });

  return rowH;
};

// ─────────────────────────────────────────────────────────────
// Render the paginated Production report items
// ─────────────────────────────────────────────────────────────
const renderProduction = (doc, items, reportTitle, dateStr, startPageNum, cols) => {
  let y = doc.y + 15;
  let alt = false;
  let pageNum = startPageNum;

  y = drawTableHeader(doc, y, cols);

  items.forEach((item, index) => {
    const rowH = 26;
    if (y + rowH > PAGE_H - 45) {
      doc.addPage();
      pageNum++;
      drawPageHeader(doc, reportTitle, dateStr, pageNum);
      y = 65;
      y = drawTableHeader(doc, y, cols);
    }
    y += drawProductionRow(doc, y, item, index + 1, alt, cols);
    alt = !alt;
  });

  return y;
};

// ─────────────────────────────────────────────────────────────
// Shared: build grouped items from raw db query
// ─────────────────────────────────────────────────────────────
const groupInventoryItems = (rawItems, qtyField = 'currentlyAvailableStock') => {
  const grouped = {};
  let totalQty = 0;
  let totalSell = 0;

  rawItems.forEach(item => {
    const baseSku = item.skuCode ? extractBaseSku(item.skuCode) : item.itemName;
    if (!grouped[baseSku]) {
      grouped[baseSku] = {
        imageUrl: item.imageUrl || '',
        sku: baseSku,
        itemName: item.itemName || baseSku,
        party: item.party || '-',
        sizes: [],
        total: 0,
        totalPurchaseAmount: 0,
        totalSellableAmount: 0,
        purchasePrice: item.purchasePrice || 0,
        salePrice: item.salePrice || 0,
      };
    }
    if (!grouped[baseSku].imageUrl && item.imageUrl) grouped[baseSku].imageUrl = item.imageUrl;
    if (!grouped[baseSku].purchasePrice && item.purchasePrice) grouped[baseSku].purchasePrice = item.purchasePrice;
    if (!grouped[baseSku].salePrice && item.salePrice) grouped[baseSku].salePrice = item.salePrice;

    const qty = item[qtyField] || 0;
    const sizeObj = grouped[baseSku].sizes.find(s => s.size === item.size);
    if (sizeObj) {
      sizeObj.qty += qty;
    } else {
      grouped[baseSku].sizes.push({ size: item.size || 'N/A', qty });
    }
    grouped[baseSku].total += qty;
    grouped[baseSku].totalPurchaseAmount += qty * (item.purchasePrice || 0);
    grouped[baseSku].totalSellableAmount += qty * (item.salePrice || 0);
    totalQty  += qty;
    totalSell += qty * (item.salePrice || 0);
  });

  return {
    totalQty,
    totalSell,
    items: Object.values(grouped).filter(g => g.total > 0).sort((a, b) => a.sku.localeCompare(b.sku)),
  };
};

// ─────────────────────────────────────────────────────────────
// Shared: fast 60s cached SKU -> imageUrl map (avoids per-request regex COLLSCAN)
// ─────────────────────────────────────────────────────────────
let cachedSkuImageMap = null;
let cachedSkuImageMapTime = 0;
let skuImageMapPromise = null;
const SKU_IMAGE_MAP_TTL = 60 * 1000;

const getSkuImageMap = async () => {
  const now = Date.now();
  if (cachedSkuImageMap && (now - cachedSkuImageMapTime < SKU_IMAGE_MAP_TTL)) {
    return cachedSkuImageMap;
  }
  if (skuImageMapPromise) return skuImageMapPromise;

  skuImageMapPromise = (async () => {
    const { normalizeImageUrl, extractApiImageUrl } = require('../utils/imageUrlHelper');
    const [productDocs, masterProducts, designs] = await Promise.all([
      db.InventoryProduct.find(
        {},
        { skuCode: 1, imageUrl: 1, brandCodes: 1, customFieldValues: 1, itemDetailFieldDTOList: 1 }
      ).lean().catch(() => []),
      db.Product ? db.Product.find(
        {},
        { skuCode: 1, imageUrl: 1, brandCodes: 1, customFieldValues: 1, itemDetailFieldDTOList: 1 }
      ).lean().catch(() => []) : Promise.resolve([]),
      db.Design ? db.Design.find(
        {},
        { designNo: 1, designName: 1, imageUrl: 1 }
      ).lean().catch(() => []) : Promise.resolve([])
    ]);

    const imageMap = new Map();
    const registerImg = (key, img) => {
      if (!key || !img) return;
      const k = String(key).trim().toUpperCase();
      if (k && !imageMap.has(k)) imageMap.set(k, img);
    };

    [...productDocs, ...masterProducts].forEach(p => {
      const cleanImg = normalizeImageUrl(extractApiImageUrl(p) || p.imageUrl);
      if (!cleanImg) return;
      if (p.skuCode) {
        registerImg(p.skuCode, cleanImg);
        registerImg(extractBaseSku(p.skuCode), cleanImg);
      }
      if (Array.isArray(p.brandCodes)) {
        p.brandCodes.forEach(bc => {
          const code = typeof bc === 'string' ? bc : (bc?.code || bc?.brandCode);
          if (code) {
            registerImg(code, cleanImg);
            registerImg(extractBaseSku(code), cleanImg);
          }
        });
      }
    });

    designs.forEach(d => {
      const cleanImg = normalizeImageUrl(d?.imageUrl);
      if (!cleanImg) return;
      [d.designName, d.designNo].filter(Boolean).forEach(dn => {
        registerImg(dn, cleanImg);
        const numOnly = String(dn).trim().toUpperCase().replace(/^ED[-_]?/i, '');
        if (numOnly) registerImg(numOnly, cleanImg);
      });
    });

    cachedSkuImageMap = imageMap;
    cachedSkuImageMapTime = Date.now();
    return imageMap;
  })().finally(() => {
    skuImageMapPromise = null;
  });

  return skuImageMapPromise;
};

const enrichImages = async (items) => {
  const needImageItems = items.filter(i => !i.imageUrl);
  if (needImageItems.length === 0) return;

  const imageMap = await getSkuImageMap();

  needImageItems.forEach(item => {
    const sku = (item.sku || item.skuCode || '').trim();
    const fullK = sku.toUpperCase();
    const baseK = extractBaseSku(sku).toUpperCase();
    const coreNum = baseK.replace(/^(?:\d+|[A-Z]{1,4})[-_]/i, '').replace(/[_-]\d+$/, '').trim();
    item.imageUrl =
      imageMap.get(fullK) ||
      imageMap.get(baseK) ||
      (coreNum ? (imageMap.get(coreNum) || imageMap.get(`ED-${coreNum}`)) : '') ||
      '';
  });
};

// ─────────────────────────────────────────────────────────────
// Shared: pre-fetch all images (10 at a time)
// ─────────────────────────────────────────────────────────────
const buildImageCache = async (items) => {
  const uniqueUrls = [...new Set(items.map(i => i.imageUrl).filter(Boolean))].slice(0, 80);
  const cache = {};
  const CHUNK = 10;
  for (let i = 0; i < uniqueUrls.length; i += CHUNK) {
    await Promise.all(uniqueUrls.slice(i, i + CHUNK).map(async url => {
      try {
        cache[url] = await fetchImageBuffer(url);
      } catch (_) {
        cache[url] = null;
      }
    }));
  }
  return cache;
};

// ─────────────────────────────────────────────────────────────
// Render list of items into PDF, returns final pageNum
// ─────────────────────────────────────────────────────────────
const renderItems = (doc, items, imageCache, reportTitle, dateStr, startPageNum, cols, type) => {
  let pageNum = startPageNum;
  let y = doc.y;
  let alt = false;

  if (items.length === 0) {
    doc.fillColor(C.subText).font('Helvetica-Oblique').fontSize(11)
       .text('No data available for this period.', M, y + 14);
    doc.y = y + 40;
    return pageNum;
  }

  y = drawTableHeader(doc, y, cols);

  for (const item of items) {
    const linesCount = Math.max(1, (item.sizes || []).length);
    const rowH = Math.max(52, linesCount * 14 + 16);

    if (y + rowH > PAGE_H - M - 28) {
      doc.addPage();
      pageNum++;
      drawPageHeader(doc, reportTitle, dateStr, pageNum);
      y = 65;
      doc.fillColor(C.subText).font('Helvetica-Oblique').fontSize(8)
         .text('(continued)', M, y);
      y += 14;
      y = drawTableHeader(doc, y, cols);
      alt = false;
    }

    const cacheBuf = item.imageUrl ? imageCache[item.imageUrl] : null;
    y += drawInventoryRow(doc, y, item, cacheBuf, alt, cols, type);
    alt = !alt;
  }

  doc.y = y;
  return pageNum;
};

// ─────────────────────────────────────────────────────────────
// JSON endpoint (legacy, kept for backward compat)
// ─────────────────────────────────────────────────────────────
const getInventoryReport = async (req, res) => {
  try {
    const { dateStart = '', dateEnd = '' } = req.query;
    let inQuery = { party: { $ne: 'Uniware Channel Sync' } };
    let outQuery = {};

    if (dateStart && dateEnd) {
      const start = new Date(dateStart);
      const end   = new Date(dateEnd);
      end.setHours(23, 59, 59, 999);
      inQuery.created_date_time = { $gte: start, $lte: end };
      outQuery.created_date_time = { $gte: start, $lte: end };
    }

    const [currentStockRaw, stockInRaw, stockOutLogs] = await Promise.all([
      db.Inventory.find({ party: { $ne: 'Uniware Channel Sync' } }).lean(),
      db.Inventory.find(inQuery).lean(),
      db.StockOut.find(outQuery).lean(),
    ]);

    const invMap = new Map();
    for (const item of currentStockRaw) {
      if (item.skuCode && !invMap.has(item.skuCode)) {
        invMap.set(item.skuCode, item);
      }
    }
    const missingSkus = [...new Set(stockOutLogs.map((l) => l.skuCode).filter((s) => s && !invMap.has(s)))];
    if (missingSkus.length > 0) {
      const extraInv = await db.Inventory.find({ skuCode: { $in: missingSkus } }).lean();
      for (const item of extraInv) {
        if (item.skuCode && !invMap.has(item.skuCode)) {
          invMap.set(item.skuCode, item);
        }
      }
    }

    const stockOutRaw = stockOutLogs.map((log) => {
      const inv = invMap.get(log.skuCode);
      return {
        ...log,
        itemName: inv?.itemName || 'Unknown',
        size: inv?.size || 'N/A',
        imageUrl: inv?.imageUrl || '',
        salePrice: inv?.salePrice || 0,
        purchasePrice: inv?.purchasePrice || 0,
        qty: log.qtyOut,
      };
    });

    res.json({ currentStock: groupInventoryItems(currentStockRaw), stockIn: groupInventoryItems(stockInRaw, 'qty'), stockOut: groupInventoryItems(stockOutRaw, 'qty') });
  } catch (error) {
    logger.error('Inventory JSON error: %o', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
};

// ─────────────────────────────────────────────────────────────
// 1. STOCK VALUE REPORT PDF — current stock snapshot
// ─────────────────────────────────────────────────────────────
const isWritableStream = (obj) => {
  return obj && typeof obj === 'object' && typeof obj.write === 'function' && typeof obj.on === 'function';
};

const downloadStockValuePdf = async (req, res, targetStreamOverride = null) => {
  try {
    const { dateStart = '', dateEnd = '' } = req.query;
    const dateStr = dateStart && dateEnd ? `${dateStart}  →  ${dateEnd}` : `As of ${new Date().toLocaleDateString('en-IN')}`;
    logger.info('Generating Stock Value PDF');

    const streamTarget = isWritableStream(targetStreamOverride) ? targetStreamOverride : null;
    const query = { party: { $ne: 'Uniware Channel Sync' } };
    const count = streamTarget ? 0 : await db.Inventory.countDocuments(query);
    if (!streamTarget && count > 5000) {
      logger.info(`Stock value dataset is large (${count} rows > 5,000 threshold). Offloading to async job queue.`);
      const enqueued = await asyncJobQueue.enqueue('STOCK_VALUE_PDF', { dateStart, dateEnd, count }, async (job, updateProgress) => {
        const reportsDir = ensureReportsDir();
        const filePath = path.join(reportsDir, `${job.jobId}.pdf`);
        const fileStream = fs.createWriteStream(filePath);
        await downloadStockValuePdf(req, res, fileStream);
        registerJobArtifact(job.jobId, filePath);
        return `/v1/jobs/${job.jobId}/download`;
      });

      return res.status(202).json({
        success: true,
        code: 'JOB_ACCEPTED',
        jobId: enqueued.jobId,
        status: enqueued.status,
        message: `Stock Value report contains ${count.toLocaleString('en-IN')} rows and is being generated in the background. Download will start automatically once ready.`
      });
    }

    const raw = await db.Inventory.find(query).lean();
    const { totalQty, totalSell, items } = groupInventoryItems(raw, 'currentlyAvailableStock');

    await enrichImages(items);
    const imageCache = await buildImageCache(items);

    const doc = new PDFDocument({ margin: M, size: 'A4', bufferPages: true,
      info: { Title: 'Elite Edition Stock Value Report', Author: 'Elite Edition ERP' }
    });
    doc.on('pageAdded', () => drawPunchGuide(doc));
    drawPunchGuide(doc);
    if (!streamTarget) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="Stock_Value_Report_${dateStart || 'today'}.pdf"`);
      doc.pipe(res);
    } else {
      doc.pipe(streamTarget);
    }

    drawPageHeader(doc, 'Stock Value Report', dateStr, 1);
    let y = 65;
    y = drawSummaryCards(doc, y, [
      { label: 'Total SKUs',      value: fmtN(items.length) },
      { label: 'Total Stock',     value: fmtN(totalQty) },
      { label: 'Inventory Value', value: fmt(totalSell) },
    ]);
    doc.y = y;

    renderItems(doc, items, imageCache, 'Stock Value Report', dateStr, 1, COLS_VALUE, 'value');
    drawFooters(doc);
    doc.end();
    if (streamTarget) {
      await new Promise((resolve, reject) => {
        streamTarget.on('finish', resolve);
        streamTarget.on('close', resolve);
        streamTarget.on('error', reject);
      });
    }
    logger.info('Stock Value PDF complete.');
  } catch (err) {
    logger.error('Stock Value PDF error: %o', err);
    if (!res.headersSent) res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
};

// ─────────────────────────────────────────────────────────────
// 2. STOCK INWARD REPORT PDF — items received in date range
// ─────────────────────────────────────────────────────────────
const downloadStockInwardPdf = async (req, res, targetStreamOverride = null) => {
  try {
    const { dateStart = '', dateEnd = '' } = req.query;
    let query = { party: { $ne: 'Uniware Channel Sync' } };

    if (dateStart && dateEnd) {
      const start = new Date(dateStart);
      const end   = new Date(dateEnd);
      end.setHours(23, 59, 59, 999);
      query.created_date_time = { $gte: start, $lte: end };
    }

    const dateStr = dateStart && dateEnd ? `${dateStart}  →  ${dateEnd}` : `All Time Stock Inward`;
    logger.info('Generating Stock Inward PDF %s', dateStr);

    const streamTarget = isWritableStream(targetStreamOverride) ? targetStreamOverride : null;
    const count = streamTarget ? 0 : await db.Inventory.countDocuments(query);
    if (!streamTarget && count > 5000) {
      logger.info(`Stock inward dataset is large (${count} rows > 5,000 threshold). Offloading to async job queue.`);
      const enqueued = await asyncJobQueue.enqueue('STOCK_INWARD_PDF', { dateStart, dateEnd, count }, async (job, updateProgress) => {
        const reportsDir = ensureReportsDir();
        const filePath = path.join(reportsDir, `${job.jobId}.pdf`);
        const fileStream = fs.createWriteStream(filePath);
        await downloadStockInwardPdf(req, res, fileStream);
        registerJobArtifact(job.jobId, filePath);
        return `/v1/jobs/${job.jobId}/download`;
      });

      return res.status(202).json({
        success: true,
        code: 'JOB_ACCEPTED',
        jobId: enqueued.jobId,
        status: enqueued.status,
        message: `Stock inward report contains ${count.toLocaleString('en-IN')} rows and is being generated in the background. Download will start automatically once ready.`
      });
    }

    const raw = await db.Inventory.find(query).lean();
    const { totalQty, items } = groupInventoryItems(raw, 'qty');
    const totalPurchase = items.reduce((s, i) => s + i.totalPurchaseAmount, 0);

    await enrichImages(items);
    const imageCache = await buildImageCache(items);

    const doc = new PDFDocument({ margin: M, size: 'A4', bufferPages: true,
      info: { Title: 'Elite Edition Stock Inward Report', Author: 'Elite Edition ERP' }
    });
    doc.on('pageAdded', () => drawPunchGuide(doc));
    drawPunchGuide(doc);
    if (!streamTarget) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="Stock_Inward_Report_${dateStart || 'AllTime'}.pdf"`);
      doc.pipe(res);
    } else {
      doc.pipe(streamTarget);
    }

    drawPageHeader(doc, 'Stock Inward Report', dateStr, 1);
    let y = 65;
    y = drawSummaryCards(doc, y, [
      { label: 'SKUs Received',   value: fmtN(items.length) },
      { label: 'Total Units In',  value: fmtN(totalQty) },
      { label: 'Purchase Total',  value: fmt(totalPurchase) },
    ]);
    doc.y = y;

    renderItems(doc, items, imageCache, 'Stock Inward Report', dateStr, 1, COLS_INWARD, 'inward');
    drawFooters(doc);
    doc.end();
    if (streamTarget) {
      await new Promise((resolve, reject) => {
        streamTarget.on('finish', resolve);
        streamTarget.on('close', resolve);
        streamTarget.on('error', reject);
      });
    }
    logger.info('Stock Inward PDF complete.');
  } catch (err) {
    logger.error('Stock Inward PDF error: %o', err);
    if (!res.headersSent) res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
};

// ─────────────────────────────────────────────────────────────
// 3. STOCK OUTWARD REPORT PDF — items dispatched in date range
// ─────────────────────────────────────────────────────────────
const downloadStockOutwardPdf = async (req, res, targetStreamOverride = null) => {
  try {
    const { dateStart = '', dateEnd = '' } = req.query;
    let query = {};

    if (dateStart && dateEnd) {
      const start = new Date(dateStart);
      const end   = new Date(dateEnd);
      end.setHours(23, 59, 59, 999);
      query.created_date_time = { $gte: start, $lte: end };
    }

    const dateStr = dateStart && dateEnd ? `${dateStart}  →  ${dateEnd}` : `All Time Stock Outward`;
    logger.info('Generating Stock Outward PDF %s', dateStr);

    const streamTarget = isWritableStream(targetStreamOverride) ? targetStreamOverride : null;
    const count = streamTarget ? 0 : await db.StockOut.countDocuments(query);
    if (!streamTarget && count > 5000) {
      logger.info(`Stock outward dataset is large (${count} rows > 5,000 threshold). Offloading to async job queue.`);
      const enqueued = await asyncJobQueue.enqueue('STOCK_OUTWARD_PDF', { dateStart, dateEnd, count }, async (job, updateProgress) => {
        const reportsDir = ensureReportsDir();
        const filePath = path.join(reportsDir, `${job.jobId}.pdf`);
        const fileStream = fs.createWriteStream(filePath);
        await downloadStockOutwardPdf(req, res, fileStream);
        registerJobArtifact(job.jobId, filePath);
        return `/v1/jobs/${job.jobId}/download`;
      });

      return res.status(202).json({
        success: true,
        code: 'JOB_ACCEPTED',
        jobId: enqueued.jobId,
        status: enqueued.status,
        message: `Stock outward report contains ${count.toLocaleString('en-IN')} rows and is being generated in the background. Download will start automatically once ready.`
      });
    }

    const stockOutLogs = await db.StockOut.find(query).lean();

    // High-performance batch join with Inventory to eliminate N+1 latency & timeout crashes
    const skuList = [...new Set(stockOutLogs.map(l => l.skuCode).filter(Boolean))];
    const invDocs = skuList.length > 0 ? await db.Inventory.find({ skuCode: { $in: skuList } }).lean() : [];
    const invMap = {};
    invDocs.forEach(inv => {
      if (!invMap[inv.skuCode]) invMap[inv.skuCode] = inv;
    });

    const raw = stockOutLogs.map(log => {
      const inv = invMap[log.skuCode];
      return {
        ...log,
        itemName:     inv?.itemName     || log.skuCode || 'Unknown',
        size:         inv?.size         || log.size    || 'N/A',
        imageUrl:     inv?.imageUrl     || '',
        salePrice:    inv?.salePrice    || 0,
        purchasePrice:inv?.purchasePrice|| 0,
        qty:          log.qtyOut        || 0,
      };
    });

    const { totalQty, totalSell, items } = groupInventoryItems(raw, 'qty');
    const totalPurchase = items.reduce((s, i) => s + i.totalPurchaseAmount, 0);
    const totalProfit   = totalSell - totalPurchase;

    await enrichImages(items);
    const imageCache = await buildImageCache(items);

    const doc = new PDFDocument({ margin: M, size: 'A4', bufferPages: true,
      info: { Title: 'Elite Edition Stock Outward Report', Author: 'Elite Edition ERP' }
    });
    doc.on('pageAdded', () => drawPunchGuide(doc));
    drawPunchGuide(doc);
    if (!streamTarget) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="Stock_Outward_Report_${dateStart || 'AllTime'}.pdf"`);
      doc.pipe(res);
    } else {
      doc.pipe(streamTarget);
    }

    drawPageHeader(doc, 'Stock Outward Report', dateStr, 1);
    let y = 65;
    y = drawSummaryCards(doc, y, [
      { label: 'SKUs Dispatched', value: fmtN(items.length) },
      { label: 'Total Units Out', value: fmtN(totalQty) },
      { label: 'Sell Revenue',    value: fmt(totalSell), color: C.accentBlue },
      { label: 'Est. Profit',     value: fmt(totalProfit), color: totalProfit >= 0 ? C.green : C.red },
    ]);
    doc.y = y;

    renderItems(doc, items, imageCache, 'Stock Outward Report', dateStr, 1, COLS_OUTWARD, 'outward');
    drawFooters(doc);
    doc.end();
    if (streamTarget) {
      await new Promise((resolve, reject) => {
        streamTarget.on('finish', resolve);
        streamTarget.on('close', resolve);
        streamTarget.on('error', reject);
      });
    }
    logger.info('Stock Outward PDF complete.');
  } catch (err) {
    logger.error('Stock Outward PDF error: %o', err);
    if (!res.headersSent) res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
};

// ─────────────────────────────────────────────────────────────
// 4. RETURNS REPORT PDF — returns logged in date range
// ─────────────────────────────────────────────────────────────
const downloadReturnsReportPdf = async (req, res) => {
  try {
    const { dateStart = '', dateEnd = '' } = req.query;
    const dateStr = dateStart && dateEnd ? `${dateStart}  →  ${dateEnd}` : `All Time Returns`;
    logger.info('Generating Returns Report PDF %s → %s', dateStart, dateEnd);

    let query = {};
    if (dateStart && dateEnd) {
      const start = new Date(dateStart);
      const end   = new Date(dateEnd);
      end.setHours(23, 59, 59, 999);
      query.createdAt = { $gte: start, $lte: end };
    }

    const items = await db.ReturnRecord.find(query).sort({ createdAt: -1 }).lean();
    
    let totalQty = 0;
    let rtoQty = 0;
    let customerReturnQty = 0;
    
    items.forEach(item => {
      totalQty += item.quantity;
      if (item.returnType === 'RTO') rtoQty += item.quantity;
      if (item.returnType === 'CUSTOMER_RETURN') customerReturnQty += item.quantity;
    });

    const doc = new PDFDocument({ margin: M, size: 'A4', bufferPages: true,
      info: { Title: 'Elite Edition Returns Report', Author: 'Elite Edition ERP' }
    });
    doc.on('pageAdded', () => drawPunchGuide(doc));
    drawPunchGuide(doc);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Returns_Report_${dateStart || 'AllTime'}.pdf"`);
    doc.pipe(res);

    drawPageHeader(doc, 'Returns Log Report', dateStr, 1);
    let y = 65;
    y = drawSummaryCards(doc, y, [
      { label: 'Total Returns',     value: fmtN(items.length) },
      { label: 'RTO Items',         value: fmtN(rtoQty) },
      { label: 'Customer Returns',  value: fmtN(customerReturnQty) },
    ]);
    doc.y = y;

    if (items.length === 0) {
      doc.y += 30;
      doc.fillColor(C.subText).font('Helvetica-Bold').fontSize(12).text('No returns logged for this period.', { align: 'center' });
    } else {
      renderReturns(doc, items, 'Returns Log Report', dateStr, 1, COLS_RETURNS);
    }
    
    drawFooters(doc);
    doc.end();
    logger.info('Returns PDF complete.');
  } catch (err) {
    logger.error('Returns PDF error: %o', err);
    if (!res.headersSent) res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
};

// ─────────────────────────────────────────────────────────────
// 5. MACHINE PRODUCTION REPORT PDF — job card logging
// ─────────────────────────────────────────────────────────────
const downloadMachineProductionReportPdf = async (req, res) => {
  try {
    const { dateStart = '', dateEnd = '' } = req.query;
    const dateStr = dateStart && dateEnd ? `${dateStart}  →  ${dateEnd}` : `All Time Production`;
    logger.info('Generating Production Report PDF %s → %s', dateStart, dateEnd);

    let query = {};
    let logQuery = {};
    if (dateStart && dateEnd) {
      query.date = { $gte: dateStart, $lte: dateEnd };
      const start = new Date(dateStart);
      const end = new Date(dateEnd);
      end.setHours(23, 59, 59, 999);
      logQuery.date = { $gte: start, $lte: end };
    }

    const items = await db.JobCard.find(query).sort({ created_date_time: -1 }).lean();
    const printLogs = await db.JobPrintLog.find(logQuery).sort({ date: -1 }).lean();

    if (printLogs.length > 0) {
      printLogs.forEach(l => {
        items.push({
          jobNo: l.jobNo,
          machineName: l.machineName,
          pass: l.pass,
          totalMtr: l.meters,
          date: l.date ? new Date(l.date).toLocaleDateString('en-IN') : '',
          status: `${l.shift || 'Log'} (${l.pass || 'Run'})`
        });
      });
    }
    
    let totalMtrs = 0;
    let grandoMtrs = 0;
    let printdotMtrs = 0;
    let completedCards = 0;
    
    items.forEach(item => {
      const mtr = Number(item.totalMtr) || 0;
      totalMtrs += mtr;
      if (item.machineName && item.machineName.toUpperCase().includes('GRANDO')) grandoMtrs += mtr;
      if (item.machineName && item.machineName.toUpperCase().includes('PRINTDOT')) printdotMtrs += mtr;
      if (item.status === 'Done' || item.status.includes('Log')) completedCards += 1;
    });

    const doc = new PDFDocument({ margin: M, size: 'A4', bufferPages: true,
      info: { Title: 'Elite Edition Machine Production Report', Author: 'Elite Edition ERP' }
    });
    doc.on('pageAdded', () => drawPunchGuide(doc));
    drawPunchGuide(doc);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Machine_Production_Report_${dateStart || 'AllTime'}.pdf"`);
    doc.pipe(res);

    drawPageHeader(doc, 'Machine Production Report', dateStr, 1);
    let y = 65;
    y = drawSummaryCards(doc, y, [
      { label: 'Total Cards / Done', value: `${items.length} / ${completedCards}` },
      { label: 'GRANDO Mtr',         value: fmt(grandoMtrs), color: '#0b5394' },
      { label: 'PRINTDOT Mtr',       value: fmt(printdotMtrs), color: '#cc0000' },
      { label: 'Total Mtr',          value: fmt(totalMtrs), color: C.green },
    ]);
    doc.y = y;

    if (items.length === 0) {
      doc.y += 30;
      doc.fillColor(C.subText).font('Helvetica-Bold').fontSize(12).text('No production logged for this period.', { align: 'center' });
    } else {
      renderProduction(doc, items, 'Machine Production Report', dateStr, 1, COLS_PRODUCTION);
    }
    
    drawFooters(doc);
    doc.end();
    logger.info('Production PDF complete.');
  } catch (err) {
    logger.error('Production PDF error: %o', err);
    if (!res.headersSent) res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
};

const getStockValueData = async (req, res) => {
  try {
    const { facility } = req.query;
    let query = { party: { $ne: 'Uniware Channel Sync' } };

    if (facility && facility !== 'All') {
      query.facility = facility;
    }

    const raw = await db.Inventory.find(query).lean();
    // Enrich missing ₹0 purchasePrice from Product / InventoryProduct catalog costPrice / basePrice (C-039)
    const zeroSkus = [...new Set(raw.filter(r => !(Number(r.purchasePrice) > 0) && r.skuCode).map(r => r.skuCode))];
    const costBySku = new Map();
    if (zeroSkus.length > 0) {
      const [invProds, catProds] = await Promise.all([
        db.InventoryProduct ? db.InventoryProduct.find({ skuCode: { $in: zeroSkus } }, { skuCode: 1, basePrice: 1, costPrice: 1 }).lean() : [],
        db.Product ? db.Product.find({ skuCode: { $in: zeroSkus } }, { skuCode: 1, basePrice: 1, costPrice: 1 }).lean() : []
      ]);
      [...catProds, ...invProds].forEach(p => {
        const c = Number(p?.costPrice || p?.basePrice || 0);
        if (p?.skuCode && c > 0 && !costBySku.has(p.skuCode.toUpperCase())) {
          costBySku.set(p.skuCode.toUpperCase(), c);
        }
      });
    }
    const enrichedRaw = raw.map(r => {
      if (Number(r.purchasePrice) > 0) return r;
      const fallbackCost = costBySku.get(String(r.skuCode || '').toUpperCase()) || 0;
      return fallbackCost > 0 ? { ...r, purchasePrice: fallbackCost, isEstimatedCost: true } : r;
    });

    const { totalQty, totalSell, items } = groupInventoryItems(enrichedRaw, 'currentlyAvailableStock');
    const totalPurchase = items.reduce((sum, it) => sum + (Number(it.totalPurchaseAmount) || 0), 0);
    const zeroCostCount = items.filter(it => !(Number(it.purchasePrice) > 0)).length;
    await enrichImages(items);
    res.json({
      totalQty,
      totalPurchase: Math.round(totalPurchase * 100) / 100,
      totalSell,
      totalValue: totalPurchase > 0 ? Math.round(totalPurchase * 100) / 100 : totalSell,
      zeroCostCount,
      uniqueSkus: items.length,
      items
    });
  } catch (err) {
    logger.error('getStockValueData error: %o', err);
    res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
};

// Short-lived in-memory cache + in-flight coalescing for stock inward/outward reports
const stockReportCache = new Map();
const stockReportInFlight = new Map();
const STOCK_REPORT_CACHE_TTL = 3 * 1000;

const getStockInwardData = async (req, res) => {
  try {
    const { dateStart = '', dateEnd = '', facility } = req.query;
    const cacheKey = `inward::${dateStart}::${dateEnd}::${facility || 'All'}`;
    const cached = stockReportCache.get(cacheKey);
    if (cached && (Date.now() - cached.time < STOCK_REPORT_CACHE_TTL)) {
      return res.json(cached.payload);
    }

    if (stockReportInFlight.has(cacheKey)) {
      const payload = await stockReportInFlight.get(cacheKey);
      return res.json(payload);
    }

    const work = (async () => {
      let query = { party: { $ne: 'Uniware Channel Sync' } };

      if (facility && facility !== 'All') {
        query.facility = facility;
      }

      if (dateStart && dateEnd) {
        const start = new Date(dateStart);
        const end   = new Date(dateEnd);
        end.setHours(23, 59, 59, 999);
        query.created_date_time = { $gte: start, $lte: end };
      }

      const raw = await db.Inventory.find(query).sort({ created_date_time: -1 }).lean();
      let totalQty = 0;
      let totalPurchase = 0;
      const byFacility = {};

      const items = raw.map(item => {
        const qty = Number(item.qty || item.currentlyAvailableStock || 0);
        const buyPrice = Number(item.purchasePrice || 0);
        const purchaseVal = qty * buyPrice;
        const facName = item.facility || 'Pankhudi';

        totalQty += qty;
        totalPurchase += purchaseVal;
        byFacility[facName] = (byFacility[facName] || 0) + qty;

        return {
          _id: item._id,
          id: item._id,
          created_date_time: item.created_date_time || item.createdAt,
          skuCode: item.skuCode,
          sku: item.skuCode,
          itemName: item.itemName || item.skuCode,
          party: item.party || 'N/A',
          facility: facName,
          challanNo: item.challanNo || '',
          size: item.size || 'N/A',
          sizes: [{ size: item.size || 'N/A', qty }],
          qty: qty,
          total: qty,
          purchasePrice: buyPrice,
          totalPurchaseAmount: purchaseVal,
          salePrice: Number(item.salePrice || 0),
          imageUrl: item.imageUrl || '',
        };
      });

      await enrichImages(items);
      const payload = { totalQty, totalPurchase, byFacility, items };
      stockReportCache.set(cacheKey, { payload, time: Date.now() });
      if (stockReportCache.size > 40) {
        const oldest = stockReportCache.keys().next().value;
        if (oldest) stockReportCache.delete(oldest);
      }
      return payload;
    })().finally(() => {
      stockReportInFlight.delete(cacheKey);
    });

    stockReportInFlight.set(cacheKey, work);
    const payload = await work;
    res.json(payload);
  } catch (err) {
    logger.error('getStockInwardData error: %o', err);
    res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
};

const getStockOutwardData = async (req, res) => {
  try {
    const { dateStart = '', dateEnd = '', facility } = req.query;
    const cacheKey = `outward::${dateStart}::${dateEnd}::${facility || 'All'}`;
    const cached = stockReportCache.get(cacheKey);
    if (cached && (Date.now() - cached.time < STOCK_REPORT_CACHE_TTL)) {
      return res.json(cached.payload);
    }

    if (stockReportInFlight.has(cacheKey)) {
      const payload = await stockReportInFlight.get(cacheKey);
      return res.json(payload);
    }

    const work = (async () => {
      let query = {};

      if (facility && facility !== 'All') {
        query.facility = facility;
      }

      if (dateStart && dateEnd) {
        const start = new Date(dateStart);
        const end   = new Date(dateEnd);
        end.setHours(23, 59, 59, 999);
        query.created_date_time = { $gte: start, $lte: end };
      }

      const stockOutLogs = await db.StockOut.find(query).sort({ created_date_time: -1 }).lean();
      const uniqueSkus = [...new Set(stockOutLogs.map(l => l.skuCode).filter(Boolean))];
      const [invDocs, catProds] = await Promise.all([
        uniqueSkus.length > 0
          ? db.Inventory.find(
              { skuCode: { $in: uniqueSkus } },
              { skuCode: 1, itemName: 1, party: 1, facility: 1, size: 1, purchasePrice: 1, salePrice: 1, imageUrl: 1 }
            ).lean()
          : [],
        uniqueSkus.length > 0 && db.Product
          ? db.Product.find(
              { skuCode: { $in: uniqueSkus } },
              { skuCode: 1, basePrice: 1, costPrice: 1, price: 1, description: 1 }
            ).lean()
          : []
      ]);
      const invMap = new Map();
      invDocs.forEach(doc => {
        if (doc?.skuCode && !invMap.has(doc.skuCode)) invMap.set(doc.skuCode, doc);
      });
      const catMap = new Map();
      catProds.forEach(p => {
        if (p?.skuCode && !catMap.has(p.skuCode.toUpperCase())) catMap.set(p.skuCode.toUpperCase(), p);
      });

      let totalQty = 0;
      let totalPurchase = 0;
      let totalSell = 0;
      const byFacility = {};

      const items = [];
      for (const log of stockOutLogs) {
        const inv = invMap.get(log.skuCode);
        const cat = catMap.get(String(log.skuCode || '').toUpperCase());
        const rawQty = Number(log.qtyOut || 1);
        const isReturnAdjustment = rawQty < 0;
        const absQty = Math.abs(rawQty);
        const buyPrice = Number(log.purchasePrice || inv?.purchasePrice || cat?.costPrice || cat?.basePrice || 0);
        const sellPrice = Number(log.salePrice || inv?.salePrice || cat?.price || 0);
        const buyVal = rawQty * buyPrice;
        const sellVal = rawQty * sellPrice;
        const facName = log.facility || inv?.facility || 'Pankhudi';

        totalQty += rawQty;
        totalPurchase += buyVal;
        totalSell += sellVal;
        byFacility[facName] = (byFacility[facName] || 0) + rawQty;

        items.push({
          _id: log._id,
          id: log._id,
          created_date_time: log.created_date_time || log.createdAt,
          skuCode: log.skuCode,
          sku: log.skuCode,
          itemName: inv?.itemName || cat?.description || log.skuCode || 'Unknown',
          party: log.party || inv?.party || 'N/A',
          facility: facName,
          size: inv?.size || log.size || 'N/A',
          sizes: [{ size: inv?.size || log.size || 'N/A', qty: isReturnAdjustment ? absQty : rawQty }],
          qty: rawQty,
          total: rawQty,
          isReturnAdjustment,
          purchasePrice: buyPrice,
          totalPurchaseAmount: Math.round(buyVal * 100) / 100,
          salePrice: sellPrice,
          totalSellableAmount: Math.round(sellVal * 100) / 100,
          profit: buyPrice > 0 ? Math.round((sellVal - buyVal) * 100) / 100 : 0,
          costMissing: buyPrice <= 0,
          imageUrl: inv?.imageUrl || '',
        });
      }

      const totalProfit = totalSell - totalPurchase;
      await enrichImages(items);

      const payload = { totalQty, totalSell, totalPurchase, totalProfit, byFacility, items };
      stockReportCache.set(cacheKey, { payload, time: Date.now() });
      if (stockReportCache.size > 40) {
        const oldest = stockReportCache.keys().next().value;
        if (oldest) stockReportCache.delete(oldest);
      }
      return payload;
    })().finally(() => {
      stockReportInFlight.delete(cacheKey);
    });

    stockReportInFlight.set(cacheKey, work);
    const payload = await work;
    res.json(payload);
  } catch (err) {
    logger.error('getStockOutwardData error: %o', err);
    res.status(500).json({ error: 'Internal Server Error', details: err.message });
  }
};

module.exports = {
  getInventoryReport,
  downloadStockValuePdf,
  downloadStockInwardPdf,
  downloadStockOutwardPdf,
  downloadReturnsReportPdf,
  downloadMachineProductionReportPdf,
  getStockValueData,
  getStockInwardData,
  getStockOutwardData,
};
