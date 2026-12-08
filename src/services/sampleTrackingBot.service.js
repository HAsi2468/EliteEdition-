const mongoose = require('mongoose');
const db = require('../db/models');
const { ChatRoom, ChatMessage, PrintConfig, DesignerTask, user: User } = db;
const { dispatchChatMessage } = require('../controllers/chatController');
const { getRedisClient } = require('../db/redisClient');
const { isTaskApproved, syncApprovedTaskToCatalog } = require('./designerCatalogSync.service');
const logger = require('../config/logger');

const SAMPLE_TRACKING_GROUP_NAME = 'Sample Tracking';
const SAMPLE_TRACKING_BOT_NAME = 'Sample Tracking Bot';
const DEFAULT_OWNER_EMAIL = 'harshitsidapara2468@gmail.com';
const DEFAULT_OWNER_ID = '6a3117fd0c36d0a94603e8fe';
const LOCK_TTL_SEC = 180;
const SAMPLE_QUEUE_CONCURRENCY = 1;

const _inFlightMessageIds = new Set();
const _sampleTaskQueue = [];
let _activeSampleWorkers = 0;

function drainSampleQueue() {
  while (_activeSampleWorkers < SAMPLE_QUEUE_CONCURRENCY && _sampleTaskQueue.length > 0) {
    const task = _sampleTaskQueue.shift();
    _activeSampleWorkers++;
    Promise.resolve()
      .then(() => task())
      .catch((err) => logger.error('[SampleTrackingBot] Queue task error:', err))
      .finally(() => {
        _activeSampleWorkers = Math.max(0, _activeSampleWorkers - 1);
        setImmediate(drainSampleQueue);
      });
  }
}

async function hasExistingSampleBotReply(roomId, messageId) {
  if (!roomId || !messageId) return false;
  try {
    const existing = await ChatMessage.exists({
      roomId,
      replyTo: messageId,
      senderName: SAMPLE_TRACKING_BOT_NAME,
    });
    return Boolean(existing);
  } catch (_) {
    return false;
  }
}

let _cachedConfigUsers = null;
let _cachedConfigUsersAt = 0;

/**
 * Resolve primary owner (Harshit) ObjectId for creating the group and posting bot messages.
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
  } catch (_) {
    return { _id: new mongoose.Types.ObjectId(DEFAULT_OWNER_ID), name: 'Harshit Sidapara (HASI)' };
  }
}

/**
 * Ensure the "Sample Tracking" group exists (with only the owner initially until owner adds testers/team).
 */
async function ensureSampleTrackingGroup() {
  let room = await ChatRoom.findOne({
    name: SAMPLE_TRACKING_GROUP_NAME,
    type: 'group',
    isArchived: { $ne: true },
  });

  if (!room) {
    const owner = await resolveOwnerUser();
    room = await ChatRoom.create({
      name: SAMPLE_TRACKING_GROUP_NAME,
      type: 'group',
      e2eeEnabled: false,
      members: [owner._id],
      admins: [owner._id],
      createdBy: owner._id,
      description: 'Upload sample designs (Designer, CM, Fabric, Party), track stages, & automatic Mon-Sat 3h follow-ups.',
      lastSeq: 0,
      unreadBy: [],
    });
    logger.info(`[SampleTrackingBot] Created group "${SAMPLE_TRACKING_GROUP_NAME}" (${room._id})`);
  }
  return room;
}

/**
 * Load PrintConfig master lists and active users (30s short memory cache).
 */
async function getReferenceMetadata() {
  if (_cachedConfigUsers && Date.now() - _cachedConfigUsersAt < 30000) {
    return _cachedConfigUsers;
  }
  const [cfg, users, customers] = await Promise.all([
    PrintConfig.findOne().lean().catch(() => null),
    User.find({ status: { $ne: 'Inactive' } }).select('_id name username designerName role').lean().catch(() => []),
    db.BillingCustomer ? db.BillingCustomer.find().select('businessName name').limit(200).lean().catch(() => []) : [],
  ]);

  const designers = Array.isArray(cfg?.designers) && cfg.designers.length > 0
    ? cfg.designers
    : ['RUSHABH', 'DEV', 'MONALI', 'RAJ', 'AKHIL', 'RAM', 'READY', 'OFAB', 'JAY', 'DHRUV'];
  const fabrics = Array.isArray(cfg?.fabrics) ? cfg.fabrics : [];
  const categories = Array.isArray(cfg?.categories) ? cfg.categories : ['ALLOWER', 'SUIT', 'KURTI', 'KURTI-SET', 'CO-ORD-SET', 'DUPATTA'];
  const cfgParties = Array.isArray(cfg?.parties) ? cfg.parties : [];
  const customerParties = (customers || []).map((c) => c.businessName || c.name).filter(Boolean);
  const parties = Array.from(new Set([...cfgParties, ...customerParties].map((p) => String(p).trim()).filter(Boolean)));

  _cachedConfigUsers = { designers, fabrics, categories, parties, users };
  _cachedConfigUsersAt = Date.now();
  return _cachedConfigUsers;
}

/**
 * Post a message from Sample Tracking Bot into the group and broadcast via WebSocket + Push.
 */
