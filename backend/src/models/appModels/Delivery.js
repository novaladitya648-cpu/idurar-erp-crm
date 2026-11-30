const mongoose = require('mongoose');

const deliverySchema = new mongoose.Schema({
  removed: { type: Boolean, default: false },
  createdBy: { type: mongoose.Schema.ObjectId, ref: 'Admin', required: true },
  code: { type: String, required: true },
  number: { type: Number, required: true },
  year: { type: Number, required: true },
  date: { type: Date, default: Date.now },
  salesOrder: { type: mongoose.Schema.ObjectId, ref: 'SalesOrder', required: true },
  salesOrderCode: { type: String },
  client: { type: mongoose.Schema.ObjectId, ref: 'Client', required: true },
  items: [
    {
      orderItem: { type: mongoose.Schema.ObjectId, required: true },
      product: { type: mongoose.Schema.ObjectId, ref: 'Product', required: true },
      warehouse: { type: mongoose.Schema.ObjectId, ref: 'Warehouse', required: true },
      sku: { type: String },
      itemName: { type: String },
      quantity: { type: Number, required: true, min: 1 },
      price: { type: Number, required: true },
      costPrice: { type: Number, default: 0 },
    },
  ],
  status: { type: String, enum: ['DELIVERED'], default: 'DELIVERED' },
  invoice: { type: mongoose.Schema.ObjectId, ref: 'Invoice' },
  note: { type: String },
  created: { type: Date, default: Date.now },
});

deliverySchema.index({ code: 1 }, { unique: true });

module.exports = mongoose.model('Delivery', deliverySchema);
