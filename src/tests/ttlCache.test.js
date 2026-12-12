const test = require('node:test');
const assert = require('node:assert/strict');
const TtlCache = require('../utils/ttlCache');

test('TtlCache stores, returns, and expires entries', async () => {
  const cache = new TtlCache({ maxEntries: 3, defaultTtlMs: 120 });
  cache.set('k1', { a: 1 }, 120);
  assert.deepEqual(cache.get('k1'), { a: 1 });

  await new Promise((r) => setTimeout(r, 150));
  assert.equal(cache.get('k1'), undefined);
});

test('TtlCache evicts oldest key when maxEntries is exceeded', () => {
  const cache = new TtlCache({ maxEntries: 2, defaultTtlMs: 5000 });
  cache.set('a', 1);
  cache.set('b', 2);
  cache.set('c', 3);

  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.get('b'), 2);
  assert.equal(cache.get('c'), 3);
});

test('TtlCache coalesces concurrent in-flight loader calls and supports prefix invalidation', async () => {
  const cache = new TtlCache({ maxEntries: 10, defaultTtlMs: 5000 });
  let calls = 0;

  const loader = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 30));
    return { ok: calls };
  };

  const [r1, r2, r3] = await Promise.all([
    cache.withCache('list:1', 5000, loader),
    cache.withCache('list:1', 5000, loader),
    cache.withCache('list:1', 5000, loader),
  ]);

  assert.equal(calls, 1);
  assert.deepEqual(r1, { ok: 1 });
  assert.deepEqual(r2, { ok: 1 });
  assert.deepEqual(r3, { ok: 1 });

  cache.invalidatePrefix('list:');
  assert.equal(cache.get('list:1'), undefined);
});
