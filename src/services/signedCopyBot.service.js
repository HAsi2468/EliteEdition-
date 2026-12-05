const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const sharp = require('sharp');
const mongoose = require('mongoose');
const BillingInvoice = require('../db/models/billingInvoice.model');
const FabricChallan = require('../db/models/fabricChallan.model');
const BillingPurchase = require('../db/models/billingPurchase.model');
const { ChatRoom, ChatMessage, user: User } = require('../db/models');
const { dispatchChatMessage } = require('../controllers/chatController');
const logger = require('../config/logger');

const execFileAsync = promisify(execFile);

const SIGNATURED_COPY_GROUP_NAME = 'Signatured Copy';
const DEFAULT_OWNER_EMAIL = 'harshitsidapara2468@gmail.com';
const DEFAULT_OWNER_ID = '6a3117fd0c36d0a94603e8fe';

/**
 * Resolve the primary owner (Harshit) ObjectId for group creation & system bot messages.
 */
async function resolveOwnerUser() {
  try {
    let owner = await User.findById(DEFAULT_OWNER_ID).select('_id name email').lean();
    if (!owner) {
      owner = await User.findOne({ email: DEFAULT_OWNER_EMAIL }).select('_id name email').lean();
    }
    if (!owner) {
      owner = await User.findOne({ isMainAdmin: true }).select('_id name email').lean();
    }
    return owner || { _id: new mongoose.Types.ObjectId(DEFAULT_OWNER_ID), name: 'Harshit Sidapara (HASI)' };
  } catch (err) {
    return { _id: new mongoose.Types.ObjectId(DEFAULT_OWNER_ID), name: 'Harshit Sidapara (HASI)' };
  }
}

/**
 * Ensure the "Signatured Copy" group exists with ONLY the owner as a member initially.
 */
async function ensureSignaturedCopyGroup() {
  let room = await ChatRoom.findOne({
    name: SIGNATURED_COPY_GROUP_NAME,
    type: 'group',
    isArchived: { $ne: true }
  });

  if (!room) {
    const owner = await resolveOwnerUser();
    room = await ChatRoom.create({
      name: SIGNATURED_COPY_GROUP_NAME,
      type: 'group',
      e2eeEnabled: false,
      members: [owner._id],
      admins: [owner._id],
      createdBy: owner._id,
      lastSeq: 0,
      unreadBy: []
    });
    logger.info(`[SignedCopyBot] Created group "${SIGNATURED_COPY_GROUP_NAME}" (${room._id}) with owner ${owner.email || owner._id}`);
  }
  return room;
}

/**
 * Post a bot reply into the "Signatured Copy" group and dispatch over WebSocket/Push.
 */
async function postToSignaturedCopyGroup({ content, replyTo = null, io = null }) {
  try {
    const room = await ensureSignaturedCopyGroup();
    const owner = await resolveOwnerUser();
    const updatedRoom = await ChatRoom.findByIdAndUpdate(
      room._id,
      { $inc: { lastSeq: 1 }, updatedAt: new Date() },
      { new: true }
    );

    const newMessage = await ChatMessage.create({
      roomId: room._id,
      senderId: owner._id,
      senderName: 'Signatured Copy Bot',
      content: String(content || '').trim(),
      replyTo: replyTo || null,
      type: 'text',
      msgType: 'human',
      priority: 'normal',
      readBy: [],
      createdAt: new Date(),
      roomSeq: updatedRoom?.lastSeq || 1
    });

    const populatedMessage = await ChatMessage.findById(newMessage._id)
      .populate('senderId', 'name username email role')
      .populate({
        path: 'replyTo',
        populate: { path: 'senderId', select: 'name username email' }
      });

    const activeIo = io || global.io;
    if (activeIo) {
      await dispatchChatMessage({
        io: activeIo,
        roomId: String(room._id),
        populatedMessage,
        targetRoom: updatedRoom || room,
        senderId: 'signatured-copy-bot',
        rawContent: content,
        priority: 'normal'
      }).catch((err) => logger.warn('[SignedCopyBot] dispatchChatMessage warning:', err.message));
    }

    return newMessage;
  } catch (err) {
    logger.error('[SignedCopyBot] postToSignaturedCopyGroup error:', err);
    return null;
  }
}

/**
 * Download or load an attachment buffer from URL (R2 / HTTP / local /uploads).
 */
