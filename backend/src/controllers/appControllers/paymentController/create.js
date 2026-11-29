const mongoose = require('mongoose');

const Payment = mongoose.model('Payment');
const Invoice = mongoose.model('Invoice');

const handle = require('@/utils/handle');
const HttpError = require('@/utils/httpError');
const runInTransaction = require('@/utils/runInTransaction');
const { outstanding, paymentStatusOf, round, num } = require('@/utils/money');
const { nextSettingNumber } = require('@/utils/numbering');
const audit = require('@/utils/audit');

const idOf = (x) => (x && x._id ? x._id : x);

const create = handle(async (req, res) => {
  const amount = Number(req.body.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new HttpError(400, 'Nominal pembayaran harus lebih besar dari 0.');
  }
  if (!req.body.invoice) throw new HttpError(400, 'Invoice wajib dipilih.');
  const modeId = req.body.paymentMode;
  if (modeId && !mongoose.isValidObjectId(modeId)) throw new HttpError(400, 'Metode pembayaran tidak valid.');

  const out = await runInTransaction(async (session) => {
    const inv = await Invoice.findOne({ _id: idOf(req.body.invoice), removed: false }).session(session);
    if (!inv) throw new HttpError(404, 'Invoice tidak ditemukan.');
    if (inv.status === 'cancelled') throw new HttpError(409, 'Invoice sudah dibatalkan.');

    if (modeId) {
      const pm = await mongoose.model('PaymentMode').findOne({ _id: modeId, removed: false }).session(session);
      if (!pm) throw new HttpError(404, 'Metode pembayaran tidak ditemukan.');
    }

    const due = outstanding(inv);
    if (due <= 0) throw new HttpError(409, 'Invoice sudah lunas, tidak ada sisa piutang.');
    const excess = round(Math.max(0, amount - due));

    const number = await nextSettingNumber('last_payment_number', { session });
    const [payment] = await Payment.create(
      [
        {
          number,
          createdBy: req.admin._id,
          client: idOf(inv.client),
          invoice: inv._id,
          date: req.body.date || new Date(),
          amount,
          excessAmount: excess,
          paymentMode: modeId || undefined,
          currency: inv.currency,
          ref: req.body.ref,
          description: req.body.description,
        },
      ],
      { session }
    );

    inv.credit = round(num(inv.credit) + amount);
    inv.refundedAmount = round(num(inv.refundedAmount) + excess);
    inv.payment.push(payment._id);
    inv.paymentStatus = paymentStatusOf(inv);
    inv.updated = new Date();
    await inv.save({ session });

    if (excess > 0) {
      await mongoose
        .model('Client')
        .updateOne({ _id: idOf(inv.client) }, { $inc: { creditBalance: excess } }, { session });
    }

    await audit(req, {
      action: 'PAYMENT_RECORDED',
      entity: 'payment',
      entityId: payment._id,
      reference: `PAY-${number}`,
      details: { invoice: inv.number, amount, applied: round(amount - excess), excess, status: inv.paymentStatus },
      session,
    });

    return { payment, invoice: inv, excess, due };
  });

  return res.status(200).json({
    success: true,
    result: out.payment,
    message:
      out.excess > 0
        ? `Pembayaran tercatat. Kelebihan bayar ${out.excess} dicatat sebagai saldo kredit pelanggan.`
        : out.invoice.paymentStatus === 'paid'
        ? 'Pembayaran tercatat. Invoice LUNAS.'
        : `Pembayaran parsial tercatat. Sisa piutang: ${round(out.due - amount)}.`,
  });
});

module.exports = create;
