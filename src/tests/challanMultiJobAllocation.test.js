const assert = require('assert');
const {
  parseJobNoTokens,
  computeChallanContributionForJob,
} = require('../utils/challanMultiJobAllocation');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('parseJobNoTokens strips JOB NO.- prefix cleanly across comma lists', () => {
  assert.deepStrictEqual(parseJobNoTokens('JOB NO.- 3698,3700,3702'), ['3698', '3700', '3702']);
  assert.deepStrictEqual(parseJobNoTokens('JOB NO.- 3698, JOB NO.- 3702'), ['3698', '3702']);
});

test('computeChallanContributionForJob assigns exact per-TP meters when TPs are tagged', () => {
  const challan = {
    jobNo: 'JOB NO.- 3698,3700,3702',
    totalMtr: 1508.25,
    tpDetails: [
      { tpNo: 1, tpMeter: 245.75, jobNo: 'JOB NO.- 3698' },
      { tpNo: 2, tpMeter: 600, jobNo: 'JOB NO.- 3700' },
      { tpNo: 3, tpMeter: 662.5, jobNo: 'JOB NO.- 3702' },
    ],
  };
  const capMap = { 'JOB NO.- 3698': 245.75, 'JOB NO.- 3700': 703, 'JOB NO.- 3702': 688 };

  assert.strictEqual(computeChallanContributionForJob(challan, 'JOB NO.- 3698', capMap), 245.75);
  assert.strictEqual(computeChallanContributionForJob(challan, 'JOB NO.- 3700', capMap), 600);
  assert.strictEqual(computeChallanContributionForJob(challan, 'JOB NO.- 3702', capMap), 662.5);
});

test('computeChallanContributionForJob distributes untagged challans proportionally by job capacity instead of naive 1/N', () => {
  const challan = {
    jobNo: 'JOB NO.- 3698,3700,3702',
    totalMtr: 1508.25,
    tpDetails: [
      { tpNo: 1, tpMeter: 1508.25, jobNo: '' },
    ],
  };
  const capMap = { 'JOB NO.- 3698': 245.75, 'JOB NO.- 3700': 703, 'JOB NO.- 3702': 688 };

  const j3698 = computeChallanContributionForJob(challan, 'JOB NO.- 3698', capMap);
  const j3700 = computeChallanContributionForJob(challan, 'JOB NO.- 3700', capMap);
  const j3702 = computeChallanContributionForJob(challan, 'JOB NO.- 3702', capMap);

  assert.ok(j3698 < 245.75 && j3698 > 220, `3698 should get proportional share (~226.45), got ${j3698}`);
  assert.ok(j3700 > 640 && j3700 < 703, `3700 should get proportional share (~647.81), got ${j3700}`);
  assert.ok(j3702 > 630 && j3702 < 688, `3702 should get proportional share (~633.99), got ${j3702}`);
  assert.ok(Math.abs((j3698 + j3700 + j3702) - 1508.25) < 0.01);
});

test('computeChallanContributionForJob gives mixed untagged remainder only to untagged jobs', () => {
  const challan = {
    jobNo: 'JOB NO.- 3698,3700,3702',
    totalMtr: 1508.25,
    tpDetails: [
      { tpNo: 1, tpMeter: 245.75, jobNo: 'JOB NO.- 3698' },
      { tpNo: 2, tpMeter: 1262.5, jobNo: '' },
    ],
  };
  const capMap = { 'JOB NO.- 3698': 245.75, 'JOB NO.- 3700': 703, 'JOB NO.- 3702': 688 };

  const j3698 = computeChallanContributionForJob(challan, 'JOB NO.- 3698', capMap);
  const j3700 = computeChallanContributionForJob(challan, 'JOB NO.- 3700', capMap);
  const j3702 = computeChallanContributionForJob(challan, 'JOB NO.- 3702', capMap);

  assert.strictEqual(j3698, 245.75);
  assert.ok(Math.abs((j3700 + j3702) - 1262.5) < 0.01);
});

console.log(`All ${passed} assertions passed.`);
