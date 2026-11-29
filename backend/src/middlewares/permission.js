const mongoose = require('mongoose');
const { matrix } = require('../config/permissions');

/**
 * Middleware hak akses berbasis role. guard('quote:create')
 */
const guard = (key) => (req, res, next) => {
  const roles = matrix[key];
  if (!roles) return next();
  const admin = req.admin;
  if (!admin) {
    return res.status(401).json({ success: false, result: null, message: 'Silakan login terlebih dahulu.' });
  }
  const role = admin.role || 'owner';
  if (roles.includes(role)) return next();

  // catat percobaan akses yang ditolak (bukti kontrol akses)
  try {
    const AuditLog = mongoose.model('AuditLog');
    AuditLog.create({
      user: admin._id,
      userName: [admin.name, admin.surname].filter(Boolean).join(' ') || admin.email,
      role,
      action: 'ACCESS_DENIED',
      entity: key.split(':')[0],
      reference: key,
      details: { allowedRoles: roles },
    }).catch(() => {});
  } catch (e) {
    /* abaikan */
  }

  return res.status(403).json({
    success: false,
    result: null,
    message: `Akses ditolak: role "${role}" tidak berwenang untuk aksi ${key}.${
      roles.length ? ` Role yang diizinkan: ${roles.join(', ')}.` : ' Aksi ini hanya dilakukan oleh sistem.'
    }`,
  });
};

module.exports = guard;
