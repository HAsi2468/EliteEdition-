/**
 * chatDB.js — IndexedDB offline message cache for Elite Edition Chat
 * Zero-latency room open: cached messages render immediately before API sync returns.
 */

const DB_NAME = 'elite_erp_chat_v1';
const DB_VERSION = 1;
const STORE = 'messages';
const MAX_MSGS_PER_ROOM = 150;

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
        const store = db.createObjectStore(STORE, { keyPath: '_id' });
        store.createIndex('byRoom', 'roomKey', { unique: false });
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

function normalizeRoomKey(roomKey) {
  return String(roomKey || '').trim();
}

/** Save (upsert) an array of messages for a user-scoped room key */
export async function saveMessages(roomKey, messages) {
  const rk = normalizeRoomKey(roomKey);
  if (!rk || !Array.isArray(messages) || messages.length === 0) return;
  try {
    const db = await openDB();
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const slice = messages.slice(-MAX_MSGS_PER_ROOM);
    for (const msg of slice) {
      if (msg?._id && !String(msg._id).startsWith('temp_') && !msg.isOptimistic) {
        store.put({ ...msg, roomKey: rk });
      }
    }
    return new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // IndexedDB unavailable (private browsing, etc.)
  }
}

/** Load the last `limit` messages for a user-scoped room key, sorted oldest -> newest */
export async function loadMessages(roomKey, limit = MAX_MSGS_PER_ROOM) {
  const rk = normalizeRoomKey(roomKey);
  if (!rk) return [];
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const index = tx.objectStore(STORE).index('byRoom');
      const req = index.getAll(IDBKeyRange.only(rk));
      req.onsuccess = () => {
        const all = (req.result || []).sort(
          (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
        );
        resolve(all.slice(-limit));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

/** Append / upsert a single message */
export async function appendMessage(msg, roomKeyOverride = null) {
  if (!msg?._id || String(msg._id).startsWith('temp_') || msg.isOptimistic) return;
  const rk = normalizeRoomKey(roomKeyOverride ?? msg.roomId);
  if (!rk) return;
  try {
    const db = await openDB();
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ ...msg, roomKey: rk });
    return new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}

/** Remove a single cached message by _id */
export async function removeMessage(messageId) {
  if (!messageId) return;
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(String(messageId));
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}

/** Remove all cached messages for a user-scoped room key */
export async function clearRoomMessages(roomKey) {
  const rk = normalizeRoomKey(roomKey);
  if (!rk) return;
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const index = tx.objectStore(STORE).index('byRoom');
      const req = index.openCursor(IDBKeyRange.only(rk));
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}

/** Remove all cached messages across all rooms on logout */
export async function clearAllMessages() {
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
