// Fungsi murni untuk perhitungan uang (mudah diuji).
const round = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const num = (n) => (Number.isFinite(Number(n)) ? Number(n) : 0);

/**
 * Hitung total dokumen penjualan.
 * subTotal = sum(qty*harga); diskon = subTotal*persen; pajak dihitung SETELAH diskon.
 */
function computeTotals(items = [], { discountPercent = 0, taxRate = 0 } = {}) {
  const lines = items.map((it) => ({
    ...it,
    total: round(num(it.quantity) * num(it.price)),
  }));
  const subTotal = round(lines.reduce((a, l) => a + l.total, 0));
  const discountAmount = round((subTotal * num(discountPercent)) / 100);
  const taxableAmount = round(subTotal - discountAmount);
  const taxTotal = round((taxableAmount * num(taxRate)) / 100);
  const total = round(taxableAmount + taxTotal);
  return { items: lines, subTotal, discountAmount, taxableAmount, taxTotal, total };
}

/** Jumlah tagihan bersih setelah diskon legacy & retur. */
function dueAmount(inv) {
  return round(num(inv.total) - num(inv.discount) - num(inv.returnedAmount));
}

/** Uang yang benar-benar dipegang perusahaan untuk invoice ini. */
function effectivePaid(inv) {
  return round(num(inv.credit) - num(inv.refundedAmount));
}

/** Sisa piutang (tidak pernah negatif). */
function outstanding(inv) {
  return Math.max(0, round(dueAmount(inv) - effectivePaid(inv)));
}

function paymentStatusOf(inv) {
  const due = dueAmount(inv);
  const paid = effectivePaid(inv);
  if (due <= 0.004) return 'paid';
  if (round(due - paid) <= 0.004) return 'paid';
  if (paid > 0.004) return 'partially';
  return 'unpaid';
}

module.exports = { round, num, computeTotals, dueAmount, effectivePaid, outstanding, paymentStatusOf };
