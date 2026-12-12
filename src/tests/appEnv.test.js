const test = require('node:test');
const assert = require('node:assert/strict');
const appEnv = require('../config/appEnv');

test('appEnv exposes normalized runtime URLs and legacy IP helpers', () => {
  assert.ok(appEnv.appDomain.length > 0);
  assert.ok(appEnv.appUrl.startsWith('http'));
  assert.ok(Array.isArray(appEnv.allowedHosts));
  assert.ok(Array.isArray(appEnv.legacyServerIps));
  assert.equal(appEnv.isLegacyIpHost('3.7.174.180'), true);
  assert.equal(appEnv.isLegacyIpHost('example.com'), false);
  assert.equal(
    appEnv.normalizeLegacyIpUrls('http://3.7.174.180:3001/uploads/a.jpg'),
    `${appEnv.appUrl}/uploads/a.jpg`
  );
});
