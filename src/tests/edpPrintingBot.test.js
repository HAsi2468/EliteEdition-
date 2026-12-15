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
  formatConsumablesMessage,
  formatScorecardMessage,
  resolveScorecardWindow,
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
  assert.equal(cfg.moduleName, 'Printing');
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

test('parseEdpPrintingCommand handles shift, range, stock, scorecard, and language commands', () => {
  const ist = getIstComponents();
  const today = ist.ymd;
  const yesterday = addDaysToYmd(today, -1);

  assert.deepEqual(parseEdpPrintingCommand('status'), { type: 'status', lang: null });
  assert.deepEqual(parseEdpPrintingCommand('queue'), { type: 'queue', lang: null });
  assert.deepEqual(parseEdpPrintingCommand('checklist'), { type: 'checklist', shift: null, date: null, lang: null });
  assert.deepEqual(parseEdpPrintingCommand('checklist morning yesterday'), {
    type: 'checklist',
    shift: 'Morning',
    date: yesterday,
    lang: null,
  });
  assert.deepEqual(parseEdpPrintingCommand('meter 14-12-2026'), {
    type: 'checklist',
    shift: null,
    date: '2026-12-14',
    lang: null,
  });
  assert.deepEqual(parseEdpPrintingCommand('summary'), {
    type: 'report',
    dateStart: today,
    dateEnd: today,
    shiftMode: 'all',
    skipPdf: true,
    lang: null,
  });
  assert.deepEqual(parseEdpPrintingCommand('morning'), {
    type: 'report',
    dateStart: today,
    dateEnd: today,
    shiftMode: 'morning',
    skipPdf: false,
    lang: null,
  });
  assert.deepEqual(parseEdpPrintingCommand('night'), {
    type: 'night_check',
    targetYmd: yesterday,
    endYmd: today,
    lang: null,
  });
  assert.deepEqual(parseEdpPrintingCommand('01-12-2026 to 10-12-2026 morning'), {
    type: 'report',
    dateStart: '2026-12-01',
    dateEnd: '2026-12-10',
    shiftMode: 'morning',
    skipPdf: false,
    lang: null,
  });
  assert.deepEqual(parseEdpPrintingCommand('paper'), { type: 'stock', focus: 'paper', lang: null });
  assert.deepEqual(parseEdpPrintingCommand('ink gujarati'), { type: 'stock', focus: 'ink', lang: 'gu' });
  assert.deepEqual(parseEdpPrintingCommand('stock hindi'), { type: 'stock', focus: 'all', lang: 'hi' });
  assert.deepEqual(parseEdpPrintingCommand('operators'), { type: 'scorecard', periodKey: 'today', lang: null });
  assert.deepEqual(parseEdpPrintingCommand('scorecard week'), { type: 'scorecard', periodKey: 'last_week', lang: null });
  assert.deepEqual(parseEdpPrintingCommand('scorecard current week'), { type: 'scorecard', periodKey: 'current_week', lang: null });
  assert.deepEqual(parseEdpPrintingCommand('scorecard month hindi'), { type: 'scorecard', periodKey: 'last_month', lang: 'hi' });
  assert.deepEqual(parseEdpPrintingCommand('scorecard current month'), { type: 'scorecard', periodKey: 'current_month', lang: null });
  assert.deepEqual(parseEdpPrintingCommand('bdhu hindi ma aap'), { type: 'set_lang', lang: 'hi' });
  assert.deepEqual(parseEdpPrintingCommand('gujarati'), { type: 'set_lang', lang: 'gu' });
  assert.deepEqual(parseEdpPrintingCommand('english'), { type: 'set_lang', lang: 'en' });
  assert.deepEqual(parseEdpPrintingCommand('report hindi'), {
    type: 'report',
    dateStart: today,
    dateEnd: today,
    shiftMode: 'all',
    skipPdf: false,
    lang: 'hi',
  });
  assert.equal(normalizeDateToken('9-12-2026'), '2026-12-09');
  assert.equal(parseEdpPrintingCommand('hey team please start grando 2'), null);
});

