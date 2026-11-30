const mongoose = require('mongoose');

const quoteSchema = new mongoose.Schema({
  removed: { type: Boolean, default: false },
  createdBy: { type: mongoose.Schema.ObjectId, ref: 'Admin', required: true },
  code: { type: String },
  number: { type: Number, required: true },
  year: { type: Number, required: true },
  date: { type: Date, required: true },
  expiredDate: { type: Date, required: true },
  client: { type: mongoose.Schema.ObjectId, ref: 'Client', required: true },
  items: [
    {
      product: { type: mongoose.Schema.ObjectId, ref: 'Product' },
      warehouse: { type: mongoose.Schema.ObjectId, ref: 'Warehouse' },
      sku: { type: String },
      itemName: { type: String, required: true },
      description: { type: String },
      costPrice: { type: Number, default: 0 },
      quantity: { type: Number, required: true, min: 1 },
      price: { type: Number, required: true, min: 0 },
      total: { type: Number, required: true },
    },
  ],
  taxRate: { type: Number, default: 0 },
  subTotal: { type: Number, default: 0 },
  discountPercent: { type: Number, default: 0 },
  discountAmount: { type: Number, default: 0 },
  taxTotal: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  currency: { type: String, default: 'NA', uppercase: true },
  // persetujuan diskon di atas kewenangan pembuat
  approvalStatus: {
    type: String,
    enum: ['not_required', 'pending', 'approved', 'rejected'],
    default: 'not_required',
  },
  approvedBy: { type: mongoose.Schema.ObjectId, ref: 'Admin' },
  approvedAt: { type: Date },
  status: {
    type: String,
    enum: ['draft', 'pending', 'sent', 'accepted', 'declined', 'cancelled', 'converted'],
    default: 'draft',
  },
  salesOrder: { type: mongoose.Schema.ObjectId, ref: 'SalesOrder' },
  notes: { type: String },
  updated: { type: Date, default: Date.now },
  created: { type: Date, default: Date.now },
});

quoteSchema.index({ year: 1, number: 1 }, { unique: true, partialFilterExpression: { removed: false } });

module.exports = mongoose.model('Quote', quoteSchema);
