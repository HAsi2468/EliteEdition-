const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const {
  EDP_PRINTING_GROUP_NAME,
  BOT_NAME,
  getIstComponents,
  addDaysToYmd,
  normalizeDateToken,
  parseEdpPrintingCommand,
  formatExecutiveSummaryChatMessage,
} = require('../services/edpPrintingBot.service');
const { getManualConfigByGroupName } = require('../services/botGroupManuals.service');

test.after(async () => {
  await mongoose.disconnect().catch(() => {});
});

test('EDP | Printing Department manual config is registered correctly', () => {
  const cfg = getManualConfigByGroupName(EDP_PRINTING_GROUP_NAME);
  assert.ok(cfg);
  assert.equal(cfg.groupName, 'EDP | Printing Department');
  assert.equal(cfg.botName, BOT_NAME);
  assert.equal(cfg.localAssetFile, 'EDP_Printing_Department_User_Manual.pdf');
});

test('IST date helpers convert timestamps accurately without UTC off-by-one', () => {
  // 2026-12-10T16:00:00Z = 2026-12-10 21:30 IST (9:30 PM IST)
  const ist = getIstComponents(new Date('2026-12-10T16:00:00.000Z'));
  assert.equal(ist.ymd, '2026-12-10');
  assert.equal(ist.hours, 21);
  assert.equal(ist.minutes, 30);
  assert.equal(addDaysToYmd('2026-12-10', -1), '2026-12-09');
  assert.equal(addDaysToYmd('2026-03-01', -1), '2026-02-28');
});

test('parseEdpPrintingCommand handles shift, range, and status commands accurately', () => {
  const ist = getIstComponents();
  const today = ist.ymd;
  const yesterday = addDaysToYmd(today, -1);

  assert.deepEqual(parseEdpPrintingCommand('status'), { type: 'status' });
  assert.deepEqual(parseEdpPrintingCommand('summary'), {
    type: 'report',
    dateStart: today,
    dateEnd: today,
    shiftMode: 'all',
    skipPdf: true,
  });
  assert.deepEqual(parseEdpPrintingCommand('morning'), {
    type: 'report',
    dateStart: today,
    dateEnd: today,
    shiftMode: 'morning',
    skipPdf: false,
  });
  assert.deepEqual(parseEdpPrintingCommand('night'), {
    type: 'night_check',
    targetYmd: yesterday,
    endYmd: today,
  });
  assert.deepEqual(parseEdpPrintingCommand('01-12-2026 to 10-12-2026 morning'), {
    type: 'report',
    dateStart: '2026-12-01',
    dateEnd: '2026-12-10',
    shiftMode: 'morning',
    skipPdf: false,
  });
  assert.equal(normalizeDateToken('9-12-2026'), '2026-12-09');
  assert.equal(parseEdpPrintingCommand('hey team please start grando 2'), null);
});

test('formatExecutiveSummaryChatMessage includes Print Module KPIs only (no Fabric/Accounts)', () => {
  const msg = formatExecutiveSummaryChatMessage({
    title: 'ELITE DIGITAL PRINTS — EXECUTIVE SUMMARY REPORT (MORNING SHIFT)',
    periodLabel: '10/12/2026',
    shiftBadge: 'Morning Shift',
    summary: {
      totalMachinePrintedMtr: 4520.5,
      totalMachineJobCardCount: 14,
      detailedPrintLogsCount: 19,
      grandoTotal: 2500,
      grando1Pass: 1500,
      grando2Pass: 1000,
      printdotTotal: 2020.5,
      printdot1Pass: 1200,
      printdot2Pass: 820.5,
      mtdMachinePrintedMtr: 41200,
      wtdMachinePrintedMtr: 14800,
      operatorSummaryRows: [
        { operatorName: 'Durgesh Yadav', totalMtr: 2500 },
        { operatorName: 'Harshit', totalMtr: 2020.5 },
      ],
      grandTotPaperAll: 4650,
      grandTotPaperRolls: 46.5,
      grandTotInkAll: 18.4,
      totalFabricOpeningMtr: 12000,
      totalChallanMtr: 4300,
      totalInvBilled: 245000,
      topDebtors: [{ name: 'Yamunaji Tex', due: 40000 }],
    },
  });
  assert.match(msg, /ELITE DIGITAL PRINTS — EXECUTIVE SUMMARY REPORT/);
  assert.match(msg, /Morning Shift/);
  assert.match(msg, /4,520\.5 m/);
  assert.match(msg, /Durgesh Yadav/);
  assert.doesNotMatch(msg, /Fabric Inventory/);
  assert.doesNotMatch(msg, /Challan Dispatches/);
  assert.doesNotMatch(msg, /Sales Invoices/);
  assert.doesNotMatch(msg, /Yamunaji Tex/);
});
