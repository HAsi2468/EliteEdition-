const cron = require('node-cron');
const logger = require('../config/logger');
const { ChatMessage, ChatRoom } = require('../db/models/chat.model');
const FabricChallan = require('../db/models/fabricChallan.model');
const DeliveryChallan = require('../db/models/deliveryChallan.model');
const JobChallan = require('../db/models/jobChallan.model');
const BillingInvoice = require('../db/models/billingInvoice.model');
const BillingPurchase = require('../db/models/billingPurchase.model');
const PendingPurchaseUpload = require('../db/models/pendingPurchaseUpload.model');
const DesignerTask = require('../db/models/designerTask.model');
const Design = require('../db/models/design.model');

function safeDecode(value) {
  const str = String(value || '').trim();
  if (!str) return '';
  try {
    return decodeURIComponent(str);
  } catch (_) {
    return str;
  }
}

/**
 * Normalize an R2 public URL or storage key into decoded lowercase key + basename
 * so URL-encoded paths (`%20`) match raw R2 object keys with spaces.
 */
function normalizeR2Reference(urlOrKey) {
  const raw = String(urlOrKey || '').trim();
  if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return null;

  let cleanPath = raw;
  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      cleanPath = parsed.pathname || '';
    } catch (_) {
      cleanPath = raw.split('?')[0].split('#')[0];
    }
  } else {
    cleanPath = raw.split('?')[0].split('#')[0];
  }

  cleanPath = cleanPath.replace(/^\/+/, '');
  if (!cleanPath) return null;

  const decodedKey = safeDecode(cleanPath).replace(/^\/+/, '').toLowerCase();
  const rawKey = cleanPath.toLowerCase();
  const baseName = decodedKey.split('/').pop() || '';

  return { decodedKey, rawKey, baseName };
}

function addReferenceValue(value, keySet, baseSet) {
  if (!value) return;
  if (Array.isArray(value)) {
    for (const item of value) addReferenceValue(item, keySet, baseSet);
    return;
  }
  if (typeof value !== 'string') return;
  const norm = normalizeR2Reference(value);
  if (!norm) return;
  keySet.add(norm.decodedKey);
  keySet.add(norm.rawKey);
  if (norm.baseName) baseSet.add(norm.baseName);
}

/**
 * Build a complete set of all active R2 references under Chat/ or ERP business docs
 * (ChatMessages, Signed Copies, Pending Purchase Bills, Sample Tasks, Designs).
 */
