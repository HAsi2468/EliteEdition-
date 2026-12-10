/**
 * Scheduler: EDP | Printing Department Executive Summary Reports
 * - Mon–Sat at 9:30 PM IST: Automatically posts Morning Shift Executive Summary Report + PDF
 * - Daily at 9:30 AM IST: Checks overnight Night Shift logs; posts Night Shift Report + PDF only if Night Shift ran
 */
const cron = require('node-cron');
const {
  EDP_PRINTING_GROUP_NAME,
  ensureEdpPrintingGroup,
  postScheduledMorningShiftReport,
  postScheduledNightShiftReportIfActive,
} = require('../services/edpPrintingBot.service');
const { ensureBotGroupManual } = require('../services/botGroupManuals.service');

function startEdpPrintingScheduler() {
  setTimeout(() => {
    ensureEdpPrintingGroup()
      .then(() => ensureBotGroupManual(EDP_PRINTING_GROUP_NAME))
      .catch((err) => {
        console.warn('[EdpPrintingScheduler] Group init warning:', err.message);
      });
  }, 6000);

  // Monday to Saturday at 9:30 PM IST -> Morning Shift Executive Summary
  cron.schedule(
    '30 21 * * 1-6',
    async () => {
      await postScheduledMorningShiftReport();
    },
    {
      timezone: 'Asia/Kolkata',
    }
  );

  // Every Morning at 9:30 AM IST -> Night Shift Executive Summary ONLY if Night Shift ran
  cron.schedule(
    '30 9 * * *',
    async () => {
      await postScheduledNightShiftReportIfActive();
    },
    {
      timezone: 'Asia/Kolkata',
    }
  );

  console.log(
    '[Scheduler] EDP | Printing Department Bot registered (Mon-Sat 9:30 PM Morning Shift + 9:30 AM Night Shift check, Asia/Kolkata).'
  );
}

module.exports = {
  startEdpPrintingScheduler,
};