async function fetchAttachmentBuffer(attachmentUrl) {
  if (!attachmentUrl) throw new Error('Empty attachment URL');
  const cleanUrl = String(attachmentUrl).trim();

  if (cleanUrl.startsWith('/uploads/') || cleanUrl.startsWith('uploads/')) {
    const localPath = path.join(process.cwd(), cleanUrl.replace(/^\/+/, ''));
    return fs.promises.readFile(localPath);
  }

  if (cleanUrl.startsWith('data:')) {
    const base64Data = cleanUrl.split(',')[1];
    return Buffer.from(base64Data, 'base64');
  }

  const response = await fetch(cleanUrl);
  if (!response.ok) {
    throw new Error(`Failed to download attachment (${response.status})`);
  }
  const arrBuf = await response.arrayBuffer();
  return Buffer.from(arrBuf);
}

/**
 * Auto-crop white/light paper region from dark desk/table background.
 * Boosts OCR text clarity and prevents background reflections from polluting signature ink checks.
 */
async function autoCropPaper(imageBuffer) {
  try {
    const baseBuf = await sharp(imageBuffer).rotate().toBuffer();
    const fullMeta = await sharp(baseBuf).metadata();
    const fullW = fullMeta.width || 0;
    const fullH = fullMeta.height || 0;
    if (!fullW || !fullH) return baseBuf;

    const { data, info } = await sharp(baseBuf)
      .resize(400, null, { withoutEnlargement: true })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const { width: w, height: h, channels: c } = info;
    const rowBright = new Uint16Array(h);
    const colBright = new Uint16Array(w);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * c;
        if (data[i] > 135 && data[i + 1] > 135 && data[i + 2] > 135) {
          rowBright[y]++;
          colBright[x]++;
        }
      }
    }

    let top = 0;
    while (top < h && rowBright[top] < w * 0.18) top++;
    let bottom = h - 1;
    while (bottom > top && rowBright[bottom] < w * 0.18) bottom--;
    let left = 0;
    while (left < w && colBright[left] < h * 0.18) left++;
    let right = w - 1;
    while (right > left && colBright[right] < h * 0.18) right--;

    const cropWFrac = (right - left + 1) / w;
    const cropHFrac = (bottom - top + 1) / h;

    // Only crop if we found a meaningful paper region (45%-95% of frame)
    if (cropWFrac >= 0.45 && cropHFrac >= 0.45 && (cropWFrac < 0.94 || cropHFrac < 0.94)) {
      const padX = Math.floor(fullW * 0.015);
      const padY = Math.floor(fullH * 0.015);
      const extractLeft = Math.max(0, Math.floor((left / w) * fullW) - padX);
      const extractTop = Math.max(0, Math.floor((top / h) * fullH) - padY);
      const extractRight = Math.min(fullW, Math.ceil(((right + 1) / w) * fullW) + padX);
      const extractBottom = Math.min(fullH, Math.ceil(((bottom + 1) / h) * fullH) + padY);
      const extractW = extractRight - extractLeft;
      const extractH = extractBottom - extractTop;

      if (extractW > 100 && extractH > 100) {
        return await sharp(baseBuf)
          .extract({ left: extractLeft, top: extractTop, width: extractW, height: extractH })
          .toBuffer();
      }
    }
    return baseBuf;
  } catch (err) {
    logger.warn('[SignedCopyBot] autoCropPaper skipped:', err.message);
    return await sharp(imageBuffer).rotate().toBuffer();
  }
}

/**
 * Run local Tesseract OCR on an already EXIF-normalized buffer at a given rotation angle (0, 90, 180, 270).
 */
async function runTesseractAtAngle(baseBuf, angle = 0) {
  const tmpFile = path.join(
    os.tmpdir(),
    `sc_ocr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.png`
  );
  try {
    let pipeline = sharp(baseBuf);
    if (angle !== 0) {
      pipeline = pipeline.rotate(angle);
    }
    await pipeline
      .resize(1800, null, { withoutEnlargement: false })
      .grayscale()
      .normalize()
      .png()
      .toFile(tmpFile);

    const { stdout } = await execFileAsync('tesseract', [tmpFile, 'stdout', '--psm', '6'], {
      timeout: 15000,
      maxBuffer: 4 * 1024 * 1024
    });
    return stdout || '';
  } finally {
    fs.promises.unlink(tmpFile).catch(() => {});
  }
}

/**
 * Extract Invoice Number, Challan No, Date, Amount, Purchase/Bill No, and Page Info from OCR/PDF text.
 */
