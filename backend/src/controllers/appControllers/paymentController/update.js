const mongoose = require('mongoose');

const Payment = mongoose.model('Payment');
const Invoice = mongoose.model('Invoice');

const handle = require('@/utils/handle');
const HttpError = require('@/utils/httpError');
const runInTransaction = require('@/utils/runInTransaction');
const { outstanding, paymentStatusOf, round, num } = require('@/utils/money');
const audit = require('@/utils/audit');

const idOf = (x) => (x && x._id ? x._id : x);

const update = handle(async (req, res) => {
  const result = await runInTransaction(async (session) => {
    const prev = await Payment.findOne({ _id: req.params.id, removed: false }).session(session);
    if (!prev) throw new HttpError(404, 'No document found ');
    if (num(prev.excessAmount) > 0) {
      throw new HttpError(
        409,
        'Pembayaran dengan kelebihan bayar tidak dapat diedit. Hapus lalu catat ulang agar saldo kredit tetap benar.'
      );
    }
    const newAmount = req.body.amount !== undefined ? Number(req.body.amount) : prev.amount;
    if (!Number.isFinite(newAmount) || newAmount <= 0) {
      throw new HttpError(400, 'Nominal pembayaran harus lebih besar dari 0.');
    }

    const inv = await Invoice.findOne({ _id: idOf(prev.invoice), removed: false }).session(session);
    if (!inv) throw new HttpError(404, 'Invoice pembayaran tidak ditemukan.');

    const delta = round(newAmount - prev.amount);
    const room = outstanding(inv);
    if (delta > room + 0.004) {
      throw new HttpError(409, `Nominal maksimum untuk pembayaran ini adalah ${round(prev.amount + room)}.`);
    }

    inv.credit = round(num(inv.credit) + delta);
    inv.paymentStatus = paymentStatusOf(inv);
    inv.updated = new Date();
    await inv.save({ session });

    const modeId = req.body.paymentMode ? idOf(req.body.paymentMode) : prev.paymentMode && idOf(prev.paymentMode);
    const updated = await Payment.findOneAndUpdate(
      { _id: req.params.id, removed: false },
      {
        $set: {
          date: req.body.date || prev.date,
          amount: newAmount,
          paymentMode: modeId,
          ref: req.body.ref,
          description: req.body.description,
          updated: new Date(),
        },
      },
      { new: true, session }
    );

    await audit(req, {
      action: 'PAYMENT_UPDATED',
      entity: 'payment',
      entityId: prev._id,
      reference: `PAY-${prev.number}`,
      details: { from: prev.amount, to: newAmount, status: inv.paymentStatus },
      session,
    });
    return updated;
  });

  return res.status(200).json({ success: true, result, message: 'Successfully updated the Payment ' });
});

module.exports = update;
