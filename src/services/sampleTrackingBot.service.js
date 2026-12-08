const mongoose = require('mongoose');
const db = require('../db/models');
const { ChatRoom, ChatMessage, PrintConfig, DesignerTask, user: User } = db;
const Design = require('../db/models/design.model');
const { dispatchChatMessage } = require('../controllers/chatController');
const { getRedisClient } = require('../db/redisClient');
const { isTaskApproved, syncApprovedTaskToCatalog } = require('./designerCatalogSync.service');
const designerSequence = require('./designerSequence.service');
const { isManualOrHelpDocument, isHelpOrManualCommand, handleManualOrHelpCommand } = require('./botGroupManuals.service');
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
 * Ensure the "Sample Tracking" group exists.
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
      description: '📌 Sample Tracking Bot: Drop sample photo(s) with Designer, CM & Fabric. Commands: my, pending, info SM-XX, scorecard, urgent, due: friday.',
      lastSeq: 0,
      unreadBy: [],
    });
    logger.info(`[SampleTrackingBot] Created group "${SAMPLE_TRACKING_GROUP_NAME}" (${room._id})`);
  }
  return room;
}

/**
 * Load PrintConfig master lists, users, and customers (30s short memory cache).
 */
async function getReferenceMetadata() {
  if (_cachedConfigUsers && Date.now() - _cachedConfigUsersAt < 30000) {
    return _cachedConfigUsers;
  }
  const [cfg, users, customers] = await Promise.all([
    PrintConfig.findOne().lean().catch(() => null),
    User.find({ status: { $ne: 'Inactive' } }).select('_id name username designerName role department email').lean().catch(() => []),
    db.BillingCustomer ? db.BillingCustomer.find().select('businessName name phone email companyEntity').limit(250).lean().catch(() => []) : [],
  ]);

  const designers = Array.isArray(cfg?.designers) && cfg.designers.length > 0
    ? cfg.designers
    : ['RUSHABH', 'DEV', 'MONALI', 'RAJ', 'AKHIL', 'RAM', 'READY', 'OFAB', 'JAY', 'DHRUV'];
  const fabrics = Array.isArray(cfg?.fabrics) ? cfg.fabrics : [];
  const categories = Array.isArray(cfg?.categories) ? cfg.categories : ['ALLOWER', 'SUIT', 'KURTI', 'KURTI-SET', 'CO-ORD-SET', 'DUPATTA'];
  const cfgParties = Array.isArray(cfg?.parties) ? cfg.parties : [];
  const customerParties = (customers || []).map((c) => c.businessName || c.name).filter(Boolean);
  const parties = Array.from(new Set([...cfgParties, ...customerParties].map((p) => String(p).trim()).filter(Boolean)));

  _cachedConfigUsers = { designers, fabrics, categories, parties, users, customers };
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
 * Damerau-Levenshtein edit distance (adjacent character swaps count as 1 edit) for spelling tolerance.
 */
function damerauDistance(a, b) {
  const s = String(a || '').toLowerCase();
  const t = String(b || '').toLowerCase();
  if (s === t) return 0;
  const m = s.length;
  const n = t.length;
  if (!m) return n;
  if (!n) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[m][n];
}

/**
 * Fuzzy-match a phrase/token against a master vocabulary to tolerate spelling mistakes.
 * Guards against short 3-letter names colliding (e.g. RAJ vs RAM).
 */
function findFuzzyCandidate(rawQuery, candidates = [], minScore = 0.72) {
  const clean = String(rawQuery || '').replace(/^@/, '').replace(/[^a-z0-9\s]/gi, ' ').replace(/\s+/g, ' ').trim();
  if (!clean || !Array.isArray(candidates) || candidates.length === 0) return '';
  const low = clean.toLowerCase();

  const normalizedList = candidates
    .map((c) => String(c || '').trim())
    .filter((c) => c.length >= 2);

  for (const item of normalizedList) {
    if (item.toLowerCase() === low) return item;
  }

  let best = '';
  let bestScore = 0;
  for (const item of normalizedList) {
    const cLow = item.toLowerCase().replace(/[^a-z0-9\s]/gi, ' ').replace(/\s+/g, ' ').trim();
    if (!cLow) continue;
    const minLen = Math.min(low.length, cLow.length);
    const maxLen = Math.max(low.length, cLow.length);
    if (minLen <= 3 && maxLen <= 3) continue; // Exact-only for <=3-char tokens (e.g. RAJ vs RAM)
    if (minLen <= 3 && !low.includes(cLow) && !cLow.includes(low)) continue;

    const dist = damerauDistance(low, cLow);
    const maxAllowedDist = maxLen >= 10 ? 3 : maxLen >= 5 ? 2 : 1;
    if (dist > maxAllowedDist) continue;

    const score = 1 - dist / maxLen;
    if (score >= minScore && score > bestScore) {
      bestScore = score;
      best = item;
    }
  }
  return best;
}

/**
 * Resolve a free-text designer token (e.g. "DEV", "@Dev Patel", "Jay", or typos like "RUSHAB", "DHURV", "MONLI")
 * to canonical designer label & User object.
 */
function resolveDesignerAndUsers(rawToken, refData) {
  const clean = String(rawToken || '').replace(/^@/, '').trim();
  if (!clean) return { canonicalName: '', userDoc: null, matchedKnown: false };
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

  // Fuzzy fallback on designer names & active user first names/usernames when exact match fails
  if (!canonicalName) {
    const fuzzyDes = findFuzzyCandidate(clean, refData.designers || [], 0.72);
    if (fuzzyDes) {
      canonicalName = fuzzyDes;
    }
  }

  if (!matchedUser && clean.length >= 4) {
    const targetLow = (canonicalName || clean).toLowerCase();
    for (const u of refData.users || []) {
      const uTokens = [u.designerName, u.name, u.username, String(u.name || '').split(/\s+/)[0]]
        .map((v) => String(v || '').trim())
        .filter(Boolean);
      const fuzzyUserTok = findFuzzyCandidate(targetLow, uTokens, 0.75);
      if (fuzzyUserTok) {
        matchedUser = u;
        break;
      }
    }
  }

  if (!canonicalName && matchedUser) {
    canonicalName = matchedUser.designerName || matchedUser.name;
  }

  const matchedKnown = Boolean(canonicalName || matchedUser);
  if (!canonicalName) {
    canonicalName = clean;
  }
  return { canonicalName, userDoc: matchedUser, matchedKnown };
}

/**
 * Match a list of candidate strings against a master vocabulary (exact phrase first, then fuzzy spelling match).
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

  // Segment/n-gram fuzzy fallback for typos in multi-word fabric/party names
  const rawSegments = String(haystack)
    .split(/[,|\n;/]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4);
  for (const seg of rawSegments) {
    const fuzzy = findFuzzyCandidate(seg, sorted, 0.76);
    if (fuzzy) return fuzzy;
  }

  return '';
}

/**
 * Parse natural due dates such as "due: friday", "due: 2 days", "due: tomorrow", "due: today", "due: 15-12-2026".
 */
function parseTargetDueDate(text) {
  const raw = String(text || '');
  const dueMatch = raw.match(/(?:due(?:\s*(?:date|on|by))?|deadline)\s*[:=-]?\s*([A-Za-z0-9\-\/\s]{2,25}?)(?=[,\n|;/]|$|\s+(?:urgent|priority|fabric|party|designer|cm)\b)/i)
    || raw.match(/\bby\s+(today|tomorrow|tmrw|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i);
  if (!dueMatch) return null;

  const token = dueMatch[1].trim().toLowerCase();
  const now = new Date();
  const makeEod = (d) => {
    const res = new Date(d);
    res.setHours(20, 0, 0, 0);
    return res;
  };

  if (token === 'today') return makeEod(now);
  if (token === 'tomorrow' || token === 'tmrw') {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    return makeEod(d);
  }

  const daysMatch = token.match(/^(?:in\s+)?(\d+)\s*(?:d|day|days)$/i);
  if (daysMatch) {
    const n = parseInt(daysMatch[1], 10);
    if (!isNaN(n) && n >= 0 && n <= 90) {
      const d = new Date(now);
      d.setDate(d.getDate() + n);
      return makeEod(d);
    }
  }

  const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const wdIdx = weekdays.findIndex((w) => token === w || token.slice(0, 3) === w.slice(0, 3));
  if (wdIdx !== -1 && token.length >= 3) {
    const d = new Date(now);
    let offset = (wdIdx - d.getDay() + 7) % 7;
    if (offset === 0) offset = 7;
    d.setDate(d.getDate() + offset);
    return makeEod(d);
  }

  const dmyMatch = token.match(/^(\d{1,2})[-\/](\d{1,2})(?:[-\/](\d{2,4}))?$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    let year = dmyMatch[3] ? Number(dmyMatch[3]) : now.getFullYear();
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return makeEod(new Date(year, month - 1, day));
    }
  }

  return null;
}

function formatDueTag(dueDate) {
  if (!dueDate) return '';
  const dt = new Date(dueDate);
  if (isNaN(dt.getTime())) return '';
  const label = dt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', weekday: 'short' });
  const diffMs = dt.getTime() - Date.now();
  if (diffMs < 0) return `🔴 Overdue (Due ${label})`;
  if (diffMs <= 24 * 60 * 60 * 1000) return `🟠 Due Soon (${label})`;
  return `📅 Due ${label}`;
}

/**
 * Parse Design Name, Designer, Colour Matching, Fabric, Party, Category, Priority, Due Date & Notes from chat text.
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
    targetDueDate: null,
    forceCreate: false,
    notes: '',
  };
  if (!text) return res;

  if (/\b(?:force|reupload|duplicate\s*ok|overwrite)\b/i.test(text)) {
    res.forceCreate = true;
  }

  const explicitDesign = text.match(/(?:design(?:\s*(?:no|name))?|d\.?\s*no\.?)\s*[:=-]\s*([A-Za-z0-9_-]{2,30})/i);
  const codeDesign = text.match(/\b((?:SM|ED|EW|EF|YJ|PKD)-?\d{1,5})\b/i);
  if (explicitDesign) res.designName = explicitDesign[1].trim().toUpperCase();
  else if (codeDesign) res.designName = codeDesign[1].trim().toUpperCase();

  const NEXT_KEY_STOP = '(?=\\s+(?:design(?:\\s*(?:no|name))?|d\\.?\\s*no\\.?|designer|drow(?:ing)?|des|colour\\s*match(?:ing)?|color\\s*match(?:ing)?|cm|fabric|fab|cloth|party|client|customer|category|cat|due(?:\\s*(?:date|on|by))?|deadline|note|notes|remark|remarks)\\s*[:=-]|[\n|,;/]|$)';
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

  if (/\b(?:urgent|priority\s*high|emergency|asap)\b/i.test(text)) res.priority = 'Urgent';
  else if (/\bhigh\b/i.test(text)) res.priority = 'High';

  res.targetDueDate = parseTargetDueDate(text);

  const modifierRe = /^(?:urgent|priority\s*high|emergency|asap|high|force|reupload|duplicate\s*ok|overwrite|today|tomorrow|tmrw|monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/i;
  const duePhraseRe = /(?:due(?:\s*(?:date|on|by))?|deadline)\s*[:=-]?\s*[A-Za-z0-9\-\/\s]{2,25}|\bby\s+(?:today|tomorrow|tmrw|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi;
  const keyValPhraseRe = /(?:design(?:\s*(?:no|name))?|d\.?\s*no\.?|designer|drow(?:ing)?|des|colour\s*match(?:ing)?|color\s*match(?:ing)?|cm|fabric|fab|cloth|party|client|customer|category|cat|due(?:\s*(?:date|on|by))?|deadline|note|notes|remark|remarks)\s*[:=-]\s*[^\n|,;/]+/gi;

  let slotBase = text.replace(keyValPhraseRe, ' ').replace(duePhraseRe, ' ');
  if (res.designName) {
    slotBase = slotBase.replace(new RegExp(res.designName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');
  }

  const rawSlots = slotBase
    .split(/[,|\n;/]+/)
    .map((s) => s.trim())
    .filter((s) => s && !modifierRe.test(s));

  if (rawSlots.length >= 2) {
    const consumed = new Set();

    // 1. Slot 0 / Slot 1: Positional Designer & Colour Match (allows same person in both slots!)
    const s0 = resolveDesignerAndUsers(rawSlots[0], refData);
    if (!res.designerName && s0.matchedKnown) {
      res.designerName = s0.canonicalName;
      consumed.add(0);
    }

    if (rawSlots.length >= 2) {
      const s1 = resolveDesignerAndUsers(rawSlots[1], refData);
      if (!res.colourMatching && s1.matchedKnown) {
        res.colourMatching = s1.canonicalName;
        consumed.add(1);
      }
    }

    // 2. Match remaining slots against master lists (Category, Fabric, Party — exact + fuzzy spelling)
    for (let i = 0; i < rawSlots.length; i++) {
      if (consumed.has(i)) continue;
      const seg = rawSlots[i];
      if (!res.category) {
        const matchedCat = findLongestMatch(seg, refData.categories) || findFuzzyCandidate(seg, refData.categories, 0.74);
        if (matchedCat) {
          res.category = matchedCat;
          consumed.add(i);
          continue;
        }
      }
      if (!res.fabricName) {
        const matchedFab = findLongestMatch(seg, refData.fabrics) || findFuzzyCandidate(seg, refData.fabrics, 0.74);
        if (matchedFab) {
          res.fabricName = matchedFab;
          consumed.add(i);
          continue;
        }
      }
      if (!res.party) {
        const matchedParty = findLongestMatch(seg, refData.parties) || findFuzzyCandidate(seg, refData.parties, 0.74);
        if (matchedParty) {
          res.party = matchedParty;
          consumed.add(i);
          continue;
        }
      }
    }

    // 3. Fallback for unconfigured/misspelled Fabric & Party in positional comma order
    // (Designer, CM, Fabric, Party) when at least Designer or Party matched so free sentences don't leak in.
    const unconsumed = rawSlots
      .map((seg, idx) => ({ seg, idx }))
      .filter(({ idx }) => !consumed.has(idx));

    if ((res.designerName || res.party) && unconsumed.length > 0) {
      if (!res.fabricName && unconsumed.length > 0) {
        const firstUnconsumed = unconsumed.shift();
        res.fabricName = firstUnconsumed.seg;
      }
      if (!res.party && unconsumed.length > 0) {
        const nextUnconsumed = unconsumed.shift();
        res.party = nextUnconsumed.seg;
      }
    }
  }

  if (!res.fabricName) {
    res.fabricName = findLongestMatch(text, refData.fabrics);
  }
  if (!res.category) {
    res.category = findLongestMatch(text, refData.categories);
  }
  if (!res.party && !partyMatch) {
    res.party = findLongestMatch(text, refData.parties);
  }

  if (!res.designerName || !res.colourMatching) {
    let working = text.replace(keyValPhraseRe, ' ').replace(duePhraseRe, ' ');
    if (res.designName) working = working.replace(new RegExp(res.designName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');
    if (res.fabricName) working = working.replace(new RegExp(res.fabricName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');
    if (res.party) working = working.replace(new RegExp(res.party.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');
    if (res.category) working = working.replace(new RegExp(res.category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');

    const candidateChunks = working.split(/[\s,|/\n]+/).map((s) => s.replace(/^@/, '').trim()).filter((s) => s.length >= 2);
    const knownPeople = [];
    let lastUserFullName = '';
    for (const tok of candidateChunks) {
      if (modifierRe.test(tok) || /^(?:due|in|by)$/i.test(tok)) continue;
      // Skip trailing surname token belonging to the immediately preceding matched user (e.g. "@Dev Patel")
      if (lastUserFullName && lastUserFullName.split(/\s+/).slice(1).some((p) => p.toLowerCase() === tok.toLowerCase())) {
        lastUserFullName = '';
        continue;
      }
      const resolved = resolveDesignerAndUsers(tok, refData);
      if (resolved.matchedKnown && knownPeople.length < 2) {
        knownPeople.push(resolved.canonicalName);
        lastUserFullName = resolved.userDoc?.name || '';
      } else {
        lastUserFullName = '';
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
  return designerSequence.allocateNextTaskAndDesignNo();
}

/**
 * Check for existing duplicate Design code OR identical image URL in DesignerTask / Design Catalogue.
 */
async function findDuplicateSampleOrCatalog({ designName, attachmentUrl }) {
  if (designName) {
    const esc = String(designName).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`^${esc}$`, 'i');
    const [existingTask, existingCatalog] = await Promise.all([
      DesignerTask.findOne({ designName: re }).sort({ createdAt: -1 }).select('taskNo designName status designerName colourMatching').lean(),
      Design.findOne({ designName: re }).select('designName status').lean().catch(() => null),
    ]);
    if (existingTask) {
      return { reason: `Design code **${existingTask.designName}** already exists as \`${existingTask.taskNo}\` (Status: **${existingTask.status}**)`, task: existingTask };
    }
    if (existingCatalog) {
      return { reason: `Design **${existingCatalog.designName}** is already active in **Design Catalogue**`, task: null };
    }
  }

  if (attachmentUrl) {
    const cleanUrl = String(attachmentUrl).trim();
    const [imgTask, imgCatalog] = await Promise.all([
      DesignerTask.findOne({
        $or: [
          { sampleImage: cleanUrl },
          { drowDesignImages: cleanUrl },
          { colourMatchingImages: cleanUrl },
          { finalDesignImages: cleanUrl },
          { outputImages: cleanUrl },
        ],
      }).sort({ createdAt: -1 }).select('taskNo designName status').lean(),
      Design.findOne({ $or: [{ imageUrl: cleanUrl }, { imageUrl2: cleanUrl }] }).select('designName status').lean().catch(() => null),
    ]);
    if (imgTask) {
      return { reason: `Identical sample image already exists on **${imgTask.designName}** (\`${imgTask.taskNo}\`, Status: **${imgTask.status}**)`, task: imgTask };
    }
    if (imgCatalog) {
      return { reason: `Identical artwork already exists in **Design Catalogue** as **${imgCatalog.designName}**`, task: null };
    }
  }

  return null;
}

