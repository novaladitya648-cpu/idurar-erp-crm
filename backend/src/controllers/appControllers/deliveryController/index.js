const mongoose = require('mongoose');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const { paginatedList, readOne } = require('@/utils/listHelper');
const handle = require('@/utils/handle');
const HttpError = require('@/utils/httpError');
const sales = require('@/services/salesService');

const Delivery = () => mongoose.model('Delivery');
const POPULATE = ['client', 'invoice', 'items.warehouse'];

const methods = createCRUDController('Delivery');

const blocked = handle(async () => {
  throw new HttpError(405, 'Delivery dibuat lewat aksi "Kirim Barang" pada Sales Order.');
});
methods.create = blocked;
methods.update = blocked;
methods.delete = blocked;

methods.read = handle((req, res) => readOne(Delivery(), req, res, { populate: POPULATE }));
methods.list = handle((req, res) => paginatedList(Delivery(), req, res, { populate: POPULATE }));
methods.listAll = handle(async (req, res) => {
  const result = await Delivery().find({ removed: false }).sort({ created: -1 }).populate(POPULATE).limit(500);
  return res.status(200).json({ success: true, result, message: 'Successfully found all documents' });
});

methods.invoice = handle(async (req, res) => {
  const out = await sales.invoiceFromDelivery(req, req.params.id, req.body && req.body.termDays);
  return res.status(200).json({
    success: true,
    result: out.invoice,
    message: `Invoice #${out.invoice.number} berhasil dibuat dari pengiriman ${out.delivery.code}.`,
  });
});

module.exports = methods;