test('formatExecutiveSummaryChatMessage includes Print KPIs, Low Stock Alert, and Hindi/Gujarati locales', () => {
  const summary = {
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
  };
  const lowAlerts = [{ kind: 'paper', label: 'A++ 58" Paper', detail: '**1 Rolls** left' }];

  const msgEn = formatExecutiveSummaryChatMessage({
    title: 'ELITE DIGITAL PRINTS — EXECUTIVE SUMMARY REPORT (MORNING SHIFT)',
    periodLabel: '10/12/2026',
    shiftBadge: 'Morning Shift',
    summary,
    lowAlerts,
    lang: 'en',
  });
  assert.match(msgEn, /ELITE DIGITAL PRINTS — EXECUTIVE SUMMARY REPORT/);
  assert.match(msgEn, /Morning Shift/);
  assert.match(msgEn, /4,520\.5 m/);
  assert.match(msgEn, /Durgesh Yadav/);
  assert.match(msgEn, /Low Stock Alert/);
  assert.match(msgEn, /A\+\+ 58" Paper/);
  assert.doesNotMatch(msgEn, /Fabric Inventory/);
  assert.doesNotMatch(msgEn, /Yamunaji Tex/);

  const msgHi = formatExecutiveSummaryChatMessage({
    periodLabel: '10/12/2026',
    shiftBadge: 'Morning Shift',
    summary,
    lowAlerts,
    lang: 'hi',
  });
  assert.match(msgHi, /मशीन प्रोडक्शन/);
  assert.match(msgHi, /कम स्टॉक अलर्ट/);

  const msgGu = formatExecutiveSummaryChatMessage({
    periodLabel: '10/12/2026',
    shiftBadge: 'Night Shift',
    summary,
    lowAlerts,
    lang: 'gu',
  });
  assert.match(msgGu, /મશીન પ્રોડક્શન/);
  assert.match(msgGu, /ઓછો સ્ટોક એલર્ટ/);
});

test('formatConsumablesMessage, formatScorecardMessage, and resolveScorecardWindow work accurately', () => {
  const stockMsg = formatConsumablesMessage({
    consumables: {
      paperRows: [{ grade: 'A++', panna: '58', closingRolls: 1, closingMtr: 1000, periodOutRolls: 2, isLow: true }],
      inkRows: [{ machine: 'GRANDO', colorName: 'Cyan (C)', inwardLtr: 20, outwardLtr: 16, closingLtr: 4, periodOutLtr: 1, isLow: true }],
      lowAlerts: [{ label: 'A++ 58" Paper', detail: '**1 Rolls** left' }],
    },
    focus: 'all',
    lang: 'en',
  });
  assert.match(stockMsg, /A\+\+ \(58"\)/);
  assert.match(stockMsg, /GRANDO Cyan \(C\)/);
  assert.match(stockMsg, /Low Stock Alert/);

  const scMsg = formatScorecardMessage({
    label: '07/12/2026 – 10/12/2026',
    scorecard: {
      totalMtr: 4000,
      totalLogs: 8,
      totalJobCards: 5,
      machines: [{ machineName: 'GRANDO', totalMtr: 4000, sharePct: 100, pass1Mtr: 3000, pass2Mtr: 1000 }],
      operators: [{ operatorName: 'Durgesh Yadav', totalMtr: 4000, sharePct: 100, jobCardCount: 5, grandoMtr: 4000, printdotMtr: 0 }],
    },
    lang: 'gu',
  });
  assert.match(scMsg, /ઓપરેટર અને મશીન સ્કોરકાર્ડ/);
  assert.match(scMsg, /🥇 \*\*Durgesh Yadav\*\*/);

  const win = resolveScorecardWindow('last_week', new Date('2026-12-10T10:00:00.000Z')); // Thu Dec 10 -> last Mon Nov 30 .. Sun Dec 06
  assert.equal(win.dateStart, '2026-11-30');
  assert.equal(win.dateEnd, '2026-12-06');
});

test('isHelpOrManualCommand accepts ?, help, commands, and Mongoose empty attachment subdoc does not block help', () => {
  const { isHelpOrManualCommand } = require('../services/botGroupManuals.service');
  const { ChatMessage } = require('../db/models');
  const doc = new ChatMessage({ roomId: new mongoose.Types.ObjectId(), senderId: new mongoose.Types.ObjectId(), content: '?', type: 'text' });
  const attachmentUrl = String(doc.attachment?.fileUrl || doc.attachment?.url || '').trim();
  assert.equal(attachmentUrl, '');
  assert.equal(isHelpOrManualCommand(doc.content), true);
  assert.equal(isHelpOrManualCommand('help'), true);
  assert.equal(isHelpOrManualCommand('commands'), true);
});
