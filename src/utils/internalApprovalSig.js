const crypto = require('crypto');

function getSigningSecret() {
  return process.env.JWT_SECRET || 'elite-internal-approval-fallback';
}

function signInternalApproval(approvalId) {
  const idStr = String(approvalId || '').trim();
  const ts = String(Date.now());
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`approval-executor:${idStr}:${ts}`)
    .digest('hex');
  return { id: idStr, ts, sig };
}

function isValidInternalApprovalRequest(req) {
  if (!req) return false;
  if (req.isApprovalExecution === true) return true;

  const ip = req.ip || req.connection?.remoteAddress || '';
  const isLoopback =
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip === '::ffff:127.0.0.1' ||
    req.connection?.remoteAddress === '127.0.0.1';
  if (!isLoopback) return false;

  const headers = req.headers || {};
  if (
    headers['x-approval-execution'] !== 'true' ||
    headers['x-internal-service'] !== 'approval-executor'
  ) {
    return false;
  }

  const idStr = String(headers['x-approval-id'] || '').trim();
  const ts = String(headers['x-approval-ts'] || '').trim();
  const providedSig = String(headers['x-internal-approval-sig'] || '').trim();
  if (!idStr || !ts || !providedSig) return false;

  const ageMs = Math.abs(Date.now() - Number(ts));
  if (!Number.isFinite(ageMs) || ageMs > 120000) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`approval-executor:${idStr}:${ts}`)
    .digest('hex');

  if (providedSig.length !== expectedSig.length) return false;
  try {
    return crypto.timingSafeEqual(
      Buffer.from(providedSig, 'utf8'),
      Buffer.from(expectedSig, 'utf8')
    );
  } catch {
    return false;
  }
}

module.exports = {
  signInternalApproval,
  isValidInternalApprovalRequest,
};
