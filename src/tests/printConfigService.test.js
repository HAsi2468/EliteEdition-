const test = require('node:test');
const assert = require('node:assert/strict');
const ApiError = require('../utils/ApiError');
const {
  hydrateDefaultConfigArrays,
  applyCompanySettings,
  applyConfigMutation,
} = require('../services/printConfig.service');

test('applyConfigMutation rejects invalid field with ApiError 400', () => {
  const config = {};
  assert.throws(
    () => applyConfigMutation(config, { action: 'add', field: 'notAValidField', value: 'foo' }),
    (err) => err instanceof ApiError && err.statusCode === 400 && err.message === 'Invalid field'
  );
});

test('applyConfigMutation rejects invalid action on array fields with ApiError 400', () => {
  const config = { categories: ['Cotton'] };
  assert.throws(
    () => applyConfigMutation(config, { action: 'replace', field: 'categories', value: 'Silk' }),
    (err) => err instanceof ApiError && err.statusCode === 400 && err.message.includes('Invalid action')
  );
});

test('applyConfigMutation manages machines, profiles, and complaint subcategories cleanly', () => {
  const config = { machines: [], complaintSubCategories: new Map() };

  applyConfigMutation(config, { action: 'add', field: 'machines', value: 'Grando 1' });
  applyConfigMutation(config, { action: 'add', field: 'machine_profile', machineName: 'Grando 1', value: 'High Speed' });
  applyConfigMutation(config, { action: 'add', field: 'complaint_subcategory', categoryName: 'Print', value: 'Banding' });

  assert.deepEqual(config.machines, [{ name: 'Grando 1', profiles: ['High Speed'] }]);
  assert.deepEqual(config.complaintSubCategories.get('Print'), ['Banding']);

  applyConfigMutation(config, { action: 'remove', field: 'machine_profile', machineName: 'Grando 1', value: 'High Speed' });
  assert.deepEqual(config.machines, [{ name: 'Grando 1', profiles: [] }]);
});

test('applyCompanySettings updates company metadata and numeric fallbacks', () => {
  const config = {};
  applyCompanySettings(config, {
    companyName: 'Elite Digital Prints',
    paymentDueDays: '45',
    startingInvoiceNo: '2001',
    invoicePrefix: '',
  });

  assert.equal(config.companyName, 'Elite Digital Prints');
  assert.equal(config.paymentDueDays, 45);
  assert.equal(config.startingInvoiceNo, 2001);
  assert.equal(config.invoicePrefix, 'EDP-INV-');
});

test('hydrateDefaultConfigArrays populates empty lists and upgrades Sublimation Paper placeholder', () => {
  const config = { paperTypes: ['Sublimation Paper'] };
  const changed = hydrateDefaultConfigArrays(config);

  assert.equal(changed, true);
  assert.deepEqual(config.paperTypes, ['A++', 'A+', 'A']);
  assert.ok(config.inkColors.includes('C'));
  assert.equal(hydrateDefaultConfigArrays(config), false);
});
