const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parsePassNumber,
  computeEstimatedMinutes,
  computeMeterUnits,
  validateChecklistPhotosForAction,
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
