const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  removed: { type: Boolean, default: false },
  enabled: { type: Boolean, default: true },
  name: { type: String, required: true, trim: true },
  description: { type: String },
  ref: { type: String },
  isDefault: { type: Boolean, default: false },
  created: { type: Date, default: Date.now },
});

module.exports = mongoose.model('PaymentMode', schema);
