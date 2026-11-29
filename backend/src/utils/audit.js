const mongoose = require('mongoose');

/**
 * Catat aktivitas ke AuditLog. Tidak pernah melempar error.
 * Jika session diberikan, log ikut transaksi (rollback bila transaksi gagal).
 */
async function audit(req, { action, entity, entityId, reference, details, session } = {}) {
  try {
    const AuditLog = mongoose.model('AuditLog');
    const admin = (req && req.admin) || {};
    const doc = {
      user: admin._id,
      userName: [admin.name, admin.surname].filter(Boolean).join(' ') || admin.email || 'system',
      role: admin.role || 'system',
      action,
      entity,
      entityId: entityId ? String(entityId) : undefined,
      reference,
      details,
      ip: req && ((req.headers && req.headers['x-forwarded-for']) || req.ip),
    };
    if (session) await AuditLog.create([doc], { session });
    else await AuditLog.create(doc);
  } catch (e) {
    console.error('[audit] gagal mencatat:', e.message);
  }
}

module.exports = audit;