/**
 * Notify assigned users' personal socket rooms.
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
 * Resolve party coordinators / salespeople to tag when a buyer sample is Approved into Design Catalogue.
 */
function resolvePartyCoordinatorMentions(task, refData) {
  const partyNames = Array.from(new Set([task.party, ...(task.parties || [])].map((s) => String(s || '').trim()).filter(Boolean)));
  if (partyNames.length === 0) return { mentionIds: [], labels: [] };

  const mentionIds = [];
  const labels = [];

  for (const u of refData.users || []) {
    const roleLow = String(u.role || '').toLowerCase();
    const deptLow = String(u.department || '').toLowerCase();
    const uNameLow = String(u.name || '').toLowerCase();
    const isSalesOrCoord = /sales|coord|crm|dispatch|account|admin/.test(roleLow) || /sales|crm|party/.test(deptLow);
    const matchesPartyName = partyNames.some((p) => {
      const pLow = p.toLowerCase();
      return pLow.length >= 3 && (uNameLow.includes(pLow) || pLow.includes(uNameLow));
    });

    if (matchesPartyName || (/sales|coord/.test(roleLow))) {
      const uid = String(u._id);
      if (!mentionIds.includes(uid)) {
        mentionIds.push(uid);
        labels.push(`@${u.name || u.username}`);
      }
    }
  }

  return { mentionIds: mentionIds.slice(0, 5), labels: labels.slice(0, 5) };
}

