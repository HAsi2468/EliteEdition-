const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const db = require('../db/models');
const { ChatRoom, ChatMessage, user: User } = db;
const { dispatchChatMessage } = require('../controllers/chatController');
const { getRedisClient } = require('../db/redisClient');
const { isR2Configured, uploadToR2 } = require('../utils/r2Storage');
const logger = require('../config/logger');

const DEFAULT_OWNER_EMAIL = 'harshitsidapara2468@gmail.com';
const DEFAULT_OWNER_ID = '6a3117fd0c36d0a94603e8fe';
const ASSETS_MANUAL_DIR = path.join(__dirname, '../../assets/manuals');
const LOCAL_UPLOADS_MANUAL_DIR = path.join(__dirname, '../../uploads/manuals');

const _cachedManualUrls = new Map();

const BOT_GROUP_MANUALS = [
  {
    slug: 'sample-tracking',
    groupName: 'Sample Tracking',
    botName: 'Sample Tracking Bot',
    senderTag: 'sample-tracking-bot',
    localAssetFile: 'Sample_Tracking_User_Manual.pdf',
    displayFileName: 'Sample Tracking Group — Team User Manual.pdf',
    moduleName: 'DesignerScreen',
    description:
      '📌 Sample Tracking Bot: Drop sample photo(s) with Designer, CM & Fabric. Reply with status or "approved" to auto-push to Design Catalogue. Type "help" or "manual" for the guide.',
    quickGuide: [
      '📘 Sample Tracking — Team User Manual & Quick Guide',
      '',
      '1️⃣ **Upload New Sample:**',
      'Send photo(s) with caption: `Designer, CM, Fabric` *(Party optional)*',
      '• Example: `DEV, JAY, French Crepe, Yamunaji`',
      '• Or drop photo first & reply to the bot with details *(multiple photos are queued 1-by-1 with zero drops/duplicates)*.',
      '',
      '2️⃣ **Update Status *(Reply to any task card OR write `SM-XX` + command)*:**',
      '• Reply with photo → saves proof & marks current active stage as `Final Sample`',
      '• `drawing done` / `cm done` → marks stage as `Final Sample`',
      '• `hold <reason>` / `continue` → pause or resume',
      '• `reject <reason>` → send for revision',
      '• `approved` → marks **Approved** & **auto-pushes directly to Design Catalogue** ✅',
      '',
      '3️⃣ **Follow-Ups & Help:**',
      '• Auto follow-ups: Mon–Sat every 3 hours (9 AM to 9 PM IST)',
      '• Type `pending` or `followup` → instant pending report',
      '• Type `help` or `manual` → get this guide & PDF anytime',
    ].join('\n'),
  },
  {
    slug: 'signatured-copy',
    groupName: 'Signatured Copy',
    botName: 'Signatured Copy Bot',
    senderTag: 'signatured-copy-bot',
    localAssetFile: 'Signatured_Copy_User_Manual.pdf',
    displayFileName: 'Signatured Copy Group — Team User Manual.pdf',
    moduleName: 'Billing',
    description:
      '📌 Signatured Copy Bot: Upload signed/stamped Tax Invoice or Challan photo(s)/PDF. Daily pending summary at 9:30 AM & 9:30 PM IST. Type "help" or "manual" for the guide.',
    quickGuide: [
      '📘 Signatured Copy — Team User Manual & Quick Guide',
      '',
      '1️⃣ **Upload Signed Invoice / Challan:**',
      '• Send clear photo(s) or PDF directly in this group *(multi-image uploads are queued 1-by-1)*.',
      '• Photos **MUST** have a pen signature or rubber stamp *(unsigned prints are rejected)*.',
      '• If the number is blurry, type the **Invoice No. or Challan No.** in the caption (e.g. `EDP/26-27/123`).',
      '• Supports up to **2 pages** per bill (`Page 1 of 2` & `Page 2 of 2`).',
      '',
      '2️⃣ **Approval & Alerts:**',
      '• Bot attaches valid copies as **Pending Admin Approval**.',
      '• Rejected copies are alerted here with the reason — please re-upload a clear signed copy.',
      '• Daily pending summary runs at **9:30 AM & 9:30 PM IST**.',
      '• Type `help` or `manual` anytime to get this guide & PDF.',
    ].join('\n'),
  },
  {
    slug: 'purchase-bill',
    groupName: 'Purchase Bill copy',
    botName: 'Purchase Bill Bot',
    senderTag: 'purchase-bill-bot',
    localAssetFile: 'Purchase_Bill_Copy_User_Manual.pdf',
    displayFileName: 'Purchase Bill Copy Group — Team User Manual.pdf',
    moduleName: 'Purchase',
    description:
      '📌 Purchase Bill Bot: Upload vendor Purchase Bill photo(s) or PDF (signed or unsigned). Daily pending summary at 9:30 AM & 9:30 PM IST. Type "help" or "manual" for the guide.',
    quickGuide: [
      '📘 Purchase Bill copy — Team User Manual & Quick Guide',
      '',
      '1️⃣ **Upload Vendor Purchase Bill:**',
      '• Send clear photo(s) or PDF of the vendor Purchase Bill here *(multi-image uploads are queued 1-by-1)*.',
      '• **Both signed and unsigned** vendor bills are accepted.',
      '• Auto-matches using Vendor GSTIN, Buyer Company, Bill No., Date & Amount *(up to 2 pages per bill)*.',
      '',
      '2️⃣ **If Bot Says "Could Not Match":**',
      '• Ensure Vendor GSTIN & Bill No. are visible, OR',
      '• Re-upload with the ERP Purchase No. (e.g. `PUR/26-27/045`) in the caption.',
      '',
      '3️⃣ **Approval & Alerts:**',
      '• Matched bills go to **Pending Admin Approval**; rejections are alerted here.',
      '• Daily pending summary runs at **9:30 AM & 9:30 PM IST**.',
      '• Type `help` or `manual` anytime to get this guide & PDF.',
    ].join('\n'),
  },
];

