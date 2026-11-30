const mongoose = require('mongoose');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const { paginatedList, readOne } = require('@/utils/listHelper');
const handle = require('@/utils/handle');
const HttpError = require('@/utils/httpError');
const sales = require('@/services/salesService');

const SalesReturn = () => mongoose.model('SalesReturn');
const POPULATE = ['client', 'invoice'];

const methods = createCRUDController('SalesReturn');

methods.create = handle(async (req, res) => {
  const out = await sales.createReturn(req, req.body);
  return res.status(200).json({
    success: true,
    result: out.ret,
    message: `Retur ${out.ret.code} dicatat. Nilai retur: ${out.ret.totalValue}, mengurangi piutang: ${out.ret.appliedToInvoice}, ${
      out.ret.settlement === 'credit' ? 'menjadi kredit pelanggan' : 'dikembalikan ke pelanggan'
    }: ${out.ret.excessValue}.`,
  });
});

const blocked = handle(async () => {
  throw new HttpError(405, 'Retur yang sudah dicatat tidak dapat diubah atau dihapus (jejak audit).');
});
methods.update = blocked;
methods.delete = blocked;

methods.read = handle((req, res) => readOne(SalesReturn(), req, res, { populate: POPULATE }));
methods.list = handle((req, res) => paginatedList(SalesReturn(), req, res, { populate: POPULATE }));

module.exports = methods;
