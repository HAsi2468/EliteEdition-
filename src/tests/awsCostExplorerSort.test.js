const assert = require('assert');
const {
  sortMonthlyResultsChronological,
  findMonthCostResult,
} = require('../services/awsCostExplorer.service');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('sortMonthlyResultsChronological orders reversed DB results oldest-to-newest', () => {
  const reversedFromDb = [
    { month: 'November 2026', totalUsd: 133.42 },
    { month: 'October 2026', totalUsd: 86.42 },
    { month: 'September 2026', totalUsd: 25.19 },
    { month: 'June 2026', totalUsd: 13.08 },
  ];
  const sorted = sortMonthlyResultsChronological(reversedFromDb);
  assert.deepStrictEqual(
    sorted.map((x) => x.month),
    ['June 2026', 'September 2026', 'October 2026', 'November 2026']
  );
  // Original array must not be mutated
  assert.strictEqual(reversedFromDb[0].month, 'November 2026');
});

test('findMonthCostResult matches exact target month instead of falling back to June 2026', () => {
  const reversedFromDb = [
    { month: 'November 2026', totalUsd: 133.42 },
    { month: 'October 2026', totalUsd: 86.42 },
    { month: 'June 2026', totalUsd: 13.08 },
  ];
  const nov = findMonthCostResult(reversedFromDb, 'November 2026');
  assert.strictEqual(nov.month, 'November 2026');
  assert.strictEqual(nov.totalUsd, 133.42);

  // If current month is missing (e.g. early December before first sync), picks latest chronological (November 2026), NOT June 2026
  const fallback = findMonthCostResult(reversedFromDb, 'December 2026');
  assert.strictEqual(fallback.month, 'November 2026');
});

console.log(`All ${passed} assertions passed.`);
