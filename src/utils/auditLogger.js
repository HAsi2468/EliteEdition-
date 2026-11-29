const db = require('../db/models');

/**
 * Non-blocking audit log writer for login history, user/permission changes,
 * and persistent task/security events (preserved even after target deletion).
 */
async function recordAuditLog({
  req = null,
  category = 'SYSTEM',
  action = 'EVENT',
  actor = null,
  targetType = '',
  targetId = '',
  targetLabel = '',
  companyEntity = '',
  allowedCompanies = [],
  details = {},
} = {}) {
  try {
    if (!db.AuditLog) return;
    const u = actor || req?.user || {};
    const rawIp =
      req?.headers?.['x-forwarded-for']?.split(',')?.[0]?.trim() ||
      req?.ip ||
      req?.connection?.remoteAddress ||
      '';
    const ua = req?.headers?.['user-agent'] ? String(req.headers['user-agent']).slice(0, 220) : '';

    const actorId = u._id || u.id || null;
    const companies =
      Array.isArray(allowedCompanies) && allowedCompanies.length > 0
        ? allowedCompanies
        : Array.isArray(u.allowedCompanies)
        ? u.allowedCompanies
        : [];

    await db.AuditLog.create({
      category,
      action,
      actorId: actorId || undefined,
      actorName: u.name || u.username || u.email || 'System',
      actorEmail: u.email || '',
      actorRole: u.isMainAdmin ? 'main_admin' : u.role || '',
      targetType: String(targetType || ''),
      targetId: targetId ? String(targetId) : '',
      targetLabel: String(targetLabel || '').slice(0, 240),
      companyEntity: String(companyEntity || ''),
      allowedCompanies: companies,
      details: details || {},
      ipAddress: String(rawIp || '').slice(0, 80),
      userAgent: ua,
    });
  } catch (err) {
    // Never break the primary API flow on audit failure
    console.warn('[auditLogger] Failed to write audit entry:', err.message);
  }
}

module.exports = { recordAuditLog };