async function postToSampleTrackingGroup({
  content,
  replyTo = null,
  mentions = [],
  activityMeta = undefined,
  io = null,
}) {
  try {
    const room = await ensureSampleTrackingGroup();
    const owner = await resolveOwnerUser();
    const updatedRoom = await ChatRoom.findByIdAndUpdate(
      room._id,
      { $inc: { lastSeq: 1 }, updatedAt: new Date() },
      { new: true }
    );

    const mentionIds = Array.from(new Set((mentions || []).map((id) => String(id)).filter((id) => mongoose.Types.ObjectId.isValid(id))))
      .map((id) => new mongoose.Types.ObjectId(id));

    const newMessage = await ChatMessage.create({
      roomId: room._id,
      senderId: owner._id,
      senderName: SAMPLE_TRACKING_BOT_NAME,
      content: String(content || '').trim(),
      replyTo: replyTo || null,
      mentions: mentionIds,
      activityMeta: activityMeta || undefined,
      type: 'text',
      msgType: 'human',
      priority: 'normal',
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
        senderId: 'sample-tracking-bot',
        rawContent: content,
        priority: 'normal',
      }).catch((err) => logger.warn('[SampleTrackingBot] dispatchChatMessage warning:', err.message));

      mentionIds.forEach((uid) => {
        activeIo.to(`user_${uid}`).emit('mention-notification', {
          roomId: String(room._id),
          senderName: SAMPLE_TRACKING_BOT_NAME,
          content: String(content || '').slice(0, 140),
          messageId: String(newMessage._id),
        });
      });
    }

    return newMessage;
  } catch (err) {
    logger.error('[SampleTrackingBot] postToSampleTrackingGroup error:', err);
    return null;
  }
}

async function acquireMessageLock(messageId) {
  const key = String(messageId || '').trim();
  if (!key) return true;
  try {
    const redis = typeof getRedisClient === 'function' ? getRedisClient() : null;
    if (redis && (redis.status === 'ready' || typeof redis.set === 'function')) {
      const res = await redis.set(`samplebot:msg:${key}`, String(process.pid), 'EX', LOCK_TTL_SEC, 'NX');
      return res === 'OK';
    }
  } catch (_) {}
  return true;
}

function isFilenameOnlyCaption(text, fileName = '') {
  const clean = String(text || '').trim();
  if (!clean) return true;
  if (fileName && clean.toLowerCase() === String(fileName).trim().toLowerCase()) return true;
  return /^(?:whats?app\s+image.*|img[_-]?\d+|dsc[_-]?\d+|[\w\-.]+\.(?:jpg|jpeg|png|webp|gif|pdf))$/i.test(clean);
}

/**
 * Resolve a free-text designer token (e.g. "DEV", "@Dev Patel", "Jay") to canonical designer label & User object.
 */
function resolveDesignerAndUsers(rawToken, refData) {
  const clean = String(rawToken || '').replace(/^@/, '').trim();
  if (!clean) return { canonicalName: '', userDoc: null };
  const low = clean.toLowerCase();

  let matchedUser = null;
  for (const u of refData.users || []) {
    const uName = String(u.name || '').toLowerCase();
    const uUser = String(u.username || '').toLowerCase();
    const uDes = String(u.designerName || '').toLowerCase();
    const firstWord = uName.split(/\s+/)[0];
    if (
      (uDes && uDes === low) ||
      uName === low ||
      uUser === low ||
      (firstWord && firstWord.length >= 3 && firstWord === low)
    ) {
      matchedUser = u;
      break;
    }
  }

  let canonicalName = '';
  for (const d of refData.designers || []) {
    const dLow = String(d).toLowerCase();
    if (dLow === low || (matchedUser && String(matchedUser.name || '').toLowerCase().includes(dLow))) {
      canonicalName = d;
      break;
    }
  }
  if (!canonicalName && matchedUser) {
    canonicalName = matchedUser.designerName || matchedUser.name;
  }
  if (!canonicalName) {
    canonicalName = clean;
  }
  return { canonicalName, userDoc: matchedUser };
}

/**
 * Match a list of candidate strings against a master vocabulary (case-insensitive, prefers longest match).
 */
