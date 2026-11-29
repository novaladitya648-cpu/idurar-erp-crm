const mongoose = require('mongoose');

const salesReturnSchema = new mongoose.Schema({
  removed: { type: Boolean, default: false },
  createdBy: { type: mongoose.Schema.ObjectId, ref: 'Admin', required: true },
  code: { type: String, required: true },
  number: { type: Number, required: true },
  year: { type: Number, required: true },
  date: { type: Date, default: Date.now },
  invoice: { type: mongoose.Schema.ObjectId, ref: 'Invoice', required: true },
  salesOrder: { type: mongoose.Schema.ObjectId, ref: 'SalesOrder' },
  client: { type: mongoose.Schema.ObjectId, ref: 'Client', required: true },
  items: [
    {
      invoiceItem: { type: mongoose.Schema.ObjectId, required: true },
      product: { type: mongoose.Schema.ObjectId, ref: 'Product' },
      warehouse: { type: mongoose.Schema.ObjectId, ref: 'Warehouse' },
      sku: { type: String },
      itemName: { type: String },
      quantity: { type: Number, required: true, min: 1 },
      unitValue: { type: Number, default: 0 },
      value: { type: Number, default: 0 },
      reason: { type: String },
      condition: { type: String, enum: ['good', 'damaged'], default: 'good' },
      restocked: { type: Boolean, default: false },
    },
  ],
  totalValue: { type: Number, default: 0 },
  appliedToInvoice: { type: Number, default: 0 },
  excessValue: { type: Number, default: 0 },
  settlement: { type: String, enum: ['credit', 'refund'], default: 'credit' },
  status: { type: String, enum: ['COMPLETED'], default: 'COMPLETED' },
  notes: { type: String },
  created: { type: Date, default: Date.now },
});

salesReturnSchema.index({ code: 1 }, { unique: true });

module.exports = mongoose.model('SalesReturn', salesReturnSchema);
