const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parsePassNumber,
  computeEstimatedMinutes,
  computeMeterUnits,
  validateChecklistPhotosForAction,
  buildShiftChecklistChatSummary,
} = require('../controllers/printOperations.controller');

test('parsePassNumber & computeEstimatedMinutes estimate run times by 1P/2P speed', () => {
  assert.equal(parsePassNumber('1P'), 1);
  assert.equal(parsePassNumber('2P'), 2);
  assert.equal(parsePassNumber('4 Pass'), 2);

  assert.equal(computeEstimatedMinutes({ pendingMtr: 80, pass: '1P', speed1PMtrPerHr: 80, speed2PMtrPerHr: 40 }), 60);
  assert.equal(computeEstimatedMinutes({ pendingMtr: 80, pass: '2P', speed1PMtrPerHr: 80, speed2PMtrPerHr: 40 }), 120);
  assert.equal(computeEstimatedMinutes({ pendingMtr: 0, pass: '1P', speed1PMtrPerHr: 80, speed2PMtrPerHr: 40 }), 0);
});

test('computeMeterUnits computes kWh difference safely', () => {
  assert.equal(computeMeterUnits({ startKwh: 1250.5, endKwh: 1298.75 }), 48.25);
  assert.equal(computeMeterUnits({ startKwh: 500, endKwh: 480 }), 0);
  assert.equal(computeMeterUnits({ startKwh: null, endKwh: 500 }), 0);
});

test('validateChecklistPhotosForAction enforces start and end/ink-lock shift photos', () => {
  const missingStart = validateChecklistPhotosForAction({}, 'submit_start');
  assert.equal(missingStart.length, 2);

  const okStart = validateChecklistPhotosForAction(
    {
      electricity: {
        grando: { startPhotoUrl: 'https://r2.test/g-start.jpg' },
        printdot: { startPhotoUrl: 'https://r2.test/p-start.jpg' },
      },
    },
    'submit_start'
  );
  assert.equal(okStart.length, 0);

  const missingEnd = validateChecklistPhotosForAction(
    {
      electricity: {
        grando: { endPhotoUrl: 'https://r2.test/g-end.jpg' },
        printdot: { endPhotoUrl: '' },
      },
    },
    'submit_end'
  );
  assert.equal(missingEnd.length, 2);
});

test('buildShiftChecklistChatSummary includes power, utilities, all stocks, jobs, electricity, and checks', () => {
  const msg = buildShiftChecklistChatSummary(
    {
      date: '2026-12-14',
      dayOfWeek: 'Monday',
      shift: 'Morning',
      operatorName: 'Sidapara Harshit',
      startTime: '09:00',
      endTime: '21:00',
      mainSwitch: { grando: true, printdot: true },
      machine1Power: { ups: true, h1: true, h2: true },
      machine2Power: { ups: true, h1: false, h2: true },
      utilities: { airCompressor: true, ac1: true, ac2: false },
      electricity: {
        grando: { startKwh: 1200, startPhotoUrl: 'https://r2/gs.jpg', endKwh: 1245, endPhotoUrl: 'https://r2/ge.jpg', unitsUsed: 45 },
        printdot: { startKwh: 800, startPhotoUrl: 'https://r2/ps.jpg', endKwh: 830, endPhotoUrl: 'https://r2/pe.jpg', unitsUsed: 30 },
      },
      grandoChecks: { inkTubeClip: true, headClean: true, testPrint: true, hiter1: true, deperClean: true, hiter2: true },
      printdotChecks: {
        wastageClipOpen: true,
        testPrint: true,
        negativePressure: '-3.5',
        hiter: true,
        hiterFan: true,
        westInkDiba: true,
        inkLock: { c: true, m: true, y: true, k: true, isLockedOff: true, photoUrl: 'https://r2/lock.jpg' },
      },
      stocks: {
        paper: { '58': { aPlusPlus: '12', aPlus: '8', a: '5' } },
        consumables: { paperTap: '4', tissue: '6', cs: '10L', water: '20L' },
        ink: { grando: { c: '2L', m: '3L', y: '2L', k: '4L' }, printdot: { c: '1L', m: '1L', y: '2L', k: '3L' } },
      },
      production: {
        grandoJobs: [{ jobNo: '3550', totalMtr: 450, pass: '1P' }],
        grandoTotalMtr: 450,
        printdotJobs: [{ jobNo: '3555', totalMtr: 680, pass: '2P' }],
        printdotTotalMtr: 680,
        combinedTotalMtr: 1130,
      },
      cleaning: { machineAndPcClean: true, machineRoomClean: true },
      notes: 'Roll 58" changed smoothly.',
    },
    'END SHIFT / MACHINE OFF'
  );

  assert.match(msg, /Main Switch & Utilities/);
  assert.match(msg, /Compressor:✅/);
  assert.match(msg, /GRANDO: Start 1200 \(📸\) → End 1245 \(📸\) \| Used: \*\*45 kWh\*\*/);
  assert.match(msg, /58": A\+\+: 12 \| A\+: 8 \| A: 5/);
  assert.match(msg, /Paper Tap: 4 \| Tissue: 6 \| CS: 10L \| Water: 20L/);
  assert.match(msg, /Ink GRANDO: C:2L M:3L Y:2L K:4L/);
  assert.match(msg, /#3555 \(2P\): 680\.0m/);
  assert.match(msg, /Roll 58" changed smoothly\./);
});
