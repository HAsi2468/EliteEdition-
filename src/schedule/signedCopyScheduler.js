/**
 * Scheduler: Nightly Pending Signed Copy Report (9:30 PM IST)
 * Posts pending, rejected, and missing signed copy invoice numbers to the "Signatured Copy" group.
 */
const cron = require('node-cron');
const {
  ensureSignaturedCopyGroup,
  postNightlyPendingSignedCopySummary
} = require('../services/signedCopyBot.service');

function startSignedCopyScheduler() {
  // Ensure the "Signatured Copy" group exists on server startup (only owner added initially)
  setTimeout(() => {
    ensureSignaturedCopyGroup().catch((err) => {
      console.warn('[SignedCopyScheduler] Group init warning:', err.message);
    });
  }, 5000);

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
