/**
 * Real WebCrypto ECDH P-256 + AES-256-GCM Chat E2EE Engine
 * Stores each user's identity ECDH private key strictly in IndexedDB (never sent to server),
 * publishes the public JWK, and wraps/unwraps per-room 256-bit AES-GCM keys for members.
 */

const DB_NAME = 'elite_chat_e2ee_v1';
const STORE_NAME = 'identity_keys';
const memoryRoomKeys = new Map();

function toBase64(buf) {
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}

function fromBase64(b64) {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function openE2eeDb() {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      return reject(new Error('IndexedDB unavailable'));
    }
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key) {
  try {
    const db = await openE2eeDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbSet(key, val) {
  try {
    const db = await openE2eeDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(val, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

function getSubtleCrypto() {
  return globalThis?.crypto?.subtle || null;
}

function getCryptoApi() {
  return globalThis?.crypto || null;
}

export async function computePublicKeyFingerprint(publicJwk) {
  const subtle = getSubtleCrypto();
  if (!subtle || !publicJwk) return '';
  const canonical = JSON.stringify({ crv: publicJwk.crv, kty: publicJwk.kty, x: publicJwk.x, y: publicJwk.y });
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return hex.slice(0, 60).replace(/[^0-9]/g, (c) => String(c.charCodeAt(0) % 10)).match(/.{1,5}/g)?.join(' ') || hex;
}

/**
 * Loads or generates the user's ECDH P-256 identity keypair from IndexedDB.
 */
export async function ensureIdentityKeypair(userId) {
  const subtle = getSubtleCrypto();
  if (!subtle || !userId) return null;
  const uid = String(userId);
  const existing = await idbGet(`id_${uid}`);
  if (existing?.privateKey && existing?.publicJwk) {
    return existing;
  }
  const keyPair = await subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey', 'deriveBits']
  );
  const publicJwk = await subtle.exportKey('jwk', keyPair.publicKey);
  const privateJwk = await subtle.exportKey('jwk', keyPair.privateKey);
  const privateKey = await subtle.importKey(
    'jwk',
    privateJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveKey']
  );
  const fingerprint = await computePublicKeyFingerprint(publicJwk);
  const record = { publicJwk, privateJwk, privateKey, fingerprint };
  await idbSet(`id_${uid}`, { publicJwk, privateJwk, fingerprint });
  return record;
}

async function getPrivateEcdhKey(identity) {
  const subtle = getSubtleCrypto();
  if (!identity || !subtle) return null;
  if (identity.privateKey instanceof CryptoKey) return identity.privateKey;
  if (identity.privateJwk) {
    return subtle.importKey(
      'jwk',
      identity.privateJwk,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveKey']
    );
  }
  return null;
}

async function deriveSharedAesWrappingKey(myPrivateKey, peerPublicJwk) {
  const subtle = getSubtleCrypto();
  const peerPub = await subtle.importKey(
    'jwk',
    peerPublicJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  return subtle.deriveKey(
    { name: 'ECDH', public: peerPub },
    myPrivateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Resolves (unwraps or generates & wraps) the 256-bit AES-GCM session key for a room.
 */
export async function resolveRoomSessionKey(roomId, myUserId, bundle, onPersistWrappedKeys) {
  const subtle = getSubtleCrypto();
  const cryptoApi = getCryptoApi();
  if (!subtle || !cryptoApi || !roomId) return null;
  const rId = String(roomId);
  if (memoryRoomKeys.has(rId)) return memoryRoomKeys.get(rId);

  const savedRaw = await idbGet(`room_${rId}`);
  if (savedRaw) {
    const imported = await subtle.importKey(
      'raw',
      fromBase64(savedRaw),
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
    memoryRoomKeys.set(rId, imported);
    return imported;
  }

  const identity = await ensureIdentityKeypair(myUserId);
  const myPrivateKey = await getPrivateEcdhKey(identity);
  if (!identity || !myPrivateKey) return null;

  // Try unwrapping room key sent for our userId via ECDH
  const myWrapped = (bundle?.wrappedKeys || []).find((k) => String(k.userId) === String(myUserId));
  if (myWrapped?.wrappedKey && myWrapped?.senderPublicKey) {
    try {
      const [ivB64, cipherB64] = String(myWrapped.wrappedKey).split(':');
      const wrapKey = await deriveSharedAesWrappingKey(myPrivateKey, myWrapped.senderPublicKey);
      const rawRoomBuf = await subtle.decrypt(
        { name: 'AES-GCM', iv: fromBase64(ivB64) },
        wrapKey,
        fromBase64(cipherB64)
      );
      const roomKey = await subtle.importKey(
        'raw',
        rawRoomBuf,
        { name: 'AES-GCM', length: 256 },
        true,
        ['encrypt', 'decrypt']
      );
      await idbSet(`room_${rId}`, toBase64(rawRoomBuf));
      memoryRoomKeys.set(rId, roomKey);
      return roomKey;
    } catch {
      // Fall through to mint fresh room key if sender key rotated
    }
  }

  // Generate fresh 256-bit room key and wrap for all members who published ECDH keys
  const freshRoomKey = await subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
  const rawRoomBuf = await subtle.exportKey('raw', freshRoomKey);
  await idbSet(`room_${rId}`, toBase64(rawRoomBuf));
  memoryRoomKeys.set(rId, freshRoomKey);

  if (Array.isArray(bundle?.members) && onPersistWrappedKeys) {
    const wrappedPayload = [];
    for (const member of bundle.members) {
      if (!member?.publicKey) continue;
      try {
        const wrapKey = await deriveSharedAesWrappingKey(myPrivateKey, member.publicKey);
        const iv = cryptoApi.getRandomValues(new Uint8Array(12));
        const encBuf = await subtle.encrypt({ name: 'AES-GCM', iv }, wrapKey, rawRoomBuf);
        wrappedPayload.push({
          userId: member.userId,
          wrappedKey: `${toBase64(iv)}:${toBase64(encBuf)}`,
          senderPublicKey: identity.publicJwk,
        });
      } catch {
        // Skip member with incompatible JWK
      }
    }
    if (wrappedPayload.length > 0) {
      await onPersistWrappedKeys(wrappedPayload);
    }
  }

  return freshRoomKey;
}

export async function getCachedRoomSessionKey(roomId) {
  const rId = String(roomId || '');
  const subtle = getSubtleCrypto();
  if (!rId || !subtle) return null;
  if (memoryRoomKeys.has(rId)) return memoryRoomKeys.get(rId);
  const savedRaw = await idbGet(`room_${rId}`);
  if (!savedRaw) return null;
  try {
    const imported = await subtle.importKey(
      'raw',
      fromBase64(savedRaw),
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
    memoryRoomKeys.set(rId, imported);
    return imported;
  } catch {
    return null;
  }
}

export async function encryptWithAesGcmKey(plainText, cryptoKey) {
  const cryptoApi = getCryptoApi();
  const subtle = getSubtleCrypto();
  const iv = cryptoApi.getRandomValues(new Uint8Array(12));
  const cipherBuf = await subtle.encrypt(
    { name: 'AES-GCM', iv },
    cryptoKey,
    new TextEncoder().encode(plainText)
  );
  return { iv: toBase64(iv), ciphertext: toBase64(cipherBuf), alg: 'ECDH-P256-AES256' };
}

export async function decryptWithAesGcmKey(encryptedPayload, cryptoKey) {
  const subtle = getSubtleCrypto();
  const plainBuf = await subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(encryptedPayload.iv) },
    cryptoKey,
    fromBase64(encryptedPayload.ciphertext)
  );
  return new TextDecoder().decode(plainBuf);
}
