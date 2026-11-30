const mongoose = require('mongoose');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const handle = require('@/utils/handle');
const HttpError = require('@/utils/httpError');
const audit = require('@/utils/audit');

const PaymentMode = () => mongoose.model('PaymentMode');
const methods = createCRUDController('PaymentMode');

methods.create = handle(async (req, res) => {
  const { name, description, ref, enabled = true, isDefault = false } = req.body || {};
  if (!name) throw new HttpError(400, 'Nama metode pembayaran wajib diisi.');
  if (isDefault) await PaymentMode().updateMany({}, { isDefault: false });
  const result = await PaymentMode().create({ name, description, ref, enabled, isDefault, removed: false });
  await audit(req, { action: 'PAYMENT_MODE_CREATED', entity: 'paymentmode', entityId: result._id, reference: name });
  return res.status(200).json({ success: true, result, message: 'Metode pembayaran berhasil dibuat.' });
});

methods.update = handle(async (req, res) => {
  const { name, description, ref, enabled, isDefault } = req.body || {};
  const doc = await PaymentMode().findOne({ _id: req.params.id, removed: false });
  if (!doc) throw new HttpError(404, 'Metode pembayaran tidak ditemukan.');
  if (isDefault) await PaymentMode().updateMany({ _id: { $ne: doc._id } }, { isDefault: false });
  if (name !== undefined) doc.name = name;
  if (description !== undefined) doc.description = description;
  if (ref !== undefined) doc.ref = ref;
  if (enabled !== undefined) doc.enabled = enabled;
  if (isDefault !== undefined) doc.isDefault = isDefault;
  await doc.save();
  await audit(req, { action: 'PAYMENT_MODE_UPDATED', entity: 'paymentmode', entityId: doc._id, reference: doc.name });
  return res.status(200).json({ success: true, result: doc, message: 'Metode pembayaran berhasil diperbarui.' });
});

module.exports = methods;
