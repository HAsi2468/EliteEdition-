/**
 * Scheduler: Nightly Pending Signed Copy Report (9:30 PM IST)
 * Posts pending, rejected, and missing signed copy invoice numbers to the "Signatured Copy" group.
 */
const cron = require('node-cron');
const {
  ensureSignaturedCopyGroup,
  ensurePurchaseBillGroup,
  recoverMissedGroupImages,
  postNightlyPendingSignedCopySummary
} = require('../services/signedCopyBot.service');
const { ensureAllBotGroupManuals } = require('../services/botGroupManuals.service');

function startSignedCopyScheduler() {
  // Ensure "Signatured Copy" and "Purchase Bill copy" groups exist on server startup (only owner added initially)
  setTimeout(() => {
    ensureSignaturedCopyGroup().catch((err) => {
      console.warn('[SignedCopyScheduler] Signatured Copy init warning:', err.message);
    });
    ensurePurchaseBillGroup().catch((err) => {
      console.warn('[SignedCopyScheduler] Purchase Bill copy init warning:', err.message);
    });
  }, 5000);

  // Ensure all bot groups have their User Manual PDFs pinned & descriptions set
  setTimeout(() => {
    ensureAllBotGroupManuals().catch((err) => {
      console.warn('[SignedCopyScheduler] Bot group manuals init warning:', err.message);
    });
  }, 9500);

  // Recover any orphaned/missed group images on startup & every 2 minutes
  setTimeout(() => {
    recoverMissedGroupImages().catch(() => {});
  }, 12000);

  cron.schedule(
    '*/2 * * * *',
    async () => {
      await recoverMissedGroupImages();
    },
    {
      timezone: 'Asia/Kolkata'
    }
  );

  // Run every day at 09:30 AM and 21:30 (9:30 PM) IST
  cron.schedule(
    '30 9,21 * * *',
    async () => {
      await postNightlyPendingSignedCopySummary();
    },
    {
      timezone: 'Asia/Kolkata'
    }
  );

  console.log('[Scheduler] Daily 9:30 AM & 9:30 PM Signed Copy Pending Summary registered (Asia/Kolkata).');
}

module.exports = {
  startSignedCopyScheduler
};
