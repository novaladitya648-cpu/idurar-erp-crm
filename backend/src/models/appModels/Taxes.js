const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  removed: { type: Boolean, default: false },
  enabled: { type: Boolean, default: true },
  taxName: { type: String, required: true, trim: true },
  taxValue: { type: Number, required: true, min: 0, max: 100 },
  isDefault: { type: Boolean, default: false },
  created: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Taxes', schema);
