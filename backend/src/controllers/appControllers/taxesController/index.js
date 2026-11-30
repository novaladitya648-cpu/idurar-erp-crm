const mongoose = require('mongoose');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const handle = require('@/utils/handle');
const HttpError = require('@/utils/httpError');
const audit = require('@/utils/audit');

const Taxes = () => mongoose.model('Taxes');
const methods = createCRUDController('Taxes');

methods.create = handle(async (req, res) => {
  const { taxName, taxValue, enabled = true, isDefault = false } = req.body || {};
  if (!taxName || taxValue === undefined || taxValue === null) {
    throw new HttpError(400, 'Nama pajak dan nilai pajak wajib diisi.');
  }
  if (isDefault) await Taxes().updateMany({}, { isDefault: false });
  const result = await Taxes().create({ taxName, taxValue, enabled, isDefault, removed: false });
  await audit(req, { action: 'TAX_CREATED', entity: 'taxes', entityId: result._id, reference: taxName });
  return res.status(200).json({ success: true, result, message: 'Pajak berhasil dibuat.' });
});

methods.update = handle(async (req, res) => {
  const { taxName, taxValue, enabled, isDefault } = req.body || {};
  const doc = await Taxes().findOne({ _id: req.params.id, removed: false });
  if (!doc) throw new HttpError(404, 'Pajak tidak ditemukan.');
  if (isDefault) await Taxes().updateMany({ _id: { $ne: doc._id } }, { isDefault: false });
  if (taxName !== undefined) doc.taxName = taxName;
  if (taxValue !== undefined) doc.taxValue = taxValue;
  if (enabled !== undefined) doc.enabled = enabled;
  if (isDefault !== undefined) doc.isDefault = isDefault;
  await doc.save();
  await audit(req, { action: 'TAX_UPDATED', entity: 'taxes', entityId: doc._id, reference: doc.taxName });
  return res.status(200).json({ success: true, result: doc, message: 'Pajak berhasil diperbarui.' });
});

module.exports = methods;