function findLongestMatch(haystack, candidates = []) {
  if (!haystack || !candidates.length) return '';
  const lowHay = String(haystack).toLowerCase();
  const sorted = [...candidates]
    .map((c) => String(c || '').trim())
    .filter((c) => c.length >= 2)
    .sort((a, b) => b.length - a.length);

  for (const item of sorted) {
    const esc = item.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?:^|[^a-z0-9])${esc}(?:$|[^a-z0-9])`, 'i').test(lowHay)) {
      return item;
    }
  }
  return '';
}

/**
 * Parse Design Name, Designer, Colour Matching, Fabric, Party, Category & Notes from chat text.
 */
function parseSampleDesignDetails(rawText, refData) {
  const text = String(rawText || '').trim();
  const res = {
    designName: '',
    designerName: '',
    colourMatching: '',
    fabricName: '',
    party: '',
    category: '',
    priority: 'Medium',
    notes: '',
  };
  if (!text) return res;

  // 1. Design Number (explicit label or SM-XX / ED-XXX pattern)
  const explicitDesign = text.match(/(?:design(?:\s*(?:no|name))?|d\.?\s*no\.?)\s*[:=-]\s*([A-Za-z0-9_-]{2,30})/i);
  const codeDesign = text.match(/\b((?:SM|ED|EW|EF|YJ|PKD)-?\d{1,5})\b/i);
  if (explicitDesign) res.designName = explicitDesign[1].trim().toUpperCase();
  else if (codeDesign) res.designName = codeDesign[1].trim().toUpperCase();

  // 2. Explicit key-value fields (stop before next delimiter OR next key label like Fabric:/CM:/Party:)
  const NEXT_KEY_STOP = '(?=\\s+(?:design(?:\\s*(?:no|name))?|d\\.?\\s*no\\.?|designer|drow(?:ing)?|des|colour\\s*match(?:ing)?|color\\s*match(?:ing)?|cm|fabric|fab|cloth|party|client|customer|category|cat|note|notes|remark|remarks)\\s*[:=-]|[\n|,;/]|$)';
  const desMatch = text.match(new RegExp(`(?:designer|drow(?:ing)?|des)\\s*[:=-]\\s*(.+?)${NEXT_KEY_STOP}`, 'i'));
  const cmMatch = text.match(new RegExp(`(?:colour\\s*match(?:ing)?|color\\s*match(?:ing)?|cm)\\s*[:=-]\\s*(.+?)${NEXT_KEY_STOP}`, 'i'));
  const fabMatch = text.match(new RegExp(`(?:fabric|fab|cloth)\\s*[:=-]\\s*(.+?)${NEXT_KEY_STOP}`, 'i'));
  const partyMatch = text.match(new RegExp(`(?:party|client|customer)\\s*[:=-]\\s*(.+?)${NEXT_KEY_STOP}`, 'i'));
  const catMatch = text.match(new RegExp(`(?:category|cat)\\s*[:=-]\\s*(.+?)${NEXT_KEY_STOP}`, 'i'));
  const notesMatch = text.match(new RegExp(`(?:note|notes|remark|remarks)\\s*[:=-]\\s*(.+?)${NEXT_KEY_STOP}`, 'i'));

  if (desMatch) res.designerName = resolveDesignerAndUsers(desMatch[1], refData).canonicalName;
  if (cmMatch) res.colourMatching = resolveDesignerAndUsers(cmMatch[1], refData).canonicalName;
  if (fabMatch) {
    const matchedFab = findLongestMatch(fabMatch[1], refData.fabrics);
    res.fabricName = matchedFab || fabMatch[1].trim();
  }
  if (partyMatch) {
    const matchedParty = findLongestMatch(partyMatch[1], refData.parties);
    res.party = matchedParty || partyMatch[1].trim();
  }
  if (catMatch) {
    const matchedCat = findLongestMatch(catMatch[1], refData.categories);
    res.category = matchedCat || catMatch[1].trim();
  }
  if (notesMatch) res.notes = notesMatch[1].trim();

  if (/\b(?:urgent|priority\s*high|emergency)\b/i.test(text)) res.priority = 'Urgent';
  else if (/\bhigh\b/i.test(text)) res.priority = 'High';

  // 3. Fallback positional / fuzzy extraction if structured keys weren't all used
  if (!res.fabricName) {
    res.fabricName = findLongestMatch(text, refData.fabrics);
  }
  if (!res.category) {
    res.category = findLongestMatch(text, refData.categories);
  }
  if (!res.party && !partyMatch) {
    res.party = findLongestMatch(text, refData.parties);
  }

  // Extract designer / CM tokens when not explicitly labeled
  if (!res.designerName || !res.colourMatching) {
    let working = text
      .replace(/(?:design(?:\s*(?:no|name))?|d\.?\s*no\.?|fabric|fab|cloth|party|client|customer|category|cat|note|notes|remark|remarks)\s*[:=-]\s*[^\n|,;/]+/gi, ' ');
    if (res.designName) working = working.replace(new RegExp(res.designName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');
    if (res.fabricName) working = working.replace(new RegExp(res.fabricName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');
    if (res.party) working = working.replace(new RegExp(res.party.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');
    if (res.category) working = working.replace(new RegExp(res.category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');

    const candidateChunks = working.split(/[\s,|/\n]+/).map((s) => s.replace(/^@/, '').trim()).filter((s) => s.length >= 2);
    const knownPeople = [];
    for (const tok of candidateChunks) {
      const resolved = resolveDesignerAndUsers(tok, refData);
      const isKnown =
        refData.designers.some((d) => d.toLowerCase() === tok.toLowerCase()) ||
        Boolean(resolved.userDoc);
      if (isKnown && !knownPeople.some((k) => k.toLowerCase() === resolved.canonicalName.toLowerCase())) {
        knownPeople.push(resolved.canonicalName);
      }
    }

    if (!res.designerName && knownPeople.length > 0) {
      res.designerName = knownPeople[0];
    }
    if (!res.colourMatching && knownPeople.length > 1) {
      res.colourMatching = knownPeople[1];
    }
  }

  return res;
}

async function generateNextTaskAndDesignNo() {
  const [latestTask, smTasks] = await Promise.all([
    DesignerTask.findOne({ taskNo: { $regex: /^DES-\d+$/i } }).sort({ createdAt: -1 }).select('taskNo').lean(),
    DesignerTask.find({ designName: { $regex: /^SM-\d+$/i } }).select('designName').lean(),
  ]);

  let nextTaskSeq = 1001;
  if (latestTask?.taskNo) {
    const m = latestTask.taskNo.match(/\d+/);
    if (m) nextTaskSeq = parseInt(m[0], 10) + 1;
  } else {
    const cnt = await DesignerTask.countDocuments();
    nextTaskSeq = 1001 + cnt;
  }

  let maxSm = 0;
  smTasks.forEach((t) => {
    const m = String(t.designName || '').match(/^SM-(\d+)$/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!isNaN(n) && n > maxSm) maxSm = n;
    }
  });
  const nextSm = `SM-${String(maxSm + 1).padStart(2, '0')}`;

  return { taskNo: `DES-${nextTaskSeq}`, defaultDesignName: nextSm };
}

/**
 * Notify assigned users' personal socket rooms (replicates controller designer-task-assigned event).
 */
async function emitAssignmentSocketAlert(task, refData, io = null) {
  const activeIo = io || global.io;
  if (!activeIo) return [];

  const names = Array.from(
    new Set([
      ...(Array.isArray(task.designers) ? task.designers : []),
      ...(Array.isArray(task.colourMatches) ? task.colourMatches : []),
      ...(task.designerName ? task.designerName.split(',') : []),
      ...(task.colourMatching ? task.colourMatching.split(',') : []),
    ].map((s) => String(s || '').trim()).filter(Boolean))
  );

  const userIds = [];
  const payload = {
    taskId: task._id,
    taskNo: task.taskNo || '',
    designName: task.designName || 'New Design',
    fabricName: task.fabricName || '',
    priority: task.priority || 'Medium',
    isNew: true,
    createdByName: task.createdByName || SAMPLE_TRACKING_BOT_NAME,
    date: task.date || new Date().toISOString().split('T')[0],
  };

  for (const name of names) {
    const { userDoc } = resolveDesignerAndUsers(name, refData);
    if (userDoc?._id) {
      const uid = String(userDoc._id);
      if (!userIds.includes(uid)) {
        userIds.push(uid);
        activeIo.to(`user_${uid}`).emit('designer-task-assigned', payload);
      }
    }
  }
  return userIds;
}

/**
 * Resolve mention User IDs for one or more designer/CM names.
 */
function resolveMentionUserIds(namesList, refData) {
  const ids = [];
  for (const raw of namesList || []) {
    const { userDoc } = resolveDesignerAndUsers(raw, refData);
    if (userDoc?._id) {
      const uid = String(userDoc._id);
      if (!ids.includes(uid)) ids.push(uid);
    }
  }
  return ids;
}

/**
 * Create a new DesignerTask from a Sample Tracking group message/image and post confirmation card.
 */
async function createSampleTaskFromMessage({ details, attachmentUrl, senderUser, replyToMessageId, refData, io }) {
  const designers = details.designerName ? [details.designerName] : [];
  const colourMatches = details.colourMatching ? [details.colourMatching] : [];
  const fabrics = details.fabricName ? [details.fabricName] : [];
  const parties = details.party ? [details.party] : [];

  const creatorName = senderUser?.name || senderUser?.username || 'Staff User';
  const creatorId = String(senderUser?._id || senderUser?.id || '');

  let doc = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const { taskNo, defaultDesignName } = await generateNextTaskAndDesignNo();
    const designName = details.designName || defaultDesignName;
    try {
      doc = await DesignerTask.create({
        taskNo,
        designName,
        date: new Date().toISOString().split('T')[0],
        designerName: designers.join(', '),
        designers,
        colourMatching: colourMatches.join(', '),
        colourMatches,
        fabricName: fabrics.join(', '),
        fabrics,
        party: parties[0] || '',
        parties,
        category: details.category || '',
        priority: details.priority || 'Medium',
        notes: details.notes || '',
        sampleImage: attachmentUrl || '',
        status: 'New',
        createdByName: creatorName,
        createdById: creatorId,
        stageHistory: [
          {
            stage: 'New',
            statusType: 'Sample Tracking Bot',
            category: 'general',
            updatedBy: creatorId,
            updatedByName: creatorName,
            updatedAt: new Date(),
            note: 'Uploaded via Sample Tracking group',
            images: attachmentUrl ? [attachmentUrl] : [],
            outputImage: attachmentUrl || '',
          },
        ],
      });
      break;
    } catch (createErr) {
      if (createErr?.code === 11000 && attempt < 3) {
        await new Promise((r) => setTimeout(r, 40 * (attempt + 1)));
        continue;
      }
      throw createErr;
    }
  }

  const activeIo = io || global.io;
  if (activeIo) {
    activeIo.emit('designer-task-created', doc);
  }
  await emitAssignmentSocketAlert(doc, refData, activeIo);

  const mentionIds = resolveMentionUserIds([...designers, ...colourMatches], refData);
  const summaryLines = [
    `✅ **Sample Added:** **${doc.designName}** (\`${doc.taskNo}\`)`,
    `• **Designer:** ${doc.designerName || 'Unassigned'} | **Colour Match:** ${doc.colourMatching || 'Unassigned'}`,
    `• **Fabric:** ${doc.fabricName || 'Not specified'}${doc.party ? ` | **Party:** ${doc.party}` : ''}`,
    `• **Stage:** 1. Drawing — *Reply here with proof image, \`drawing done\`, \`cm\`, \`hold\`, or \`approved\`*`,
  ];

  await postToSampleTrackingGroup({
    content: summaryLines.join('\n'),
    replyTo: replyToMessageId || null,
    mentions: mentionIds,
    activityMeta: {
      action: 'SAMPLE_TASK_CREATED',
      module: 'DesignerScreen',
      recordRef: doc.taskNo,
      recordId: String(doc._id),
      recordData: { designName: doc.designName, taskNo: doc.taskNo },
    },
    io: activeIo,
  });

  return doc;
}