/**
 * Create a new DesignerTask from a Sample Tracking group message/image and post confirmation card.
 */
async function createSampleTaskFromMessage({ details, attachmentUrl, senderUser, replyToMessageId, refData, io }) {
  if (!details.forceCreate) {
    const dup = await findDuplicateSampleOrCatalog({
      designName: details.designName,
      attachmentUrl,
    });
    if (dup) {
      await postToSampleTrackingGroup({
        content: `⚠️ **Duplicate Design Detected!**\n${dup.reason}.\nReply directly to that existing card to update it, or include \`force\` in your caption to track a separate copy.`,
        replyTo: replyToMessageId || null,
        activityMeta: dup.task
          ? {
              action: 'SAMPLE_STAGE_UPDATED',
              module: 'DesignerScreen',
              recordRef: dup.task.taskNo,
              recordId: String(dup.task._id),
              recordData: { designName: dup.task.designName, taskNo: dup.task.taskNo },
            }
          : undefined,
        io,
      });
      return null;
    }
  }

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
        targetDueDate: details.targetDueDate || null,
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
  const priorityBadge = doc.priority === 'Urgent' ? ' 🔥 **URGENT**' : (doc.priority === 'High' ? ' 🟠 High' : '');
  const dueBadge = doc.targetDueDate ? ` | ${formatDueTag(doc.targetDueDate)}` : '';

  const summaryLines = [
    `✅ **Sample Added:** **${doc.designName}** (\`${doc.taskNo}\`)${priorityBadge}${dueBadge}`,
    `• **Designer:** ${doc.designerName || 'Unassigned'} | **Colour Match:** ${doc.colourMatching || 'Unassigned'}`,
    `• **Fabric:** ${doc.fabricName || 'Not specified'}${doc.party ? ` | **Party:** ${doc.party}` : ''}`,
    `• **Stage:** 1. Drawing — *Reply here with proof image, \`drawing done\`, \`cm\`, \`hold\`, \`info\`, or \`approved\`*`,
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
 */
function parseStageIntent(rawText, hasImages, currentTask) {
  const clean = String(rawText || '').trim();
  const low = clean.toLowerCase();

  if (/\b(?:approv(?:e|ed|d)?|aprove|aprved|catalog|catalogue|push\s*catalog|add\s*catalog)\b/i.test(low)) {
    return { category: 'final_design', statusType: '4. FINAL APPROVAL STATUS', targetStage: 'Approved', note: clean };
  }
  if (/\b(?:reject(?:ed)?|rejet|rejct|rework|revision)\b/i.test(low)) {
    return { category: 'final_design', statusType: '4. FINAL APPROVAL STATUS', targetStage: 'Reject', note: clean };
  }
  if (/\b(?:hold|pause|stop|wait(?:ing)?)\b/i.test(low)) {
    return { category: 'stage_3', statusType: '3. STAGE 3 STATUS', targetStage: 'Hold', note: clean };
  }
  if (/\b(?:continu(?:e)?|resum(?:e)?|unhold)\b/i.test(low)) {
    return { category: 'stage_3', statusType: '3. STAGE 3 STATUS', targetStage: 'Continue', note: clean };
  }
  if (/\b(?:cm|colou?r|pantone|match(?:ing)?|maching)\b/i.test(low)) {
    const isDone = /\b(?:don(?:e)?|final|complet(?:e)?|redy|ready|ok)\b/i.test(low);
    return {
      category: 'colour_matching',
      statusType: 'COLOUR MATCHING STATUS',
      targetStage: isDone ? 'Final Sample' : 'Start Design',
      note: clean,
    };
  }
  if (/\b(?:drow(?:ing)?|draw(?:ing)?|drowing|start)\b/i.test(low)) {
    const isDone = /\b(?:don(?:e)?|final|complet(?:e)?|redy|ready|ok)\b/i.test(low);
    return {
      category: 'drow_design',
      statusType: 'DROW DESIGN STATUS',
      targetStage: isDone ? 'Final Sample' : 'Start Design',
      note: clean,
    };
  }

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
  const metaRecordId = repliedMsg?.activityMeta?.recordId;
  if (metaRecordId && mongoose.Types.ObjectId.isValid(String(metaRecordId))) {
    const t = await DesignerTask.findById(metaRecordId);
    if (t) return t;
  }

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
 * Apply stage update + attachments + automatic Design Catalogue sync on Approval + Party/Sales notification.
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

  const baseMentions = resolveMentionUserIds(
    [...(task.designers || []), ...(task.colourMatches || []), task.designerName, task.colourMatching],
    refData
  );

  let replyText = `🔄 **Updated ${task.designName}** (\`${task.taskNo}\`) → **${intent.statusType}: ${intent.targetStage}** (by ${actorName})`;
  let finalMentions = baseMentions;

  if (isTaskApproved(task)) {
    const partyCoord = resolvePartyCoordinatorMentions(task, refData);
    finalMentions = Array.from(new Set([...baseMentions, ...partyCoord.mentionIds]));
    const partyLabel = task.party || (task.parties && task.parties[0]) || '';
    const readyLine = partyLabel
      ? `\n📢 **Ready to Quote / Share for Party: ${partyLabel}**${partyCoord.labels.length > 0 ? ` (${partyCoord.labels.join(' ')})` : ''}`
      : '';

    replyText = catalogSync?.synced
      ? `✅ **Approved & Added to Design Catalogue!**\n**${task.designName}** (\`${task.taskNo}\`) is now **Active** in Design Catalogue (by ${actorName}).${readyLine}`
      : `✅ **Approved:** **${task.designName}** (\`${task.taskNo}\`) marked Approved (by ${actorName}).${readyLine}`;
  }

  await postToSampleTrackingGroup({
    content: replyText,
    replyTo: replyToMessageId,
    mentions: finalMentions,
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

function formatIstDateTime(dt) {
  if (!dt) return '—';
  const d = new Date(dt);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Post detailed task audit card (`info SM-27` or replying `info`/`history` to any card).
 */
async function postTaskInfoCard({ task, replyToMessageId, io }) {
  const history = Array.isArray(task.stageHistory) ? task.stageHistory : [];
  const drawDone = [...history].reverse().find((h) => h.category === 'drow_design');
  const cmDone = [...history].reverse().find((h) => h.category === 'colour_matching');
  const proofSet = new Set([
    ...(task.sampleImage ? [task.sampleImage] : []),
    ...(task.drowDesignImages || []),
    ...(task.colourMatchingImages || []),
    ...(task.stage3Images || []),
    ...(task.finalDesignImages || []),
    ...(task.outputImages || []),
  ].filter(Boolean));

  const priorityStr = task.priority === 'Urgent' ? '🔥 Urgent' : (task.priority || 'Medium');
  const dueStr = task.targetDueDate ? ` | ${formatDueTag(task.targetDueDate)}` : '';

  const lines = [
    `🔎 **Sample Audit Info: ${task.designName}** (\`${task.taskNo}\`)`,
    `• **Status:** **${task.status}** | **Priority:** ${priorityStr}${dueStr}`,
    `• **Uploaded By:** ${task.createdByName || 'Staff'} on ${formatIstDateTime(task.createdAt)}`,
    `• **Designer:** ${task.designerName || 'Unassigned'} (${task.drowDesignStatus || 'Not Started'})${drawDone ? ` · Updated by ${drawDone.updatedByName || 'Designer'} @ ${formatIstDateTime(drawDone.updatedAt)}` : ''}`,
    `• **Colour Match:** ${task.colourMatching || 'Unassigned'} (${task.colourMatchingStatus || 'Not Started'})${cmDone ? ` · Updated by ${cmDone.updatedByName || 'CM'} @ ${formatIstDateTime(cmDone.updatedAt)}` : ''}`,
    `• **Fabric:** ${task.fabricName || '—'}${task.party ? ` | **Party:** ${task.party}` : ''}${task.category ? ` | **Category:** ${task.category}` : ''}`,
    `• **Total Proofs / Images:** ${proofSet.size} | **Design Catalogue:** ${task.isCatalogUploaded ? '✅ Synced' : 'Pending'}`,
  ];

  if (history.length > 0) {
    lines.push(`\n📜 **Recent History (Last ${Math.min(5, history.length)}):**`);
    history.slice(-5).forEach((h) => {
      lines.push(`  • ${h.statusType || h.category}: **${h.stage}** by ${h.updatedByName || 'Team'} (${formatIstDateTime(h.updatedAt)})`);
    });
  }

  await postToSampleTrackingGroup({
    content: lines.join('\n'),
    replyTo: replyToMessageId || null,
    activityMeta: {
      action: 'SAMPLE_STAGE_UPDATED',
      module: 'DesignerScreen',
      recordRef: task.taskNo,
      recordId: String(task._id),
      recordData: { designName: task.designName, taskNo: task.taskNo },
    },
    io,
  });
}

/**
 * Post consolidated per-user follow-up summary (or personal queue when `filterUser` is provided).
 * Urgent / overdue / due-soon buyer samples always appear at the top with 🔥 URGENT alerts.
 */
async function postSampleTrackingFollowups({ io = null, triggeredBy = 'scheduler', filterUser = null, replyTo = null } = {}) {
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
          replyTo,
          io,
        });
      }
      return { sent: triggeredBy !== 'scheduler', pendingCount: 0 };
    }

    // Resolve requester identity when personal filter ("my" / "my pending") is requested
    let filterCanonical = '';
    let filterUserIdStr = '';
    if (filterUser) {
      const token = filterUser.designerName || filterUser.name || filterUser.username || '';
      const resolved = resolveDesignerAndUsers(token, refData);
      filterCanonical = (resolved.canonicalName || token).toLowerCase();
      filterUserIdStr = String(resolved.userDoc?._id || filterUser._id || filterUser.id || '');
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

      const rawOwners = t.colourMatchingStatus
        ? [...(Array.isArray(t.colourMatches) ? t.colourMatches : []), ...(t.colourMatching ? t.colourMatching.split(',') : [])]
        : [...(Array.isArray(t.designers) ? t.designers : []), ...(t.designerName ? t.designerName.split(',') : [])];

      const cleanOwners = Array.from(new Set(rawOwners.map((s) => String(s || '').trim()).filter(Boolean)));
      if (cleanOwners.length === 0) cleanOwners.push('Unassigned');

      const ageMs = Date.now() - new Date(t.updatedAt || t.createdAt || Date.now()).getTime();
      const ageStr = formatAgeText(t.updatedAt || t.createdAt);
      const isUrgent = t.priority === 'Urgent';
      const dueMs = t.targetDueDate ? new Date(t.targetDueDate).getTime() : null;
      const isPastDue = Boolean(dueMs && dueMs < Date.now());
      const isOverdue = ageMs > 24 * 60 * 60 * 1000 || isPastDue;
      const sortScore = (isUrgent ? 1000 : 0) + (isPastDue ? 500 : 0) + (dueMs ? 100 : 0) + Math.min(99, ageMs / (60 * 60 * 1000));

      for (const ownerName of cleanOwners) {
        const resolved = resolveDesignerAndUsers(ownerName, refData);
        const ownerUserId = resolved.userDoc?._id ? String(resolved.userDoc._id) : '';
        const canonicalLow = (resolved.canonicalName || ownerName).toLowerCase();

        if (filterUser) {
          const matchesUser =
            (filterUserIdStr && ownerUserId && filterUserIdStr === ownerUserId) ||
            (filterCanonical && canonicalLow === filterCanonical) ||
            (filterCanonical && ownerName.toLowerCase() === filterCanonical);
          if (!matchesUser) continue;
        }

        const key = ownerName.toUpperCase();
        if (!byUser.has(key)) {
          if (ownerUserId && !allMentionIds.includes(ownerUserId)) {
            allMentionIds.push(ownerUserId);
          }
          byUser.set(key, {
            label: resolved.userDoc?.name || resolved.canonicalName || ownerName,
            code: ownerName,
            maxScore: 0,
            items: [],
          });
        }
        const entry = byUser.get(key);
        entry.maxScore = Math.max(entry.maxScore, sortScore);
        entry.items.push({
          taskNo: t.taskNo,
          designName: t.designName,
          fabricName: t.fabricName || '—',
          party: t.party || '',
          stageLabel,
          ageStr,
          isUrgent,
          dueTag: t.targetDueDate ? formatDueTag(t.targetDueDate) : '',
          isOverdue,
          sortScore,
        });
      }
    }

    if (byUser.size === 0) {
      await postToSampleTrackingGroup({
        content: `👤 **Personal Queue (${filterUser?.name || 'You'}):**\n✅ You have zero pending samples assigned right now!`,
        replyTo,
        io,
      });
      return { sent: true, pendingCount: 0 };
    }

    const istTime = new Date().toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    const totalMatched = Array.from(byUser.values()).reduce((sum, g) => sum + g.items.length, 0);
    const headerTitle = filterUser
      ? `👤 **Personal Sample Queue — ${filterUser.name || filterUser.username} (${totalMatched} pending)**`
      : `⏰ **Sample Tracking Follow-Up (${istTime} IST) — ${filteredOpen.length} Open Design(s)**`;

    const lines = [
      headerTitle,
      `Reply to any task (or mention \`SM-XX approved\` / \`draw done\` / \`cm done\` / \`info SM-XX\`) to update live:`,
    ];

    const sortedUsers = Array.from(byUser.values()).sort((a, b) => {
      if (Math.floor(b.maxScore / 100) !== Math.floor(a.maxScore / 100)) return b.maxScore - a.maxScore;
      return b.items.length - a.items.length;
    });

    for (const grp of sortedUsers) {
      grp.items.sort((a, b) => b.sortScore - a.sortScore);
      const urgentCount = grp.items.filter((i) => i.isUrgent).length;
      const urgentPrefix = urgentCount > 0 ? ` · 🔥 ${urgentCount} Urgent` : '';
      lines.push(`\n👤 **${grp.label}** (${grp.items.length} pending${urgentPrefix}):`);
      grp.items.slice(0, 10).forEach((item) => {
        const urgentTag = item.isUrgent ? '🔥 **URGENT** · ' : '';
        const overdueTag = item.isOverdue && !item.dueTag ? ' ⚠️ Overdue' : '';
        const duePart = item.dueTag ? ` · ${item.dueTag}` : '';
        const partyPart = item.party ? ` (${item.party})` : '';
        lines.push(`• ${urgentTag}**${item.designName}** (\`${item.taskNo}\`) · ${item.fabricName}${partyPart} · *${item.stageLabel}* · ${item.ageStr}${duePart}${overdueTag}`);
      });
      if (grp.items.length > 10) {
        lines.push(`  _...and ${grp.items.length - 10} more allocated designs_`);
      }
    }

    await postToSampleTrackingGroup({
      content: lines.join('\n'),
      replyTo,
      mentions: allMentionIds,
      activityMeta: {
        action: 'SAMPLE_FOLLOWUP',
        module: 'DesignerScreen',
        recordRef: `${totalMatched} Open Design(s)`,
        recordData: { pendingCount: totalMatched, userCount: sortedUsers.length },
      },
      io,
    });

    return { sent: true, pendingCount: totalMatched, userCount: sortedUsers.length };
  } catch (err) {
    logger.error('[SampleTrackingBot] postSampleTrackingFollowups error:', err);
    return { sent: false, error: err.message };
  }
}

/**
 * Resolve IST (+05:30) calendar window & display label for Scorecard reports.
 * Supports: 'last_week', 'last_month', 'current_week', 'current_month', 'last_7_days'.
 */
function getScorecardWindow(period = 'current_week', nowInput = new Date()) {
  const IST_OFFSET_MS = 330 * 60 * 1000;
  const now = new Date(nowInput);
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const y = istNow.getUTCFullYear();
  const m = istNow.getUTCMonth();
  const d = istNow.getUTCDate();
  const day = istNow.getUTCDay(); // 0=Sun, 1=Mon...

  const istToUtc = (yr, mo, dy, hr = 0, mn = 0, sc = 0, ms = 0) =>
    new Date(Date.UTC(yr, mo, dy, hr, mn, sc, ms) - IST_OFFSET_MS);

  const fmtDay = (dt) =>
    dt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' });
  const fmtMonthYear = (dt) =>
    dt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'short', year: 'numeric' });

  const mondayOffset = day === 0 ? -6 : 1 - day;

  if (period === 'last_week') {
    const start = istToUtc(y, m, d + mondayOffset - 7, 0, 0, 0, 0);
    const end = istToUtc(y, m, d + mondayOffset - 1, 23, 59, 59, 999);
    return {
      period,
      start,
      end,
      title: `Last Completed Week (${fmtDay(start)} – ${fmtDay(end)})`,
      emptyText: 'last completed week',
    };
  }

  if (period === 'last_month') {
    const start = istToUtc(y, m - 1, 1, 0, 0, 0, 0);
    const end = istToUtc(y, m, 0, 23, 59, 59, 999);
    return {
      period,
      start,
      end,
      title: `Last Completed Month (${fmtMonthYear(start)}: ${fmtDay(start)} – ${fmtDay(end)})`,
      emptyText: 'last completed month',
    };
  }

  if (period === 'current_month') {
    const start = istToUtc(y, m, 1, 0, 0, 0, 0);
    const end = now;
    return {
      period,
      start,
      end,
      title: `Current Month (${fmtMonthYear(start)}: ${fmtDay(start)} – ${fmtDay(end)})`,
      emptyText: 'current month',
    };
  }

  if (period === 'last_7_days') {
    const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const end = now;
    return {
      period,
      start,
      end,
      title: `Last 7 Days (${fmtDay(start)} – ${fmtDay(end)})`,
      emptyText: 'the last 7 days',
    };
  }

  // Default: current_week (Monday 00:00 IST -> now)
  const start = istToUtc(y, m, d + mondayOffset, 0, 0, 0, 0);
  const end = now;
  return {
    period: 'current_week',
    start,
    end,
    title: `Current Week (${fmtDay(start)} – ${fmtDay(end)})`,
    emptyText: 'current week',
  };
}

