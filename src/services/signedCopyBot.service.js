const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const sharp = require('sharp');
const mongoose = require('mongoose');
const BillingInvoice = require('../db/models/billingInvoice.model');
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
 * Post a system/bot message into the "Signatured Copy" group and dispatch over WebSocket/Push.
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
      msgType: 'system_activity',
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
 * Download or load an image buffer from an attachment URL (R2 / HTTP / local /uploads).
 */
async function fetchImageBuffer(attachmentUrl) {
  if (!attachmentUrl) throw new Error('Empty attachment URL');
  const cleanUrl = String(attachmentUrl).trim();

  if (cleanUrl.startsWith('/uploads/') || cleanUrl.startsWith('uploads/')) {
    const localPath = path.join(process.cwd(), cleanUrl.replace(/^\/+/, ''));
    return fs.promises.readFile(localPath);
  }

  if (cleanUrl.startsWith('data:image/')) {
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
 * Run local Tesseract OCR on an image buffer at a given rotation angle (0, 90, 180, 270).
 */
async function runTesseractAtAngle(imageBuffer, angle = 0) {
  const tmpFile = path.join(
    os.tmpdir(),
    `sc_ocr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.png`
  );
  try {
    let pipeline = sharp(imageBuffer).rotate();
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
 * Extract Invoice Number (e.g. EDP/26-27/547) and Page Info from OCR text.
 */
function parseInvoiceNoFromOcrText(text) {
  if (!text) return { invoiceNo: null, pageInfo: null };

  // Match prefix / FY / seq even when OCR misreads '/' as '|' or '1' or 'I' or 'l'
  const strictPattern = /\b(EDP|EE|EF|SO|EW|YJ|ES|EXEDP|EON)\s*[\/\\|]\s*(\d{2})\s*[-–—]\s*(\d{2})\s*[\/\\|]\s*(\d{1,6})\b/gi;
  const relaxedPattern = /\b(EDP|EE|EF|SO|EW|YJ|ES|EXEDP|EON)\s*[\/\\|1Il]\s*(\d{2})\s*[-–—]\s*(\d{2})\s*[\/\\|1Il]\s*(\d{1,6})\b/gi;

  let match = strictPattern.exec(text) || relaxedPattern.exec(text);
  let invoiceNo = null;
  if (match) {
    const prefix = match[1].toUpperCase();
    const fy1 = match[2];
    const fy2 = match[3];
    const seq = match[4];
    invoiceNo = `${prefix}/${fy1}-${fy2}/${seq}`;
  }

  let pageInfo = null;
  const pageMatch = text.match(/Page\s*(\d+)\s*of\s*(\d+)/i);
  if (pageMatch) {
    pageInfo = { current: Number(pageMatch[1]), total: Number(pageMatch[2]) };
  }

  return { invoiceNo, pageInfo };
}

/**
 * Extract Invoice Metadata across orientations (0, 270, 90, 180) using local Tesseract.
 */
async function extractInvoiceMetadata(imageBuffer) {
  const angles = [0, 270, 90, 180];
  let bestText = '';
  let bestAngle = 0;

  for (const angle of angles) {
    try {
      const text = await runTesseractAtAngle(imageBuffer, angle);
      const parsed = parseInvoiceNoFromOcrText(text);
      if (parsed.invoiceNo) {
        return {
          invoiceNo: parsed.invoiceNo,
          pageInfo: parsed.pageInfo,
          angle,
          ocrText: text
        };
      }
      if (text.length > bestText.length) {
        bestText = text;
        bestAngle = angle;
      }
    } catch (err) {
      logger.warn(`[SignedCopyBot] Tesseract failed at angle ${angle}:`, err.message);
    }
  }

  return { invoiceNo: null, pageInfo: null, angle: bestAngle, ocrText: bestText };
}

/**
 * Local in-house physical signature & rubber stamp detector using sharp raw RGB analysis.
 * Distinguishes blue/red/purple ink signatures & company stamps from printed slate-blue table bars.
 */
async function detectPhysicalSignatureOrStamp(imageBuffer, uprightAngle = 0) {
  let pipeline = sharp(imageBuffer).rotate();
  if (uprightAngle !== 0) {
    pipeline = pipeline.rotate(uprightAngle);
  }

  const { data, info } = await pipeline
    .resize(900, null, { withoutEnlargement: true })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;

  // Step 1: Identify horizontal printed header/footer bar rows (>18% of row is blue/slate)
  const isBarRow = new Uint8Array(height);
  for (let y = 0; y < height; y++) {
    let rowBlueCount = 0;
    const rowStart = y * width * channels;
    for (let x = 0; x < width; x++) {
      const idx = rowStart + x * channels;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      if (b - r >= 18 && b > 80) {
        rowBlueCount++;
      }
    }
    if (rowBlueCount > width * 0.18) {
      // Mark band +-8px around header bar rows as template bar
      for (let dy = Math.max(0, y - 8); dy <= Math.min(height - 1, y + 8); dy++) {
        isBarRow[dy] = 1;
      }
    }
  }

  // Step 2: Detect non-template ink strokes (vivid blue pen/stamp or red/purple/green stamp)
  const cellSize = 24;
  const gridCols = Math.ceil(width / cellSize);
  const gridRows = Math.ceil(height / cellSize);
  const cellBlueCounts = new Uint16Array(gridCols * gridRows);
  const cellStampCounts = new Uint16Array(gridCols * gridRows);

  let totalInkPixels = 0;
  let totalBlueInk = 0;
  let totalColoredStampInk = 0;

  // Exclude outer 5% margins (table/desk background)
  const minX = Math.floor(width * 0.06);
  const maxX = Math.floor(width * 0.94);
  const minY = Math.floor(height * 0.06);
  const maxY = Math.floor(height * 0.95);

  for (let y = minY; y < maxY; y++) {
    if (isBarRow[y]) continue;
    const rowStart = y * width * channels;
    for (let x = minX; x < maxX; x++) {
      const idx = rowStart + x * channels;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      // Vivid blue pen or blue rubber stamp ink
      const isBlueInk = b > 75 && (b - r) >= 26 && (b - g) >= 12;
      // Red / violet / green rubber stamp ink
      const isColorStamp =
        (r > 95 && (r - g) >= 38 && (r - b) >= 30) ||
        (g > 90 && (g - r) >= 32 && (g - b) >= 22);

      if (isBlueInk || isColorStamp) {
        totalInkPixels++;
        const cellIdx = Math.floor(y / cellSize) * gridCols + Math.floor(x / cellSize);
        if (isBlueInk) {
          totalBlueInk++;
          cellBlueCounts[cellIdx]++;
        } else {
          totalColoredStampInk++;
          cellStampCounts[cellIdx]++;
        }
      }
    }
  }

  // Count active stroke cells (ignore tiny 1-5px JPEG compression noise or small printed logos)
  let activeCells = 0;
  let denseStampCells = 0;
  for (let i = 0; i < cellBlueCounts.length; i++) {
    const cnt = cellBlueCounts[i] + cellStampCounts[i];
    if (cnt >= 8) {
      activeCells++;
      if (cnt >= 45) denseStampCells++;
    }
  }

  // Printed Elite logo/product thumbnails in left column have ~1-3 small cells;
  // Real pen signature or rubber stamp spans >= 5 active cells and >= 140 ink pixels.
  const isSigned = activeCells >= 5 && totalInkPixels >= 140;

  let signatureType = 'none';
  let reason = 'Plain printed invoice — no physical pen signature or rubber stamp detected';
  if (isSigned) {
    if (denseStampCells >= 4 || totalInkPixels >= 900) {
      signatureType = 'company_stamp';
      reason = `Physical ink stamp / heavy signature detected (${totalInkPixels} ink px across ${activeCells} zones)`;
    } else {
      signatureType = 'handwritten_signature';
      reason = `Handwritten pen signature detected (${totalInkPixels} ink px across ${activeCells} zones)`;
    }
  }

  return {
    isSigned,
    signatureType,
    reason,
    stats: { totalInkPixels, totalBlueInk, totalColoredStampInk, activeCells, denseStampCells, width, height }
  };
}

/**
 * Find matching BillingInvoice in MongoDB by normalized invoiceNo.
 */
async function findMatchingInvoice(invoiceNo) {
  if (!invoiceNo) return null;
  const escaped = invoiceNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let inv = await BillingInvoice.findOne({ invoiceNo: new RegExp(`^${escaped}$`, 'i') });
  if (!inv) {
    // Fallback: match by suffix sequence + prefix
    const parts = invoiceNo.split('/');
    if (parts.length === 3) {
      const prefix = parts[0];
      const seq = parts[2];
      inv = await BillingInvoice.findOne({
        invoiceNo: new RegExp(`^${prefix}.*\\/${seq}$`, 'i')
      }).sort({ created_at: -1 });
    }
  }
  return inv;
}

/**
 * Process a newly sent image message inside the "Signatured Copy" group.
 * Strictly sets status to 'PENDING' (never auto-approves).
 */
async function processGroupImageMessage({ room, message, user, io }) {
  try {
    if (!room || !message) return;
    if (room.name !== SIGNATURED_COPY_GROUP_NAME || room.type !== 'group') return;
    if (message.msgType === 'system_activity' || message.senderName === 'Signatured Copy Bot') return;

    const attachment = message.attachment;
    if (!attachment || !attachment.url) return;

    const fileType = String(attachment.fileType || '').toLowerCase();
    const mimeType = String(attachment.mimeType || '').toLowerCase();
    const isImage = fileType === 'image' || mimeType.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/i.test(attachment.url);
    if (!isImage) return;

    const buffer = await fetchImageBuffer(attachment.url);
    const meta = await extractInvoiceMetadata(buffer);
    const sigCheck = await detectPhysicalSignatureOrStamp(buffer, meta.angle || 0);

    if (!meta.invoiceNo) {
      await postToSignaturedCopyGroup({
        content: `⚠️ Could not read Invoice Number from image (${attachment.fileName || 'photo'}).\nSignature check: ${sigCheck.isSigned ? '✅ ' + sigCheck.reason : '❌ ' + sigCheck.reason}.\nPlease send a clearer photo showing the Tax Invoice No.`,
        replyTo: message._id,
        io
      });
      return;
    }

    if (!sigCheck.isSigned) {
      await postToSignaturedCopyGroup({
        content: `❌ Not Uploaded — **${meta.invoiceNo}**\nReason: ${sigCheck.reason}.\nPlease get it signed or stamped and re-upload.`,
        replyTo: message._id,
        io
      });
      return;
    }

    const invoice = await findMatchingInvoice(meta.invoiceNo);
    if (!invoice) {
      await postToSignaturedCopyGroup({
        content: `⚠️ Invoice **${meta.invoiceNo}** was not found in ERP Billing.\nDetected: ${sigCheck.reason}.`,
        replyTo: message._id,
        io
      });
      return;
    }

    if (invoice.signedCopy?.status === 'APPROVED') {
      await postToSignaturedCopyGroup({
        content: `ℹ️ **${invoice.invoiceNo}** (${invoice.companyEntity}) already has an **APPROVED** signed copy.`,
        replyTo: message._id,
        io
      });
      return;
    }

    const existingImages = Array.isArray(invoice.signedCopy?.images) && invoice.signedCopy?.status !== 'REJECTED'
      ? invoice.signedCopy.images.filter(Boolean)
      : [];

    const nextImages = existingImages.includes(attachment.url)
      ? existingImages
      : [...existingImages, attachment.url].slice(0, 2);

    const uploaderName = user?.name || message.senderName || 'Staff User';
    const uploaderId = String(user?.id || user?._id || message.senderId || 'user');

    invoice.signedCopy = {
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

    await invoice.save();

    const activeIo = io || global.io;
    if (activeIo) {
      activeIo.emit('signed-document-updated', {
        action: 'UPLOADED',
        docType: 'invoice',
        docId: String(invoice._id),
        status: 'PENDING',
        uploaderName
      });
    }

    const partyName = invoice.customer?.businessName || invoice.customer?.name || 'Party';
    const pageLabel = meta.pageInfo ? ` · Page ${meta.pageInfo.current} of ${meta.pageInfo.total}` : '';
    await postToSignaturedCopyGroup({
      content: `✅ Uploaded to **${invoice.companyEntity}** → **${invoice.invoiceNo}** (${partyName}${pageLabel})\nCheck: ${sigCheck.reason}\nStatus: **Pending Admin Approval**`,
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
      content: `🚫 **Signed Copy Rejected by ${adminName || 'Admin'}**\nInvoice: **${numberLabel}**${partyPart} · ${compLabel}\nReason: ${reasonPart}\nPlease re-upload a clear signed/stamped copy here.`,
      io
    });
  } catch (err) {
    logger.error('[SignedCopyBot] notifySignedCopyRejection error:', err);
  }
}

/**
 * Nightly summary of Pending Signed Copy invoices posted to "Signatured Copy" group.
 */
async function postNightlyPendingSignedCopySummary(io = null) {
  try {
    // 1. Invoices uploaded and waiting for Admin approval (PENDING)
    const pendingApproval = await BillingInvoice.find({
      'signedCopy.status': 'PENDING'
    })
      .select('invoiceNo companyEntity customer.businessName customer.name invoiceDate')
      .sort({ invoiceDate: -1 })
      .limit(50)
      .lean();

    // 2. Rejected invoices waiting for re-upload (REJECTED)
    const rejectedDocs = await BillingInvoice.find({
      'signedCopy.status': 'REJECTED'
    })
      .select('invoiceNo companyEntity signedCopy.rejectionReason')
      .sort({ updated_at: -1 })
      .limit(30)
      .lean();

    // 3. Recent invoices (last 30 days) with NO signed copy uploaded yet (NONE / missing)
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
        content: `🌙 **Nightly Signed Copy Summary**\n✅ All recent invoices have approved signed copies! Zero pending items.`,
        io
      });
      return;
    }

    const lines = ['🌙 **Nightly Signed Copy Pending Report**'];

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
  extractInvoiceMetadata,
  detectPhysicalSignatureOrStamp,
  processGroupImageMessage,
  notifySignedCopyRejection,
  postNightlyPendingSignedCopySummary
};
