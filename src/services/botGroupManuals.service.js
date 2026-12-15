const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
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
      '📌 Sample Tracking Bot: Drop sample photo(s) with Designer, CM & Fabric (`urgent`, `due: friday`). Commands: `my`, `pending`, `info SM-XX`, `scorecard`, `approved`.',
    quickGuide: [
      '📘 Sample Tracking — Team User Manual & Quick Guide',
      '',
      '1️⃣ **Upload New Sample:**',
      'Send photo(s) with caption: `Designer, CM, Fabric` *(Party / `urgent` / `due: friday` optional)*',
      '• Example: `DEV, JAY, French Crepe, Yamunaji, urgent, due: 2 days`',
      '• Built-in **Duplicate Guard** blocks accidental re-tracking of existing SM-XX / artwork *(use `force` to override)*.',
      '',
      '2️⃣ **Update Status *(Reply to any task card OR write `SM-XX` + command)*:**',
      '• Reply with photo → saves proof & marks current active stage as `Final Sample`',
      '• `drawing done` / `cm done` → marks stage as `Final Sample`',
      '• `hold <reason>` / `continue` / `reject <reason>`',
      '• `approved` → marks **Approved**, pushes to **Design Catalogue**, & notifies Party Coordinator ✅',
      '',
      '3️⃣ **Commands, Follow-Ups & Scorecard:**',
      '• `my` / `my pending` → view only your own pending samples',
      '• `info SM-27` (or reply `info`) → view uploader, stage timestamps, fabric, party & proofs',
      '• `pending` / `followup` → full team digest *(Urgent items pinned at top)*',
      '• `scorecard week` / `scorecard month` / `scorecard current week` / `scorecard current month` → Designer & CM performance scorecards *(7-day auto-posted Sat 9 PM IST)*',
      '• Auto follow-ups: Mon–Sat every 3 hours (9 AM to 9 PM IST) · `help` / `manual` for this guide',
    ].join('\n'),
  },
  {
    slug: 'signatured-copy',
    groupName: 'EDP | Signature',
    botName: 'Signatured Copy Bot',
    senderTag: 'signatured-copy-bot',
    localAssetFile: 'Signatured_Copy_User_Manual.pdf',
    displayFileName: 'Signatured Copy Group — Team User Manual.pdf',
    moduleName: 'Billing',
    description:
      '📌 EDP | Signature Bot: Upload signed/stamped EDP Sales Invoice photo(s)/PDF ONLY (up to 6 pages). Commands: `pending`, `status EDP/26-27/..`, `approve`, `reject`.',
    quickGuide: [
      '📘 EDP | Signature — Team User Manual & Quick Guide',
      '',
      '1️⃣ **Upload Signed Copy *(EDP Sales Invoices Only)*:**',
      '• Send a clear photo or PDF of a signed & stamped **Elite Digital Prints (EDP)** Sales Invoice *(up to 6 pages)*.',
      '• Non-EDP company documents or Vendor Purchase Bills are automatically blocked with a clear alert.',
      '• Photos **MUST** have a pen signature or rubber stamp and be sharp/well-lit *(very blurry/dark photos are rejected upfront)*.',
      '• If the number is hard to read, type the EDP Invoice No. (e.g. `EDP/26-27/123`) in the caption.',
      '',
      '2️⃣ **Commands & Admin Chat Approval:**',
      '• `pending` / `missing` → get EDP pending & missing report with age & responsible person tags',
      '• `status EDP/26-27/123` → check EDP invoice approval status live',
      '• Admins: reply `approve` or `reject <reason>` directly to any upload card',
      '• Daily pending summary runs at **9:30 AM & 9:30 PM IST** · `help` / `manual` for this guide.',
    ].join('\n'),
  },
  {
    slug: 'purchase-bill',
    groupName: 'EDP | Purchase Bill copy',
    botName: 'Purchase Bill Bot',
    senderTag: 'purchase-bill-bot',
    localAssetFile: 'Purchase_Bill_Copy_User_Manual.pdf',
    displayFileName: 'Purchase Bill Copy Group — Team User Manual.pdf',
    moduleName: 'Purchase',
    description:
      '📌 EDP | Purchase Bill copy Bot: Upload EDP vendor Purchase Bill photo(s)/PDF ONLY (up to 6 pages). Checks Amount/Date mismatch & GST ITC, queues unmatched EDP bills. Commands: `pending`, `status PUR/...`, `approve`.',
    quickGuide: [
      '📘 EDP | Purchase Bill copy — Team User Manual & Quick Guide',
      '',
      '1️⃣ **Upload Vendor Purchase Bill *(EDP Vendor Bills Only)*:**',
      '• Send clear photo(s) or PDF of **Elite Digital Prints (EDP)** vendor purchase bills *(both signed and unsigned accepted; supports **up to 6 pages** per bill)*.',
      '• Bills belonging to other companies are automatically blocked cleanly.',
      '• Auto-matches via Vendor GSTIN, EDP Buyer entity, Bill No., Date & Amount, shows **GSTIN / ITC badge**, and warns on **Amount / Date mismatches**.',
      '',
      '2️⃣ **If ERP Entry Not Created Yet:**',
      '• Bot extracts **Vendor, GSTIN, Bill No., Date & Amount** and **auto-queues** the photo — it attaches automatically as soon as Accounts saves the EDP `PUR/...` entry.',
      '',
      '3️⃣ **Commands & Admin Chat Approval:**',
      '• `pending` / `missing` → get live EDP pending & missing purchase bill report',
      '• `status PUR/26-27/045` → check status & GST verification badge live',
      '• Admins: reply `approve` or `reject <reason>` directly to any bill card',
      '• Daily pending summary runs at **9:30 AM & 9:30 PM IST** · `help` / `manual` for this guide.',
    ].join('\n'),
  },
  {
    slug: 'edp-printing-department',
    groupName: 'EDP | Printing Department',
    botName: 'EDP Printing Bot',
    senderTag: 'edp-printing-bot',
    localAssetFile: 'EDP_Printing_Department_User_Manual.pdf',
    displayFileName: 'EDP Printing Department — Team User Manual.pdf',
    moduleName: 'Printing',
    description:
      '📌 EDP | Printing Department Bot: Auto-posts Print Module Reports (Mon–Sat 9:30 PM Morning + 9:30 AM Night if active) with Low Stock Alerts. Commands: report, morning, night, paper, ink, stock, operators, scorecard, hindi, gujarati.',
    quickGuide: [
      '📘 EDP | Printing Department — Print Module Bot Guide',
      '',
      '1️⃣ **Automatic Shift Schedule *(Asia/Kolkata IST)*:**',
      '• 🌙 **Mon–Sat at 9:30 PM IST:** Auto-posts **Morning Shift** Printing Module Report + PDF.',
      '• ☀️ **9:30 AM IST *(Next Morning)*:** Checks overnight Night Shift logs & auto-posts **Night Shift** Report + PDF *only if Night Shift ran*.',
      '• ⚠️ Auto-attaches **Low Stock Alerts** whenever Plotter Paper (`<= 2 Rolls`) or Tracked Ink runs low.',
      '',
      '2️⃣ **Reports & Shift Commands:**',
      '• `report` / `today` · `morning` · `night` · `yesterday` · `week` · `month`',
      '• `10-12-2026` or `01-12-2026 to 10-12-2026` → Any custom date or range',
      '• `summary` / `kpi` → Fast text-only Printing KPIs *(no PDF)*',
      '• `checklist` · `checklist morning` · `checklist night` · `checklist yesterday` · `checklist 14-12-2026` · `meter` · `ink lock` → Full Shift Checklist, Electricity Meters & Stock Snapshot',
      '• `queue` → Live GRANDO / PRINTDOT Machine Status & Job Queue',
      '',
      '3️⃣ **Consumables & Operator Scorecards:**',
      '• `paper` · `ink` · `stock` → Live Paper Rolls & Ink Stock + Reorder Alerts',
      '• `operators` · `scorecard week` · `scorecard current week` · `scorecard month` · `scorecard current month` → Operator & Machine Leaderboard',
      '',
      '4️⃣ **Language Mode (`hindi` / `gujarati` / `english`):**',
      '• Reply `hindi`, `gujarati`, or `english` to switch all reports, or append to any command (e.g. `report hindi`, `operators gujarati`).',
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
  return /^(?:\/?(?:help|manual|guide|instructions|commands?)(?:\s+(?:hindi|gujarati|english|hi|gu|en))?|\?|how\s+to\s+use|madad|sahay)$/i.test(clean);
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
  const contentHash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 8);
  const cacheKey = `${cfg.slug}:${contentHash}`;

  let fileUrl = _cachedManualUrls.get(cacheKey) || '';
  if (!fileUrl) {
    try {
      const redis = typeof getRedisClient === 'function' ? getRedisClient() : null;
      if (redis && typeof redis.get === 'function') {
        const cached = await redis.get(`botmanual:url:${cacheKey}`);
        if (cached && (/^https?:\/\//i.test(cached) || !isR2Configured())) {
          fileUrl = cached;
        }
      }
    } catch (_) {}
  }

  if (!fileUrl) {
    const ext = path.extname(cfg.localAssetFile) || '.pdf';
    const baseName = path.basename(cfg.localAssetFile, ext);
    const versionedFileName = `${baseName}_${contentHash}${ext}`;
    if (isR2Configured()) {
      fileUrl = await uploadToR2({
        buffer,
        fileName: versionedFileName,
        mimeType: 'application/pdf',
        folder: 'manuals',
        originalName: cfg.displayFileName,
      });
    } else {
      await fs.promises.mkdir(LOCAL_UPLOADS_MANUAL_DIR, { recursive: true });
      const localTarget = path.join(LOCAL_UPLOADS_MANUAL_DIR, versionedFileName);
      await fs.promises.writeFile(localTarget, buffer);
      fileUrl = `/uploads/manuals/${versionedFileName}`;
    }
    _cachedManualUrls.set(cacheKey, fileUrl);
    try {
      const redis = typeof getRedisClient === 'function' ? getRedisClient() : null;
      if (redis && typeof redis.set === 'function') {
        await redis.set(`botmanual:url:${cacheKey}`, fileUrl, 'EX', 86400);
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
async function ensureBotGroupManual(groupName, { io = null, force = false } = {}) {
  const cfg = getManualConfigByGroupName(groupName);
  if (!cfg) return null;

  let lockAcquired = true;
  if (!force) {
    try {
      const redis = typeof getRedisClient === 'function' ? getRedisClient() : null;
      if (redis && typeof redis.set === 'function') {
        const ok = await redis.set(`botmanual:pin:${cfg.slug}`, String(process.pid), 'EX', 90, 'NX');
        lockAcquired = ok === 'OK';
      }
    } catch (_) {}
    if (!lockAcquired) return null;
  }

  const room = await ChatRoom.findOne({
    name: cfg.groupName,
    type: 'group',
    isArchived: { $ne: true },
  });
  if (!room) return null;

  if (room.description !== cfg.description) {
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
    const attachmentChanged =
      existingManual.attachment?.fileUrl !== attachment.fileUrl ||
      existingManual.attachment?.fileSize !== attachment.fileSize ||
      existingManual.attachment?.fileName !== attachment.fileName;

    if (!existingManual.isPinned) {
      existingManual.isPinned = true;
      existingManual.pinnedAt = new Date();
      changed = true;
    }
    if (existingManual.content !== cfg.quickGuide) {
      existingManual.content = cfg.quickGuide;
      changed = true;
    }
    if (attachmentChanged && (attachment.fileUrl.startsWith('http') || !isR2Configured())) {
      existingManual.attachment = attachment;
      changed = true;
    }
    if (changed) {
      await existingManual.save();
    }
    if (attachmentChanged) {
      await postBotManualMessage({
        room,
        cfg,
        content: `📢 **Updated User Manual PDF uploaded & pinned!**\n\n${cfg.quickGuide}`,
        isPinned: false,
        action: 'GROUP_USER_MANUAL_UPDATED',
        attachment,
        io,
      }).catch((err) => logger.warn('[BotManuals] update announcement warning:', err.message));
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

async function ensureAllBotGroupManuals({ io = null, force = false } = {}) {
  const results = {};
  for (const cfg of BOT_GROUP_MANUALS) {
    try {
      const msg = await ensureBotGroupManual(cfg.groupName, { io, force });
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