function getManualConfigByGroupName(groupName) {
  const norm = String(groupName || '').trim().toLowerCase();
  if (!norm) return null;
  return BOT_GROUP_MANUALS.find((cfg) => cfg.groupName.toLowerCase() === norm) || null;
}

function isManualOrHelpDocument({ attachment, content } = {}) {
  const name = String(attachment?.fileName || attachment?.originalName || '').trim().toLowerCase();
  const url = String(attachment?.fileUrl || attachment?.url || '').trim().toLowerCase();
  const text = String(content || '').trim().toLowerCase();

  if (/team user manual|group user manual|_user_manual\.pdf/i.test(name) || /\/manuals\/.*_user_manual\.pdf/i.test(url)) {
    return true;
  }
  if (/^(?:📘|📌)?\s*(?:team\s+)?user\s+manual\b/i.test(text)) {
    return true;
  }
  return false;
}

function isHelpOrManualCommand(text) {
  const clean = String(text || '').trim();
  if (!clean) return false;
  return /^(?:\/?(?:help|manual|guide|instructions)|\?|how\s+to\s+use)$/i.test(clean);
}

async function resolveOwnerUser() {
  try {
    let owner = await User.findById(DEFAULT_OWNER_ID).select('_id name email').lean();
    if (!owner) owner = await User.findOne({ email: DEFAULT_OWNER_EMAIL }).select('_id name email').lean();
    if (!owner) owner = await User.findOne({ isMainAdmin: true }).select('_id name email').lean();
    return owner || { _id: new mongoose.Types.ObjectId(DEFAULT_OWNER_ID), name: 'Harshit Sidapara (HASI)' };
  } catch (_) {
    return { _id: new mongoose.Types.ObjectId(DEFAULT_OWNER_ID), name: 'Harshit Sidapara (HASI)' };
  }
}

