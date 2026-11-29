const mongoose = require('mongoose');

const Model = mongoose.model('Invoice');
const Payment = mongoose.model('Payment');
const audit = require('@/utils/audit');

const remove = async (req, res) => {
  const inv = await Model.findOne({ _id: req.params.id, removed: false });
  if (!inv) {
    return res.status(404).json({ success: false, result: null, message: 'No document found ' });
  }

  const paymentCount = await Payment.countDocuments({ invoice: inv._id, removed: false });
  if (paymentCount > 0 || (inv.credit || 0) > 0 || (inv.returnedAmount || 0) > 0) {
    return res.status(409).json({
      success: false,
      result: null,
      message:
        'Invoice yang sudah memiliki pembayaran atau retur tidak dapat dihapus (menjaga jejak transaksi). Gunakan retur/koreksi.',
    });
  }

  const result = await Model.findOneAndUpdate(
    { _id: req.params.id },
    { $set: { removed: true } },
    { new: true }
  ).exec();

  // bebaskan Delivery agar bisa ditagih ulang
  await mongoose.model('Delivery').updateOne({ invoice: inv._id }, { $unset: { invoice: 1 } });

  await audit(req, {
    action: 'INVOICE_DELETED',
    entity: 'invoice',
    entityId: inv._id,
    reference: `INV-${inv.year}-${inv.number}`,
  });

  return res.status(200).json({
    success: true,
    result,
    message: 'Successfully Deleted the document ',
  });
};

module.exports = remove;
