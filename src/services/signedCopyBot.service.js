const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const sharp = require('sharp');
const mongoose = require('mongoose');
const BillingInvoice = require('../db/models/billingInvoice.model');
const FabricChallan = require('../db/models/fabricChallan.model');
const DeliveryChallan = require('../db/models/deliveryChallan.model');
const JobChallan = require('../db/models/jobChallan.model');
const BillingPurchase = require('../db/models/billingPurchase.model');
const BillingVendor = require('../db/models/billingVendor.model');
const PendingPurchaseUpload = require('../db/models/pendingPurchaseUpload.model');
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
} catch (_) { }

const execFileAsync = promisify(execFile);

const SIGNATURED_COPY_GROUP_NAME = 'EDP | Signature';
const PURCHASE_BILL_GROUP_NAME = 'EDP | Purchase Bill copy';
const LEGACY_GROUP_NAMES = {
  [SIGNATURED_COPY_GROUP_NAME]: ['Signatured Copy'],
  [PURCHASE_BILL_GROUP_NAME]: ['Purchase Bill copy'],
};
const DEFAULT_OWNER_EMAIL = 'harshitsidapara2468@gmail.com';
const DEFAULT_OWNER_ID = '6a3117fd0c36d0a94603e8fe';

const MAX_PAGES_PURCHASE = 6;
const MAX_PAGES_SALES = 6;

const BOT_NAMES = new Set(['Signatured Copy Bot', 'Purchase Bill Bot']);
const EDP_COMPANY_REGEX = /^(?:elite\s*digital\s*prints?|edp|digital_print)$/i;
const EDP_MONGO_COMPANY_FILTER = {
  companyEntity: { $in: ['Elite Digital Print', 'Elite Digital Prints', 'EDP', /^elite\s*digital\s*prints?$/i] }
};

function isEdpEntityName(raw) {
  const s = String(raw || '').trim();
  return Boolean(s && EDP_COMPANY_REGEX.test(s));
}

function isEdpDocument(docType, doc) {
  if (!doc) return false;
  if (docType === 'delivery_challan') return isEdpEntityName(doc.companyEntity);
  if (docType === 'job_challan') return isEdpEntityName(doc.companyName || doc.companyEntity);
  if (docType === 'challan') return !doc.companyEntity || isEdpEntityName(doc.companyEntity);
  return isEdpEntityName(doc.companyEntity);
}
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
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
  } catch (_) { }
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

  if (!room && LEGACY_GROUP_NAMES[groupName]?.length) {
    room = await ChatRoom.findOne({
      name: { $in: LEGACY_GROUP_NAMES[groupName] },
      type: 'group',
      isArchived: { $ne: true }
    });
    if (room) {
      room.name = groupName;
      await room.save();
      logger.info(`[SignedCopyBot] Renamed legacy group to "${groupName}" (${room._id})`);
    }
  }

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
async function postToGroup({
  groupName,
  senderName = 'Signatured Copy Bot',
  content,
  replyTo = null,
  mentions = [],
  activityMeta = undefined,
  io = null
}) {
  try {
    const room = await ensureGroupByName(groupName);
    const owner = await resolveOwnerUser();
    const updatedRoom = await ChatRoom.findByIdAndUpdate(
      room._id,
      { $inc: { lastSeq: 1 }, updatedAt: new Date() },
      { new: true }
    );

    const mentionIds = Array.from(
      new Set((mentions || []).map((id) => String(id)).filter((id) => mongoose.Types.ObjectId.isValid(id)))
    ).map((id) => new mongoose.Types.ObjectId(id));

    const newMessage = await ChatMessage.create({
      roomId: room._id,
      senderId: owner._id,
      senderName,
      content: String(content || '').trim(),
      replyTo: replyTo || null,
      mentions: mentionIds,
      activityMeta: activityMeta || undefined,
      type: 'text',
      msgType: 'human',
      priority: 'normal',
      readBy: [],
      createdAt: new Date(),
      roomSeq: updatedRoom?.lastSeq || 1
    });

    const populatedMessage = await ChatMessage.findById(newMessage._id)
      .populate('senderId', 'name username email role')
      .populate('mentions', 'name username email')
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

      mentionIds.forEach((uid) => {
        activeIo.to(`user_${uid}`).emit('mention-notification', {
          roomId: String(room._id),
          senderName,
          content: String(content || '').slice(0, 140),
          messageId: String(newMessage._id)
        });
      });
    }

    return newMessage;
  } catch (err) {
    logger.error(`[SignedCopyBot] postToGroup(${groupName}) error:`, err);
    return null;
  }
}

const postToSignaturedCopyGroup = ({ content, replyTo = null, mentions = [], activityMeta = undefined, io = null }) =>
  postToGroup({ groupName: SIGNATURED_COPY_GROUP_NAME, senderName: 'Signatured Copy Bot', content, replyTo, mentions, activityMeta, io });

const postToPurchaseBillGroup = ({ content, replyTo = null, mentions = [], activityMeta = undefined, io = null }) =>
  postToGroup({ groupName: PURCHASE_BILL_GROUP_NAME, senderName: 'Purchase Bill Bot', content, replyTo, mentions, activityMeta, io });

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
 * Check image resolution, brightness, and edge sharpness before relying on blurry OCR results.
 */
async function checkImageReadability(imageBuffer, croppedPaper = null) {
  try {
    const targetBuf = croppedPaper || imageBuffer;
    const meta = await sharp(targetBuf).metadata();
    const wOrig = meta.width || 0;
    const hOrig = meta.height || 0;
    if (wOrig > 0 && hOrig > 0 && Math.min(wOrig, hOrig) < 350) {
      return {
        isReadable: false,
        issue: `low resolution (${wOrig}x${hOrig}px)`
      };
    }

    const { data, info } = await sharp(targetBuf)
      .resize(320, null, { withoutEnlargement: true })
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const { width: w, height: h } = info;
    if (!w || !h || data.length === 0) return { isReadable: true, issue: '' };

    let sum = 0;
    let edgeSum = 0;
    let edgeSamples = 0;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const val = data[idx];
        sum += val;
        if (x > 0 && y > 0) {
          const dx = Math.abs(val - data[idx - 1]);
          const dy = Math.abs(val - data[idx - w]);
          edgeSum += dx + dy;
          edgeSamples++;
        }
      }
    }

    const meanLum = sum / (w * h);
    const avgEdge = edgeSamples > 0 ? edgeSum / edgeSamples : 10;

    if (meanLum < 38) {
      return { isReadable: false, issue: 'photo is too dark' };
    }
    if (meanLum > 248 && avgEdge < 3) {
      return { isReadable: false, issue: 'photo is washed out / overexposed' };
    }
    if (avgEdge < 2.8) {
      return { isReadable: false, issue: 'text edges are severely blurry' };
    }

    return { isReadable: true, issue: '', meanLum, avgEdge };
  } catch (err) {
    logger.warn('[SignedCopyBot] checkImageReadability skipped:', err.message);
    return { isReadable: true, issue: '' };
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
    fs.promises.unlink(tmpFile).catch(() => { });
  }
}

/**
 * Normalize month name date formats (e.g. 05-Dec-2026) and DD-MM-YYYY to YYYY-MM-DD, plus currency totals.
 */
function extractDatesAndAmounts(text) {
  if (!text) return { dates: [], amounts: [] };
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
  const labeledAmts = text.matchAll(/(?:Net\s*(?:Amount|Payable|Receivable)|Grand\s*Total|Invoice\s*Total|Bill\s*Amount|Total\s*(?:Amount|Value)?)\s*[:=\-]?\s*(?:Rs\.?|INR|₹)?\s*([\d,]{2,12}(?:\.\d{1,2})?)/gi);
  for (const m of labeledAmts) {
    const num = Number(m[1].replace(/,/g, ''));
    if (!isNaN(num) && num >= 50) amounts.add(num);
  }
  const rsAmts = text.matchAll(/(?:Rs\.?|INR|₹)\s*([\d,]{3,12}(?:\.\d{1,2})?)/gi);
  for (const m of rsAmts) {
    const num = Number(m[1].replace(/,/g, ''));
    if (!isNaN(num) && num >= 50) amounts.add(num);
  }

  return { dates: Array.from(dates), amounts: Array.from(amounts) };
}

/**
 * Parse page count hint from OCR text or caption ("Page 3 of 5", "p3", "page 4").
 */
function parsePageInfo(text = '', captionText = '') {
  const combined = `${text || ''}\n${captionText || ''}`;
  const fullMatch = combined.match(/Page\s*(\d+)\s*(?:of|\/)\s*(\d+)/i);
  if (fullMatch) {
    return { current: Number(fullMatch[1]), total: Number(fullMatch[2]) };
  }
  const capMatch = String(captionText || '').match(/\b(?:page|pg|p)\s*[-.:]?\s*(\d{1,2})\b/i);
  if (capMatch) {
    const curr = Number(capMatch[1]);
    if (curr >= 1 && curr <= MAX_PAGES_PURCHASE) {
      return { current: curr, total: MAX_PAGES_PURCHASE };
    }
  }
  return null;
}

/**
 * Extract Invoice Number, Delivery/Job Challan No, Date, Amount, Purchase/Bill No, and Page Info from OCR/PDF text.
 */
