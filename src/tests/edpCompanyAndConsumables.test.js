const assert = require('assert');
const {
  resolveCanonicalCompanyEntity,
  buildEdpEntityFilter,
} = require('../config/company.constants');
const {
  isEdpPaperMaterial,
  parseEdpPaperTx,
  parseEdpInkTx,
} = require('../utils/edpConsumablesParser');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('resolveCanonicalCompanyEntity normalizes all EDP aliases to Elite Digital Print', () => {
  assert.strictEqual(resolveCanonicalCompanyEntity('digital_print'), 'Elite Digital Print');
  assert.strictEqual(resolveCanonicalCompanyEntity('EDP'), 'Elite Digital Print');
  assert.strictEqual(resolveCanonicalCompanyEntity('edp'), 'Elite Digital Print');
  assert.strictEqual(resolveCanonicalCompanyEntity('Elite Digital Print'), 'Elite Digital Print');
  assert.strictEqual(resolveCanonicalCompanyEntity('Elite Digital Prints'), 'Elite Digital Print');
  assert.strictEqual(resolveCanonicalCompanyEntity(''), 'Elite Digital Print');
  assert.strictEqual(resolveCanonicalCompanyEntity(null), 'Elite Digital Print');
  assert.strictEqual(resolveCanonicalCompanyEntity('all'), 'All');
  assert.strictEqual(resolveCanonicalCompanyEntity('elite_edition'), 'Elite Edition');
});

test('buildEdpEntityFilter matches canonical name, digital_print, EDP, and unset fields', () => {
  const filter = buildEdpEntityFilter({ includeUnset: true });
  assert.ok(Array.isArray(filter.$or));
  const inClause = filter.$or.find((c) => c.companyEntity && c.companyEntity.$in);
  assert.ok(inClause, 'Expected $in clause in EDP filter');
  assert.ok(inClause.companyEntity.$in.includes('Elite Digital Print'));
  assert.ok(inClause.companyEntity.$in.includes('Elite Digital Prints'));
  assert.ok(inClause.companyEntity.$in.includes('digital_print'));
  assert.ok(inClause.companyEntity.$in.includes('EDP'));

  const regexClause = filter.$or.find((c) => c.companyEntity && c.companyEntity.$regex);
  assert.ok(regexClause.companyEntity.$regex.test('digital_print'));
  assert.ok(regexClause.companyEntity.$regex.test('Elite Digital Print'));
  assert.ok(regexClause.companyEntity.$regex.test('Elite Digital Prints'));
  assert.ok(!regexClause.companyEntity.$regex.test('Elite Edition'));
});

test('parseEdpPaperTx handles short paper grades and Mtr notes fallback', () => {
  assert.strictEqual(isEdpPaperMaterial('A++'), true);
  assert.strictEqual(isEdpPaperMaterial('Sublimation Paper'), true);
  assert.strictEqual(isEdpPaperMaterial('Grando Ink - Cyan (C)'), false);

  const txZeroMtr = parseEdpPaperTx({
    type: 'OUTWARD',
    materialName: 'A++',
    qty: 2,
    metersPerRoll: 0,
    panna: '58 Panna',
    notes: '[Panna: 58 Panna | Rolls: 2 | Mtr: 0m]',
  });
  assert.deepStrictEqual(txZeroMtr, {
    grade: 'A++',
    panna: '58',
    rolls: 2,
    mtr: 0,
    isInward: false,
  });

  const txNotesMtr = parseEdpPaperTx({
    type: 'INWARD',
    materialName: 'A+',
    qty: 3,
    metersPerRoll: 0,
    panna: '44" Panna',
    notes: '[Panna: 44" Panna | Rolls: 3 | Mtr: 3000m]',
  });
  assert.deepStrictEqual(txNotesMtr, {
    grade: 'A+',
    panna: '44',
    rolls: 3,
    mtr: 3000,
    isInward: true,
  });
});

test('parseEdpInkTx parses Grando and Printdot CMYK volumes accurately', () => {
  const g = parseEdpInkTx({
    type: 'OUTWARD',
    materialName: 'Grando Ink - Cyan (C)',
    color: 'Cyan',
    qty: 2,
    canSize: 5,
  });
  assert.deepStrictEqual(g, {
    machine: 'GRANDO',
    colorName: 'Cyan (C)',
    liters: 10,
    isInward: false,
  });

  const p = parseEdpInkTx({
    type: 'INWARD',
    materialName: 'Printdot Ink - Black (K)',
    color: 'Black',
    qty: 10,
    canSize: 1,
  });
  assert.deepStrictEqual(p, {
    machine: 'PRINTDOT',
    colorName: 'Black (K)',
    liters: 10,
    isInward: true,
  });
});

console.log(`All ${passed} assertions passed.`);