async function collectAllActiveR2References() {
  const referencedKeys = new Set();
  const referencedBasenames = new Set();

  const [
    chatMessages,
    chatRooms,
    invoices,
    purchases,
    fabricChallans,
    deliveryChallans,
    jobChallans,
    pendingPurchases,
    designerTasks,
    designs
  ] = await Promise.all([
    ChatMessage.find(
      { isDeleted: { $ne: true }, 'attachment.fileUrl': { $exists: true, $nin: ['', null] } },
      { 'attachment.fileUrl': 1 }
    ).lean(),
    ChatRoom.find(
      { avatarUrl: { $exists: true, $nin: ['', null] } },
      { avatarUrl: 1 }
    ).lean(),
    BillingInvoice.find(
      { 'signedCopy.images.0': { $exists: true } },
      { 'signedCopy.images': 1 }
    ).lean(),
    BillingPurchase.find(
      { 'signedCopy.images.0': { $exists: true } },
      { 'signedCopy.images': 1 }
    ).lean(),
    FabricChallan.find(
      { 'signedCopy.images.0': { $exists: true } },
      { 'signedCopy.images': 1 }
    ).lean(),
    DeliveryChallan.find(
      { 'signedCopy.images.0': { $exists: true } },
      { 'signedCopy.images': 1 }
    ).lean(),
    JobChallan.find(
      { 'signedCopy.images.0': { $exists: true } },
      { 'signedCopy.images': 1 }
    ).lean(),
    PendingPurchaseUpload.find(
      { attachmentUrl: { $exists: true, $nin: ['', null] } },
      { attachmentUrl: 1 }
    ).lean(),
    DesignerTask.find(
      {},
      {
        sampleImage: 1,
        sampleLink: 1,
        outputImage: 1,
        outputImages: 1,
        drowDesignImages: 1,
        colourMatchingImages: 1,
        stage3Images: 1,
        finalDesignImages: 1,
        'stageHistory.images': 1,
        'stageHistory.outputImage': 1,
        'comments.images': 1
      }
    ).lean(),
    Design.find(
      { $or: [{ imageUrl: { $nin: ['', null] } }, { imageUrl2: { $nin: ['', null] } }] },
      { imageUrl: 1, imageUrl2: 1 }
    ).lean()
  ]);

  for (const m of chatMessages) addReferenceValue(m?.attachment?.fileUrl, referencedKeys, referencedBasenames);
  for (const r of chatRooms) addReferenceValue(r?.avatarUrl, referencedKeys, referencedBasenames);
  for (const doc of [...invoices, ...purchases, ...fabricChallans, ...deliveryChallans, ...jobChallans]) {
    addReferenceValue(doc?.signedCopy?.images, referencedKeys, referencedBasenames);
  }
  for (const p of pendingPurchases) addReferenceValue(p?.attachmentUrl, referencedKeys, referencedBasenames);
  for (const t of designerTasks) {
    addReferenceValue(t?.sampleImage, referencedKeys, referencedBasenames);
    addReferenceValue(t?.sampleLink, referencedKeys, referencedBasenames);
    addReferenceValue(t?.outputImage, referencedKeys, referencedBasenames);
    addReferenceValue(t?.outputImages, referencedKeys, referencedBasenames);
    addReferenceValue(t?.drowDesignImages, referencedKeys, referencedBasenames);
    addReferenceValue(t?.colourMatchingImages, referencedKeys, referencedBasenames);
    addReferenceValue(t?.stage3Images, referencedKeys, referencedBasenames);
    addReferenceValue(t?.finalDesignImages, referencedKeys, referencedBasenames);
    if (Array.isArray(t?.stageHistory)) {
      for (const sh of t.stageHistory) {
        addReferenceValue(sh?.images, referencedKeys, referencedBasenames);
        addReferenceValue(sh?.outputImage, referencedKeys, referencedBasenames);
      }
    }
    if (Array.isArray(t?.comments)) {
      for (const c of t.comments) addReferenceValue(c?.images, referencedKeys, referencedBasenames);
    }
  }
  for (const d of designs) {
    addReferenceValue(d?.imageUrl, referencedKeys, referencedBasenames);
    addReferenceValue(d?.imageUrl2, referencedKeys, referencedBasenames);
  }

  return { referencedKeys, referencedBasenames };
}

async function performOrphanChatCleanup() {
  try {
    const { listR2Objects, deleteR2Object, isR2Configured } = require('../utils/r2Storage');
    if (!isR2Configured()) return { deletedCount: 0 };

    const objects = await listR2Objects({ folder: 'Chat' });
    if (!objects || objects.length === 0) return { deletedCount: 0 };

    const { referencedKeys, referencedBasenames } = await collectAllActiveR2References();

    // Fail-safe: never wipe R2 objects if reference discovery returned empty unexpectedly
    if (referencedKeys.size === 0) {
      logger.warn('[Chat Orphan Cleanup] Aborted cleanup: zero active R2 references collected while %d objects exist.', objects.length);
      return { deletedCount: 0, aborted: true };
    }

    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    let deletedCount = 0;

    for (const obj of objects) {
      if (obj.lastModified && new Date(obj.lastModified) > oneDayAgo) {
        continue;
      }

      const norm = normalizeR2Reference(obj.key);
      if (!norm) continue;

      const encodedKey = encodeURI(obj.key).replace(/^\/+/, '').toLowerCase();
      const isReferenced =
        referencedKeys.has(norm.decodedKey) ||
        referencedKeys.has(norm.rawKey) ||
        referencedKeys.has(encodedKey) ||
        (norm.baseName && referencedBasenames.has(norm.baseName));

      if (!isReferenced) {
        await deleteR2Object(obj.key);
        deletedCount++;
      }
    }
    if (deletedCount > 0) {
      logger.info(`[Chat Orphan Cleanup] Removed ${deletedCount} unreferenced chat attachments (> 24h old) from R2.`);
    }
    return { deletedCount };
  } catch (err) {
    logger.warn('[Chat Orphan Cleanup] Warning: %s', err.message);
    return { deletedCount: 0, error: err.message };
  }
}

function startChatOrphanCleanupScheduler() {
  // Cron: Run daily at 03:30 AM IST
  cron.schedule(
    '30 3 * * *',
    async () => {
      await performOrphanChatCleanup();
    },
    { timezone: 'Asia/Kolkata' }
  );
  logger.info('[Scheduler] Chat orphan cleanup scheduler registered (Daily 03:30 AM IST).');
}

module.exports = {
  startChatOrphanCleanupScheduler,
  performOrphanChatCleanup,
  normalizeR2Reference,
  addReferenceValue
};