async function ensureManualPdfAttachment(cfg) {
  const assetPath = path.join(ASSETS_MANUAL_DIR, cfg.localAssetFile);
  if (!fs.existsSync(assetPath)) {
    throw new Error(`Manual PDF missing at ${assetPath}`);
  }
  const buffer = await fs.promises.readFile(assetPath);
  const fileSize = buffer.length;

  let fileUrl = _cachedManualUrls.get(cfg.slug) || '';
  if (!fileUrl) {
    try {
      const redis = typeof getRedisClient === 'function' ? getRedisClient() : null;
      if (redis && typeof redis.get === 'function') {
        const cached = await redis.get(`botmanual:url:${cfg.slug}`);
        if (cached && (/^https?:\/\//i.test(cached) || !isR2Configured())) {
          fileUrl = cached;
        }
      }
    } catch (_) {}
  }

  if (!fileUrl) {
    if (isR2Configured()) {
      fileUrl = await uploadToR2({
        buffer,
        fileName: cfg.localAssetFile,
        mimeType: 'application/pdf',
        folder: 'manuals',
        originalName: cfg.displayFileName,
      });
    } else {
      await fs.promises.mkdir(LOCAL_UPLOADS_MANUAL_DIR, { recursive: true });
      const localTarget = path.join(LOCAL_UPLOADS_MANUAL_DIR, cfg.localAssetFile);
      await fs.promises.writeFile(localTarget, buffer);
      fileUrl = `/uploads/manuals/${cfg.localAssetFile}`;
    }
    _cachedManualUrls.set(cfg.slug, fileUrl);
    try {
      const redis = typeof getRedisClient === 'function' ? getRedisClient() : null;
      if (redis && typeof redis.set === 'function') {
        await redis.set(`botmanual:url:${cfg.slug}`, fileUrl, 'EX', 86400);
      }
    } catch (_) {}
  }

  return {
    fileName: cfg.displayFileName,
    fileType: 'pdf',
    mimeType: 'application/pdf',
    fileUrl,
    fileSize,
  };
}

async function postBotManualMessage({
  room,
  cfg,
  content,
  replyTo = null,
  mentions = [],
  isPinned = false,
  action = 'GROUP_USER_MANUAL',
  attachment = null,
  io = null,
}) {
  const owner = await resolveOwnerUser();
  const mentionIds = Array.from(new Set((mentions || []).map((id) => String(id)).filter(Boolean)));
  const updatedRoom = await ChatRoom.findByIdAndUpdate(
    room._id,
    { $inc: { lastSeq: 1 }, updatedAt: new Date() },
    { new: true }
  );

  const newMessage = await ChatMessage.create({
    roomId: room._id,
    senderId: owner._id,
    senderName: cfg.botName,
    content: String(content || '').trim(),
    replyTo: replyTo || null,
    mentions: mentionIds,
    type: attachment ? 'attachment' : 'text',
    msgType: 'human',
    priority: 'normal',
    isPinned: Boolean(isPinned),
    pinnedBy: isPinned ? owner._id : null,
    pinnedAt: isPinned ? new Date() : null,
    attachment: attachment || undefined,
    activityMeta: {
      action,
      module: cfg.moduleName,
      recordRef: 'User Manual PDF',
    },
    readBy: [],
    createdAt: new Date(),
    roomSeq: updatedRoom?.lastSeq || 1,
  });

  const populatedMessage = await ChatMessage.findById(newMessage._id)
    .populate('senderId', 'name username email role')
    .populate('mentions', 'name username email')
    .populate({
      path: 'replyTo',
      populate: { path: 'senderId', select: 'name username email' },
    });

  const activeIo = io || global.io;
  if (activeIo) {
    await dispatchChatMessage({
      io: activeIo,
      roomId: String(room._id),
      populatedMessage,
      targetRoom: updatedRoom || room,
      senderId: cfg.senderTag,
      rawContent: content,
      priority: 'normal',
    }).catch((err) => logger.warn('[BotManuals] dispatchChatMessage warning:', err.message));

    mentionIds.forEach((uid) => {
      activeIo.to(`user_${uid}`).emit('mention-notification', {
        roomId: String(room._id),
        senderName: cfg.botName,
        content: String(content || '').slice(0, 140),
        messageId: String(newMessage._id),
      });
    });
  }

  return newMessage;
}

/**
 * Ensure a bot group has its Group Description and Pinned User Manual PDF + Quick Guide.
 * Cluster-safe via Redis lock + Mongo check.
 */
async function ensureBotGroupManual(groupName, { io = null } = {}) {
  const cfg = getManualConfigByGroupName(groupName);
  if (!cfg) return null;

  let lockAcquired = true;
  try {
    const redis = typeof getRedisClient === 'function' ? getRedisClient() : null;
    if (redis && typeof redis.set === 'function') {
      const ok = await redis.set(`botmanual:pin:${cfg.slug}`, String(process.pid), 'EX', 90, 'NX');
      lockAcquired = ok === 'OK';
    }
  } catch (_) {}

  const room = await ChatRoom.findOne({
    name: cfg.groupName,
    type: 'group',
    isArchived: { $ne: true },
  });
  if (!room) return null;

  if (!room.description || !room.description.includes('Manual')) {
    await ChatRoom.updateOne({ _id: room._id }, { $set: { description: cfg.description } }).catch(() => {});
  }

  const attachment = await ensureManualPdfAttachment(cfg);
  const existingManual = await ChatMessage.findOne({
    roomId: room._id,
    senderName: cfg.botName,
    'activityMeta.action': 'GROUP_USER_MANUAL',
    isDeleted: { $ne: true },
  });

  if (existingManual) {
    let changed = false;
    if (!existingManual.isPinned) {
      existingManual.isPinned = true;
      existingManual.pinnedAt = new Date();
      changed = true;
    }
    if (
      existingManual.attachment?.fileUrl !== attachment.fileUrl &&
      attachment.fileUrl.startsWith('http')
    ) {
      existingManual.attachment = attachment;
      changed = true;
    }
    if (changed) {
      await existingManual.save();
    }
    return existingManual;
  }

  if (!lockAcquired) return null;

  return postBotManualMessage({
    room,
    cfg,
    content: cfg.quickGuide,
    isPinned: true,
    action: 'GROUP_USER_MANUAL',
    attachment,
    io,
  });
}

async function ensureAllBotGroupManuals({ io = null } = {}) {
  const results = {};
  for (const cfg of BOT_GROUP_MANUALS) {
    try {
      const msg = await ensureBotGroupManual(cfg.groupName, { io });
      results[cfg.slug] = msg ? String(msg._id) : 'skipped';
    } catch (err) {
      logger.warn(`[BotManuals] ensureBotGroupManual(${cfg.groupName}) warning:`, err.message);
      results[cfg.slug] = `error: ${err.message}`;
    }
  }
  return results;
}

/**
 * Handle "help" / "manual" / "?" commands in any of the 3 bot groups, returning the quick guide + PDF manual.
 */
async function handleManualOrHelpCommand({ room, message, io = null }) {
  try {
    if (!room || !message || room.type !== 'group') return false;
    const cfg = getManualConfigByGroupName(room.name);
    if (!cfg) return false;
    if (message.senderName === cfg.botName) return false;
    if (!isHelpOrManualCommand(message.content)) return false;

    const attachment = await ensureManualPdfAttachment(cfg);
    await postBotManualMessage({
      room,
      cfg,
      content: cfg.quickGuide,
      replyTo: message._id,
      action: 'GROUP_USER_MANUAL_HELP',
      attachment,
      io,
    });
    return true;
  } catch (err) {
    logger.warn('[BotManuals] handleManualOrHelpCommand warning:', err.message);
    return false;
  }
}

/**
 * Automatically greet newly added members in any of the 3 bot groups with an @mention + quick guide + User Manual PDF.
 */
async function welcomeNewlyAddedMembers({ room, previousMemberIds = [], nextMemberIds = [], io = null }) {
  try {
    if (!room || room.type !== 'group') return;
    const cfg = getManualConfigByGroupName(room.name);
    if (!cfg) return;

    const prevSet = new Set((previousMemberIds || []).map((id) => String(id?._id || id?.id || id)));
    const addedIds = Array.from(
      new Set(
        (nextMemberIds || [])
          .map((id) => String(id?._id || id?.id || id))
          .filter((id) => id && !prevSet.has(id) && id !== DEFAULT_OWNER_ID)
      )
    );
    if (addedIds.length === 0) return;

    const toWelcome = [];
    let redis = null;
    try {
      redis = typeof getRedisClient === 'function' ? getRedisClient() : null;
    } catch (_) {}

    for (const uid of addedIds) {
      if (redis && typeof redis.set === 'function') {
        try {
          const ok = await redis.set(`botmanual:welcome:${room._id}:${uid}`, '1', 'EX', 300, 'NX');
          if (ok !== 'OK') continue;
        } catch (_) {}
      }
      toWelcome.push(uid);
    }
    if (toWelcome.length === 0) return;

    await ensureBotGroupManual(cfg.groupName, { io }).catch(() => {});

    const users = await User.find({ _id: { $in: toWelcome } }).select('_id name username').lean();
    const mentionsText = users.map((u) => `@${u.name || u.username || 'Member'}`).join(' ');
    const attachment = await ensureManualPdfAttachment(cfg);

    const welcomeBody = [
      `👋 Welcome ${mentionsText || 'to the group'}!`,
      `Please check the **User Manual PDF** attached below *(also pinned at the top of this group)* before posting:`,
      '',
      cfg.quickGuide,
    ].join('\n');

    await postBotManualMessage({
      room,
      cfg,
      content: welcomeBody,
      mentions: toWelcome,
      isPinned: false,
      action: 'GROUP_MEMBER_WELCOME',
      attachment,
      io,
    });
  } catch (err) {
    logger.warn('[BotManuals] welcomeNewlyAddedMembers warning:', err.message);
  }
}

module.exports = {
  BOT_GROUP_MANUALS,
  getManualConfigByGroupName,
  isManualOrHelpDocument,
  isHelpOrManualCommand,
  ensureBotGroupManual,
  ensureAllBotGroupManuals,
  handleManualOrHelpCommand,
  welcomeNewlyAddedMembers,
};
