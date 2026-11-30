const mongoose = require('mongoose');

const Payment = mongoose.model('Payment');
const Invoice = mongoose.model('Invoice');

const handle = require('@/utils/handle');
const HttpError = require('@/utils/httpError');
const runInTransaction = require('@/utils/runInTransaction');
const { paymentStatusOf, round, num } = require('@/utils/money');
const audit = require('@/utils/audit');

const idOf = (x) => (x && x._id ? x._id : x);

const remove = handle(async (req, res) => {
  const result = await runInTransaction(async (session) => {
    const prev = await Payment.findOne({ _id: req.params.id, removed: false }).session(session);
    if (!prev) throw new HttpError(404, 'No document found ');

    const inv = await Invoice.findOne({ _id: idOf(prev.invoice) }).session(session);
    if (!inv) throw new HttpError(404, 'Invoice pembayaran tidak ditemukan.');

    const excess = num(prev.excessAmount);
    if (excess > 0) {
      const client = await mongoose.model('Client').findOne({ _id: idOf(inv.client) }).session(session);
      if (!client || num(client.creditBalance) < excess) {
        throw new HttpError(409, 'Saldo kredit pelanggan dari kelebihan bayar ini sudah terpakai, pembayaran tidak dapat dihapus.');
      }
      await mongoose
        .model('Client')
        .updateOne({ _id: client._id }, { $inc: { creditBalance: -excess } }, { session });
    }

    inv.credit = round(num(inv.credit) - prev.amount);
    inv.refundedAmount = round(num(inv.refundedAmount) - excess);
    inv.payment.pull(prev._id);
    inv.paymentStatus = paymentStatusOf(inv);
    inv.updated = new Date();
    await inv.save({ session });

    const removed = await Payment.findOneAndUpdate(
      { _id: prev._id },
      { $set: { removed: true } },
      { new: true, session }
    );

    await audit(req, {
      action: 'PAYMENT_DELETED',
      entity: 'payment',
      entityId: prev._id,
      reference: `PAY-${prev.number}`,
      details: { amount: prev.amount, invoice: inv.number },
      session,
    });
    return removed;
  });

  return res.status(200).json({ success: true, result, message: 'Successfully Deleted the document ' });
});

module.exports = remove;
