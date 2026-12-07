/**
 * erpDB.js — Shared IndexedDB zero-latency cache for ERP modules
 * (Tasks, Billing, Fabric, Job Cards, Designs, Inventory/Catalog)
 * Mirrors EtroByte's chatDB / taskDB local-first pattern:
 * cached module state renders immediately (<10ms) while fresh API data syncs in the background.
 */

const DB_NAME = 'elite_erp_cache_v1';
const DB_VERSION = 1;
const STORE = 'modules';

let _db = null;

function openDB() {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (_db) return Promise.resolve(_db);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = (e) => {
      const db = e.target.result;
      db.onclose = () => {
        if (_db === db) _db = null;
      };
      db.onversionchange = () => {
        db.close();
        if (_db === db) _db = null;
      };
      _db = db;
      resolve(_db);
    };
    req.onerror = () => reject(req.error);
  });
}

export function getActiveCacheUserId() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('elite_user') : null;
    if (!raw) return 'anon';
    const u = JSON.parse(raw);
    return String(u?._id || u?.id || 'anon');
  } catch {
    return 'anon';
  }
}

export async function loadModuleCache(key) {
  if (!key) return null;
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(String(key));
      req.onsuccess = () => resolve(req.result?.data ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveModuleCache(key, data) {
  if (!key || data === undefined) return;
  try {
    const db = await openDB();
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({
      key: String(key),
      data,
      updatedAt: Date.now(),
    });
    return new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // IndexedDB unavailable or quota exceeded — skip silently
  }
}

export async function clearAllModuleCache() {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).clear();
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}
