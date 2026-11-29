const mongoose = require('mongoose');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const { paginatedList, readOne } = require('@/utils/listHelper');
const handle = require('@/utils/handle');
const HttpError = require('@/utils/httpError');
const sales = require('@/services/salesService');

const SalesOrder = () => mongoose.model('SalesOrder');
const POPULATE = ['client', 'items.product', 'items.warehouse'];

const methods = createCRUDController('SalesOrder');

const blocked = handle(async () => {
  throw new HttpError(405, 'Sales Order dibuat lewat konversi Quote dan dikelola lewat aksi khusus (reservasi, kirim, batal).');
});
methods.create = blocked;
methods.update = blocked;
methods.delete = blocked;

methods.read = handle((req, res) => readOne(SalesOrder(), req, res, { populate: POPULATE }));
methods.list = handle((req, res) =>
  paginatedList(SalesOrder(), req, res, { populate: ['client'], filterable: ['status'] })
);
methods.listAll = handle(async (req, res) => {
  const result = await SalesOrder().find({ removed: false }).sort({ created: -1 }).populate('client').limit(500);
  return res.status(200).json({ success: true, result, message: 'Successfully found all documents' });
});

methods.summary = handle(async (req, res) => {
  const rows = await SalesOrder().aggregate([
    { $match: { removed: false } },
    { $group: { _id: '$status', count: { $sum: 1 }, total: { $sum: '$total' } } },
  ]);
  return res.status(200).json({ success: true, result: rows, message: 'Ringkasan sales order' });
});

methods.reserve = handle(async (req, res) => {
  const mode = String((req.body && req.body.mode) || 'partial');
  const out = await sales.reserveOrder(req, req.params.id, mode);
  return res.status(200).json({
    success: true,
    result: out.so,
    shortages: out.shortages,
    transfers: out.transfers,
    message: out.shortages.length ? 'Reservasi ulang dilakukan, sebagian item masih backorder.' : 'Seluruh item berhasil direservasi.',
  });
});

methods.deliver = handle(async (req, res) => {
  const { items, note } = req.body || {};
  const out = await sales.deliverOrder(req, req.params.id, items, note);
  return res.status(200).json({
    success: true,
    result: { salesOrder: out.so, delivery: out.delivery },
    message: `Pengiriman ${out.delivery.code} berhasil dicatat dan stok berkurang.`,
  });
});

methods.cancel = handle(async (req, res) => {
  const out = await sales.cancelOrder(req, req.params.id);
  return res.status(200).json({
    success: true,
    result: out.so,
    message: `Sales Order ${out.so.code} dibatalkan dan reservasi stok dilepas.`,
  });
});

module.exports = methods;
