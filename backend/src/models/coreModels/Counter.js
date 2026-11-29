const mongoose = require('mongoose');

// Penghitung nomor dokumen atomik (SO, DO, retur, quote, ...)
const counterSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  seq: { type: Number, default: 0 },
});

module.exports = mongoose.model('Counter', counterSchema);
