const mongoose = require('mongoose');

const Model = mongoose.model('Invoice');

const { increaseBySettingKey } = require('@/middlewares/settings');
const schema = require('./schemaValidate');
const { computeTotals } = require('@/utils/money');
const { evaluateDiscount } = require('@/utils/discount');
const { nextSettingNumber } = require('@/utils/numbering');
const audit = require('@/utils/audit');

const idOf = (x) => (x && x._id ? x._id : x);

const create = async (req, res) => {
  const { error, value } = schema.validate(req.body);
  if (error) {
    return res.status(400).json({
      success: false,
      result: null,
      message: error.details[0]?.message,
    });
  }

  const role = (req.admin && req.admin.role) || 'owner';
  const verdict = evaluateDiscount(value.discountPercent, role);
  if (!verdict.allowed || verdict.requiresApproval) {
    await audit(req, {
      action: 'DISCOUNT_REJECTED',
      entity: 'invoice',
      reference: `diskon ${value.discountPercent}%`,
      details: { role, limit: verdict.limit },
    });
    return res.status(403).json({
      success: false,
      result: null,
      message: verdict.reason || `Diskon ${value.discountPercent}% melebihi kewenangan role "${role}" (maks ${verdict.limit}%). Invoice ditolak.`,
    });
  }

  const lines = (value.items || []).map((it) => ({
    product: it.product || undefined,
    warehouse: it.warehouse || undefined,
    itemName: it.itemName,
    description: it.description,
    quantity: it.quantity,
    price: it.price,
  }));
  if (!lines.length) {
    return res.status(400).json({ success: false, result: null, message: 'Items cannot be empty' });
  }
  const t = computeTotals(lines, { discountPercent: value.discountPercent, taxRate: value.taxRate });

  const cur = await mongoose.model('Setting').findOne({ settingKey: 'default_currency_code' });

  const doc = {
    createdBy: req.admin._id,
    number: value.number,
    year: value.year,
    date: value.date,
    expiredDate: value.expiredDate,
    client: idOf(value.client),
    status: value.status,
    notes: value.notes,
    content: req.body.content,
    items: t.items,
    taxRate: value.taxRate,
    subTotal: t.subTotal,
    taxTotal: t.taxTotal,
    total: t.total,
    discountPercent: value.discountPercent,
    discountAmount: t.discountAmount,
    currency: (cur && cur.settingValue) || 'IDR',
    paymentStatus: t.total === 0 ? 'paid' : 'unpaid',
  };

  let result;
  let allocated = false;
  try {
    result = await new Model(doc).save();
  } catch (e) {
    if (e && e.code === 11000) {
      // nomor sudah dipakai dokumen lain -> alokasikan nomor baru secara atomik
      doc.number = await nextSettingNumber('last_invoice_number');
      allocated = true;
      result = await new Model(doc).save();
    } else {
      throw e;
    }
  }

  const updateResult = await Model.findOneAndUpdate(
    { _id: result._id },
    { pdf: 'invoice-' + result._id + '.pdf' },
    { new: true }
  ).exec();

  if (!allocated) {
    increaseBySettingKey({ settingKey: 'last_invoice_number' });
  }

  await audit(req, {
    action: 'INVOICE_CREATED',
    entity: 'invoice',
    entityId: result._id,
    reference: `INV-${result.year}-${result.number}`,
    details: { total: result.total, discountPercent: result.discountPercent },
  });

  return res.status(200).json({
    success: true,
    result: updateResult,
    message: allocated
      ? `Invoice created successfully (nomor otomatis disesuaikan menjadi ${doc.number} karena nomor sebelumnya sudah dipakai)`
      : 'Invoice created successfully',
  });
};

module.exports = create;
