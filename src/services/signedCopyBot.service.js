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
const PrintConfig = require('../db/models/printConfig.model');
const { ChatRoom, ChatMessage, user: User } = require('../db/models');
const { dispatchChatMessage } = require('../controllers/chatController');
const { getRedisClient } = require('../db/redisClient');
const { isManualOrHelpDocument, isHelpOrManualCommand, handleManualOrHelpCommand } = require('./botGroupManuals.service');
const logger = require('../config/logger');

// Prevent libvips / sharp from retaining hundreds of MB across batched uploads on 4 GB instances
try {
  sharp.cache(false);
  sharp.concurrency(1);
} catch (_) {}

const execFileAsync = promisify(execFile);

const SIGNATURED_COPY_GROUP_NAME = 'Signatured Copy';
const PURCHASE_BILL_GROUP_NAME = 'Purchase Bill copy';
const DEFAULT_OWNER_EMAIL = 'harshitsidapara2468@gmail.com';
const DEFAULT_OWNER_ID = '6a3117fd0c36d0a94603e8fe';

const BOT_NAMES = new Set(['Signatured Copy Bot', 'Purchase Bill Bot']);
const OCR_QUEUE_CONCURRENCY = 1;
const OCR_MSG_LOCK_TTL_SEC = 180;
const _ocrTaskQueue = [];
const _inFlightMessageIds = new Set();
let _activeOcrWorkers = 0;

function drainOcrQueue() {
  while (_activeOcrWorkers < OCR_QUEUE_CONCURRENCY && _ocrTaskQueue.length > 0) {
    const task = _ocrTaskQueue.shift();
    _activeOcrWorkers++;
    Promise.resolve()
      .then(() => task())
      .catch((err) => {
        logger.error('[SignedCopyBot] Queue task error:', err);
      })
      .finally(() => {
        _activeOcrWorkers = Math.max(0, _activeOcrWorkers - 1);
        setImmediate(drainOcrQueue);
      });
  }
}

async function acquireMessageOcrLock(messageId) {
  const msgKey = String(messageId || '').trim();
  if (!msgKey) return true;
  try {
    const redis = typeof getRedisClient === 'function' ? getRedisClient() : null;
    if (redis && (redis.status === 'ready' || typeof redis.set === 'function')) {
      const res = await redis.set(`signedcopy:msg:${msgKey}`, String(process.pid), 'EX', OCR_MSG_LOCK_TTL_SEC, 'NX');
      return res === 'OK';
    }
  } catch (_) {}
  return true;
}

async function hasExistingBotReply(roomId, messageId) {
  if (!roomId || !messageId) return false;
  try {
    const existing = await ChatMessage.exists({
      roomId,
      replyTo: messageId,
      senderName: { $in: Array.from(BOT_NAMES) }
    });
    return Boolean(existing);
  } catch (_) {
    return false;
  }
}

/**
 * Resolve the primary owner (Harshit) ObjectId for group creation & bot messages.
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
 * Ensure a named group exists with ONLY the owner as a member initially.
 */
async function ensureGroupByName(groupName) {
  let room = await ChatRoom.findOne({
    name: groupName,
    type: 'group',
    isArchived: { $ne: true }
  });

  if (!room) {
    const owner = await resolveOwnerUser();
    room = await ChatRoom.create({
      name: groupName,
      type: 'group',
      e2eeEnabled: false,
      members: [owner._id],
      admins: [owner._id],
      createdBy: owner._id,
      lastSeq: 0,
      unreadBy: []
    });
    logger.info(`[SignedCopyBot] Created group "${groupName}" (${room._id}) with owner ${owner.email || owner._id}`);
  }
  return room;
}

const ensureSignaturedCopyGroup = () => ensureGroupByName(SIGNATURED_COPY_GROUP_NAME);
const ensurePurchaseBillGroup = () => ensureGroupByName(PURCHASE_BILL_GROUP_NAME);

/**
 * Post a bot reply into a target group and dispatch over WebSocket/Push.
 */
async function postToGroup({ groupName, senderName = 'Signatured Copy Bot', content, replyTo = null, io = null }) {
  try {
    const room = await ensureGroupByName(groupName);
    const owner = await resolveOwnerUser();
    const updatedRoom = await ChatRoom.findByIdAndUpdate(
      room._id,
      { $inc: { lastSeq: 1 }, updatedAt: new Date() },
      { new: true }
    );

    const newMessage = await ChatMessage.create({
      roomId: room._id,
      senderId: owner._id,
      senderName,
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
        senderId: senderName.toLowerCase().replace(/\s+/g, '-'),
        rawContent: content,
        priority: 'normal'
      }).catch((err) => logger.warn('[SignedCopyBot] dispatchChatMessage warning:', err.message));
    }

    return newMessage;
  } catch (err) {
    logger.error(`[SignedCopyBot] postToGroup(${groupName}) error:`, err);
    return null;
  }
}

const postToSignaturedCopyGroup = ({ content, replyTo = null, io = null }) =>
  postToGroup({ groupName: SIGNATURED_COPY_GROUP_NAME, senderName: 'Signatured Copy Bot', content, replyTo, io });

