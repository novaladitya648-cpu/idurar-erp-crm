const mongoose = require('mongoose');

const Model = mongoose.model('Invoice');

const schema = require('./schemaValidate');
const { computeTotals, paymentStatusOf } = require('@/utils/money');
const { evaluateDiscount } = require('@/utils/discount');
const audit = require('@/utils/audit');

const update = async (req, res) => {
  const { error, value } = schema.validate(req.body);
  if (error) {
    return res.status(400).json({
      success: false,
      result: null,
      message: error.details[0]?.message,
    });
  }

  const previous = await Model.findOne({ _id: req.params.id, removed: false });
  if (!previous) {
    return res.status(404).json({ success: false, result: null, message: 'No document found ' });
  }

  const locked = !!previous.salesOrder || (previous.returnedAmount || 0) > 0;
  const updates = {
    date: value.date,
    expiredDate: value.expiredDate,
    status: value.status,
    notes: value.notes,
    updated: new Date(),
    pdf: 'invoice-' + req.params.id + '.pdf',
  };

  if (!locked) {
    const role = (req.admin && req.admin.role) || 'owner';
    const pct = req.body.discountPercent !== undefined ? value.discountPercent : previous.discountPercent || 0;
    const verdict = evaluateDiscount(pct, role);
    if (!verdict.allowed || verdict.requiresApproval) {
      return res.status(403).json({
        success: false,
        result: null,
        message: verdict.reason || `Diskon ${pct}% melebihi kewenangan role "${role}" (maks ${verdict.limit}%).`,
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
    const t = computeTotals(lines, { discountPercent: pct, taxRate: value.taxRate });
    Object.assign(updates, {
      items: t.items,
      taxRate: value.taxRate,
      subTotal: t.subTotal,
      taxTotal: t.taxTotal,
      total: t.total,
      discountPercent: pct,
      discountAmount: t.discountAmount,
    });
    updates.paymentStatus = paymentStatusOf({
      total: t.total,
      discount: previous.discount,
      returnedAmount: previous.returnedAmount,
      credit: previous.credit,
      refundedAmount: previous.refundedAmount,
    });
  }

  const result = await Model.findOneAndUpdate({ _id: req.params.id, removed: false }, { $set: updates }, { new: true }).exec();

  await audit(req, {
    action: 'INVOICE_UPDATED',
    entity: 'invoice',
    entityId: req.params.id,
    reference: `INV-${previous.year}-${previous.number}`,
    details: { locked, total: result.total },
  });

  return res.status(200).json({
    success: true,
    result,
    message: locked
      ? 'Invoice terkait Delivery/Retur: hanya tanggal, status, dan catatan yang diperbarui (item terkunci).'
      : 'we update this document ',
  });
};

module.exports = update;
