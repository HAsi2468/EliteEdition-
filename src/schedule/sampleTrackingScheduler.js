/**
 * Scheduler: Sample Tracking Bot Follow-Up & Group Initialization
 * - Ensures "Sample Tracking" group exists on startup (with only owner initially)
 * - Sends automatic per-user follow-up reminders every 3 hours
 *   Monday to Saturday, 9:00 AM to 9:00 PM IST (09:00, 12:00, 15:00, 18:00, 21:00 IST)
 */
const cron = require('node-cron');
const {
  ensureSampleTrackingGroup,
  recoverMissedSampleMessages,
  postSampleTrackingFollowups,
  postWeeklySampleScorecard,
} = require('../services/sampleTrackingBot.service');

function startSampleTrackingScheduler() {
  setTimeout(() => {
    ensureSampleTrackingGroup().catch((err) => {
      console.warn('[SampleTrackingScheduler] Group init warning:', err.message);
    });
  }, 6000);

  // Recover any orphaned sample photos after crash/deploy & check every 2 minutes
  setTimeout(() => {
    recoverMissedSampleMessages().catch(() => {});
  }, 10000);

  cron.schedule(
    '*/2 * * * *',
    async () => {
      await recoverMissedSampleMessages();
    },
    {
      timezone: 'Asia/Kolkata',
    }
  );

  // Monday-Saturday (1-6), every 3 hours from 9:00 AM to 9:00 PM IST
  cron.schedule(
    '0 9,12,15,18,21 * * 1-6',
    async () => {
      await postSampleTrackingFollowups({ triggeredBy: 'scheduler' });
    },
    {
      timezone: 'Asia/Kolkata',
    }
  );

  // Saturday 9:05 PM IST Weekly Scorecard per Designer & Colour Matcher
  cron.schedule(
    '5 21 * * 6',
    async () => {
      await postWeeklySampleScorecard({ triggeredBy: 'scheduler' });
    },
    {
      timezone: 'Asia/Kolkata',
    }
  );

  console.log('[Scheduler] Sample Tracking Bot follow-ups (Mon-Sat 09:00-21:00 every 3h) & Sat 21:05 Weekly Scorecard registered (Asia/Kolkata).');
}

module.exports = {
  startSampleTrackingScheduler,
};