const postToPurchaseBillGroup = ({ content, replyTo = null, io = null }) =>
  postToGroup({ groupName: PURCHASE_BILL_GROUP_NAME, senderName: 'Purchase Bill Bot', content, replyTo, io });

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
 * Run local Tesseract OCR on an already EXIF-normalized buffer at a given rotation angle.
 */
async function runTesseractAtAngle(baseBuf, angle = 0, psm = '6', widthPx = 1800) {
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
      .resize(widthPx, null, { withoutEnlargement: false, kernel: 'lanczos3' })
      .grayscale()
      .normalize()
      .sharpen()
      .png()
      .toFile(tmpFile);

    const { stdout } = await execFileAsync('tesseract', [tmpFile, 'stdout', '--psm', String(psm)], {
      timeout: 18000,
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

  const strictPattern = /\b(EDP|FDP|EDF|EE|EF|SO|EW|YJ|ES|EXEDP|EON)\s*[\/\\|]\s*(\d{2})\s*[-–—.]\s*(\d{2})\s*[\/\\|]\s*(\d{1,6})\b/gi;
  const relaxedPattern = /\b(EDP|FDP|EDF|EE|EF|SO|EW|YJ|ES|EXEDP|EON)\s*[\/\\|1Il\-\s]\s*(\d{2})\s*[-–—.\s]\s*(\d{2})\s*[\/\\|1Il\-\s]\s*(\d{1,6})\b/gi;

  const match = strictPattern.exec(text) || relaxedPattern.exec(text);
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

  let purchaseNo = null;
  const purMatch = text.match(/\b(PUR\s*[\/\\|]\s*\d{2}\s*[-–—.]\s*\d{2}\s*[\/\\|]\s*\d{1,6})\b/i);
  if (purMatch) {
    purchaseNo = purMatch[1].toUpperCase().replace(/\s+/g, '');
  }

  let dateIso = null;
  const dateMatch = text.match(/\b(\d{2})[-\/.](\d{2})[-\/.](20\d{2})\b/);
  if (dateMatch) {
    dateIso = `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`;
  }

  let amount = null;
  const amtMatch = text.match(/(?:Net\s*Receivable|Grand\s*Total|Total\s*Amount|Invoice\s*Total|Total)\s*[:.]?\s*(?:Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (amtMatch) {
    const parsedAmt = Number(amtMatch[1].replace(/,/g, ''));
    if (!isNaN(parsedAmt) && parsedAmt > 0) amount = parsedAmt;
  }

  let pageInfo = null;
  const pageMatch = text.match(/Page\s*(\d+)\s*of\s*(\d+)/i);
  if (pageMatch) {
    pageInfo = { current: Number(pageMatch[1]), total: Number(pageMatch[2]) };
  }

  return { invoiceNo, challanNo, numericChallanNo, purchaseNo, dateIso, amount, pageInfo };
}

/**
 * Extract Sales Invoice/Challan Metadata across orientations using local Tesseract on paper-cropped buffer.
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
async function detectPhysicalSignatureOrStamp(imageBuffer, uprightAngle = 0) {
  const baseBuf = await sharp(imageBuffer).rotate().toBuffer();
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
 * Find matching BillingInvoice, FabricChallan, or BillingPurchase in MongoDB (Sales / Challan flow).
 */
async function findMatchingDocument(meta) {
  let crossCheckNote = '';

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

  if (meta.purchaseNo) {
    const escPur = meta.purchaseNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pur = await BillingPurchase.findOne({ purchaseNo: new RegExp(`^${escPur}$`, 'i') });
    if (pur) {
      return { docType: 'purchase', doc: pur, matchedBy: 'purchaseNo', crossCheckNote };
    }
  }

  if (meta.numericChallanNo) {
    const chal = await FabricChallan.findOne({ challanNo: meta.numericChallanNo });
    if (chal) {
      return { docType: 'challan', doc: chal, matchedBy: `FabricChallan #${meta.numericChallanNo}`, crossCheckNote };
    }
  }

  return { docType: null, doc: null, matchedBy: null, crossCheckNote: '' };
}

/**
 * Extract raw text from a PDF using pdf-parse v2.
 */
async function extractRawTextFromPdf(pdfBuffer) {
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
    return text || '';
  } catch (err) {
    logger.warn('[SignedCopyBot] pdf-parse warning:', err.message);
    return '';
  }
}

async function extractMetadataFromPdf(pdfBuffer) {
  const text = await extractRawTextFromPdf(pdfBuffer);
  if (text && text.trim().length > 20) {
    return { ...parseDocumentMetadataFromText(text), isPdfText: true, ocrText: text };
  }
  return { invoiceNo: null, challanNo: null, numericChallanNo: null, purchaseNo: null, dateIso: null, amount: null, pageInfo: null, isPdfText: false, ocrText: '' };
}

/**
 * Extract full-page OCR text across best orientation (--psm 6 + --psm 11 sparse text) for vendor Purchase bills.
 */
async function extractFullPurchaseTextFromImage(imageBuffer, croppedPaper) {
  const baseBuf = croppedPaper || (await autoCropPaper(imageBuffer));
  const baseMeta = await sharp(baseBuf).metadata();
  const isPortrait = (baseMeta.height || 0) >= (baseMeta.width || 0);
  const angles = isPortrait ? [0, 180, 270, 90] : [270, 90, 0, 180];

  let bestText = '';
  let bestAngle = angles[0];
  let maxScore = -1;

  for (const angle of angles) {
    try {
      const text = await runTesseractAtAngle(baseBuf, angle, '6', 1800);
      const upper = text.toUpperCase();
      let score = 0;
      if (/GSTIN|GST\s*IN/.test(upper)) score += 3;
      if (/TAX\s*INVOICE|INVOICE|BILL/.test(upper)) score += 2;
      if (/TOTAL|AMOUNT|CGST|SGST|IGST|HSN/.test(upper)) score += 2;
      if (/\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]/.test(upper)) score += 4;
      score += Math.min(text.length / 400, 2);

      if (score > maxScore) {
        maxScore = score;
        bestText = text;
        bestAngle = angle;
      }
      // Early exit if strong GSTIN + Invoice match found at primary angle
      if (score >= 9) break;
    } catch (err) {
      logger.warn(`[PurchaseBillBot] OCR angle ${angle} error:`, err.message);
    }
  }

  // Run a second pass at bestAngle with sparse-text --psm 11 & higher resolution to catch floating bill numbers
  try {
    const sparseText = await runTesseractAtAngle(baseBuf, bestAngle, '11', 2100);
    if (sparseText) {
      bestText = `${bestText}\n${sparseText}`;
    }
  } catch (err) {
    logger.warn('[PurchaseBillBot] sparse OCR pass warning:', err.message);
  }

  return { ocrText: bestText, angle: bestAngle };
}

/**
 * Normalize month name date formats (e.g. 05-Dec-2026) and DD-MM-YYYY to YYYY-MM-DD.
 */
function extractDatesAndAmounts(text) {
  const dates = new Set();
  const numericMatches = text.matchAll(/\b(\d{2})[-\/.](\d{2})[-\/.](20\d{2})\b/g);
  for (const m of numericMatches) {
    const month = Number(m[2]);
    const day = Number(m[1]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      dates.add(`${m[3]}-${m[2]}-${m[1]}`);
    }
  }

  const monthMap = { JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06', JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12' };
  const alphaMatches = text.matchAll(/\b(\d{1,2})[-\/\s]([A-Za-z]{3})[-\/\s](20\d{2})\b/g);
  for (const m of alphaMatches) {
    const mm = monthMap[m[2].toUpperCase()];
    if (mm) {
      dates.add(`${m[3]}-${mm}-${m[1].padStart(2, '0')}`);
    }
  }

  const amounts = new Set();
  const labeledAmts = text.matchAll(/(?:Net\s*(?:Amount|Payable)|Grand\s*Total|Invoice\s*Total|Bill\s*Amount|Total\s*(?:Amount|Value)?)\s*[:=\-]?\s*(?:Rs\.?|INR|₹)?\s*([\d,]{2,12}(?:\.\d{1,2})?)/gi);
  for (const m of labeledAmts) {
    const num = Number(m[1].replace(/,/g, ''));
    if (!isNaN(num) && num >= 50) amounts.add(num);
  }
  const rsAmts = text.matchAll(/(?:Rs\.?|₹)\s*([\d,]{3,12}(?:\.\d{1,2})?)/gi);
  for (const m of rsAmts) {
    const num = Number(m[1].replace(/,/g, ''));
    if (!isNaN(num) && num >= 50) amounts.add(num);
  }

  return { dates: Array.from(dates), amounts: Array.from(amounts) };
}

/**
 * Load our own companies' legal names and GSTINs dynamically from PrintConfig so Buyer vs Vendor GSTIN are never confused.
 */
async function getOurCompanyRegistry() {
  const configs = await PrintConfig.find({}, { companyEntity: 1, companyName: 1, companyGstin: 1 }).lean();
  const gstinToEntities = new Map();
  const nameMatchers = [
    { regex: /ELITE\s*DIGITAL\s*PRINT/i, entities: ['Elite Digital Print', 'Elite Digital Prints'] },
    { regex: /YAMUNAJI\s*CREATION/i, entities: ['Yamunaji'] },
    { regex: /ELITE\s*FABTEX/i, entities: ['Elite Fabtex'] },
    { regex: /ELITE\s*EDITION/i, entities: ['Elite Edition'] },
    { regex: /ETHNO\s*WEAR|ELITE\s*ETHNOWEAR/i, entities: ['Ethno wear'] },
    { regex: /SOBIS\s*FASHION|SOBISE/i, entities: ['Sobise'] }
  ];

  for (const cfg of configs) {
    const gst = String(cfg.companyGstin || '').trim().toUpperCase();
    const ent = String(cfg.companyEntity || '').trim();
    if (gst && gst.length >= 10 && ent) {
      const list = gstinToEntities.get(gst) || [];
      if (!list.includes(ent)) list.push(ent);
      if (ent === 'Elite Digital Print' && !list.includes('Elite Digital Prints')) list.push('Elite Digital Prints');
      if (ent === 'Elite Digital Prints' && !list.includes('Elite Digital Print')) list.push('Elite Digital Print');
      gstinToEntities.set(gst, list);
    }
  }

  return { gstinToEntities, nameMatchers };
}

/**
 * Reverse-match BillingPurchase documents in MongoDB using 4 signals:
 * Buyer Company (legal name/GSTIN) + Vendor GSTIN/Name + Reverse billNo search + Date/GrandTotal.
 */
async function findMatchingPurchase({ ocrText, captionText = '' }) {
  const combinedText = `${ocrText || ''}\n${captionText || ''}`;
  const upperText = combinedText.toUpperCase();

  // 1. Direct purchaseNo (PUR/...) check
  const purMatch = combinedText.match(/\b(PUR\s*[\/\\|]\s*\d{2}\s*[-–—.]\s*\d{2}\s*[\/\\|]\s*\d{1,6})\b/i);
  if (purMatch) {
    const pNo = purMatch[1].toUpperCase().replace(/\s+/g, '');
    const esc = pNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const direct = await BillingPurchase.findOne({ purchaseNo: new RegExp(`^${esc}$`, 'i') });
    if (direct) {
      return { doc: direct, matchedBy: `purchaseNo (${direct.purchaseNo})`, score: 200 };
    }
  }

  // 2. Extract all 15-char GSTINs (allow minor OCR 0/O confusion and 1-char fuzzing later)
  const gstinMatches = upperText.match(/\b\d{2}[A-Z0-9]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]\b/g) || [];
  const extractedGstins = Array.from(new Set(gstinMatches));

  const { gstinToEntities, nameMatchers } = await getOurCompanyRegistry();
  const buyerEntitiesSet = new Set();
  const vendorGstins = [];

  for (const gst of extractedGstins) {
    if (gstinToEntities.has(gst)) {
      gstinToEntities.get(gst).forEach((e) => buyerEntitiesSet.add(e));
    } else {
      vendorGstins.push(gst);
    }
  }

  for (const nm of nameMatchers) {
    if (nm.regex.test(upperText)) {
      nm.entities.forEach((e) => buyerEntitiesSet.add(e));
    }
  }

  const buyerEntities = Array.from(buyerEntitiesSet);
  const { dates, amounts } = extractDatesAndAmounts(combinedText);
  const pageMatch = combinedText.match(/Page\s*(\d+)\s*of\s*(\d+)/i);
  const pageInfo = pageMatch ? { current: Number(pageMatch[1]), total: Number(pageMatch[2]) } : null;

  // 3. Query BillingPurchase candidates
  let candidates = [];
  if (vendorGstins.length > 0) {
    const gstQuery = { 'vendor.gstin': { $in: vendorGstins.map((g) => new RegExp(`^${g}$`, 'i')) } };
    candidates = await BillingPurchase.find(gstQuery).sort({ billDate: -1, date: -1, _id: -1 }).limit(150);
  }
  if (candidates.length === 0 && buyerEntities.length > 0) {
    candidates = await BillingPurchase.find({ companyEntity: { $in: buyerEntities } })
      .sort({ billDate: -1, date: -1, _id: -1 })
      .limit(200);
  }
  if (candidates.length === 0) {
    candidates = await BillingPurchase.find({}).sort({ billDate: -1, date: -1, _id: -1 }).limit(250);
  }

  const compactUpper = upperText.replace(/[^A-Z0-9]/g, '');
  let bestDoc = null;
  let bestScore = 0;
  let bestSignals = [];

  for (const cand of candidates) {
    let score = 0;
    const signals = [];

    const candBill = String(cand.billNo || '').trim().toUpperCase();
    const candBillCompact = candBill.replace(/[^A-Z0-9]/g, '');
    let billMatched = false;

    if (candBill && candBillCompact.length >= 2) {
      const escBill = candBill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const wordRegex = new RegExp(`(?:^|[^A-Z0-9])${escBill}(?:$|[^A-Z0-9])`, 'i');
      if (wordRegex.test(upperText)) {
        score += 100;
        billMatched = true;
        signals.push(`Bill #${cand.billNo}`);
      } else if (candBillCompact.length >= 4 && compactUpper.includes(candBillCompact)) {
        score += 85;
        billMatched = true;
        signals.push(`Bill #${cand.billNo}`);
      }
    }

    const candVendorGstin = String(cand.vendor?.gstin || '').trim().toUpperCase();
    let vendorMatched = false;
    if (candVendorGstin && vendorGstins.includes(candVendorGstin)) {
      score += 60;
      vendorMatched = true;
      signals.push('Vendor GSTIN');
    } else if (candVendorGstin && candVendorGstin.length === 15) {
      // Fuzzy 13/15 GSTIN match in case OCR misread 1-2 characters
      const fuzzyHit = vendorGstins.some((vg) => {
        let same = 0;
        for (let k = 0; k < 15; k++) if (vg[k] === candVendorGstin[k]) same++;
        return same >= 13;
      });
      if (fuzzyHit) {
        score += 45;
        vendorMatched = true;
        signals.push('Vendor GSTIN~');
      }
    }

    // Vendor Name keyword match
    const stopWords = new Set(['PVT', 'LTD', 'LIMITED', 'PRIVATE', 'TEXTILE', 'TEXTILES', 'FASHION', 'CREATION', 'CREATIONS', 'MILLS', 'FABRICS', 'INDUSTRIES', 'TRADING', 'INDIA', 'ENTERPRISE', 'ENTERPRISES', 'COMPANIES', 'AND']);
    const vendorTokens = String(cand.vendorName || cand.vendor?.businessName || cand.vendor?.name || '')
      .toUpperCase()
      .split(/[^A-Z0-9]+/)
      .filter((t) => t.length >= 4 && !stopWords.has(t));
    if (vendorTokens.length > 0 && vendorTokens.some((tok) => upperText.includes(tok))) {
      score += 40;
      vendorMatched = true;
      if (!signals.includes('Vendor GSTIN')) signals.push('Vendor Name');
    }

    // Buyer company entity match
    if (buyerEntities.includes(cand.companyEntity)) {
      score += 35;
      signals.push(`Buyer (${cand.companyEntity})`);
    }

    // Amount match (+- Rs 5)
    const candAmt = Number(cand.grandTotal || cand.totalAmount || 0);
    if (candAmt > 0 && amounts.length > 0) {
      if (amounts.some((a) => Math.abs(a - candAmt) <= 5)) {
        score += 45;
        signals.push(`Amt ₹${candAmt}`);
      }
    } else if (candAmt > 0 && upperText.includes(String(Math.round(candAmt)))) {
      score += 35;
      signals.push(`Amt ₹${candAmt}`);
    }

    // Date match (+- 2 days against billDate or date)
    const candDateRaw = cand.billDate || cand.date;
    if (candDateRaw && dates.length > 0) {
      const candMs = new Date(candDateRaw).getTime();
      const dateMatched = dates.some((d) => Math.abs(new Date(d).getTime() - candMs) <= 2 * 24 * 60 * 60 * 1000);
      if (dateMatched) {
        score += 30;
        signals.push('Date');
      }
    }

    // Tie-breaker: prefer purchases not yet uploaded
    if (!cand.signedCopy?.images?.length) score += 2;

    // Require strong multi-signal confidence:
    // either billNo + at least 1 other signal (score >= 120), OR vendor + date + amount (score >= 120)
    if (score >= 120 && (billMatched || (vendorMatched && signals.length >= 3)) && score > bestScore) {
      bestScore = score;
      bestDoc = cand;
      bestSignals = signals;
    }
  }

  return {
    doc: bestDoc,
    matchedBy: bestSignals.join(' + '),
    score: bestScore,
    pageInfo,
    extractedSummary: { buyerEntities, vendorGstins, dates, amounts }
  };
}

/**
 * Shared Signed Copy attachment + PENDING/APPROVED duplicate check + save & notify logic.
 */
async function applySignedCopyUpload({
  doc,
  docType,
  docLabel,
  compLabel,
  partyName,
  attachmentUrl,
  pageInfo,
  sigCheck,
  matchedBy,
  crossCheckNote,
  postReplyFn,
  message,
  user,
  io
}) {
  if (doc.signedCopy?.status === 'APPROVED') {
    await postReplyFn({
      content: `ℹ️ Already Approved — **${docLabel}** (${compLabel}) already has an **APPROVED** copy.`,
      replyTo: message._id,
      io
    });
    return;
  }

  const existingImages = Array.isArray(doc.signedCopy?.images) && doc.signedCopy?.status !== 'REJECTED'
    ? doc.signedCopy.images.filter(Boolean)
    : [];

  const isMultiPageExtra = Boolean(
    pageInfo &&
    pageInfo.total > 1 &&
    !existingImages.includes(attachmentUrl) &&
    existingImages.length < Math.min(2, pageInfo.total)
  );

  if (doc.signedCopy?.status === 'PENDING' && existingImages.length > 0 && !isMultiPageExtra) {
    await postReplyFn({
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

  const pageLabel = pageInfo ? ` · Page ${pageInfo.current} of ${pageInfo.total}` : '';
  const matchInfo = matchedBy && matchedBy !== 'invoiceNo' ? ` (Matched via ${matchedBy})` : '';
  const extraNote = crossCheckNote ? `\n${crossCheckNote}` : '';
  await postReplyFn({
    content: `✅ Uploaded to **${compLabel}** → **${docLabel}** (${partyName}${pageLabel})${matchInfo}\nCheck: ${sigCheck.reason}${extraNote}\nStatus: **Pending Admin Approval**`,
    replyTo: message._id,
    io
  });
}

/**
 * Handle image/PDF messages sent in the "Signatured Copy" (Sales/Challan) group.
 */
async function handleSignaturedCopyGroupMessage({ message, attachmentUrl, isPdf, isImage, attachment, user, io }) {
  const buffer = await fetchAttachmentBuffer(attachmentUrl);
  let meta;
  let sigCheck;

  if (isPdf) {
    meta = await extractMetadataFromPdf(buffer);
    sigCheck = { isSigned: true, signatureType: 'pdf_document', reason: 'PDF signed copy uploaded' };
  } else {
    const croppedPaper = await autoCropPaper(buffer);
    meta = await extractInvoiceMetadata(buffer, croppedPaper);
    sigCheck = await detectPhysicalSignatureOrStamp(buffer, meta.angle || 0);
  }

  if (!meta.invoiceNo && !meta.challanNo && !meta.purchaseNo && !meta.numericChallanNo && message.content) {
    meta = { ...meta, ...parseDocumentMetadataFromText(message.content) };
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
  const partyName = doc.customer?.businessName || doc.customer?.name || doc.partyName || doc.vendorName || 'Party';

  await applySignedCopyUpload({
    doc,
    docType,
    docLabel,
    compLabel,
    partyName,
    attachmentUrl,
    pageInfo: meta.pageInfo,
    sigCheck,
    matchedBy,
    crossCheckNote,
    postReplyFn: postToSignaturedCopyGroup,
    message,
    user,
    io
  });
}

/**
 * Handle image/PDF messages sent in the "Purchase Bill copy" group.
 * Accepts BOTH signed/stamped AND unsigned vendor bills; routes to BillingPurchase.signedCopy (PENDING).
 */
async function handlePurchaseBillGroupMessage({ message, attachmentUrl, isPdf, isImage, attachment, user, io }) {
  const buffer = await fetchAttachmentBuffer(attachmentUrl);
  let ocrText = '';
  let sigCheck;

  if (isPdf) {
    ocrText = await extractRawTextFromPdf(buffer);
    sigCheck = { isSigned: true, signatureType: 'pdf_document', reason: 'PDF Purchase Bill uploaded' };
  } else {
    const croppedPaper = await autoCropPaper(buffer);
    const ocrRes = await extractFullPurchaseTextFromImage(buffer, croppedPaper);
    ocrText = ocrRes.ocrText;
    const rawSig = await detectPhysicalSignatureOrStamp(buffer, ocrRes.angle || 0);
    sigCheck = {
      isSigned: true, // Always allow unsigned OR signed vendor bills in Purchase Bill copy
      signatureType: rawSig.isSigned ? rawSig.signatureType : 'unsigned_purchase_bill',
      reason: rawSig.isSigned
        ? `${rawSig.reason} (Signed Vendor Bill)`
        : 'Unsigned Vendor Bill (Accepted for Purchase)'
    };
  }

  const result = await findMatchingPurchase({ ocrText, captionText: message.content || '' });
  if (!result.doc) {
    const sum = result.extractedSummary || {};
    const hints = [
      sum.vendorGstins?.length ? `Vendor GSTIN: ${sum.vendorGstins.join(', ')}` : null,
      sum.buyerEntities?.length ? `Buyer: ${sum.buyerEntities.join(', ')}` : null,
      sum.dates?.length ? `Date: ${sum.dates[0]}` : null,
      sum.amounts?.length ? `Amt: ₹${sum.amounts[0]}` : null
    ].filter(Boolean).join(' · ');

    await postToPurchaseBillGroup({
      content: `⚠️ Could not match Purchase Bill (${attachment.fileName || 'file'}) to an ERP Purchase entry.\n${hints ? `Detected: ${hints}\n` : ''}Check: ${sigCheck.reason}.\nTip: Ensure Vendor GSTIN / Bill No. is visible (or type the PUR/... no. in caption).`,
      replyTo: message._id,
      io
    });
    return;
  }

  const pur = result.doc;
  const docLabel = pur.billNo ? `Bill #${pur.billNo} (${pur.purchaseNo})` : pur.purchaseNo;
  const compLabel = pur.companyEntity || 'Elite Digital Print';
  const partyName = pur.vendor?.businessName || pur.vendorName || pur.vendor?.name || 'Vendor';

  await applySignedCopyUpload({
    doc: pur,
    docType: 'purchase',
    docLabel,
    compLabel,
    partyName,
    attachmentUrl,
    pageInfo: result.pageInfo,
    sigCheck,
    matchedBy: result.matchedBy,
    crossCheckNote: '',
    postReplyFn: postToPurchaseBillGroup,
    message,
    user,
    io
  });
}

/**
 * Dispatcher for incoming chat messages in "Signatured Copy" or "Purchase Bill copy".
 * Serializes OCR work via bounded in-worker FIFO queue so large multi-image batches never exhaust RAM or trigger PM2 restarts.
 */
async function processGroupImageMessage({ room, message, user, io }) {
  try {
    if (!room || !message || room.type !== 'group') return;
    if (BOT_NAMES.has(message.senderName)) return;

    const isSalesGroup = room.name === SIGNATURED_COPY_GROUP_NAME;
    const isPurchaseGroup = room.name === PURCHASE_BILL_GROUP_NAME;
    if (!isSalesGroup && !isPurchaseGroup) return;

    const attachment = message.attachment;
    const attachmentUrl = attachment?.fileUrl || attachment?.url;

    if (attachmentUrl && isManualOrHelpDocument({ attachment, content: message.content })) {
      return;
    }

    if (!attachmentUrl && isHelpOrManualCommand(message.content)) {
      const msgKey = message._id ? String(message._id) : '';
      if (msgKey && (await hasExistingBotReply(room._id, message._id))) return;
      if (msgKey && !(await acquireMessageOcrLock(msgKey))) return;
      await handleManualOrHelpCommand({ room, message, io });
      return;
    }

    if (!attachment || !attachmentUrl) return;

    const fileType = String(attachment.fileType || '').toLowerCase();
    const mimeType = String(attachment.mimeType || '').toLowerCase();
    const isPdf = fileType === 'pdf' || mimeType === 'application/pdf' || /\.pdf$/i.test(attachmentUrl);
    const isImage = fileType === 'image' || mimeType.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/i.test(attachmentUrl);
    if (!isImage && !isPdf) return;

    const msgIdStr = message._id ? String(message._id) : '';
    if (msgIdStr && _inFlightMessageIds.has(msgIdStr)) return;

    if (msgIdStr) {
      const alreadyReplied = await hasExistingBotReply(room._id, message._id);
      if (alreadyReplied) return;

      const gotLock = await acquireMessageOcrLock(msgIdStr);
      if (!gotLock) return;

      _inFlightMessageIds.add(msgIdStr);
    }

    return await new Promise((resolve) => {
      _ocrTaskQueue.push(async () => {
        try {
          if (msgIdStr && (await hasExistingBotReply(room._id, message._id))) {
            return;
          }
          if (isPurchaseGroup) {
            await handlePurchaseBillGroupMessage({ message, attachmentUrl, isPdf, isImage, attachment, user, io });
          } else {
            await handleSignaturedCopyGroupMessage({ message, attachmentUrl, isPdf, isImage, attachment, user, io });
          }
        } catch (err) {
          logger.error('[SignedCopyBot] Queued OCR task failed:', err);
          if (msgIdStr && !(await hasExistingBotReply(room._id, message._id))) {
            const postFn = isPurchaseGroup ? postToPurchaseBillGroup : postToSignaturedCopyGroup;
            await postFn({
              content: `⚠️ Could not process **${attachment.fileName || 'file'}** automatically (${err.message || 'OCR error'}). Please try re-uploading this image.`,
              replyTo: message._id,
              io
            }).catch(() => {});
          }
        } finally {
          if (msgIdStr) _inFlightMessageIds.delete(msgIdStr);
          resolve();
        }
      });
      drainOcrQueue();
    });
  } catch (err) {
    logger.error('[SignedCopyBot] processGroupImageMessage error:', err);
  }
}

/**
 * Recover recent image/PDF messages in Signed Copy / Purchase Bill groups that never received a bot reply
 * (e.g., after a PM2 restart/deploy mid-batch). Idempotent across workers via Redis lock + DB replyTo check.
 */
async function recoverMissedGroupImages({ lookbackHours = 24, minAgeMs = 150000, maxPerRun = 30, io = null } = {}) {
  try {
    const rooms = await ChatRoom.find({
      name: { $in: [SIGNATURED_COPY_GROUP_NAME, PURCHASE_BILL_GROUP_NAME] },
      type: 'group',
      isArchived: { $ne: true }
    }).lean();

    if (!rooms || rooms.length === 0) return { scanned: 0, queued: 0 };

    const since = new Date(Date.now() - lookbackHours * 60 * 60 * 1000);
    const before = new Date(Date.now() - minAgeMs);
    const botNamesArr = Array.from(BOT_NAMES);
    let totalScanned = 0;
    let totalQueued = 0;

    for (const room of rooms) {
      const candidates = await ChatMessage.find({
        roomId: room._id,
        createdAt: { $gte: since, $lte: before },
        senderName: { $nin: botNamesArr },
        $or: [
          { 'attachment.fileUrl': { $exists: true, $ne: '' } },
          { 'attachment.url': { $exists: true, $ne: '' } }
        ]
      })
        .sort({ createdAt: 1 })
        .limit(maxPerRun * 2)
        .lean();

      if (!candidates.length) continue;
      totalScanned += candidates.length;

      const candidateIds = candidates.map((m) => m._id);
      const replies = await ChatMessage.find({
        roomId: room._id,
        replyTo: { $in: candidateIds },
        senderName: { $in: botNamesArr }
      })
        .select('replyTo')
        .lean();

      const repliedSet = new Set(replies.map((r) => String(r.replyTo)));
      const missed = candidates
        .filter((m) => !repliedSet.has(String(m._id)) && !isManualOrHelpDocument({ attachment: m.attachment, content: m.content }))
        .slice(0, maxPerRun - totalQueued);

      for (const msg of missed) {
        totalQueued++;
        logger.info(`[SignedCopyBot] Recovering missed group image msg=${msg._id} (seq=${msg.roomSeq}, room=${room.name})`);
        // Enqueue without awaiting completion of the whole queue so recovery fills worker queue smoothly
        processGroupImageMessage({
          room,
          message: msg,
          user: { _id: msg.senderId, id: msg.senderId, name: msg.senderName },
          io: io || global.io
        }).catch(() => {});
      }
      if (totalQueued >= maxPerRun) break;
    }

    return { scanned: totalScanned, queued: totalQueued };
  } catch (err) {
    logger.warn('[SignedCopyBot] recoverMissedGroupImages warning:', err.message);
    return { scanned: 0, queued: 0, error: err.message };
  }
}

/**
 * Notify the corresponding group when an Admin rejects a signed copy or purchase soft copy.
 */
async function notifySignedCopyRejection({ docType, invoiceNo, docNo, companyEntity, partyName, rejectionReason, adminName, io }) {
  try {
    const numberLabel = invoiceNo || docNo || 'Unknown';
    const compLabel = companyEntity || 'ERP';
    const partyPart = partyName ? ` (${partyName})` : '';
    const reasonPart = rejectionReason || 'Rejected by administrator';
    const isPurchase = docType === 'purchase';
    const targetGroup = isPurchase ? PURCHASE_BILL_GROUP_NAME : SIGNATURED_COPY_GROUP_NAME;
    const senderName = isPurchase ? 'Purchase Bill Bot' : 'Signatured Copy Bot';

    await postToGroup({
      groupName: targetGroup,
      senderName,
      content: `🚫 **${isPurchase ? 'Purchase Bill' : 'Signed Copy'} Rejected by ${adminName || 'Admin'}**\nDocument: **${numberLabel}**${partyPart} · ${compLabel}\nReason: ${reasonPart}\nPlease re-upload a clear ${isPurchase ? 'bill copy' : 'signed/stamped copy'} here.`,
      io
    });
  } catch (err) {
    logger.error('[SignedCopyBot] notifySignedCopyRejection error:', err);
  }
}

/**
 * Daily Pending Signed Copy Report (9:30 AM & 9:30 PM IST) for Sales & Challans ("Signatured Copy" group).
 */
async function postNightlyPendingSignedCopySummary(io = null) {
  try {
    const pendingApproval = await BillingInvoice.find({ 'signedCopy.status': 'PENDING' })
      .select('invoiceNo companyEntity customer.businessName customer.name invoiceDate')
      .sort({ invoiceDate: -1 })
      .limit(50)
      .lean();

    const rejectedDocs = await BillingInvoice.find({ 'signedCopy.status': 'REJECTED' })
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
    } else {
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
      await postToSignaturedCopyGroup({ content: lines.join('\n'), io });
    }
  } catch (err) {
    logger.error('[SignedCopyBot] postNightlyPendingSignedCopySummary error:', err);
  }

  // Also post Purchase Bill pending summary in "Purchase Bill copy" group
  try {
    const pendingPur = await BillingPurchase.find({ 'signedCopy.status': 'PENDING' })
      .select('purchaseNo billNo companyEntity vendorName')
      .sort({ date: -1 })
      .limit(50)
      .lean();

    const rejectedPur = await BillingPurchase.find({ 'signedCopy.status': 'REJECTED' })
      .select('purchaseNo billNo companyEntity vendorName')
      .sort({ updated_at: -1 })
      .limit(30)
      .lean();

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const missingPur = await BillingPurchase.find({
      date: { $gte: thirtyDaysAgo },
      $or: [
        { 'signedCopy.status': { $in: ['NONE', null, ''] } },
        { signedCopy: { $exists: false } },
        { 'signedCopy.images': { $size: 0 } }
      ]
    })
      .select('purchaseNo billNo companyEntity vendorName')
      .sort({ date: -1 })
      .limit(60)
      .lean();

    if (pendingPur.length === 0 && rejectedPur.length === 0 && missingPur.length === 0) {
      await postToPurchaseBillGroup({
        content: `📋 **Purchase Bill Summary**\n✅ All recent purchase bills have approved soft copies! Zero pending items.`,
        io
      });
    } else {
      const pLines = ['📋 **Purchase Bill Copy Pending Report**'];
      if (pendingPur.length > 0) {
        pLines.push(`\n⏳ **Waiting Admin Approval (${pendingPur.length}):**`);
        pLines.push(pendingPur.slice(0, 25).map(p => `• ${p.billNo ? `Bill #${p.billNo}` : p.purchaseNo} — ${p.vendorName || ''} (${p.companyEntity})`).join('\n'));
        if (pendingPur.length > 25) pLines.push(`...and ${pendingPur.length - 25} more`);
      }
      if (rejectedPur.length > 0) {
        pLines.push(`\n🚫 **Rejected — Needs Re-Upload (${rejectedPur.length}):**`);
        pLines.push(rejectedPur.slice(0, 20).map(p => `• ${p.billNo ? `Bill #${p.billNo}` : p.purchaseNo} (${p.companyEntity})`).join('\n'));
      }
      if (missingPur.length > 0) {
        pLines.push(`\n📄 **Missing Purchase Copy — Last 30 Days (${missingPur.length}):**`);
        pLines.push(missingPur.slice(0, 30).map(p => `• ${p.billNo ? `Bill #${p.billNo}` : p.purchaseNo} (${p.companyEntity})`).join('\n'));
        if (missingPur.length > 30) pLines.push(`...and ${missingPur.length - 30} more`);
      }
      await postToPurchaseBillGroup({ content: pLines.join('\n'), io });
    }
  } catch (err) {
    logger.error('[PurchaseBillBot] purchase pending summary error:', err);
  }
}

module.exports = {
  SIGNATURED_COPY_GROUP_NAME,
  PURCHASE_BILL_GROUP_NAME,
  ensureSignaturedCopyGroup,
  ensurePurchaseBillGroup,
  postToSignaturedCopyGroup,
  postToPurchaseBillGroup,
  autoCropPaper,
  extractInvoiceMetadata,
  detectPhysicalSignatureOrStamp,
  findMatchingDocument,
  findMatchingPurchase,
  processGroupImageMessage,
  recoverMissedGroupImages,
  notifySignedCopyRejection,
  postNightlyPendingSignedCopySummary
};