/**
 * Parse stage progression command from a reply/update message.
 * Note: "no Approval need to push design Catlog" -> any user replying Approved pushes straight to Design Catalogue!
 */
function parseStageIntent(rawText, hasImages, currentTask) {
  const clean = String(rawText || '').trim();
  const low = clean.toLowerCase();

  // Check Approval / Catalog push first (no admin gate required)
  if (/\b(?:approved|approve|approv|catalog|catalogue|push\s*catalog|add\s*catalog)\b/i.test(low)) {
    return { category: 'final_design', statusType: '4. FINAL APPROVAL STATUS', targetStage: 'Approved', note: clean };
  }
  if (/\b(?:reject|rejected|rework|revision)\b/i.test(low)) {
    return { category: 'final_design', statusType: '4. FINAL APPROVAL STATUS', targetStage: 'Reject', note: clean };
  }
  if (/\b(?:hold|pause|stop|wait(?:ing)?)\b/i.test(low)) {
    return { category: 'stage_3', statusType: '3. STAGE 3 STATUS', targetStage: 'Hold', note: clean };
  }
  if (/\b(?:continue|resume|unhold)\b/i.test(low)) {
    return { category: 'stage_3', statusType: '3. STAGE 3 STATUS', targetStage: 'Continue', note: clean };
  }
  if (/\b(?:cm|colour|color|pantone|match(?:ing)?)\b/i.test(low)) {
    const isDone = /\b(?:done|final|complete|ready|ok)\b/i.test(low);
    return {
      category: 'colour_matching',
      statusType: 'COLOUR MATCHING STATUS',
      targetStage: isDone ? 'Final Sample' : 'Start Design',
      note: clean,
    };
  }
  if (/\b(?:drow|draw|drawing|start)\b/i.test(low)) {
    const isDone = /\b(?:done|final|complete|ready|ok)\b/i.test(low);
    return {
      category: 'drow_design',
      statusType: 'DROW DESIGN STATUS',
      targetStage: isDone ? 'Final Sample' : 'Start Design',
      note: clean,
    };
  }

  // Bare progress image reply advances natural current stage
  if (hasImages && currentTask) {
    if (currentTask.colourMatchingStatus) {
      return {
        category: 'colour_matching',
        statusType: 'COLOUR MATCHING STATUS',
        targetStage: 'Final Sample',
        note: clean || 'Colour matching proof image uploaded via chat',
      };
    }
    return {
      category: 'drow_design',
      statusType: 'DROW DESIGN STATUS',
      targetStage: 'Final Sample',
      note: clean || 'Drawing sample image uploaded via chat',
    };
  }

  return null;
}