/**
 * Parse manual scorecard command into one of the 4 calendar periods (or null if not a scorecard command).
 */
function parseScorecardCommand(rawText) {
  const clean = String(rawText || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!clean) return null;

  if (/^(?:scorecard\s+(?:current|this)\s+week|(?:current|this)\s+week\s+scorecard)$/i.test(clean)) {
    return 'current_week';
  }
  if (/^(?:scorecard\s+(?:current|this)\s+month|(?:current|this)\s+month\s+scorecard)$/i.test(clean)) {
    return 'current_month';
  }
  if (/^(?:scorecard\s+(?:last\s+)?week|(?:last\s+)?week\s+scorecard|weekly(?:\s*report)?)$/i.test(clean)) {
    return 'last_week';
  }
  if (/^(?:scorecard\s+(?:last\s+)?month|(?:last\s+)?month(?:ly)?\s+scorecard|monthly\s+report)$/i.test(clean)) {
    return 'last_month';
  }
  if (clean === 'scorecard') {
    return 'current_week';
  }
  return null;
}

/**
 * Scorecard posted Saturday 9:00 PM IST (or via manual scorecard commands).
 */
async function postWeeklySampleScorecard({ io = null, triggeredBy = 'scheduler', replyTo = null, period = null } = {}) {
  try {
    if (triggeredBy === 'scheduler') {
      const redis = typeof getRedisClient === 'function' ? getRedisClient() : null;
      if (redis && (redis.status === 'ready' || typeof redis.set === 'function')) {
        const weekKey = `samplebot:scorecard:${new Date().toISOString().slice(0, 10)}`;
        const got = await redis.set(weekKey, String(process.pid), 'EX', 3600, 'NX').catch(() => 'OK');
        if (got !== 'OK') return { skipped: true, reason: 'duplicate_slot' };
      }
    }

    const effectivePeriod = period || (triggeredBy === 'scheduler' ? 'last_7_days' : 'current_week');
    const win = getScorecardWindow(effectivePeriod);
    const { start, end } = win;
    const inRange = (dt) => {
      if (!dt) return false;
      const ms = new Date(dt).getTime();
      return !isNaN(ms) && ms >= start.getTime() && ms <= end.getTime();
    };

    const [scopedTasks, openTasks, refData] = await Promise.all([
      DesignerTask.find({
        $or: [
          { createdAt: { $gte: start, $lte: end } },
          { updatedAt: { $gte: start, $lte: end } },
          { 'stageHistory.updatedAt': { $gte: start, $lte: end } },
        ],
      }).lean(),
      DesignerTask.find({
        createdAt: { $lte: end },
        status: { $nin: ['Approved', 'Cancelled'] },
        finalDesignStatus: { $nin: ['Approved', 'APPROVED SAMPLE', 'Reject', 'REJECT SAMPLE DROWNING', 'REJECT SAMPLE FOR C.M.'] },
      }).lean(),
      getReferenceMetadata(),
    ]);

    const statsByPerson = new Map();
    const touchPerson = (rawName, roleLabel) => {
      const resolved = resolveDesignerAndUsers(rawName, refData);
      const label = resolved.userDoc?.name || resolved.canonicalName || rawName || 'Unassigned';
      const key = `${label.toUpperCase()}::${roleLabel}`;
      if (!statsByPerson.has(key)) {
        statsByPerson.set(key, {
          name: label,
          role: roleLabel,
          userId: resolved.userDoc?._id ? String(resolved.userDoc._id) : null,
          assignedCount: 0,
          approvedCount: 0,
          turnaroundHours: [],
          overdueOpen: 0,
        });
      }
      return statsByPerson.get(key);
    };

    let totalNew = 0;
    let totalApproved = 0;

    for (const t of scopedTasks) {
      const desList = Array.from(new Set([...(t.designers || []), ...(t.designerName ? t.designerName.split(',') : [])].map((s) => String(s || '').trim()).filter(Boolean)));
      const cmList = Array.from(new Set([...(t.colourMatches || []), ...(t.colourMatching ? t.colourMatching.split(',') : [])].map((s) => String(s || '').trim()).filter(Boolean)));

      const isCreatedInPeriod = inRange(t.createdAt);
      const approved = isTaskApproved(t);
      const approvalEntry = approved && Array.isArray(t.stageHistory)
        ? [...t.stageHistory].reverse().find((h) => String(h.stage || '').toLowerCase().includes('approv'))
        : null;
      const approvedAt = approvalEntry?.updatedAt ? new Date(approvalEntry.updatedAt) : (t.updatedAt ? new Date(t.updatedAt) : null);
      const approvedInPeriod = approved && inRange(approvedAt);
      const tatHours = approvedInPeriod && t.createdAt
        ? Math.max(0.5, (approvedAt.getTime() - new Date(t.createdAt).getTime()) / (1000 * 60 * 60))
        : null;

      if (isCreatedInPeriod) totalNew++;
      if (approvedInPeriod) totalApproved++;

      if (!isCreatedInPeriod && !approvedInPeriod) continue;

      for (const d of desList) {
        const row = touchPerson(d, 'Designer');
        if (isCreatedInPeriod) row.assignedCount++;
        if (approvedInPeriod) {
          row.approvedCount++;
          if (tatHours !== null) row.turnaroundHours.push(tatHours);
        }
      }
      for (const c of cmList) {
        const row = touchPerson(c, 'Colour Match');
        if (isCreatedInPeriod) row.assignedCount++;
        if (approvedInPeriod) {
          row.approvedCount++;
          if (tatHours !== null) row.turnaroundHours.push(tatHours);
        }
      }
    }

    for (const t of openTasks) {
      const fn = String(t.finalDesignStatus || '').toLowerCase();
      if (fn.startsWith('reject') || fn === 'approved' || fn === 'approved sample') continue;
      const ageMs = Date.now() - new Date(t.updatedAt || t.createdAt || Date.now()).getTime();
      const pastDue = Boolean(t.targetDueDate && new Date(t.targetDueDate).getTime() < Date.now());
      if (ageMs <= 24 * 60 * 60 * 1000 && !pastDue) continue;

      if (t.colourMatchingStatus) {
        const cmList = Array.from(new Set([...(t.colourMatches || []), ...(t.colourMatching ? t.colourMatching.split(',') : [])].map((s) => String(s || '').trim()).filter(Boolean)));
        for (const c of cmList) touchPerson(c, 'Colour Match').overdueOpen++;
      } else {
        const desList = Array.from(new Set([...(t.designers || []), ...(t.designerName ? t.designerName.split(',') : [])].map((s) => String(s || '').trim()).filter(Boolean)));
        for (const d of desList) touchPerson(d, 'Designer').overdueOpen++;
      }
    }

    const entries = Array.from(statsByPerson.values()).sort((a, b) => (b.approvedCount - a.approvedCount) || (b.assignedCount - a.assignedCount));

    const lines = [
      `📊 **Sample Tracking Scorecard — ${win.title}**`,
      `• **New Samples:** ${totalNew} | **Approved to Catalogue:** ${totalApproved}`,
    ];

    if (entries.length === 0) {
      lines.push(`\nNo designer or colour matcher activity recorded in ${win.emptyText}.`);
    } else {
      lines.push('');
      for (const e of entries) {
        const avgHrs = e.turnaroundHours.length > 0
          ? e.turnaroundHours.reduce((a, b) => a + b, 0) / e.turnaroundHours.length
          : null;
        const tatLabel = avgHrs === null
          ? '—'
          : (avgHrs >= 24 ? `${(avgHrs / 24).toFixed(1)}d` : `${avgHrs.toFixed(1)}h`);
        const overdueBadge = e.overdueOpen > 0 ? ` | 🔴 Overdue Now: ${e.overdueOpen}` : ' | ✅ 0 Overdue';
        lines.push(`• **${e.name}** *(${e.role})* — Assigned: **${e.assignedCount}** | Approved: **${e.approvedCount}** | Avg TAT: **${tatLabel}**${overdueBadge}`);
      }
    }

    lines.push(`\n_Commands: \`scorecard week\` · \`scorecard month\` · \`scorecard current week\` · \`scorecard current month\`_`);

    const mentionIds = entries.map((e) => e.userId).filter(Boolean);
    await postToSampleTrackingGroup({
      content: lines.join('\n'),
      replyTo,
      mentions: mentionIds,
      io,
    });

    return { sent: true, period: win.period, peopleCount: entries.length, totalNew, totalApproved };
  } catch (err) {
    logger.error('[SampleTrackingBot] postWeeklySampleScorecard error:', err);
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

  if (attachmentUrl && isManualOrHelpDocument({ attachment, content: rawText })) {
    return;
  }

  // 1. Help / Manual command
  if (!attachmentUrl && isHelpOrManualCommand(usableText)) {
    await handleManualOrHelpCommand({ room, message, io });
    return;
  }

  // 2. Manual follow-up, Personal queue ("my" / "my pending"), Weekly scorecard
  if (!attachmentUrl && !message.replyTo) {
    if (/^(?:my(?:\s+(?:pending|tasks?|designs?|queue))?|mine)$/i.test(usableText)) {
      await postSampleTrackingFollowups({ io, triggeredBy: 'personal_command', filterUser: user, replyTo: message._id });
      return;
    }
    const scorecardPeriod = parseScorecardCommand(usableText);
    if (scorecardPeriod) {
      await postWeeklySampleScorecard({ io, triggeredBy: 'manual_command', replyTo: message._id, period: scorecardPeriod });
      return;
    }
    if (/^(?:follow\s*-?\s*up|pending|status|summary|digest)$/i.test(usableText)) {
      await postSampleTrackingFollowups({ io, triggeredBy: 'manual_command', replyTo: message._id });
      return;
    }
  }

  const refData = await getReferenceMetadata();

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

  // 3B. Replying directly to a user's bare photo with details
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

  // 4. Lookup linked task (for "info SM-27", stage update, or metadata patch)
  const linkedTask = await resolveLinkedTaskFromMessage({ messageText: usableText, repliedMsg });
  if (linkedTask) {
    if (!attachmentUrl && /^(?:info|history|audit)(?:\s+.+)?$/i.test(usableText)) {
      await postTaskInfoCard({ task: linkedTask, replyToMessageId: message._id, io });
      return;
    }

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
    if (patch.priority === 'Urgent') {
      linkedTask.priority = 'Urgent';
      updates.push('Priority=Urgent');
    }
    if (patch.targetDueDate) {
      linkedTask.targetDueDate = patch.targetDueDate;
      updates.push(formatDueTag(patch.targetDueDate));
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
  } else if (!attachmentUrl && /^(?:info|history|audit)\s+([A-Z0-9\-_]+)$/i.test(usableText)) {
    const codeMatch = usableText.match(/^(?:info|history|audit)\s+([A-Z0-9\-_]+)$/i);
    await postToSampleTrackingGroup({
      content: `🔍 Could not find any sample task matching \`${codeMatch[1]}\`.`,
      replyTo: message._id,
      io,
    });
    return;
  }

  // 5. New Sample Upload (with Image/PDF)
  if (attachmentUrl) {
    const details = parseSampleDesignDetails(usableText, refData);
    if (!details.designerName && !details.fabricName && !details.colourMatching) {
      await postToSampleTrackingGroup({
        content: `📸 **Sample photo received!** Reply to this message with **Designer, Colour Match, Fabric** *(Party / urgent / due optional)*.\nExample: \`DEV, JAY, French Crepe, Yamunaji, urgent, due: friday\``,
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

  // 6. Text-only upload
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
 * Recover recent image/PDF messages in "Sample Tracking" that received no bot reply.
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
    const missed = candidates
      .filter((m) => !repliedSet.has(String(m._id)) && !isManualOrHelpDocument({ attachment: m.attachment, content: m.content }))
      .slice(0, maxPerRun);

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
  parseTargetDueDate,
  parseStageIntent,
  getScorecardWindow,
  parseScorecardCommand,
  processSampleTrackingMessage,
  recoverMissedSampleMessages,
  postSampleTrackingFollowups,
  postWeeklySampleScorecard,
};
