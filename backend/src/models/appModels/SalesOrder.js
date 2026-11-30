const mongoose = require('mongoose');

const salesOrderSchema = new mongoose.Schema({
  removed: { type: Boolean, default: false },
  createdBy: { type: mongoose.Schema.ObjectId, ref: 'Admin', required: true },
  code: { type: String, required: true },
  number: { type: Number, required: true },
  year: { type: Number, required: true },
  date: { type: Date, default: Date.now },
  client: { type: mongoose.Schema.ObjectId, ref: 'Client', required: true },
  quote: { type: mongoose.Schema.ObjectId, ref: 'Quote' },
  quoteCode: { type: String },
  items: [
    {
      product: { type: mongoose.Schema.ObjectId, ref: 'Product', required: true },
      warehouse: { type: mongoose.Schema.ObjectId, ref: 'Warehouse', required: true },
      sku: { type: String },
      itemName: { type: String, required: true },
      description: { type: String },
      costPrice: { type: Number, default: 0 },
      quantity: { type: Number, required: true, min: 1 },
      price: { type: Number, required: true, min: 0 },
      total: { type: Number, required: true },
      reservedQty: { type: Number, default: 0, min: 0 },
      deliveredQty: { type: Number, default: 0, min: 0 },
      returnedQty: { type: Number, default: 0, min: 0 },
    },
  ],
  discountPercent: { type: Number, default: 0 },
  discountAmount: { type: Number, default: 0 },
  taxRate: { type: Number, default: 0 },
  subTotal: { type: Number, default: 0 },
  taxTotal: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  approvalStatus: {
    type: String,
    enum: ['not_required', 'pending', 'approved', 'rejected'],
    default: 'not_required',
  },
  status: {
    type: String,
    enum: ['CONFIRMED', 'BACKORDER', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED'],
    default: 'CONFIRMED',
  },
  notes: { type: String },
  updated: { type: Date, default: Date.now },
  created: { type: Date, default: Date.now },
});

salesOrderSchema.index({ code: 1 }, { unique: true });

module.exports = mongoose.model('SalesOrder', salesOrderSchema);