function parseDocumentMetadataFromText(text, captionText = '') {
  if (!text) {
    return {
      invoiceNo: null,
      challanNo: null,
      deliveryChallanNo: null,
      jobChallanNo: null,
      numericChallanNo: null,
      purchaseNo: null,
      dateIso: null,
      dates: [],
      amount: null,
      amounts: [],
      pageInfo: parsePageInfo('', captionText)
    };
  }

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

  // Delivery Challan (e.g. SO-1001, SO-1002)
  let deliveryChallanNo = null;
  const dcMatch = text.match(/\b(SO[-\/]\d{2,6})\b/i);
  if (dcMatch) {
    deliveryChallanNo = dcMatch[1].toUpperCase().replace('/', '-');
  }

  // Job Challan (e.g. ESC-001, JC-101, EJC-12, ES-102, EW-105, YJ-12)
  let jobChallanNo = null;
  const jcMatch = text.match(/(?:Job\s*Challan|Challan\s*No\.?)?\s*[:.#-]?\s*\b((?:ESC|EJC|JC|ES|EW|YJ|EF|EDP)[-\/]\d{1,6})\b/i);
  if (jcMatch && !dcMatch) {
    jobChallanNo = jcMatch[1].toUpperCase();
  }

  let challanNo = null;
  const challanMatch = text.match(/\b((?:EDP|EE|EF|SO|EW|YJ|ES|YJMC|EFMC|ESC|EJC|JC)[-\/]\d{2,6})\b/i);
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

  const { dates, amounts } = extractDatesAndAmounts(text);
  const dateIso = dates[0] || null;
  const amount = amounts.length > 0 ? Math.max(...amounts) : null;
  const pageInfo = parsePageInfo(text, captionText);

  return {
    invoiceNo,
    challanNo,
    deliveryChallanNo,
    jobChallanNo,
    numericChallanNo,
    purchaseNo,
    dateIso,
    dates,
    amount,
    amounts,
    pageInfo
  };
}

/**
 * Extract Sales Invoice/Challan Metadata across orientations using local Tesseract on paper-cropped buffer.
 */
async function extractInvoiceMetadata(imageBuffer, preCroppedBuf = null, captionText = '') {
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
      const parsed = parseDocumentMetadataFromText(text, captionText);
      if (parsed.invoiceNo || parsed.purchaseNo || parsed.deliveryChallanNo || parsed.jobChallanNo) {
        return { ...parsed, angle, ocrText: text };
      }
      if (!partialMeta.challanNo && parsed.challanNo) partialMeta = { ...partialMeta, ...parsed };
      if (!foundHeaderAngle && /TAX\s*INVOICE|CHALLAN|ELITE\s*DIGITAL|YAMUNAJI|ELITE\s*FABTEX|ELITE\s*EDITION|SOBISE/i.test(text)) {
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
      const parsedBox = parseDocumentMetadataFromText(boxText, captionText);
      if (parsedBox.invoiceNo || parsedBox.purchaseNo || parsedBox.deliveryChallanNo || parsedBox.jobChallanNo) {
        const mergedDates = Array.from(new Set([...(partialMeta.dates || []), ...(parsedBox.dates || [])]));
        const mergedAmts = Array.from(new Set([...(partialMeta.amounts || []), ...(parsedBox.amounts || [])]));
        return {
          ...partialMeta,
          ...parsedBox,
          dates: mergedDates,
          amounts: mergedAmts,
          dateIso: parsedBox.dateIso || partialMeta.dateIso || null,
          amount: parsedBox.amount || partialMeta.amount || null,
          angle: candAngle,
          ocrText: `${bestText}\n${boxText}`
        };
      }

      await boxPipeline.clone().threshold(150).png().toFile(threshTmp);
      const { stdout: sparseText } = await execFileAsync('tesseract', [threshTmp, 'stdout', '--psm', '11'], {
        timeout: 15000,
        maxBuffer: 4 * 1024 * 1024
      });
      const parsedSparse = parseDocumentMetadataFromText(sparseText, captionText);
      if (parsedSparse.invoiceNo || parsedSparse.purchaseNo || parsedSparse.challanNo || parsedSparse.deliveryChallanNo || parsedSparse.jobChallanNo) {
        const mergedDates = Array.from(new Set([...(partialMeta.dates || []), ...(parsedSparse.dates || [])]));
        const mergedAmts = Array.from(new Set([...(partialMeta.amounts || []), ...(parsedSparse.amounts || [])]));
        return {
          ...partialMeta,
          ...parsedSparse,
          dates: mergedDates,
          amounts: mergedAmts,
          dateIso: parsedSparse.dateIso || partialMeta.dateIso || null,
          amount: parsedSparse.amount || partialMeta.amount || null,
          angle: candAngle,
          ocrText: `${bestText}\n${sparseText}`
        };
      }
    } catch (boxErr) {
      logger.warn(`[SignedCopyBot] Box OCR fallback warning (angle=${candAngle}):`, boxErr.message);
    } finally {
      fs.promises.unlink(cropTmp).catch(() => { });
      fs.promises.unlink(threshTmp).catch(() => { });
    }
  }

  return {
    invoiceNo: null,
    challanNo: partialMeta.challanNo || null,
    deliveryChallanNo: partialMeta.deliveryChallanNo || null,
    jobChallanNo: partialMeta.jobChallanNo || null,
    numericChallanNo: partialMeta.numericChallanNo || null,
    purchaseNo: null,
    dateIso: partialMeta.dateIso || null,
    dates: partialMeta.dates || [],
    amount: partialMeta.amount || null,
    amounts: partialMeta.amounts || [],
    pageInfo: partialMeta.pageInfo || parsePageInfo(bestText, captionText),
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
 * Shared Date / Amount / Party cross-check note builder.
 */
function buildCrossCheckNote({ ocrText = '', dates = [], amounts = [], expectedDate, expectedAmount, expectedParty }) {
  const warnings = [];
  const cleanOcr = String(ocrText || '');
  const upperOcr = cleanOcr.toUpperCase();

  // 1. Date Check (> 5 days gap when OCR extracted clear dates)
  if (expectedDate) {
    const dbDt = new Date(expectedDate);
    if (!isNaN(dbDt.getTime())) {
      const dbIso = dbDt.toISOString().split('T')[0];
      const candidateDates = Array.isArray(dates) ? dates.filter(Boolean) : [];
      if (candidateDates.length > 0) {
        const withinTolerance = candidateDates.some(
          (d) => Math.abs(new Date(d).getTime() - dbDt.getTime()) <= 5 * 24 * 60 * 60 * 1000
        );
        if (!withinTolerance) {
          warnings.push(`⚠️ Date Mismatch: Photo shows ${candidateDates[0]} vs ERP Date ${dbIso}`);
        }
      }
    }
  }

  // 2. Amount Check (> max(₹15, 1.5%) gap when OCR extracted clear total)
  const dbAmt = Number(expectedAmount || 0);
  if (dbAmt > 0 && Array.isArray(amounts) && amounts.length > 0) {
    const tol = Math.max(15, dbAmt * 0.015);
    const hasMatch = amounts.some((a) => Math.abs(Number(a) - dbAmt) <= tol);
    if (!hasMatch) {
      const ocrBestAmt = Math.max(...amounts);
      warnings.push(`⚠️ Amount Mismatch: Photo shows ₹${ocrBestAmt.toLocaleString('en-IN')} vs ERP ₹${dbAmt.toLocaleString('en-IN')}`);
    }
  }

  // 3. Party Name Cross-Check (only when OCR extracted rich text > 100 chars)
  if (expectedParty && upperOcr.length >= 100) {
    const stopWords = new Set(['PVT', 'LTD', 'LIMITED', 'PRIVATE', 'TEXTILE', 'TEXTILES', 'FASHION', 'CREATION', 'CREATIONS', 'MILLS', 'FABRICS', 'INDUSTRIES', 'TRADING', 'INDIA', 'ENTERPRISE', 'ENTERPRISES', 'COMPANIES', 'AND', 'THE']);
    const tokens = String(expectedParty)
      .toUpperCase()
      .split(/[^A-Z0-9]+/)
      .filter((t) => t.length >= 4 && !stopWords.has(t));
    if (tokens.length > 0 && !tokens.some((tok) => upperOcr.includes(tok))) {
      warnings.push(`⚠️ Party Check: "${expectedParty}" not clearly seen in photo OCR — please verify party`);
    }
  }

  return warnings.join('\n');
}

/**
 * Find matching BillingInvoice, DeliveryChallan, JobChallan, FabricChallan, or BillingPurchase in MongoDB.
 */
async function findMatchingDocument(meta) {
  const ocrDates = meta.dates && meta.dates.length > 0 ? meta.dates : (meta.dateIso ? [meta.dateIso] : []);
  const ocrAmounts = meta.amounts && meta.amounts.length > 0 ? meta.amounts : (meta.amount ? [meta.amount] : []);

  // 1. BillingInvoice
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
      const crossCheckNote = buildCrossCheckNote({
        ocrText: meta.ocrText,
        dates: ocrDates,
        amounts: ocrAmounts,
        expectedDate: inv.invoiceDate,
        expectedAmount: inv.grandTotal,
        expectedParty: inv.customer?.businessName || inv.customer?.name
      });
      return { docType: 'invoice', doc: inv, matchedBy: 'invoiceNo', crossCheckNote };
    }
  }

  // 2. DeliveryChallan (e.g. SO-1001)
  const dcCandidate = meta.deliveryChallanNo || (meta.challanNo && /^SO[-]/i.test(meta.challanNo) ? meta.challanNo : null);
  if (dcCandidate) {
    const escDc = dcCandidate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const dc = await DeliveryChallan.findOne({ challanNo: new RegExp(`^${escDc}$`, 'i') });
    if (dc) {
      const crossCheckNote = buildCrossCheckNote({
        ocrText: meta.ocrText,
        dates: ocrDates,
        amounts: ocrAmounts,
        expectedDate: dc.challanDate,
        expectedAmount: dc.grandTotal,
        expectedParty: dc.customer?.businessName || dc.customer?.name
      });
      return { docType: 'delivery_challan', doc: dc, matchedBy: `DeliveryChallan (${dc.challanNo})`, crossCheckNote };
    }
  }

  // 3. JobChallan (e.g. ESC-001, JC-101, EW-102)
  const jcCandidate = meta.jobChallanNo || meta.challanNo;
  if (jcCandidate) {
    const escJc = jcCandidate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const jc = await JobChallan.findOne({ challanNo: new RegExp(`^${escJc}$`, 'i') }).sort({ createdAt: -1 });
    if (jc) {
      const crossCheckNote = buildCrossCheckNote({
        ocrText: meta.ocrText,
        dates: ocrDates,
        amounts: ocrAmounts,
        expectedDate: jc.challanDate,
        expectedAmount: jc.totalValue,
        expectedParty: jc.party?.name
      });
      return { docType: 'job_challan', doc: jc, matchedBy: `JobChallan (${jc.challanNo})`, crossCheckNote };
    }
  }

  // 4. BillingInvoice via linked ourChallanNo
  if (meta.challanNo) {
    const escChal = meta.challanNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const candidates = await BillingInvoice.find({
      ourChallanNo: new RegExp(escChal, 'i')
    }).sort({ created_at: -1 }).limit(5);

    const edpCandidates = candidates.filter((c) => isEdpEntityName(c.companyEntity));
    const pool = edpCandidates.length > 0 ? edpCandidates : candidates;

    if (pool.length === 1) {
      const picked = pool[0];
      const crossCheckNote = buildCrossCheckNote({
        ocrText: meta.ocrText,
        dates: ocrDates,
        amounts: ocrAmounts,
        expectedDate: picked.invoiceDate,
        expectedAmount: picked.grandTotal,
        expectedParty: picked.customer?.businessName || picked.customer?.name
      });
      return { docType: 'invoice', doc: picked, matchedBy: `Challan (${meta.challanNo})`, crossCheckNote };
    }
    if (pool.length > 1) {
      const byDate = meta.dateIso
        ? pool.find((c) => c.invoiceDate && new Date(c.invoiceDate).toISOString().split('T')[0] === meta.dateIso)
        : null;
      const byAmt = meta.amount
        ? pool.find((c) => Math.abs(Number(c.grandTotal || 0) - meta.amount) <= 15)
        : null;
      const picked = byDate || byAmt || pool[0];
      const crossCheckNote = buildCrossCheckNote({
        ocrText: meta.ocrText,
        dates: ocrDates,
        amounts: ocrAmounts,
        expectedDate: picked.invoiceDate,
        expectedAmount: picked.grandTotal,
        expectedParty: picked.customer?.businessName || picked.customer?.name
      });
      return { docType: 'invoice', doc: picked, matchedBy: `Challan (${meta.challanNo}) + Date/Amt`, crossCheckNote };
    }
  }

  // 5. BillingPurchase explicit PUR/... fallback
  if (meta.purchaseNo) {
    const escPur = meta.purchaseNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pur = await BillingPurchase.findOne({ purchaseNo: new RegExp(`^${escPur}$`, 'i') });
    if (pur) {
      return { docType: 'purchase', doc: pur, matchedBy: 'purchaseNo', crossCheckNote: '' };
    }
  }

  // 6. FabricChallan numeric challan
  if (meta.numericChallanNo) {
    const chal = await FabricChallan.findOne({ challanNo: meta.numericChallanNo });
    if (chal) {
      const crossCheckNote = buildCrossCheckNote({
        ocrText: meta.ocrText,
        dates: ocrDates,
        amounts: [],
        expectedDate: chal.date,
        expectedAmount: 0,
        expectedParty: chal.partyName
      });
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

async function extractMetadataFromPdf(pdfBuffer, captionText = '') {
  const text = await extractRawTextFromPdf(pdfBuffer);
  if (text && text.trim().length > 20) {
    return { ...parseDocumentMetadataFromText(text, captionText), isPdfText: true, ocrText: text };
  }
  return {
    invoiceNo: null,
    challanNo: null,
    deliveryChallanNo: null,
    jobChallanNo: null,
    numericChallanNo: null,
    purchaseNo: null,
    dateIso: null,
    dates: [],
    amount: null,
    amounts: [],
    pageInfo: parsePageInfo('', captionText),
    isPdfText: false,
    ocrText: ''
  };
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
      if (score >= 9) break;
    } catch (err) {
      logger.warn(`[PurchaseBillBot] OCR angle ${angle} error:`, err.message);
    }
  }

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
 * Heuristic Vendor Bill No. extractor for unmatched bills.
 */
function extractVendorBillNoHint(ocrText = '') {
  const match = String(ocrText || '').match(
    /(?:Tax\s*Invoice|Bill|Invoice|Inv)\s*(?:No\.?|Number|#)\s*[:.#\-]?\s*([A-Z0-9][A-Z0-9\/\-]{1,22})/i
  );
  if (match && !/^(?:DATE|DT|GSTIN|PAGE|OF|NO)$/i.test(match[1])) {
    return match[1].toUpperCase();
  }
  return '';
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
  const pageInfo = parsePageInfo(ocrText, captionText);

  // 1. Direct purchaseNo (PUR/...) check
  const purMatch = combinedText.match(/\b(PUR\s*[\/\\|]\s*\d{2}\s*[-–—.]\s*\d{2}\s*[\/\\|]\s*\d{1,6})\b/i);
  if (purMatch) {
    const pNo = purMatch[1].toUpperCase().replace(/\s+/g, '');
    const esc = pNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const direct = await BillingPurchase.findOne({ purchaseNo: new RegExp(`^${esc}$`, 'i') });
    if (direct) {
      const { dates, amounts } = extractDatesAndAmounts(combinedText);
      return {
        doc: direct,
        matchedBy: `purchaseNo (${direct.purchaseNo})`,
        score: 200,
        pageInfo,
        extractedSummary: { buyerEntities: [], vendorGstins: [], dates, amounts, billNoHint: extractVendorBillNoHint(combinedText) }
      };
    }
  }

  // 2. Extract all 15-char GSTINs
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
  const billNoHint = extractVendorBillNoHint(combinedText);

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

    if (buyerEntities.includes(cand.companyEntity)) {
      score += 35;
      signals.push(`Buyer (${cand.companyEntity})`);
    }

    const candAmt = Number(cand.grandTotal || cand.totalAmount || 0);
    if (candAmt > 0 && amounts.length > 0) {
      if (amounts.some((a) => Math.abs(a - candAmt) <= Math.max(10, candAmt * 0.01))) {
        score += 45;
        signals.push(`Amt ₹${candAmt}`);
      }
    } else if (candAmt > 0 && upperText.includes(String(Math.round(candAmt)))) {
      score += 35;
      signals.push(`Amt ₹${candAmt}`);
    }

    const candDateRaw = cand.billDate || cand.date;
    if (candDateRaw && dates.length > 0) {
      const candMs = new Date(candDateRaw).getTime();
      const dateMatched = dates.some((d) => Math.abs(new Date(d).getTime() - candMs) <= 2 * 24 * 60 * 60 * 1000);
      if (dateMatched) {
        score += 30;
        signals.push('Date');
      }
    }

    if (!cand.signedCopy?.images?.length) score += 2;

    if (cand && score >= 120 && (billMatched || (vendorMatched && signals.length >= 3))) {
      const edpBonus = isEdpEntityName(cand.companyEntity) ? 50 : 0;
      if (score + edpBonus > bestScore) {
        bestScore = score + edpBonus;
        bestDoc = cand;
        bestSignals = signals;
      }
    }
  }

  return {
    doc: bestDoc,
    matchedBy: bestSignals.join(' + '),
    score: bestScore,
    pageInfo,
    extractedSummary: { buyerEntities, vendorGstins, dates, amounts, billNoHint }
  };
}

/**
 * Build GSTR-2B / GSTIN ITC Verification badge for a BillingPurchase.
 */
function buildGstItcBadge(pur, ocrVendorGstins = []) {
  if (!pur) return '';
  const erpGstin = String(pur.vendor?.gstin || '').trim().toUpperCase();
  const totalTax = Number(pur.totalTax || pur.gstAmount || 0);
  const taxLabel = pur.taxType === 'IGST' ? `IGST ₹${totalTax.toLocaleString('en-IN')}` : `CGST+SGST ₹${totalTax.toLocaleString('en-IN')}`;

  if (!erpGstin) {
    if (ocrVendorGstins.length > 0) {
      return `🏷️ GST Check: Bill GSTIN \`${ocrVendorGstins[0]}\` not saved in ERP vendor — update GSTIN for GSTR-2B ITC`;
    }
    return `🏷️ GST Check: No Vendor GSTIN in ERP (Unregistered / Verify GSTR-2B)`;
  }

  const validFormat = GSTIN_REGEX.test(erpGstin);
  if (ocrVendorGstins.length > 0 && !ocrVendorGstins.includes(erpGstin)) {
    return `⚠️ GST Mismatch: Bill shows \`${ocrVendorGstins[0]}\` vs ERP \`${erpGstin}\``;
  }

  if (!validFormat) {
    return `⚠️ GST Check: Invalid GSTIN format \`${erpGstin}\` — verify GSTR-2B`;
  }

  if (totalTax > 0) {
    return `🏷️ GST Check: \`${erpGstin}\` · B2B ITC Ready (${taxLabel})`;
  }

  return `🏷️ GST Check: \`${erpGstin}\` · Registered B2B (0% / Exempt Tax)`;
}

/**
 * Build uniform ChatMessage activityMeta for Signed Copy / Purchase Bill cards so "Open ->"
 * can navigate straight to the exact company, tab, and record.
 */
function buildSignedCopyActivityMeta({ docType, doc, docLabel, compLabel }) {
  const companyEntity = compLabel || doc?.companyEntity || doc?.companyName || '';
  const docNumber =
    doc?.invoiceNo ||
    doc?.purchaseNo ||
    doc?.billNo ||
    doc?.challanNo ||
    docLabel ||
    '';
  return {
    action: 'SIGNED_COPY_UPLOADED',
    module: docType === 'purchase' ? 'Purchase' : 'Billing',
    recordRef: docLabel,
    recordId: String(doc?._id || ''),
    department: companyEntity,
    recordData: {
      docType,
      docLabel,
      companyEntity,
      docNumber,
    },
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
  extraBadges = '',
  maxPages = MAX_PAGES_SALES,
  postReplyFn,
  message,
  user,
  io
}) {
  if (doc.signedCopy?.status === 'APPROVED') {
    await postReplyFn({
      content: `ℹ️ Already Approved — **${docLabel}** (${compLabel}) already has an **APPROVED** copy.`,
      replyTo: message._id,
      activityMeta: buildSignedCopyActivityMeta({ docType, doc, docLabel, compLabel }),
      io
    });
    return;
  }

  const existingImages = Array.isArray(doc.signedCopy?.images) && doc.signedCopy?.status !== 'REJECTED'
    ? doc.signedCopy.images.filter(Boolean)
    : [];

  const cap = Math.min(maxPages, pageInfo?.total || maxPages);
  const isMultiPageExtra = Boolean(
    !existingImages.includes(attachmentUrl) &&
    existingImages.length > 0 &&
    existingImages.length < cap &&
    ((pageInfo && pageInfo.total > 1) || (docType === 'purchase' && existingImages.length < MAX_PAGES_PURCHASE))
  );

  if (doc.signedCopy?.status === 'PENDING' && existingImages.length > 0 && !isMultiPageExtra) {
    await postReplyFn({
      content: `ℹ️ Already Sent — **${docLabel}** (${compLabel}) already has ${existingImages.length} file(s) uploaded by ${doc.signedCopy.uploadedByName || 'a user'}.\nCurrent Status: **Pending Admin Approval** *(Admin can reply \`approve\` or \`reject <reason>\` here)*.`,
      replyTo: message._id,
      activityMeta: buildSignedCopyActivityMeta({ docType, doc, docLabel, compLabel }),
      io
    });
    return;
  }

  const nextImages = existingImages.includes(attachmentUrl)
    ? existingImages.slice(0, maxPages)
    : [...existingImages, attachmentUrl].slice(0, maxPages);
  const uploaderName = user?.name || message.senderName || 'Staff User';
  const uploaderId = String(user?.id || user?._id || message.senderId || 'user');

  doc.signedCopy = {
    images: nextImages,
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

  const pageLabel = pageInfo
    ? ` · Page ${pageInfo.current} of ${pageInfo.total}`
    : (nextImages.length > 1 ? ` · Page ${nextImages.length}` : '');
  const matchInfo = matchedBy && matchedBy !== 'invoiceNo' ? ` (Matched via ${matchedBy})` : '';
  const extraNote = crossCheckNote ? `\n${crossCheckNote}` : '';
  const badgeNote = extraBadges ? `\n${extraBadges}` : '';

  await postReplyFn({
    content: `✅ Uploaded to **${compLabel}** → **${docLabel}** (${partyName}${pageLabel})${matchInfo}\nCheck: ${sigCheck.reason}${badgeNote}${extraNote}\nStatus: **Pending Admin Approval** *(Admin: reply \`approve\` or \`reject <reason>\`)*`,
    replyTo: message._id,
    activityMeta: buildSignedCopyActivityMeta({ docType, doc, docLabel, compLabel }),
    io
  });
}

/**
 * Resolve doc label across Invoice, DeliveryChallan, JobChallan, FabricChallan, BillingPurchase.
 */
function getDocDisplayFields(docType, doc) {
  if (!doc) return { docLabel: '', compLabel: 'ERP', partyName: 'Party' };
  if (docType === 'purchase') {
    return {
      docLabel: doc.billNo ? `Bill #${doc.billNo} (${doc.purchaseNo})` : doc.purchaseNo,
      compLabel: doc.companyEntity || 'Elite Digital Print',
      partyName: doc.vendor?.businessName || doc.vendorName || doc.vendor?.name || 'Vendor'
    };
  }
  if (docType === 'delivery_challan') {
    return {
      docLabel: `DC ${doc.challanNo}`,
      compLabel: doc.companyEntity || 'Sobise',
      partyName: doc.customer?.businessName || doc.customer?.name || 'Customer'
    };
  }
  if (docType === 'job_challan') {
    return {
      docLabel: `Job Challan ${doc.challanNo}`,
      compLabel: doc.companyName || doc.companyEntity || 'Elite Stitching',
      partyName: doc.party?.name || 'Job Party'
    };
  }
  if (docType === 'challan') {
    return {
      docLabel: `Challan #${doc.challanNo}`,
      compLabel: doc.companyEntity || 'Elite Digital Print',
      partyName: doc.partyName || 'Party'
    };
  }
  return {
    docLabel: doc.invoiceNo || String(doc._id),
    compLabel: doc.companyEntity || 'Elite Digital Print',
    partyName: doc.customer?.businessName || doc.customer?.name || 'Party'
  };
}

/**
 * Handle image/PDF messages sent in the "Signatured Copy" (Sales/Challan) group.
 */
async function handleSignaturedCopyGroupMessage({ message, attachmentUrl, isPdf, isImage, attachment, user, io }) {
  const buffer = await fetchAttachmentBuffer(attachmentUrl);
  const captionText = message.content || '';
  let meta;
  let sigCheck;

  if (isPdf) {
    meta = await extractMetadataFromPdf(buffer, captionText);
    sigCheck = { isSigned: true, signatureType: 'pdf_document', reason: 'PDF signed copy uploaded' };
  } else {
    const croppedPaper = await autoCropPaper(buffer);
    const quality = await checkImageReadability(buffer, croppedPaper);
    meta = await extractInvoiceMetadata(buffer, croppedPaper, captionText);
    const ocrAlnumLen = String(meta.ocrText || '').replace(/[^a-zA-Z0-9]/g, '').length;

    if (!quality.isReadable && ocrAlnumLen < 15 && !meta.invoiceNo && !meta.deliveryChallanNo && !meta.jobChallanNo && !meta.challanNo) {
      await postToSignaturedCopyGroup({
        content: `⚠️ **Photo Rejected — Too blurry, dark, or low-resolution** (${quality.issue}).\nTip: Please retake flat in bright light so the **Invoice/Challan No. & signature** are sharp and readable.`,
        replyTo: message._id,
        io
      });
      return;
    }

    sigCheck = await detectPhysicalSignatureOrStamp(buffer, meta.angle || 0);
  }

  if (!meta.invoiceNo && !meta.deliveryChallanNo && !meta.jobChallanNo && !meta.challanNo && !meta.purchaseNo && !meta.numericChallanNo && captionText) {
    const capParsed = parseDocumentMetadataFromText(captionText, captionText);
    meta = {
      ...meta,
      ...capParsed,
      dates: Array.from(new Set([...(meta.dates || []), ...(capParsed.dates || [])])),
      amounts: Array.from(new Set([...(meta.amounts || []), ...(capParsed.amounts || [])]))
    };
  }

  // Wrong-group early detection if Purchase Bill uploaded here
  if (!meta.invoiceNo && !meta.deliveryChallanNo && !meta.jobChallanNo && !meta.challanNo && !meta.numericChallanNo) {
    const purCheck = await findMatchingPurchase({ ocrText: meta.ocrText || '', captionText });
    if (purCheck?.doc || meta.purchaseNo) {
      const pLabel = purCheck?.doc
        ? (purCheck.doc.billNo ? `Bill #${purCheck.doc.billNo} (${purCheck.doc.purchaseNo})` : purCheck.doc.purchaseNo)
        : meta.purchaseNo;
      await postToSignaturedCopyGroup({
        content: `↪️ **Wrong Group Detected!**\nThis document (**${pLabel}**) is a **Vendor Purchase Bill**, not an EDP Signed Invoice.\nPlease upload EDP bills inside the **${PURCHASE_BILL_GROUP_NAME}** group.`,
        replyTo: message._id,
        io
      });
      return;
    }

    await postToSignaturedCopyGroup({
      content: `⚠️ Could not read EDP Invoice Number from ${isPdf ? 'PDF' : 'image'} (${attachment.fileName || 'file'}).\nSignature check: ${sigCheck.isSigned ? '✅ ' + sigCheck.reason : '❌ ' + sigCheck.reason}.\nTip: Type the EDP Invoice No. (e.g. \`EDP/26-27/123\`) in the caption or retake a clear flat photo.`,
      replyTo: message._id,
      io
    });
    return;
  }

  const { docType, doc, matchedBy, crossCheckNote } = await findMatchingDocument(meta);
  if (docType === 'purchase' && doc) {
    const pLabel = doc.billNo ? `Bill #${doc.billNo} (${doc.purchaseNo})` : doc.purchaseNo;
    await postToSignaturedCopyGroup({
      content: `↪️ **Wrong Group Detected!**\n**${pLabel}** is a **Vendor Purchase Bill**.\nPlease upload vendor purchase bills in the **${PURCHASE_BILL_GROUP_NAME}** group instead.`,
      replyTo: message._id,
      io
    });
    return;
  }

  if (!doc) {
    const purCheck = await findMatchingPurchase({ ocrText: meta.ocrText || '', captionText });
    if (purCheck?.doc) {
      const pLabel = purCheck.doc.billNo ? `Bill #${purCheck.doc.billNo} (${purCheck.doc.purchaseNo})` : purCheck.doc.purchaseNo;
      await postToSignaturedCopyGroup({
        content: `↪️ **Wrong Group Detected!**\nMatched Vendor Purchase Bill **${pLabel}** (${purCheck.doc.vendorName || 'Vendor'}).\nPlease upload vendor purchase bills in the **${PURCHASE_BILL_GROUP_NAME}** group instead.`,
        replyTo: message._id,
        io
      });
      return;
    }

    const label = meta.invoiceNo || meta.deliveryChallanNo || meta.jobChallanNo || meta.challanNo || `#${meta.numericChallanNo}`;
    await postToSignaturedCopyGroup({
      content: `⚠️ Document **${label}** was not found in ERP (${meta.dateIso ? `Date: ${meta.dateIso}` : 'check number'}).\nDetected: ${sigCheck.reason}.`,
      replyTo: message._id,
      io
    });
    return;
  }

  // Enforce EDP-only policy in "EDP | Signature"
  if (!isEdpDocument(docType, doc) || docType !== 'invoice') {
    const { docLabel, compLabel } = getDocDisplayFields(docType, doc);
    const reasonLine = !isEdpDocument(docType, doc)
      ? `**${docLabel}** belongs to **${compLabel}**, not **Elite Digital Prints (EDP)**.`
      : `**${docLabel}** is a \`${docType.replace('_', ' ')}\`, not an **EDP Sales Invoice**.`;
    await postToSignaturedCopyGroup({
      content: `⛔ **Not Accepted in ${SIGNATURED_COPY_GROUP_NAME}!**\n${reasonLine}\nThis group **ONLY accepts Elite Digital Prints (EDP) signed invoices**.`,
      replyTo: message._id,
      io
    });
    return;
  }

  if (!sigCheck.isSigned) {
    const { docLabel } = getDocDisplayFields(docType, doc);
    await postToSignaturedCopyGroup({
      content: `❌ Not Uploaded — **${docLabel}**\nReason: ${sigCheck.reason}.\nPlease get it signed or stamped and re-upload.`,
      replyTo: message._id,
      io
    });
    return;
  }

  const { docLabel, compLabel, partyName } = getDocDisplayFields(docType, doc);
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
    maxPages: MAX_PAGES_SALES,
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
  const captionText = message.content || '';
  let ocrText = '';
  let sigCheck;

  if (isPdf) {
    ocrText = await extractRawTextFromPdf(buffer);
    sigCheck = { isSigned: true, signatureType: 'pdf_document', reason: 'PDF Purchase Bill uploaded' };
  } else {
    const croppedPaper = await autoCropPaper(buffer);
    const quality = await checkImageReadability(buffer, croppedPaper);
    const ocrRes = await extractFullPurchaseTextFromImage(buffer, croppedPaper);
    ocrText = ocrRes.ocrText;
    const ocrAlnumLen = String(ocrText || '').replace(/[^a-zA-Z0-9]/g, '').length;

    if (!quality.isReadable && ocrAlnumLen < 15 && !/PUR\s*[\/\\|]/i.test(captionText)) {
      await postToPurchaseBillGroup({
        content: `⚠️ **Photo Rejected — Too blurry, dark, or low-resolution** (${quality.issue}).\nTip: Retake flat in bright light so Vendor GSTIN, Bill No., and Amount are sharp.`,
        replyTo: message._id,
        io
      });
      return;
    }

    const rawSig = await detectPhysicalSignatureOrStamp(buffer, ocrRes.angle || 0);
    sigCheck = {
      isSigned: true,
      signatureType: rawSig.isSigned ? rawSig.signatureType : 'unsigned_purchase_bill',
      reason: rawSig.isSigned
        ? `${rawSig.reason} (Signed Vendor Bill)`
        : 'Unsigned Vendor Bill (Accepted for Purchase)'
    };
  }

  const result = await findMatchingPurchase({ ocrText, captionText });
  if (!result.doc) {
    // Wrong-group detection: did someone drop an Outward Sales Invoice or Challan here?
    const salesMeta = parseDocumentMetadataFromText(`${ocrText || ''}\n${captionText}`, captionText);
    if (salesMeta.invoiceNo || salesMeta.deliveryChallanNo || salesMeta.jobChallanNo) {
      const salesMatch = await findMatchingDocument(salesMeta);
      if (salesMatch?.doc && salesMatch.docType !== 'purchase') {
        const { docLabel, partyName } = getDocDisplayFields(salesMatch.docType, salesMatch.doc);
        await postToPurchaseBillGroup({
          content: `↪️ **Wrong Group Detected!**\nThis document (**${docLabel}** · ${partyName}) is an **Outward Sales Invoice / Challan**, not a Vendor Purchase Bill.\nPlease upload EDP invoices inside the **${SIGNATURED_COPY_GROUP_NAME}** group.`,
          replyTo: message._id,
          io
        });
        return;
      }
    }

    const sum = result.extractedSummary || {};
    const buyerEntities = sum.buyerEntities || [];
    if (buyerEntities.length > 0 && !buyerEntities.some(isEdpEntityName)) {
      await postToPurchaseBillGroup({
        content: `⛔ **Not Accepted in ${PURCHASE_BILL_GROUP_NAME}!**\nDetected Buyer **${buyerEntities[0]}** on this bill.\nThis group **ONLY accepts Elite Digital Prints (EDP) purchase bills**.`,
        replyTo: message._id,
        io
      });
      return;
    }

    const primaryVendorGstin = sum.vendorGstins?.[0] || '';
    let vendorNameHint = '';
    if (primaryVendorGstin) {
      const escG = primaryVendorGstin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const vDoc = await BillingVendor.findOne({ gstin: new RegExp(`^${escG}$`, 'i') })
        .select('businessName name')
        .lean()
        .catch(() => null);
      vendorNameHint = vDoc?.businessName || vDoc?.name || '';
    }

    const billDateHint = sum.dates?.[0] || '';
    const amountHint = sum.amounts?.length ? Math.max(...sum.amounts) : 0;
    const billNoHint = sum.billNoHint || '';
    const buyerHint = sum.buyerEntities?.[0] || '';

    // Save in PendingPurchaseUpload so once Accounts enters the bill, we auto-attach cleanly without re-upload
    if (message._id && primaryVendorGstin && (billNoHint || amountHint > 0)) {
      await PendingPurchaseUpload.findOneAndUpdate(
        { messageId: message._id },
        {
          roomId: message.roomId,
          messageId: message._id,
          attachmentUrl,
          fileName: attachment.fileName || 'bill',
          vendorGstin: primaryVendorGstin,
          vendorGstins: sum.vendorGstins || [],
          vendorNameHint,
          buyerEntity: buyerHint,
          billNo: billNoHint,
          dateIso: billDateHint,
          amount: amountHint,
          sigCheckReason: sigCheck.reason,
          uploadedBy: String(user?.id || user?._id || message.senderId || ''),
          uploadedByName: user?.name || message.senderName || 'Staff User',
          status: 'WAITING',
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        },
        { upsert: true, new: true }
      ).catch(() => { });
    }

    const hintLines = [
      vendorNameHint || primaryVendorGstin
        ? `• **Vendor:** ${vendorNameHint ? `${vendorNameHint} ` : ''}${primaryVendorGstin ? `(\`${primaryVendorGstin}\`)` : ''}`
        : null,
      billNoHint ? `• **Bill No.:** \`${billNoHint}\`` : null,
      buyerHint ? `• **Buyer:** ${buyerHint}` : null,
      billDateHint ? `• **Date:** ${billDateHint}` : null,
      amountHint > 0 ? `• **Amount:** ₹${amountHint.toLocaleString('en-IN')}` : null
    ].filter(Boolean);

    const queuedNote = primaryVendorGstin && (billNoHint || amountHint > 0)
      ? `\n⏳ *Queued automatically — once Accounts creates this purchase entry, I will auto-attach this image without needing a re-upload!*`
      : `\nTip: Ensure Vendor GSTIN & Bill No. are visible, or re-send with \`PUR/YY-YY/NO\` in the caption.`;

    await postToPurchaseBillGroup({
      content: `⚠️ **Bill Not Found in ERP Yet** (${attachment.fileName || 'file'})\n${hintLines.length ? `**Extracted Details:**\n${hintLines.join('\n')}\n` : ''}Check: ${sigCheck.reason}.${queuedNote}`,
      replyTo: message._id,
      io
    });
    return;
  }

  const pur = result.doc;
  const { docLabel, compLabel, partyName } = getDocDisplayFields('purchase', pur);
  if (!isEdpEntityName(pur.companyEntity)) {
    await postToPurchaseBillGroup({
      content: `⛔ **Not Accepted in ${PURCHASE_BILL_GROUP_NAME}!**\nPurchase **${docLabel}** belongs to **${compLabel}**, not **Elite Digital Prints (EDP)**.\nThis group **ONLY accepts Elite Digital Prints (EDP) purchase bills**.`,
      replyTo: message._id,
      io
    });
    return;
  }
  const { dates, amounts } = result.extractedSummary || extractDatesAndAmounts(`${ocrText || ''}\n${captionText}`);
  const crossCheckNote = buildCrossCheckNote({
    ocrText: `${ocrText || ''}\n${captionText}`,
    dates,
    amounts,
    expectedDate: pur.billDate || pur.date,
    expectedAmount: Number(pur.grandTotal || pur.totalAmount || 0),
    expectedParty: ''
  });
  const gstBadge = buildGstItcBadge(pur, result.extractedSummary?.vendorGstins || []);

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
    crossCheckNote,
    extraBadges: gstBadge,
    maxPages: MAX_PAGES_PURCHASE,
    postReplyFn: postToPurchaseBillGroup,
    message,
    user,
    io
  });
}

/**
 * Automatically attach queued PendingPurchaseUpload images when Accounts creates a matching BillingPurchase (or on periodic sweep).
 */
async function tryAutoAttachPendingPurchaseUpload(purchase, io = null) {
  if (!purchase || !purchase._id || purchase.signedCopy?.status === 'APPROVED') return 0;
  if (!isEdpEntityName(purchase.companyEntity)) return 0;

  const gstin = String(purchase.vendor?.gstin || '').trim().toUpperCase();
  const billNo = String(purchase.billNo || '').trim().toUpperCase();
  const purAmt = Number(purchase.grandTotal || purchase.totalAmount || 0);
  const purDate = purchase.billDate || purchase.date;

  if (!gstin && !billNo) return 0;

  const waitingList = await PendingPurchaseUpload.find({
    status: 'WAITING',
    $or: [
      ...(gstin ? [{ vendorGstins: gstin }, { vendorGstin: gstin }] : []),
      ...(billNo ? [{ billNo: new RegExp(`^${billNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }] : [])
    ]
  })
    .sort({ createdAt: 1 })
    .limit(MAX_PAGES_PURCHASE)
    .lean();

  if (!waitingList.length) return 0;

  const matchedQueue = [];
  for (const item of waitingList) {
    const itemBill = String(item.billNo || '').trim().toUpperCase();
    const gstMatch = gstin && (item.vendorGstin === gstin || (item.vendorGstins || []).includes(gstin));
    const billMatch = billNo && itemBill && (itemBill === billNo || itemBill.replace(/[^A-Z0-9]/g, '') === billNo.replace(/[^A-Z0-9]/g, ''));
    const amtMatch = purAmt > 0 && item.amount > 0 && Math.abs(item.amount - purAmt) <= Math.max(20, purAmt * 0.02);
    const dateMatch = purDate && item.dateIso && Math.abs(new Date(item.dateIso).getTime() - new Date(purDate).getTime()) <= 4 * 24 * 60 * 60 * 1000;

    if ((gstMatch && (billMatch || amtMatch || dateMatch)) || (billMatch && (amtMatch || dateMatch))) {
      matchedQueue.push(item);
    }
  }

  if (matchedQueue.length === 0) return 0;

  const purDoc = await BillingPurchase.findById(purchase._id);
  if (!purDoc || purDoc.signedCopy?.status === 'APPROVED') return 0;

  const existingImages = Array.isArray(purDoc.signedCopy?.images) && purDoc.signedCopy?.status !== 'REJECTED'
    ? purDoc.signedCopy.images.filter(Boolean)
    : [];
  const nextImages = Array.from(new Set([...existingImages, ...matchedQueue.map((m) => m.attachmentUrl)])).slice(0, MAX_PAGES_PURCHASE);

  const primary = matchedQueue[matchedQueue.length - 1];
  purDoc.signedCopy = {
    images: nextImages,
    status: 'PENDING',
    uploadedAt: new Date(),
    uploadedBy: primary.uploadedBy || 'user',
    uploadedByName: primary.uploadedByName || 'Staff User',
    approvedAt: null,
    approvedBy: '',
    approvedByName: '',
    rejectionReason: ''
  };
  await purDoc.save();

  await PendingPurchaseUpload.updateMany(
    { _id: { $in: matchedQueue.map((m) => m._id) } },
    { $set: { status: 'MATCHED', matchedPurchaseId: purDoc._id, matchedAt: new Date() } }
  );

  const activeIo = io || global.io;
  if (activeIo) {
    activeIo.emit('signed-document-updated', {
      action: 'UPLOADED',
      docType: 'purchase',
      docId: String(purDoc._id),
      status: 'PENDING',
      uploaderName: primary.uploadedByName || 'Staff User'
    });
  }

  const { docLabel, compLabel, partyName } = getDocDisplayFields('purchase', purDoc);
  const gstBadge = buildGstItcBadge(purDoc, primary.vendorGstins || []);
  await postToPurchaseBillGroup({
    content: `🔗 **Auto-Matched Waiting Bill!**\nFound new ERP Purchase **${docLabel}** (${partyName} · ${compLabel}) and attached ${matchedQueue.length} queued file(s).\n${gstBadge}\nStatus: **Pending Admin Approval** *(Admin: reply \`approve\` or \`reject <reason>\`)*`,
    replyTo: primary.messageId,
    activityMeta: buildSignedCopyActivityMeta({ docType: 'purchase', doc: purDoc, docLabel, compLabel }),
    io: activeIo
  });

  return matchedQueue.length;
}

/**
 * Look up a document across Sales Invoices, Delivery Challans, Job Challans, Fabric Challans, or Purchases by number string.
 */
async function lookupDocumentByNumber(rawQuery, preferPurchase = false) {
  const clean = String(rawQuery || '').trim();
  if (!clean) return null;
  const esc = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exactRe = new RegExp(`^${esc}$`, 'i');

  const checkPurchase = async () => {
    const pur = await BillingPurchase.findOne({
      $or: [{ purchaseNo: exactRe }, { billNo: exactRe }]
    }).sort({ createdAt: -1 });
    return pur ? { docType: 'purchase', doc: pur } : null;
  };

  const checkSales = async () => {
    const inv = await BillingInvoice.findOne({ invoiceNo: exactRe }).sort({ created_at: -1 });
    if (inv) return { docType: 'invoice', doc: inv };
    const dc = await DeliveryChallan.findOne({ challanNo: exactRe }).sort({ createdAt: -1 });
    if (dc) return { docType: 'delivery_challan', doc: dc };
    const jc = await JobChallan.findOne({ challanNo: exactRe }).sort({ createdAt: -1 });
    if (jc) return { docType: 'job_challan', doc: jc };
    const numMatch = clean.match(/^(?:CH-?|CHALLAN\s*#?)?(\d{2,6})$/i);
    if (numMatch) {
      const fc = await FabricChallan.findOne({ challanNo: Number(numMatch[1]) });
      if (fc) return { docType: 'challan', doc: fc };
    }
    return null;
  };

  return preferPurchase
    ? (await checkPurchase()) || (await checkSales())
    : (await checkSales()) || (await checkPurchase());
}

/**
 * Resolve doc by type + id cleanly.
 */
async function loadDocByTypeAndId(docType, docId) {
  if (!docType || !docId || !mongoose.Types.ObjectId.isValid(String(docId))) return null;
  if (docType === 'purchase') return BillingPurchase.findById(docId);
  if (docType === 'invoice') return BillingInvoice.findById(docId);
  if (docType === 'delivery_challan') return DeliveryChallan.findById(docId);
  if (docType === 'job_challan') return JobChallan.findById(docId);
  if (docType === 'challan') return FabricChallan.findById(docId);
  return null;
}

/**
 * Verify if acting user is an Admin before approving/rejecting from chat.
 */
async function resolveAdminActor(user, message) {
  let actor = user && (user.role || user.email || user.isAdmin !== undefined) ? user : null;
  const senderId = user?._id || user?.id || message?.senderId;
  if (!actor || !actor.role) {
    if (senderId && mongoose.Types.ObjectId.isValid(String(senderId))) {
      actor = await User.findById(senderId).select('_id name email role isAdmin isMainAdmin').lean().catch(() => null);
    }
  }
  const roleStr = String(actor?.role || user?.role || '').toLowerCase();
  const isAdmin = Boolean(
    roleStr === 'admin' ||
    roleStr === 'super_admin' ||
    roleStr === 'main_admin' ||
    actor?.isAdmin === true ||
    actor?.isMainAdmin === true ||
    String(actor?.email || '').toLowerCase() === DEFAULT_OWNER_EMAIL
  );
  return {
    isAdmin,
    adminId: String(actor?._id || senderId || 'admin'),
    adminName: actor?.name || user?.name || message?.senderName || 'Admin'
  };
}

/**
 * Handle chat-based Admin approval/rejection ("approve" / "reject <reason>") and status/pending queries.
 */
async function handleGroupTextCommand({ room, message, user, io }) {
  const text = String(message.content || '').trim();
  if (!text) return false;

  const isPurchaseGroup = room.name === PURCHASE_BILL_GROUP_NAME;
  const postReplyFn = isPurchaseGroup ? postToPurchaseBillGroup : postToSignaturedCopyGroup;

  // 1. On-demand pending / missing summary command
  if (!message.replyTo && /^(?:pending|missing|summary|report)$/i.test(text)) {
    if (isPurchaseGroup) {
      await postPurchasePendingSummary(io);
    } else {
      await postSalesPendingSummary(io);
    }
    return true;
  }

  // 2. Status lookup command: "status EDP/26-27/123" or "status PUR/26-27/045" or "check SO-1001"
  const statusMatch = text.match(/^(?:status|check)\s+([A-Z0-9\/\-_#]+)$/i);
  if (statusMatch) {
    const queryRef = statusMatch[1].trim();
    const found = await lookupDocumentByNumber(queryRef, isPurchaseGroup);
    if (!found) {
      await postReplyFn({
        content: `🔍 Document \`${queryRef}\` not found in ERP Invoices, Challans, or Purchases.`,
        replyTo: message._id,
        io
      });
      return true;
    }

    const { docType, doc } = found;
    const { docLabel, compLabel, partyName } = getDocDisplayFields(docType, doc);
    if (!isEdpDocument(docType, doc) || (!isPurchaseGroup && docType !== 'invoice') || (isPurchaseGroup && docType !== 'purchase')) {
      await postReplyFn({
        content: `⛔ **${docLabel}** (${compLabel}) is not handled in **${isPurchaseGroup ? PURCHASE_BILL_GROUP_NAME : SIGNATURED_COPY_GROUP_NAME}** — this group only tracks **Elite Digital Prints (EDP)** ${isPurchaseGroup ? 'purchase bills' : 'signed invoices'}.`,
        replyTo: message._id,
        io
      });
      return true;
    }
    const sc = doc.signedCopy || {};
    const status = sc.status || (sc.images?.length > 0 ? 'PENDING' : 'NONE');
    const imgCount = Array.isArray(sc.images) ? sc.images.length : 0;
    const amt = Number(doc.grandTotal || doc.totalAmount || doc.totalValue || 0);
    const amtStr = amt > 0 ? ` · ₹${amt.toLocaleString('en-IN')}` : '';

    let statusLine = '❌ **NOT UPLOADED** — Waiting for photo/PDF upload here.';
    if (status === 'APPROVED') {
      statusLine = `✅ **APPROVED** (${imgCount} file(s), Approved by ${sc.approvedByName || 'Admin'})`;
    } else if (status === 'PENDING') {
      statusLine = `⏳ **PENDING ADMIN APPROVAL** (${imgCount} file(s), Uploaded by ${sc.uploadedByName || 'Staff'})`;
    } else if (status === 'REJECTED') {
      statusLine = `🚫 **REJECTED** — Reason: ${sc.rejectionReason || 'Re-upload required'}`;
    }

    const gstLine = docType === 'purchase' ? `\n${buildGstItcBadge(doc)}` : '';
    await postReplyFn({
      content: `📄 **Document Status: ${docLabel}**\n• **Company:** ${compLabel} | **Party:** ${partyName}${amtStr}\n• **Copy Status:** ${statusLine}${gstLine}`,
      replyTo: message._id,
      activityMeta: buildSignedCopyActivityMeta({ docType, doc, docLabel, compLabel }),
      io
    });
    return true;
  }

  // 3. Admin reply approve / reject command (via replyTo bot card OR explicit doc ref)
  const approveMatch = text.match(/^(?:approve|approved|accept)(?:\s+([A-Z0-9\/\-_#]+))?$/i);
  const rejectMatch = text.match(/^(?:reject|rejected)(?:\s+([A-Z0-9\/\-_#]+))?(?:[\s:\-]+(.+))?$/i);
  if (!approveMatch && !rejectMatch) return false;

  const isApprove = Boolean(approveMatch);
  let targetDocType = null;
  let targetDoc = null;
  let explicitToken = isApprove ? (approveMatch[1] || '') : '';
  let rejectionReason = '';

  if (message.replyTo && mongoose.Types.ObjectId.isValid(String(message.replyTo))) {
    const replied = await ChatMessage.findById(message.replyTo).lean();
    const metaId = replied?.activityMeta?.recordId;
    const metaDocType = replied?.activityMeta?.recordData?.docType;
    if (metaId && metaDocType) {
      targetDocType = metaDocType;
      targetDoc = await loadDocByTypeAndId(metaDocType, metaId);
    }
    if (!targetDoc && replied?.content) {
      const refFallback = parseDocumentMetadataFromText(replied.content, '');
      const fallbackToken = refFallback.purchaseNo || refFallback.invoiceNo || refFallback.deliveryChallanNo || refFallback.jobChallanNo || refFallback.challanNo;
      if (fallbackToken) {
        const resDoc = await lookupDocumentByNumber(fallbackToken, isPurchaseGroup);
        if (resDoc) {
          targetDocType = resDoc.docType;
          targetDoc = resDoc.doc;
        }
      }
    }
    if (!isApprove) {
      // Everything after "reject" when replying directly to a card is the rejection reason unless 1st token is doc number
      const afterReject = text.replace(/^(?:reject|rejected)\s*/i, '').trim();
      const firstWord = afterReject.split(/\s+/)[0] || '';
      if (/[\/\-]/.test(firstWord) && !targetDoc) {
        explicitToken = firstWord;
        rejectionReason = afterReject.slice(firstWord.length).trim();
      } else {
        rejectionReason = afterReject;
      }
    }
  } else {
    if (!isApprove) {
      explicitToken = rejectMatch[1] || '';
      rejectionReason = (rejectMatch[2] || '').trim();
    }
    if (explicitToken) {
      const resDoc = await lookupDocumentByNumber(explicitToken, isPurchaseGroup);
      if (resDoc) {
        targetDocType = resDoc.docType;
        targetDoc = resDoc.doc;
      }
    }
  }

  if (!targetDoc) {
    if (!message.replyTo && !explicitToken) return false;
    await postReplyFn({
      content: `⚠️ Could not find which document to ${isApprove ? 'approve' : 'reject'}. Reply directly to the bot upload card or write \`${isApprove ? 'approve' : 'reject'} <DocNo>\`.`,
      replyTo: message._id,
      io
    });
    return true;
  }

  const { isAdmin, adminId, adminName } = await resolveAdminActor(user, message);
  if (!isAdmin) {
    await postReplyFn({
      content: `⛔ Access Denied — Only Administrators can ${isApprove ? 'approve' : 'reject'} signed copies from chat.`,
      replyTo: message._id,
      io
    });
    return true;
  }

  if (!targetDoc.signedCopy?.images || targetDoc.signedCopy.images.length === 0) {
    await postReplyFn({
      content: `⚠️ No file has been uploaded yet for this document — cannot ${isApprove ? 'approve' : 'reject'}.`,
      replyTo: message._id,
      io
    });
    return true;
  }

  const { docLabel, compLabel, partyName } = getDocDisplayFields(targetDocType, targetDoc);
  if (!isEdpDocument(targetDocType, targetDoc)) {
    await postReplyFn({
      content: `⛔ **${docLabel}** (${compLabel}) does not belong to **Elite Digital Prints (EDP)** and cannot be modified from **${isPurchaseGroup ? PURCHASE_BILL_GROUP_NAME : SIGNATURED_COPY_GROUP_NAME}**.`,
      replyTo: message._id,
      io
    });
    return true;
  }
  if (isApprove) {
    targetDoc.signedCopy.status = 'APPROVED';
    targetDoc.signedCopy.approvedAt = new Date();
    targetDoc.signedCopy.approvedBy = adminId;
    targetDoc.signedCopy.approvedByName = adminName;
    targetDoc.signedCopy.rejectionReason = '';
  } else {
    targetDoc.signedCopy.status = 'REJECTED';
    targetDoc.signedCopy.approvedAt = null;
    targetDoc.signedCopy.approvedBy = adminId;
    targetDoc.signedCopy.approvedByName = adminName;
    targetDoc.signedCopy.rejectionReason = rejectionReason || 'Rejected by administrator via chat';
  }

  await targetDoc.save();

  const activeIo = io || global.io;
  if (activeIo) {
    activeIo.emit('signed-document-updated', {
      action: isApprove ? 'APPROVED' : 'REJECTED',
      docType: targetDocType,
      docId: String(targetDoc._id),
      status: targetDoc.signedCopy.status,
      adminName
    });
  }

  await postReplyFn({
    content: isApprove
      ? `✅ **APPROVED by ${adminName}**\n**${docLabel}** (${partyName} · ${compLabel}) is now marked **Approved**.`
      : `🚫 **REJECTED by ${adminName}**\n**${docLabel}** (${partyName} · ${compLabel})\nReason: ${targetDoc.signedCopy.rejectionReason}\nPlease re-upload a clear copy here.`,
    replyTo: message._id,
    io: activeIo
  });
  return true;
}

/**
 * Dispatcher for incoming chat messages in "Signatured Copy" or "Purchase Bill copy".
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

    // Handle chat text commands (approve/reject, pending/missing, status INV-XX)
    if (!attachmentUrl && message.content) {
      const msgKey = message._id ? String(message._id) : '';
      if (msgKey && (await hasExistingBotReply(room._id, message._id))) return;
      if (msgKey && !(await acquireMessageOcrLock(msgKey))) return;
      await handleGroupTextCommand({ room, message, user, io });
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
            }).catch(() => { });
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
 * Recover recent image/PDF messages in Signed Copy / Purchase Bill groups that never received a bot reply,
 * and sweep any WAITING PendingPurchaseUpload records against recently created BillingPurchases.
 */
async function recoverMissedGroupImages({ lookbackHours = 24, minAgeMs = 150000, maxPerRun = 30, io = null } = {}) {
  try {
    // 1. Retry WAITING unmatched Purchase Bills against recent purchases
    try {
      const waitingBills = await PendingPurchaseUpload.find({ status: 'WAITING' })
        .sort({ createdAt: -1 })
        .limit(15)
        .lean();
      if (waitingBills.length > 0) {
        const recentPurchases = await BillingPurchase.find({
          'signedCopy.status': { $in: ['NONE', 'REJECTED', null, ''] }
        })
          .sort({ createdAt: -1 })
          .limit(60)
          .lean();
        for (const p of recentPurchases) {
          await tryAutoAttachPendingPurchaseUpload(p, io).catch(() => { });
        }
      }
    } catch (pendingErr) {
      logger.warn('[SignedCopyBot] PendingPurchaseUpload sweep warning:', pendingErr.message);
    }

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
        processGroupImageMessage({
          room,
          message: msg,
          user: { _id: msg.senderId, id: msg.senderId, name: msg.senderName },
          io: io || global.io
        }).catch(() => { });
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
    if (companyEntity && !isEdpEntityName(companyEntity)) return;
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
 * Helper to resolve responsible user ObjectIds for @mentions by matching names against User records.
 */
async function resolveUserDirectoryByName() {
  const users = await User.find({ status: { $ne: 'Inactive' } }).select('_id name username role').lean().catch(() => []);
  return (nameRaw) => {
    const clean = String(nameRaw || '').trim().toLowerCase();
    if (!clean || clean === 'admin' || clean === 'system') return null;
    return users.find((u) => {
      const n = String(u.name || '').toLowerCase();
      const un = String(u.username || '').toLowerCase();
      return n === clean || un === clean || (clean.length >= 3 && n.split(/\s+/)[0] === clean);
    }) || null;
  };
}

function getAgeTag(refDate) {
  if (!refDate) return '';
  const days = Math.floor((Date.now() - new Date(refDate).getTime()) / (1000 * 60 * 60 * 24));
  if (days >= 7) return `🔴 ${days}d old`;
  if (days >= 3) return `🟠 ${days}d old`;
  if (days >= 1) return `${days}d old`;
  return 'Today';
}

/**
 * Sales & Challans Pending/Missing/Rejected Summary (9:30 AM & 9:30 PM IST + on-demand `pending`).
 */
async function postSalesPendingSummary(io = null) {
  try {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const missingFilter = (dateField) => ({
      [dateField]: { $gte: thirtyDaysAgo },
      $or: [
        { 'signedCopy.status': { $in: ['NONE', null, ''] } },
        { signedCopy: { $exists: false } },
        { 'signedCopy.images': { $size: 0 } }
      ]
    });

    const [
      pendingInv, rejectedInv, missingInv,
      findUser
    ] = await Promise.all([
      BillingInvoice.find({ ...EDP_MONGO_COMPANY_FILTER, 'signedCopy.status': 'PENDING' })
        .select('invoiceNo companyEntity customer.businessName customer.name invoiceDate createdBy signedCopy.uploadedByName')
        .sort({ invoiceDate: -1 }).limit(50).lean(),
      BillingInvoice.find({ ...EDP_MONGO_COMPANY_FILTER, 'signedCopy.status': 'REJECTED' })
        .select('invoiceNo companyEntity customer.businessName customer.name invoiceDate createdBy signedCopy.rejectionReason')
        .sort({ updated_at: -1 }).limit(30).lean(),
      BillingInvoice.find({ ...EDP_MONGO_COMPANY_FILTER, ...missingFilter('invoiceDate') })
        .select('invoiceNo companyEntity customer.businessName customer.name invoiceDate createdBy')
        .sort({ invoiceDate: -1 }).limit(60).lean(),
      resolveUserDirectoryByName()
    ]);

    const pendingAll = pendingInv.map((d) => ({ no: d.invoiceNo, company: d.companyEntity || 'Elite Digital Prints', party: d.customer?.businessName || d.customer?.name || '', owner: d.createdBy || d.signedCopy?.uploadedByName || '', dt: d.invoiceDate }));
    const rejectedAll = rejectedInv.map((d) => ({ no: d.invoiceNo, company: d.companyEntity || 'Elite Digital Prints', party: d.customer?.businessName || d.customer?.name || '', owner: d.createdBy || '', reason: d.signedCopy?.rejectionReason || '', dt: d.invoiceDate }));
    const missingAll = missingInv.map((d) => ({ no: d.invoiceNo, company: d.companyEntity || 'Elite Digital Prints', party: d.customer?.businessName || d.customer?.name || '', owner: d.createdBy || '', dt: d.invoiceDate }));

    if (pendingAll.length === 0 && rejectedAll.length === 0 && missingAll.length === 0) {
      await postToSignaturedCopyGroup({
        content: `📋 **${SIGNATURED_COPY_GROUP_NAME} Summary**\n✅ All recent EDP Sales Invoices have approved signed copies! Zero pending items.`,
        io
      });
      return;
    }

    const mentionIds = [];
    const tagPerson = (rawOwner) => {
      if (!rawOwner || /^admin$/i.test(rawOwner)) return '';
      const matchedU = findUser(rawOwner);
      if (matchedU?._id) {
        const uid = String(matchedU._id);
        if (!mentionIds.includes(uid)) mentionIds.push(uid);
        return ` → @${matchedU.name || matchedU.username}`;
      }
      return ` → ${rawOwner}`;
    };

    const lines = [`📋 **${SIGNATURED_COPY_GROUP_NAME} — Pending Report (EDP Invoices)**`];

    if (pendingAll.length > 0) {
      lines.push(`\n⏳ **Waiting Admin Approval (${pendingAll.length}):**`);
      pendingAll.slice(0, 20).forEach((d) => {
        lines.push(`• **${d.no}** (${d.company}${d.party ? ` · ${d.party}` : ''}) · ${getAgeTag(d.dt)}`);
      });
      if (pendingAll.length > 20) lines.push(`_...and ${pendingAll.length - 20} more_`);
    }

    if (rejectedAll.length > 0) {
      lines.push(`\n🚫 **Rejected — Needs Re-Upload (${rejectedAll.length}):**`);
      rejectedAll.slice(0, 15).forEach((d) => {
        lines.push(`• **${d.no}** (${d.company}) · ${d.reason || 'Rejected'}${tagPerson(d.owner)}`);
      });
    }

    if (missingAll.length > 0) {
      lines.push(`\n📄 **Missing Signed Copy — Last 30 Days (${missingAll.length}):**`);
      const byCompany = new Map();
      missingAll.forEach((m) => {
        if (!byCompany.has(m.company)) byCompany.set(m.company, []);
        byCompany.get(m.company).push(m);
      });
      for (const [comp, items] of byCompany.entries()) {
        lines.push(`**${comp}** (${items.length}):`);
        items.slice(0, 12).forEach((d) => {
          lines.push(`  • ${d.no}${d.party ? ` (${d.party})` : ''} · ${getAgeTag(d.dt)}${tagPerson(d.owner)}`);
        });
        if (items.length > 12) lines.push(`  _...and ${items.length - 12} more in ${comp}_`);
      }
    }

    lines.push(`\n_Tip: Reply \`approve\` / \`reject <reason>\` to any upload card, or type \`status INV-NO\` anytime._`);
    await postToSignaturedCopyGroup({ content: lines.join('\n'), mentions: mentionIds, io });
  } catch (err) {
    logger.error('[SignedCopyBot] postSalesPendingSummary error:', err);
  }
}

/**
 * Purchase Bill Pending/Missing/Rejected Summary (9:30 AM & 9:30 PM IST + on-demand `pending`).
 */
async function postPurchasePendingSummary(io = null) {
  try {
    const pendingPur = await BillingPurchase.find({ ...EDP_MONGO_COMPANY_FILTER, 'signedCopy.status': 'PENDING' })
      .select('purchaseNo billNo companyEntity vendorName date billDate grandTotal totalAmount')
      .sort({ date: -1 }).limit(50).lean();

    const rejectedPur = await BillingPurchase.find({ ...EDP_MONGO_COMPANY_FILTER, 'signedCopy.status': 'REJECTED' })
      .select('purchaseNo billNo companyEntity vendorName signedCopy.rejectionReason date')
      .sort({ updatedAt: -1 }).limit(30).lean();

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const missingPur = await BillingPurchase.find({
      ...EDP_MONGO_COMPANY_FILTER,
      date: { $gte: thirtyDaysAgo },
      $or: [
        { 'signedCopy.status': { $in: ['NONE', null, ''] } },
        { signedCopy: { $exists: false } },
        { 'signedCopy.images': { $size: 0 } }
      ]
    })
      .select('purchaseNo billNo companyEntity vendorName date billDate grandTotal totalAmount')
      .sort({ date: -1 }).limit(60).lean();

    if (pendingPur.length === 0 && rejectedPur.length === 0 && missingPur.length === 0) {
      await postToPurchaseBillGroup({
        content: `📋 **${PURCHASE_BILL_GROUP_NAME} Summary**\n✅ All recent EDP purchase bills have approved soft copies! Zero pending items.`,
        io
      });
      return;
    }

    const pLines = [`📋 **${PURCHASE_BILL_GROUP_NAME} — Pending Report (EDP Bills)**`];
    if (pendingPur.length > 0) {
      pLines.push(`\n⏳ **Waiting Admin Approval (${pendingPur.length}):**`);
      pLines.push(pendingPur.slice(0, 25).map((p) => {
        const amt = Number(p.grandTotal || p.totalAmount || 0);
        return `• **${p.billNo ? `Bill #${p.billNo}` : p.purchaseNo}** — ${p.vendorName || ''} (${p.companyEntity}${amt > 0 ? ` · ₹${amt.toLocaleString('en-IN')}` : ''}) · ${getAgeTag(p.billDate || p.date)}`;
      }).join('\n'));
      if (pendingPur.length > 25) pLines.push(`...and ${pendingPur.length - 25} more`);
    }
    if (rejectedPur.length > 0) {
      pLines.push(`\n🚫 **Rejected — Needs Re-Upload (${rejectedPur.length}):**`);
      pLines.push(rejectedPur.slice(0, 20).map((p) => `• **${p.billNo ? `Bill #${p.billNo}` : p.purchaseNo}** (${p.companyEntity}) — ${p.signedCopy?.rejectionReason || 'Rejected'}`).join('\n'));
    }
    if (missingPur.length > 0) {
      pLines.push(`\n📄 **Missing Purchase Copy — Last 30 Days (${missingPur.length}):**`);
      pLines.push(missingPur.slice(0, 30).map((p) => `• ${p.billNo ? `Bill #${p.billNo} (${p.purchaseNo})` : p.purchaseNo} — ${p.vendorName || ''} (${p.companyEntity}) · ${getAgeTag(p.billDate || p.date)}`).join('\n'));
      if (missingPur.length > 30) pLines.push(`...and ${missingPur.length - 30} more`);
    }
    pLines.push(`\n_Tip: Reply \`approve\` / \`reject <reason>\` to any bill card, or type \`status PUR/26-27/045\` anytime._`);
    await postToPurchaseBillGroup({ content: pLines.join('\n'), io });
  } catch (err) {
    logger.error('[PurchaseBillBot] purchase pending summary error:', err);
  }
}

/**
 * Daily Pending Signed Copy Report (9:30 AM & 9:30 PM IST) across Sales & Purchase groups.
 */
async function postNightlyPendingSignedCopySummary(io = null) {
  await postSalesPendingSummary(io);
  await postPurchasePendingSummary(io);
}

module.exports = {
  SIGNATURED_COPY_GROUP_NAME,
  PURCHASE_BILL_GROUP_NAME,
  isEdpEntityName,
  isEdpDocument,
  ensureSignaturedCopyGroup,
  ensurePurchaseBillGroup,
  postToSignaturedCopyGroup,
  postToPurchaseBillGroup,
  autoCropPaper,
  checkImageReadability,
  extractInvoiceMetadata,
  detectPhysicalSignatureOrStamp,
  findMatchingDocument,
  findMatchingPurchase,
  tryAutoAttachPendingPurchaseUpload,
  processGroupImageMessage,
  recoverMissedGroupImages,
  notifySignedCopyRejection,
  postSalesPendingSummary,
  postPurchasePendingSummary,
  postNightlyPendingSignedCopySummary
};