function parseDocumentMetadataFromText(text) {
  if (!text) return { invoiceNo: null, challanNo: null, numericChallanNo: null, purchaseNo: null, dateIso: null, amount: null, pageInfo: null };

  const normalizePrefix = (raw) => {
    const p = String(raw || '').toUpperCase().trim();
    if (p === 'FDP' || p === 'EDF' || p === 'EOP') return 'EDP';
    return p;
  };

  // 1. Invoice Number (e.g. EDP/26-27/575)
  const strictPattern = /\b(EDP|FDP|EDF|EE|EF|SO|EW|YJ|ES|EXEDP|EON)\s*[\/\\|]\s*(\d{2})\s*[-–—.]\s*(\d{2})\s*[\/\\|]\s*(\d{1,6})\b/gi;
  const relaxedPattern = /\b(EDP|FDP|EDF|EE|EF|SO|EW|YJ|ES|EXEDP|EON)\s*[\/\\|1Il\-\s]\s*(\d{2})\s*[-–—.\s]\s*(\d{2})\s*[\/\\|1Il\-\s]\s*(\d{1,6})\b/gi;

  let match = strictPattern.exec(text) || relaxedPattern.exec(text);
  let invoiceNo = null;
  if (match) {
    const prefix = normalizePrefix(match[1]);
    let fy1 = match[2];
    const fy2 = match[3];
    const seq = match[4];
    if (Number(fy2) >= 20 && Number(fy2) - Number(fy1) !== 1) {
      fy1 = String(Number(fy2) - 1).padStart(2, '0');
    }
    invoiceNo = `${prefix}/${fy1}-${fy2}/${seq}`;
  }

  // 2. Challan No (e.g. EDP-1457, YJMC-04, or numeric FabricChallan #3487)
  let challanNo = null;
  const challanMatch = text.match(/\b((?:EDP|EE|EF|SO|EW|YJ|ES|YJMC|EFMC)[-\/]\d{2,6})\b/i);
  if (challanMatch) {
    challanNo = challanMatch[1].toUpperCase();
  }
  let numericChallanNo = null;
  const numChallanMatch = text.match(/(?:Challan\s*No\.?|Delivery\s*Challan)\s*[:.#-]?\s*(\d{3,6})\b/i);
  if (numChallanMatch) {
    numericChallanNo = Number(numChallanMatch[1]);
  }

  // 3. Purchase No (e.g. PUR/26-27/12)
  let purchaseNo = null;
  const purMatch = text.match(/\b(PUR\s*[\/\\|]\s*\d{2}\s*[-–—.]\s*\d{2}\s*[\/\\|]\s*\d{1,6})\b/i);
  if (purMatch) {
    purchaseNo = purMatch[1].toUpperCase().replace(/\s+/g, '');
  }

  // 4. Date (DD-MM-YYYY or DD/MM/YYYY -> YYYY-MM-DD)
  let dateIso = null;
  const dateMatch = text.match(/\b(\d{2})[-\/.](\d{2})[-\/.](20\d{2})\b/);
  if (dateMatch) {
    dateIso = `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`;
  }

  // 5. Net / Grand Total Amount
  let amount = null;
  const amtMatch = text.match(/(?:Net\s*Receivable|Grand\s*Total|Total\s*Amount|Total)\s*[:.]?\s*(?:Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (amtMatch) {
    const parsedAmt = Number(amtMatch[1].replace(/,/g, ''));
    if (!isNaN(parsedAmt) && parsedAmt > 0) amount = parsedAmt;
  }

  // 6. Page X of Y
  let pageInfo = null;
  const pageMatch = text.match(/Page\s*(\d+)\s*of\s*(\d+)/i);
  if (pageMatch) {
    pageInfo = { current: Number(pageMatch[1]), total: Number(pageMatch[2]) };
  }

  return { invoiceNo, challanNo, numericChallanNo, purchaseNo, dateIso, amount, pageInfo };
}

/**
 * Extract Document Metadata across orientations (0, 270, 90, 180) using local Tesseract on paper-cropped buffer.
 */
async function extractInvoiceMetadata(imageBuffer, preCroppedBuf = null) {
  const baseBuf = preCroppedBuf || (await autoCropPaper(imageBuffer));
  const baseMeta = await sharp(baseBuf).metadata();
  const isPortrait = (baseMeta.height || 0) >= (baseMeta.width || 0);
  const angles = isPortrait ? [0, 180, 270, 90] : [270, 90, 0, 180];

  let bestText = '';
  let bestAngle = angles[0];
  let foundHeaderAngle = null;
  let partialMeta = {};

  for (const angle of angles) {
    try {
      const text = await runTesseractAtAngle(baseBuf, angle);
      const parsed = parseDocumentMetadataFromText(text);
      if (parsed.invoiceNo || parsed.purchaseNo) {
        return { ...parsed, angle, ocrText: text };
      }
      if (!partialMeta.challanNo && parsed.challanNo) partialMeta = { ...partialMeta, ...parsed };
      if (!foundHeaderAngle && /TAX\s*INVOICE|CHALLAN|ELITE\s*DIGITAL|YAMUNAJI|ELITE\s*FABTEX|ELITE\s*EDITION/i.test(text)) {
        foundHeaderAngle = angle;
        bestAngle = angle;
      }
      if (text.length > bestText.length) {
        bestText = text;
        if (!foundHeaderAngle) bestAngle = angle;
      }
    } catch (err) {
      logger.warn(`[SignedCopyBot] Tesseract failed at angle ${angle}:`, err.message);
    }
  }

  // Pass 2: Cropped & upscaled INVOICE & DISPATCH DETAILS box at bestAngle, then fallback angle
  const candidateAngles = [bestAngle, ...angles.filter((a) => a !== bestAngle)].slice(0, 2);
  for (const candAngle of candidateAngles) {
    const cropTmp = path.join(os.tmpdir(), `sc_box_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.png`);
    const threshTmp = path.join(os.tmpdir(), `sc_box_t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.png`);
    try {
      let rotPipeline = sharp(baseBuf);
      if (candAngle !== 0) rotPipeline = rotPipeline.rotate(candAngle);
      const rotBuf = await rotPipeline.toBuffer({ resolveWithObject: true });
      const { width: w, height: h } = rotBuf.info;

      const boxPipeline = sharp(rotBuf.data)
        .extract({
          left: Math.floor(w * 0.30),
          top: Math.floor(h * 0.08),
          width: Math.floor(w * 0.60),
          height: Math.floor(h * 0.36)
        })
        .resize(1600, null, { kernel: 'lanczos3' })
        .grayscale()
        .normalize();

      await boxPipeline.clone().sharpen().png().toFile(cropTmp);
      const { stdout: boxText } = await execFileAsync('tesseract', [cropTmp, 'stdout', '--psm', '6'], {
        timeout: 15000,
        maxBuffer: 4 * 1024 * 1024
      });
      const parsedBox = parseDocumentMetadataFromText(boxText);
      if (parsedBox.invoiceNo || parsedBox.purchaseNo) {
        return {
          ...partialMeta,
          ...parsedBox,
          dateIso: parsedBox.dateIso || partialMeta.dateIso || null,
          amount: parsedBox.amount || partialMeta.amount || null,
          angle: candAngle,
          ocrText: boxText
        };
      }

      await boxPipeline.clone().threshold(150).png().toFile(threshTmp);
      const { stdout: sparseText } = await execFileAsync('tesseract', [threshTmp, 'stdout', '--psm', '11'], {
        timeout: 15000,
        maxBuffer: 4 * 1024 * 1024
      });
      const parsedSparse = parseDocumentMetadataFromText(sparseText);
      if (parsedSparse.invoiceNo || parsedSparse.purchaseNo || parsedSparse.challanNo) {
        return {
          ...partialMeta,
          ...parsedSparse,
          dateIso: parsedSparse.dateIso || partialMeta.dateIso || null,
          amount: parsedSparse.amount || partialMeta.amount || null,
          angle: candAngle,
          ocrText: sparseText
        };
      }
    } catch (boxErr) {
      logger.warn(`[SignedCopyBot] Box OCR fallback warning (angle=${candAngle}):`, boxErr.message);
    } finally {
      fs.promises.unlink(cropTmp).catch(() => {});
      fs.promises.unlink(threshTmp).catch(() => {});
    }
  }

  return {
    invoiceNo: null,
    challanNo: partialMeta.challanNo || null,
    numericChallanNo: partialMeta.numericChallanNo || null,
    purchaseNo: null,
    dateIso: partialMeta.dateIso || null,
    amount: partialMeta.amount || null,
    pageInfo: partialMeta.pageInfo || null,
    angle: bestAngle,
    ocrText: bestText
  };
}

/**
 * Local in-house physical signature & rubber stamp detector using sharp raw RGB analysis.
 */
async function detectPhysicalSignatureOrStamp(imageBuffer, uprightAngle = 0, preCroppedBuf = null) {
  const baseBuf = preCroppedBuf || (await autoCropPaper(imageBuffer));
  let pipeline = sharp(baseBuf);
  if (uprightAngle !== 0) {
    pipeline = pipeline.rotate(uprightAngle);
  }

  const { data, info } = await pipeline
    .resize(900, null, { withoutEnlargement: true })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;

  let bodyDark = 0;
  let bodyBlue = 0;
  let signZoneBlue = 0;
  let colorStampInk = 0;

  for (let y = Math.floor(height * 0.36); y < Math.floor(height * 0.64); y++) {
    for (let x = Math.floor(width * 0.25); x < Math.floor(width * 0.64); x++) {
      const i = (y * width + x) * channels;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (b < 145 && r < 125 && g < 125) bodyDark++;
      if (b - r >= 30 && b > 85) bodyBlue++;
      if ((r > 95 && (r - g) >= 38 && (r - b) >= 30) || (g > 90 && (g - r) >= 32 && (g - b) >= 22)) {
        colorStampInk++;
      }
    }
  }

  for (let y = Math.floor(height * 0.74); y < Math.floor(height * 0.92); y++) {
    for (let x = Math.floor(width * 0.22); x < Math.floor(width * 0.88); x++) {
      const i = (y * width + x) * channels;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (b - r >= 28 && b > 85) signZoneBlue++;
      if ((r > 95 && (r - g) >= 38 && (r - b) >= 30) || (g > 90 && (g - r) >= 32 && (g - b) >= 22)) {
        colorStampInk++;
      }
    }
  }

  const pixelScale = Math.max(1, (width * height) / (576 * 1024));
  const hasStamp = signZoneBlue >= Math.round(800 * pixelScale) || colorStampInk >= Math.round(250 * pixelScale);
  const hasPenSign = bodyDark >= Math.round(8 * pixelScale) && bodyBlue >= Math.round(2500 * pixelScale);
  const isSigned = hasStamp || hasPenSign;

  let signatureType = 'none';
  let reason = 'Plain printed document — no physical pen signature or rubber stamp detected';
  if (hasStamp && hasPenSign) {
    signatureType = 'both';
    reason = `Physical stamp & signature detected (stampBlue=${signZoneBlue}, bodyDark=${bodyDark})`;
  } else if (hasStamp) {
    signatureType = 'company_stamp';
    reason = `Company rubber/ink stamp detected (signZoneBlue=${signZoneBlue}, colorStamp=${colorStampInk})`;
  } else if (hasPenSign) {
    signatureType = 'handwritten_signature';
    reason = `Handwritten pen signature detected (bodyDark=${bodyDark}, bodyBlue=${bodyBlue})`;
  }

  return {
    isSigned,
    signatureType,
    reason,
    stats: { bodyDark, bodyBlue, signZoneBlue, colorStampInk, width, height }
  };
}

/**
 * Find matching BillingInvoice, FabricChallan, or BillingPurchase in MongoDB
 * with Challan No. + Date + Amount cross-check and backup lookup.
 */
async function findMatchingDocument(meta) {
  let crossCheckNote = '';

  // 1. Primary: BillingInvoice by invoiceNo
  if (meta.invoiceNo) {
    const escaped = meta.invoiceNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let inv = await BillingInvoice.findOne({ invoiceNo: new RegExp(`^${escaped}$`, 'i') });
    if (!inv) {
      const parts = meta.invoiceNo.split('/');
      if (parts.length === 3) {
        inv = await BillingInvoice.findOne({
          invoiceNo: new RegExp(`^${parts[0]}.*\\/${parts[2]}$`, 'i')
        }).sort({ created_at: -1 });
      }
    }
    if (inv) {
      if (meta.dateIso && inv.invoiceDate) {
        const dbDate = new Date(inv.invoiceDate).toISOString().split('T')[0];
        if (dbDate !== meta.dateIso) {
          const diffDays = Math.abs((new Date(meta.dateIso) - new Date(dbDate)) / (1000 * 60 * 60 * 24));
          if (diffDays > 35) {
            crossCheckNote = `⚠️ Note: OCR Date (${meta.dateIso}) differs from DB Date (${dbDate})`;
          }
        }
      }
      return { docType: 'invoice', doc: inv, matchedBy: 'invoiceNo', crossCheckNote };
    }
  }

  // 2. Backup Lookup: BillingInvoice by Challan No. (+ optional Date / Amount)
  if (meta.challanNo) {
    const escChal = meta.challanNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const candidates = await BillingInvoice.find({
      ourChallanNo: new RegExp(escChal, 'i')
    }).sort({ created_at: -1 }).limit(5);

    if (candidates.length === 1) {
      return { docType: 'invoice', doc: candidates[0], matchedBy: `Challan (${meta.challanNo})`, crossCheckNote };
    }
    if (candidates.length > 1) {
      const byDate = meta.dateIso
        ? candidates.find((c) => c.invoiceDate && new Date(c.invoiceDate).toISOString().split('T')[0] === meta.dateIso)
        : null;
      const byAmt = meta.amount
        ? candidates.find((c) => Math.abs(Number(c.grandTotal || 0) - meta.amount) <= 5)
        : null;
      const picked = byDate || byAmt || candidates[0];
      return { docType: 'invoice', doc: picked, matchedBy: `Challan (${meta.challanNo}) + Date/Amt`, crossCheckNote };
    }
  }

  // 3. Purchase Bill lookup (BillingPurchase)
  if (meta.purchaseNo) {
    const escPur = meta.purchaseNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pur = await BillingPurchase.findOne({ purchaseNo: new RegExp(`^${escPur}$`, 'i') });
    if (pur) {
      return { docType: 'purchase', doc: pur, matchedBy: 'purchaseNo', crossCheckNote };
    }
  }

  // 4. Numeric FabricChallan lookup
  if (meta.numericChallanNo) {
    const chal = await FabricChallan.findOne({ challanNo: meta.numericChallanNo });
    if (chal) {
      return { docType: 'challan', doc: chal, matchedBy: `FabricChallan #${meta.numericChallanNo}`, crossCheckNote };
    }
  }

  return { docType: null, doc: null, matchedBy: null, crossCheckNote: '' };
}

/**
 * Extract text/metadata from PDF attachments using pdf-parse v2 (and optional pdftoppm fallback).
 */
async function extractMetadataFromPdf(pdfBuffer) {
  try {
    const pdfModule = require('pdf-parse');
    let text = '';
    if (pdfModule && pdfModule.PDFParse) {
      const parser = new pdfModule.PDFParse({ data: pdfBuffer });
      await parser.load();
      const parsed = await parser.getText();
      text = parsed?.text || '';
      await parser.destroy();
    } else if (typeof pdfModule === 'function') {
      const parsed = await pdfModule(pdfBuffer);
      text = parsed?.text || '';
    }
    if (text && text.trim().length > 20) {
      return { ...parseDocumentMetadataFromText(text), isPdfText: true, ocrText: text };
    }
  } catch (err) {
    logger.warn('[SignedCopyBot] pdf-parse warning:', err.message);
  }
  return { invoiceNo: null, challanNo: null, numericChallanNo: null, purchaseNo: null, dateIso: null, amount: null, pageInfo: null, isPdfText: false, ocrText: '' };
}

/**
 * Process a newly sent image or PDF message inside the "Signatured Copy" group.
 * Strictly sets status to 'PENDING' (never auto-approves).
 */
async function processGroupImageMessage({ room, message, user, io }) {
  try {
    if (!room || !message) return;
    if (room.name !== SIGNATURED_COPY_GROUP_NAME || room.type !== 'group') return;
    if (message.msgType === 'system_activity' || message.senderName === 'Signatured Copy Bot') return;

    const attachment = message.attachment;
    const attachmentUrl = attachment?.fileUrl || attachment?.url;
    if (!attachment || !attachmentUrl) return;

    const fileType = String(attachment.fileType || '').toLowerCase();
    const mimeType = String(attachment.mimeType || '').toLowerCase();
    const isPdf = fileType === 'pdf' || mimeType === 'application/pdf' || /\.pdf$/i.test(attachmentUrl);
    const isImage = fileType === 'image' || mimeType.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/i.test(attachmentUrl);
    if (!isImage && !isPdf) return;

    const buffer = await fetchAttachmentBuffer(attachmentUrl);
    let meta;
    let sigCheck;

    if (isPdf) {
      meta = await extractMetadataFromPdf(buffer);
      sigCheck = {
        isSigned: true,
        signatureType: 'pdf_document',
        reason: 'PDF signed copy uploaded'
      };
    } else {
      const croppedPaper = await autoCropPaper(buffer);
      meta = await extractInvoiceMetadata(buffer, croppedPaper);
      sigCheck = await detectPhysicalSignatureOrStamp(buffer, meta.angle || 0, croppedPaper);
    }

    if (!meta.invoiceNo && !meta.challanNo && !meta.purchaseNo && !meta.numericChallanNo && message.content) {
      const fromCaption = parseDocumentMetadataFromText(message.content);
      meta = { ...meta, ...fromCaption };
    }

    if (!meta.invoiceNo && !meta.challanNo && !meta.purchaseNo && !meta.numericChallanNo) {
      await postToSignaturedCopyGroup({
        content: `⚠️ Could not read Invoice / Challan Number from ${isPdf ? 'PDF' : 'image'} (${attachment.fileName || 'file'}).\nSignature check: ${sigCheck.isSigned ? '✅ ' + sigCheck.reason : '❌ ' + sigCheck.reason}.\nPlease send a clearer photo showing the Tax Invoice No. or Challan No.`,
        replyTo: message._id,
        io
      });
      return;
    }

    if (!sigCheck.isSigned) {
      const label = meta.invoiceNo || meta.challanNo || meta.purchaseNo || `#${meta.numericChallanNo}`;
      await postToSignaturedCopyGroup({
        content: `❌ Not Uploaded — **${label}**\nReason: ${sigCheck.reason}.\nPlease get it signed or stamped and re-upload.`,
        replyTo: message._id,
        io
      });
      return;
    }

    const { docType, doc, matchedBy, crossCheckNote } = await findMatchingDocument(meta);
    if (!doc) {
      const label = meta.invoiceNo || meta.challanNo || meta.purchaseNo || `#${meta.numericChallanNo}`;
      await postToSignaturedCopyGroup({
        content: `⚠️ Document **${label}** was not found in ERP (${meta.dateIso ? `Date: ${meta.dateIso}` : 'check number'}).\nDetected: ${sigCheck.reason}.`,
        replyTo: message._id,
        io
      });
      return;
    }

    const docLabel = doc.invoiceNo || doc.purchaseNo || (doc.challanNo ? `Challan #${doc.challanNo}` : String(doc._id));
    const compLabel = doc.companyEntity || 'Elite Digital Print';

    if (doc.signedCopy?.status === 'APPROVED') {
      await postToSignaturedCopyGroup({
        content: `ℹ️ Already Approved — **${docLabel}** (${compLabel}) already has an **APPROVED** signed copy.`,
        replyTo: message._id,
        io
      });
      return;
    }

    const existingImages = Array.isArray(doc.signedCopy?.images) && doc.signedCopy?.status !== 'REJECTED'
      ? doc.signedCopy.images.filter(Boolean)
      : [];

    const isMultiPageExtra = Boolean(
      meta.pageInfo &&
      meta.pageInfo.total > 1 &&
      !existingImages.includes(attachmentUrl) &&
      existingImages.length < Math.min(2, meta.pageInfo.total)
    );

    if (doc.signedCopy?.status === 'PENDING' && existingImages.length > 0 && !isMultiPageExtra) {
      await postToSignaturedCopyGroup({
        content: `ℹ️ Already Sent — **${docLabel}** (${compLabel}) was already uploaded by ${doc.signedCopy.uploadedByName || 'a user'}.\nCurrent Status: **Pending Admin Approval**.`,
        replyTo: message._id,
        io
      });
      return;
    }

    const nextImages = [...existingImages, attachmentUrl].slice(0, 2);
    const uploaderName = user?.name || message.senderName || 'Staff User';
    const uploaderId = String(user?.id || user?._id || message.senderId || 'user');

    doc.signedCopy = {
      images: nextImages,
      status: 'PENDING', // Strictly PENDING — Admin approves manually
      uploadedAt: new Date(),
      uploadedBy: uploaderId,
      uploadedByName: uploaderName,
      approvedAt: null,
      approvedBy: '',
      approvedByName: '',
      rejectionReason: ''
    };

    await doc.save();

    const activeIo = io || global.io;
    if (activeIo) {
      activeIo.emit('signed-document-updated', {
        action: 'UPLOADED',
        docType,
        docId: String(doc._id),
        status: 'PENDING',
        uploaderName
      });
    }

    const partyName = doc.customer?.businessName || doc.customer?.name || doc.partyName || doc.vendorName || 'Party';
    const pageLabel = meta.pageInfo ? ` · Page ${meta.pageInfo.current} of ${meta.pageInfo.total}` : '';
    const matchInfo = matchedBy && matchedBy !== 'invoiceNo' ? ` (Matched via ${matchedBy})` : '';
    const extraNote = crossCheckNote ? `\n${crossCheckNote}` : '';
    await postToSignaturedCopyGroup({
      content: `✅ Uploaded to **${compLabel}** → **${docLabel}** (${partyName}${pageLabel})${matchInfo}\nCheck: ${sigCheck.reason}${extraNote}\nStatus: **Pending Admin Approval**`,
      replyTo: message._id,
      io
    });
  } catch (err) {
    logger.error('[SignedCopyBot] processGroupImageMessage error:', err);
  }
}

/**
 * Notify the "Signatured Copy" group when an Admin rejects a signed copy.
 */
async function notifySignedCopyRejection({ docType, invoiceNo, docNo, companyEntity, partyName, rejectionReason, adminName, io }) {
  try {
    const numberLabel = invoiceNo || docNo || 'Unknown';
    const compLabel = companyEntity || 'ERP';
    const partyPart = partyName ? ` (${partyName})` : '';
    const reasonPart = rejectionReason || 'Rejected by administrator';
    await postToSignaturedCopyGroup({
      content: `🚫 **Signed Copy Rejected by ${adminName || 'Admin'}**\nDocument: **${numberLabel}**${partyPart} · ${compLabel}\nReason: ${reasonPart}\nPlease re-upload a clear signed/stamped copy here.`,
      io
    });
  } catch (err) {
    logger.error('[SignedCopyBot] notifySignedCopyRejection error:', err);
  }
}

/**
 * Daily Pending Signed Copy Report (9:30 AM & 9:30 PM IST) posted to "Signatured Copy" group.
 */
async function postNightlyPendingSignedCopySummary(io = null) {
  try {
    const pendingApproval = await BillingInvoice.find({
      'signedCopy.status': 'PENDING'
    })
      .select('invoiceNo companyEntity customer.businessName customer.name invoiceDate')
      .sort({ invoiceDate: -1 })
      .limit(50)
      .lean();

    const rejectedDocs = await BillingInvoice.find({
      'signedCopy.status': 'REJECTED'
    })
      .select('invoiceNo companyEntity signedCopy.rejectionReason')
      .sort({ updated_at: -1 })
      .limit(30)
      .lean();

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const missingUpload = await BillingInvoice.find({
      invoiceDate: { $gte: thirtyDaysAgo },
      $or: [
        { 'signedCopy.status': { $in: ['NONE', null, ''] } },
        { signedCopy: { $exists: false } },
        { 'signedCopy.images': { $size: 0 } }
      ]
    })
      .select('invoiceNo companyEntity invoiceDate')
      .sort({ invoiceDate: -1 })
      .limit(60)
      .lean();

    if (pendingApproval.length === 0 && rejectedDocs.length === 0 && missingUpload.length === 0) {
      await postToSignaturedCopyGroup({
        content: `📋 **Signed Copy Summary**\n✅ All recent invoices have approved signed copies! Zero pending items.`,
        io
      });
      return;
    }

    const lines = ['📋 **Signed Copy Pending Report**'];

    if (pendingApproval.length > 0) {
      lines.push(`\n⏳ **Waiting Admin Approval (${pendingApproval.length}):**`);
      lines.push(pendingApproval.slice(0, 25).map(d => `• ${d.invoiceNo} (${d.companyEntity})`).join('\n'));
      if (pendingApproval.length > 25) lines.push(`...and ${pendingApproval.length - 25} more`);
    }

    if (rejectedDocs.length > 0) {
      lines.push(`\n🚫 **Rejected — Needs Re-Upload (${rejectedDocs.length}):**`);
      lines.push(rejectedDocs.slice(0, 20).map(d => `• ${d.invoiceNo} (${d.companyEntity})`).join('\n'));
    }

    if (missingUpload.length > 0) {
      lines.push(`\n📄 **Missing Signed Copy — Last 30 Days (${missingUpload.length}):**`);
      lines.push(missingUpload.slice(0, 30).map(d => `• ${d.invoiceNo}`).join('\n'));
      if (missingUpload.length > 30) lines.push(`...and ${missingUpload.length - 30} more`);
    }

    await postToSignaturedCopyGroup({
      content: lines.join('\n'),
      io
    });
  } catch (err) {
    logger.error('[SignedCopyBot] postNightlyPendingSignedCopySummary error:', err);
  }
}

module.exports = {
  SIGNATURED_COPY_GROUP_NAME,
  ensureSignaturedCopyGroup,
  postToSignaturedCopyGroup,
  autoCropPaper,
  extractInvoiceMetadata,
  detectPhysicalSignatureOrStamp,
  findMatchingDocument,
  processGroupImageMessage,
  notifySignedCopyRejection,
  postNightlyPendingSignedCopySummary
};
