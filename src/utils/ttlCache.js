/**
 * Bounded in-memory TTL cache with in-flight promise coalescing.
 * Keeps hot read endpoints sub-10ms on warm hits while preventing cache stampedes.
 */
class TtlCache {
  constructor({ maxEntries = 200, defaultTtlMs = 15000 } = {}) {
    this.maxEntries = maxEntries;
    this.defaultTtlMs = defaultTtlMs;
    this.store = new Map();
    this.inFlight = new Map();
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key, value, ttlMs = this.defaultTtlMs) {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + Math.max(100, ttlMs),
    });
    return value;
  }

  del(key) {
    this.store.delete(key);
    this.inFlight.delete(key);
  }

  invalidatePrefix(prefix) {
    for (const key of this.store.keys()) {
      if (typeof key === 'string' && key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
    for (const key of this.inFlight.keys()) {
      if (typeof key === 'string' && key.startsWith(prefix)) {
        this.inFlight.delete(key);
      }
    }
  }

  clear() {
    this.store.clear();
    this.inFlight.clear();
  }

  async withCache(key, ttlMs, loader) {
    const cached = this.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const existingFlight = this.inFlight.get(key);
    if (existingFlight) {
      return existingFlight;
    }
    const promise = Promise.resolve()
      .then(loader)
      .then((result) => {
        this.set(key, result, ttlMs);
        return result;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, promise);
    return promise;
  }
}

module.exports = TtlCache;
