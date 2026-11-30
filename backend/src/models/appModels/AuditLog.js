const mongoose = require('mongoose');

// Jejak audit: siapa melakukan apa, kapan, pada dokumen apa. Tidak dapat diubah/dihapus lewat API.
const schema = new mongoose.Schema({
  removed: { type: Boolean, default: false },
  user: { type: mongoose.Schema.ObjectId, ref: 'Admin' },
  userName: { type: String },
  role: { type: String },
  action: { type: String, required: true, index: true },
  entity: { type: String, index: true },
  entityId: { type: String },
  reference: { type: String },
  details: { type: mongoose.Schema.Types.Mixed },
  ip: { type: String },
  created: { type: Date, default: Date.now, index: true },
});

module.exports = mongoose.model('AuditLog', schema);
