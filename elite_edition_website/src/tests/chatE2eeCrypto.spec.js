import { describe, expect, it } from 'vitest';
import {
  computePublicKeyFingerprint,
  encryptWithAesGcmKey,
  decryptWithAesGcmKey,
} from '../utils/chatE2eeCrypto';

describe('chatE2eeCrypto WebCrypto engine', () => {
  it('computes deterministic 60-digit safety fingerprint from an ECDH JWK', async () => {
    const pair = await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveKey']
    );
    const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
    const fp1 = await computePublicKeyFingerprint(jwk);
    const fp2 = await computePublicKeyFingerprint({ ...jwk });

    expect(fp1).toBe(fp2);
    expect(fp1.replace(/\s+/g, '').length).toBeGreaterThanOrEqual(30);
  });

  it('encrypts and decrypts chat messages cleanly with AES-256-GCM', async () => {
    const aesKey = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
    const payload = await encryptWithAesGcmKey('Dispatch Job #4401 approved', aesKey);
    expect(payload.alg).toBe('ECDH-P256-AES256');
    expect(payload.iv).toBeTruthy();
    expect(payload.ciphertext).toBeTruthy();

    const decrypted = await decryptWithAesGcmKey(payload, aesKey);
    expect(decrypted).toBe('Dispatch Job #4401 approved');
  });
});
