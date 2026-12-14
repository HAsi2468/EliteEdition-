const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { ChatRoom, ChatMessage, ChatUserPreference } = require('../db/models/chat.model');
const communicationRouter = require('../routes/v1/communication.route');

test.after(async () => {
  try { await mongoose.disconnect(); } catch (_) {}
});

test('ChatRoom schema includes WhatsApp admin restrictions and ECDH wrapped key fields', () => {
  const paths = ChatRoom.schema.paths;
  assert.ok(paths.onlyAdminsCanSend);
  assert.ok(paths.onlyAdminsEditSettings);
  assert.ok(paths.slowModeSec);
  assert.ok(paths.groupAdmins);
  assert.ok(paths.e2eeWrappedKeys);
});

test('ChatMessage schema includes Keep-in-Chat, forwardCount, and live location metadata fields', () => {
  const paths = ChatMessage.schema.paths;
  assert.ok(paths.isKept);
  assert.ok(paths.keptBy);
  assert.ok(paths.forwardCount);
  assert.ok(paths['locationMeta.lastUpdatedAt'] || ChatMessage.schema.path('locationMeta'));
});

test('ChatUserPreference schema includes favorites, custom filter lists, custom stickers, and ECDH key fields', () => {
  const paths = ChatUserPreference.schema.paths;
  assert.ok(paths.favoriteRoomIds);
  assert.ok(paths.customLists);
  assert.ok(paths.customStickers);
  assert.ok(paths.favoriteStickers);
  assert.ok(paths.recentStickers);
  assert.ok(paths.e2eePublicKey);
  assert.ok(paths.e2eeFingerprint);
});

test('communicationRouter exposes Keep, Media Gallery, Live Location, and E2EE key routes', () => {
  const registered = communicationRouter.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      methods: Object.keys(layer.route.methods),
    }));

  const hasRoute = (path, method) =>
    registered.some((r) => r.path === path && r.methods.includes(method));

  assert.equal(hasRoute('/messages/:messageId/keep', 'post'), true);
  assert.equal(hasRoute('/groups/:groupId/media-gallery', 'get'), true);
  assert.equal(hasRoute('/messages/:messageId/location', 'patch'), true);
  assert.equal(hasRoute('/e2ee/public-key', 'put'), true);
  assert.equal(hasRoute('/groups/:groupId/e2ee-keys', 'get'), true);
  assert.equal(hasRoute('/groups/:groupId/e2ee-keys', 'post'), true);
});
