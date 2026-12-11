const { describe, it } = require('node:test');
const assert = require('node:assert');
const {
  normalizeR2Reference,
  addReferenceValue
} = require('../schedule/chatOrphanCleanupScheduler');

describe('Chat Orphan R2 Cleanup Key Normalization', () => {
  it('matches URL-encoded WhatsApp filenames (%20) against unencoded R2 object keys', () => {
    const storedUrl =
      'https://pub-66cb4aaa7dca442893dd7569e70ff7bd.r2.dev/Chat/ChatSignatured_Copy/WhatsApp%20Image%202026-12-05%20at%204.35.01%20PM-1796469312998-139766645.jpeg';
    const r2ObjectKey =
      'Chat/ChatSignatured_Copy/WhatsApp Image 2026-12-05 at 4.35.01 PM-1796469312998-139766645.jpeg';

    const referencedKeys = new Set();
    const referencedBasenames = new Set();
    addReferenceValue(storedUrl, referencedKeys, referencedBasenames);

    const objNorm = normalizeR2Reference(r2ObjectKey);
    const encodedKey = encodeURI(r2ObjectKey).replace(/^\/+/, '').toLowerCase();

    const isReferenced =
      referencedKeys.has(objNorm.decodedKey) ||
      referencedKeys.has(objNorm.rawKey) ||
      referencedKeys.has(encodedKey) ||
      referencedBasenames.has(objNorm.baseName);

    assert.strictEqual(isReferenced, true);
  });

  it('matches arrays of signedCopy.images and ignores non-URL data URIs', () => {
    const referencedKeys = new Set();
    const referencedBasenames = new Set();

    addReferenceValue(
      [
        'https://pub-66cb4aaa7dca442893dd7569e70ff7bd.r2.dev/Chat/ChatPurchase_Bill_Copy/Bill%20(1)-123.jpg?v=1',
        'data:image/png;base64,AAAA'
      ],
      referencedKeys,
      referencedBasenames
    );

    const objNorm = normalizeR2Reference('Chat/ChatPurchase_Bill_Copy/Bill (1)-123.jpg');
    assert.strictEqual(referencedKeys.has(objNorm.decodedKey), true);
    assert.strictEqual(referencedKeys.size, 2); // decoded + raw from URL, data URI skipped
  });
});