/**
 * Find a DesignerTask referenced by a message or its replied-to message.
 */
async function resolveLinkedTaskFromMessage({ messageText, repliedMsg }) {
  // 1. Direct recordId from replied-to bot card activityMeta
  const metaRecordId = repliedMsg?.activityMeta?.recordId;
  if (metaRecordId && mongoose.Types.ObjectId.isValid(String(metaRecordId))) {
    const t = await DesignerTask.findById(metaRecordId);
    if (t) return t;
  }

  // 2. Check DES-XXXX or SM-XX token in current text or replied-to content
  const searchPool = `${messageText || ''}\n${repliedMsg?.content || ''}`;
  const desMatch = searchPool.match(/\b(DES-\d+)\b/i);
  if (desMatch) {
    const t = await DesignerTask.findOne({ taskNo: new RegExp(`^${desMatch[1]}$`, 'i') });
    if (t) return t;
  }
  const smMatch = searchPool.match(/\b((?:SM|ED|EW|EF|YJ|PKD)-?\d{1,5})\b/i);
  if (smMatch) {
    const esc = smMatch[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const t = await DesignerTask.findOne({ designName: new RegExp(`^${esc}$`, 'i') }).sort({ createdAt: -1 });
    if (t) return t;
  }

  return null;
}

/**
 * Apply stage update + attachments + automatic Design Catalogue sync on Approval.
 */
async function applyBotStageUpdate({ task, intent, incomingImages, actorUser, replyToMessageId, refData, io }) {
  const actorName = actorUser?.name || actorUser?.username || 'Team Member';
  const actorId = String(actorUser?._id || actorUser?.id || '');
  const imgs = (incomingImages || []).filter(Boolean);

  if (intent.category === 'drow_design') {
    task.drowDesignStatus = intent.targetStage;
    if (imgs.length > 0) task.drowDesignImages = Array.from(new Set([...(task.drowDesignImages || []), ...imgs]));
    if (task.status === 'New' || task.status === 'Assigned') task.status = 'In Progress';
  } else if (intent.category === 'colour_matching') {
    task.colourMatchingStatus = intent.targetStage;
    if (imgs.length > 0) task.colourMatchingImages = Array.from(new Set([...(task.colourMatchingImages || []), ...imgs]));
    if (task.status !== 'Approved') task.status = 'Colour Matching';
  } else if (intent.category === 'stage_3') {
    task.stage3Status = intent.targetStage;
    if (imgs.length > 0) task.stage3Images = Array.from(new Set([...(task.stage3Images || []), ...imgs]));
  } else if (intent.category === 'final_design') {
    task.finalDesignStatus = intent.targetStage;
    if (imgs.length > 0) task.finalDesignImages = Array.from(new Set([...(task.finalDesignImages || []), ...imgs]));
    if (intent.targetStage === 'Approved') task.status = 'Approved';
    else if (intent.targetStage === 'Reject') task.status = 'Revision Requested';
  }

  if (imgs.length > 0) {
    task.outputImage = imgs[0];
    task.outputImages = Array.from(new Set([...(task.outputImages || []), ...imgs]));
  }

  task.stageHistory.push({
    category: intent.category,
    statusType: intent.statusType,
    stage: intent.targetStage,
    images: imgs,
    outputImage: imgs[0] || task.outputImage || '',
    note: intent.note || `Updated to ${intent.targetStage} via Sample Tracking Bot`,
    updatedBy: actorId,
    updatedByName: actorName,
    updatedAt: new Date(),
  });

  await task.save();

  let catalogSync = { synced: false };
  if (isTaskApproved(task)) {
    catalogSync = await syncApprovedTaskToCatalog({ req: null, task, source: 'sample_tracking_bot' });
  }

  const activeIo = io || global.io;
  if (activeIo) {
    activeIo.emit('designer-task-updated', task);
    if (catalogSync?.synced && catalogSync?.design) {
      const plainDesign = catalogSync.design.toObject ? catalogSync.design.toObject() : catalogSync.design;
      activeIo.emit('design-updated', { ...plainDesign, source: 'sample_tracking_bot', created: catalogSync.created });
    }
  }

  const mentionIds = resolveMentionUserIds(
    [...(task.designers || []), ...(task.colourMatches || []), task.designerName, task.colourMatching],
    refData
  );

  let replyText = `🔄 **Updated ${task.designName}** (\`${task.taskNo}\`) → **${intent.statusType}: ${intent.targetStage}** (by ${actorName})`;
  if (isTaskApproved(task)) {
    replyText = catalogSync?.synced
      ? `✅ **Approved & Added to Design Catalogue!**\n**${task.designName}** (\`${task.taskNo}\`) is now **Active** in Design Catalogue (by ${actorName}).`
      : `✅ **Approved:** **${task.designName}** (\`${task.taskNo}\`) marked Approved (by ${actorName}).`;
  }

  await postToSampleTrackingGroup({
    content: replyText,
    replyTo: replyToMessageId,
    mentions: mentionIds,
    activityMeta: {
      action: 'SAMPLE_STAGE_UPDATED',
      module: 'DesignerScreen',
      recordRef: task.taskNo,
      recordId: String(task._id),
      recordData: { designName: task.designName, taskNo: task.taskNo, catalogSynced: Boolean(catalogSync?.synced) },
    },
    io: activeIo,
  });

  return task;
}

function formatAgeText(fromDate) {
  if (!fromDate) return '';
  const diffMs = Math.max(0, Date.now() - new Date(fromDate).getTime());
  const mins = Math.floor(diffMs / 60000);
  const hrs = Math.floor(mins / 60);
  const days = Math.floor(hrs / 24);
  if (days > 0) return `${days}d ${hrs % 24}h`;
  if (hrs > 0) return `${hrs}h`;
  return `${Math.max(1, mins)}m`;
}

/**
 * Post consolidated per-user follow-up summary in "Sample Tracking" group.
 * Called every 3h Mon-Sat 9:00-21:00 IST, or on-demand when someone asks "pending" / "followup".
 */
async function postSampleTrackingFollowups({ io = null, triggeredBy = 'scheduler' } = {}) {
  try {
    if (triggeredBy === 'scheduler') {
      const redis = typeof getRedisClient === 'function' ? getRedisClient() : null;
      if (redis && (redis.status === 'ready' || typeof redis.set === 'function')) {
        const slotKey = `samplebot:followup:${new Date().toISOString().slice(0, 13)}`;
        const got = await redis.set(slotKey, String(process.pid), 'EX', 120, 'NX').catch(() => 'OK');
        if (got !== 'OK') return { skipped: true, reason: 'duplicate_slot' };
      }
    }

    const [openTasks, refData] = await Promise.all([
      DesignerTask.find({
        status: { $nin: ['Approved', 'Cancelled'] },
        finalDesignStatus: { $nin: ['Approved', 'APPROVED SAMPLE', 'Reject', 'REJECT SAMPLE DROWNING', 'REJECT SAMPLE FOR C.M.'] },
      })
        .sort({ createdAt: 1 })
        .limit(150)
        .lean(),
      getReferenceMetadata(),
    ]);

    const filteredOpen = openTasks.filter((t) => {
      const fn = String(t.finalDesignStatus || '').toLowerCase();
      return !fn.startsWith('reject') && fn !== 'approved' && fn !== 'approved sample';
    });

    if (filteredOpen.length === 0) {
      if (triggeredBy !== 'scheduler') {
        await postToSampleTrackingGroup({
          content: `📋 **Sample Tracking Follow-Up**\n✅ All allocated sample designs are completed! Zero pending tasks right now.`,
          io,
        });
      }
      return { sent: triggeredBy !== 'scheduler', pendingCount: 0 };
    }

    const byUser = new Map();
    const allMentionIds = [];

    for (const t of filteredOpen) {
      const stageLabel = t.stage3Status
        ? `Hold/Stage 3 (${t.stage3Status})`
        : t.colourMatchingStatus
          ? `Colour Match (${t.colourMatchingStatus})`
          : t.drowDesignStatus
            ? `Drawing (${t.drowDesignStatus})`
            : 'New (Not Started)';

      // Route follow-up accountability to the person owning the current active stage
      const rawOwners = t.colourMatchingStatus
        ? [...(Array.isArray(t.colourMatches) ? t.colourMatches : []), ...(t.colourMatching ? t.colourMatching.split(',') : [])]
        : [...(Array.isArray(t.designers) ? t.designers : []), ...(t.designerName ? t.designerName.split(',') : [])];

      const cleanOwners = Array.from(new Set(rawOwners.map((s) => String(s || '').trim()).filter(Boolean)));
      if (cleanOwners.length === 0) cleanOwners.push('Unassigned');

      const ageMs = Date.now() - new Date(t.updatedAt || t.createdAt || Date.now()).getTime();
      const ageStr = formatAgeText(t.updatedAt || t.createdAt);
      const isOverdue = ageMs > 24 * 60 * 60 * 1000;

      for (const ownerName of cleanOwners) {
        const key = ownerName.toUpperCase();
        if (!byUser.has(key)) {
          const { canonicalName, userDoc } = resolveDesignerAndUsers(ownerName, refData);
          if (userDoc?._id && !allMentionIds.includes(String(userDoc._id))) {
            allMentionIds.push(String(userDoc._id));
          }
          byUser.set(key, {
            label: userDoc?.name || canonicalName || ownerName,
            code: ownerName,
            items: [],
          });
        }
        byUser.get(key).items.push({
          taskNo: t.taskNo,
          designName: t.designName,
          fabricName: t.fabricName || '—',
          stageLabel,
          ageStr,
          isOverdue,
        });
      }
    }

    const istTime = new Date().toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    const lines = [
      `⏰ **Sample Tracking Follow-Up (${istTime} IST) — ${filteredOpen.length} Open Design(s)**`,
      `Reply to any task (or mention \`SM-XX approved\` / \`draw done\` / \`cm done\` / \`hold\`) to update live:`,
    ];

    const sortedUsers = Array.from(byUser.values()).sort((a, b) => b.items.length - a.items.length);
    for (const grp of sortedUsers) {
      lines.push(`\n👤 **${grp.label}** (${grp.items.length} pending):`);
      grp.items.slice(0, 8).forEach((item) => {
        const overdueTag = item.isOverdue ? ' ⚠️ Overdue' : '';
        lines.push(`• **${item.designName}** (\`${item.taskNo}\`) · ${item.fabricName} · *${item.stageLabel}* · ${item.ageStr}${overdueTag}`);
      });
      if (grp.items.length > 8) {
        lines.push(`  _...and ${grp.items.length - 8} more allocated designs_`);
      }
    }

    await postToSampleTrackingGroup({
      content: lines.join('\n'),
      mentions: allMentionIds,
      activityMeta: {
        action: 'SAMPLE_FOLLOWUP',
        module: 'DesignerScreen',
        recordRef: `${filteredOpen.length} Open Design(s)`,
        recordData: { pendingCount: filteredOpen.length, userCount: sortedUsers.length },
      },
      io,
    });

    return { sent: true, pendingCount: filteredOpen.length, userCount: sortedUsers.length };
  } catch (err) {
    logger.error('[SampleTrackingBot] postSampleTrackingFollowups error:', err);
    return { sent: false, error: err.message };
  }
}

/**
 * Core message handler executed sequentially inside the worker FIFO queue.
 */
async function handleQueuedSampleTrackingMessage({ room, message, user, io }) {
  const msgIdStr = message._id ? String(message._id) : '';
  if (msgIdStr && (await hasExistingSampleBotReply(room._id, message._id))) {
    return;
  }

  const attachment = message.attachment;
  const attachmentUrl = attachment?.fileUrl || attachment?.url || '';
  const rawText = String(message.content || '').trim();
  const captionIsFilename = isFilenameOnlyCaption(rawText, attachment?.fileName || '');
  const usableText = captionIsFilename ? '' : rawText;

  // 1. Help command
  if (/^(?:\/?help|\?)$/i.test(usableText)) {
    await postToSampleTrackingGroup({
      content: [
        `📘 **Sample Tracking Bot — Quick Commands**`,
        `1️⃣ **Upload New Sample:** Drop photo with caption like \`DEV JAY French Crepe Yamunaji\` or \`SM-51 | Des: DEV | CM: JAY | Fabric: Armani | Party: Elite\` (Party & SM# optional). Or drop photo alone & reply with details.`,
        `2️⃣ **Update Status:** Reply to any task card with photo or type \`drow done\`, \`cm\`, \`hold <reason>\`, \`continue\`, \`reject\`, or \`approved\` (auto-pushes directly to **Design Catalogue**).`,
        `3️⃣ **Follow-Up Check:** Type \`pending\` or \`followup\` anytime (automatic follow-ups run Mon–Sat every 3 hours from 9 AM to 9 PM IST).`,
      ].join('\n'),
      replyTo: message._id,
      io,
    });
    return;
  }

  // 2. Manual follow-up trigger command
  if (!attachmentUrl && !message.replyTo && /^(?:follow\s*-?\s*up|pending|status|summary|digest)$/i.test(usableText)) {
    await postSampleTrackingFollowups({ io, triggeredBy: 'manual_command' });
    return;
  }

  const refData = await getReferenceMetadata();

  // 3. Check if this message is a reply to a prior message
  let repliedMsg = null;
  if (message.replyTo && mongoose.Types.ObjectId.isValid(String(message.replyTo))) {
    repliedMsg = await ChatMessage.findById(message.replyTo).lean();
  }

  // 3A. Answering an "AWAITING_SAMPLE_DETAILS" photo prompt
  if (
    repliedMsg &&
    repliedMsg.activityMeta?.action === 'AWAITING_SAMPLE_DETAILS' &&
    usableText
  ) {
    const pendingUrl = repliedMsg.activityMeta?.recordData?.attachmentUrl || '';
    const details = parseSampleDesignDetails(usableText, refData);
    if (!details.designerName && !details.fabricName) {
      await postToSampleTrackingGroup({
        content: `⚠️ Could not detect Designer or Fabric from "${usableText}". Example: \`DEV, JAY, French Crepe\``,
        replyTo: message._id,
        io,
      });
      return;
    }
    await createSampleTaskFromMessage({
      details,
      attachmentUrl: pendingUrl || attachmentUrl,
      senderUser: user,
      replyToMessageId: message._id,
      refData,
      io,
    });
    return;
  }

  // 3B. Replying directly to a user's bare photo with details (user forgot to wait for bot or replied to original photo)
  if (repliedMsg && (repliedMsg.attachment?.fileUrl || repliedMsg.attachment?.url) && usableText) {
    const existingLinked = await resolveLinkedTaskFromMessage({ messageText: usableText, repliedMsg });
    if (!existingLinked) {
      const details = parseSampleDesignDetails(usableText, refData);
      if (details.designerName || details.fabricName) {
        await createSampleTaskFromMessage({
          details,
          attachmentUrl: repliedMsg.attachment.fileUrl || repliedMsg.attachment.url,
          senderUser: user,
          replyToMessageId: message._id,
          refData,
          io,
        });
        return;
      }
    }
  }

  // 4. Updating an existing task (either via replyTo task card OR explicit DES-XXXX / SM-XX command)
  const linkedTask = await resolveLinkedTaskFromMessage({ messageText: usableText, repliedMsg });
  if (linkedTask) {
    const intent = parseStageIntent(usableText, Boolean(attachmentUrl), linkedTask);
    if (intent) {
      await applyBotStageUpdate({
        task: linkedTask,
        intent,
        incomingImages: attachmentUrl ? [attachmentUrl] : [],
        actorUser: user,
        replyToMessageId: message._id,
        refData,
        io,
      });
      return;
    }

    // Allow updating party/fabric/designer attributes cleanly if replied with metadata
    const patch = parseSampleDesignDetails(usableText, refData);
    const updates = [];
    if (patch.designerName) {
      linkedTask.designerName = patch.designerName;
      linkedTask.designers = [patch.designerName];
      updates.push(`Designer=${patch.designerName}`);
    }
    if (patch.colourMatching) {
      linkedTask.colourMatching = patch.colourMatching;
      linkedTask.colourMatches = [patch.colourMatching];
      updates.push(`CM=${patch.colourMatching}`);
    }
    if (patch.fabricName) {
      linkedTask.fabricName = patch.fabricName;
      linkedTask.fabrics = [patch.fabricName];
      updates.push(`Fabric=${patch.fabricName}`);
    }
    if (patch.party) {
      linkedTask.party = patch.party;
      linkedTask.parties = [patch.party];
      updates.push(`Party=${patch.party}`);
    }
    if (updates.length > 0) {
      await linkedTask.save();
      const activeIo = io || global.io;
      if (activeIo) activeIo.emit('designer-task-updated', linkedTask);
      await postToSampleTrackingGroup({
        content: `✏️ Updated **${linkedTask.designName}** (\`${linkedTask.taskNo}\`): ${updates.join(', ')}`,
        replyTo: message._id,
        activityMeta: {
          action: 'SAMPLE_STAGE_UPDATED',
          module: 'DesignerScreen',
          recordRef: linkedTask.taskNo,
          recordId: String(linkedTask._id),
        },
        io: activeIo,
      });
      return;
    }
  }

  // 5. New Sample Upload (with Image/PDF or explicit upload text containing Designer + Fabric)
  if (attachmentUrl) {
    const details = parseSampleDesignDetails(usableText, refData);
    if (!details.designerName && !details.fabricName && !details.colourMatching) {
      await postToSampleTrackingGroup({
        content: `📸 **Sample photo received!** Reply to this message with **Designer, Colour Match, Fabric** *(Party optional)*.\nExample: \`DEV, JAY, French Crepe, Yamunaji\``,
        replyTo: message._id,
        activityMeta: {
          action: 'AWAITING_SAMPLE_DETAILS',
          module: 'DesignerScreen',
          recordData: { awaitingSampleUpload: true, attachmentUrl },
        },
        io,
      });
      return;
    }

    await createSampleTaskFromMessage({
      details,
      attachmentUrl,
      senderUser: user,
      replyToMessageId: message._id,
      refData,
      io,
    });
    return;
  }

  // 6. Text-only upload (when user types full details like "Des: DEV | CM: JAY | Fabric: French Crepe" without attaching image yet)
  if (usableText && (/\b(?:designer|des|fabric|fab)\s*[:=-]/i.test(usableText) || /^upload\b/i.test(usableText))) {
    const details = parseSampleDesignDetails(usableText, refData);
    if (details.designerName || details.fabricName) {
      await createSampleTaskFromMessage({
        details,
        attachmentUrl: '',
        senderUser: user,
        replyToMessageId: message._id,
        refData,
        io,
      });
    }
  }
}

/**
 * Dispatcher called asynchronously for every incoming chat message inside "Sample Tracking".
 * Uses Redis deduplication + bounded serialized FIFO queue (concurrency = 1) so batch multi-photo uploads
 * never collide on sequential taskNo / SM-XX generation or drop designs.
 */
async function processSampleTrackingMessage({ room, message, user, io }) {
  try {
    if (!room || !message || room.type !== 'group') return;
    if (room.name !== SAMPLE_TRACKING_GROUP_NAME) return;
    if (message.senderName === SAMPLE_TRACKING_BOT_NAME) return;

    const msgIdStr = message._id ? String(message._id) : '';
    if (msgIdStr) {
      if (_inFlightMessageIds.has(msgIdStr)) return;
      if (await hasExistingSampleBotReply(room._id, message._id)) return;
      const gotLock = await acquireMessageLock(msgIdStr);
      if (!gotLock) return;
      _inFlightMessageIds.add(msgIdStr);
    }

    return await new Promise((resolve) => {
      _sampleTaskQueue.push(async () => {
        try {
          await handleQueuedSampleTrackingMessage({ room, message, user, io });
        } catch (err) {
          logger.error('[SampleTrackingBot] Queued task failed:', err);
          if (msgIdStr && !(await hasExistingSampleBotReply(room._id, message._id))) {
            await postToSampleTrackingGroup({
              content: `⚠️ Could not process your sample message (${err.message || 'error'}). Please retry.`,
              replyTo: message._id,
              io,
            }).catch(() => {});
          }
        } finally {
          if (msgIdStr) _inFlightMessageIds.delete(msgIdStr);
          resolve();
        }
      });
      drainSampleQueue();
    });
  } catch (err) {
    logger.error('[SampleTrackingBot] processSampleTrackingMessage error:', err);
  }
}

/**
 * Recover recent image/PDF messages in "Sample Tracking" that received no bot reply
 * (e.g., if a worker restarted mid-batch). Idempotent across workers via Redis lock + DB replyTo check.
 */
async function recoverMissedSampleMessages({ lookbackHours = 24, minAgeMs = 90000, maxPerRun = 30, io = null } = {}) {
  try {
    const room = await ChatRoom.findOne({
      name: SAMPLE_TRACKING_GROUP_NAME,
      type: 'group',
      isArchived: { $ne: true },
    }).lean();
    if (!room) return { scanned: 0, queued: 0 };

    const since = new Date(Date.now() - lookbackHours * 60 * 60 * 1000);
    const before = new Date(Date.now() - minAgeMs);

    const candidates = await ChatMessage.find({
      roomId: room._id,
      createdAt: { $gte: since, $lte: before },
      senderName: { $ne: SAMPLE_TRACKING_BOT_NAME },
      $or: [
        { 'attachment.fileUrl': { $exists: true, $ne: '' } },
        { 'attachment.url': { $exists: true, $ne: '' } },
      ],
    })
      .sort({ createdAt: 1 })
      .limit(maxPerRun * 2)
      .lean();

    if (!candidates.length) return { scanned: 0, queued: 0 };

    const candidateIds = candidates.map((m) => m._id);
    const replies = await ChatMessage.find({
      roomId: room._id,
      replyTo: { $in: candidateIds },
      senderName: SAMPLE_TRACKING_BOT_NAME,
    })
      .select('replyTo')
      .lean();

    const repliedSet = new Set(replies.map((r) => String(r.replyTo)));
    const missed = candidates.filter((m) => !repliedSet.has(String(m._id))).slice(0, maxPerRun);

    for (const msg of missed) {
      logger.info(`[SampleTrackingBot] Recovering missed sample message msg=${msg._id} (seq=${msg.roomSeq})`);
      processSampleTrackingMessage({
        room,
        message: msg,
        user: { _id: msg.senderId, id: msg.senderId, name: msg.senderName },
        io: io || global.io,
      }).catch(() => {});
    }

    return { scanned: candidates.length, queued: missed.length };
  } catch (err) {
    logger.warn('[SampleTrackingBot] recoverMissedSampleMessages warning:', err.message);
    return { scanned: 0, queued: 0, error: err.message };
  }
}

module.exports = {
  SAMPLE_TRACKING_GROUP_NAME,
  SAMPLE_TRACKING_BOT_NAME,
  ensureSampleTrackingGroup,
  parseSampleDesignDetails,
  parseStageIntent,
  processSampleTrackingMessage,
  recoverMissedSampleMessages,
  postSampleTrackingFollowups,
};
