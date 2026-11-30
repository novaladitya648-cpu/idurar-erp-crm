const mongoose = require('mongoose');
const handle = require('@/utils/handle');
const { round } = require('@/utils/money');

const M = (n) => mongoose.model(n);

// ekspresi Mongo: sisa piutang sebuah invoice (tidak negatif)
const OUTSTANDING_EXPR = {
  $max: [
    0,
    {
      $subtract: [
        {
          $subtract: [
            { $subtract: ['$total', { $ifNull: ['$discount', 0] }] },
            { $ifNull: ['$returnedAmount', 0] },
          ],
        },
        { $subtract: [{ $ifNull: ['$credit', 0] }, { $ifNull: ['$refundedAmount', 0] }] },
      ],
    },
  ],
};

const DEFINITIONS = [
  {
    kpi: 'Penjualan Bersih',
    formula: 'SUM(Invoice.total - Invoice.returnedAmount) untuk invoice tidak dihapus',
    source: 'Koleksi invoices (dibuat dari Delivery atau manual)',
  },
  {
    kpi: 'Penjualan Bulan Ini',
    formula: 'Penjualan Bersih untuk invoice dengan date >= tanggal 1 bulan berjalan',
    source: 'invoices.date',
  },
  {
    kpi: 'Piutang Belum Dilunasi',
    formula: 'SUM(MAX(0, total - discount - returnedAmount - (credit - refundedAmount)))',
    source: 'invoices (credit = total pembayaran, refundedAmount = kelebihan/retur yang dikembalikan)',
  },
  {
    kpi: 'Piutang Jatuh Tempo',
    formula: 'Piutang Belum Dilunasi untuk invoice dengan expiredDate < sekarang',
    source: 'invoices.expiredDate',
  },
  {
    kpi: 'Margin Kotor',
    formula: 'SUM((qty - returnedQty) x (harga x (1 - diskon%) - HPP)) untuk item yang memiliki HPP',
    source: 'invoices.items (costPrice disalin dari Product saat Quote dibuat)',
  },
  {
    kpi: 'Stok Fisik / Reservasi / Tersedia',
    formula: 'SUM(physicalQty), SUM(reservedQty), SUM(availableQty = physical - reserved)',
    source: 'stockbalances',
  },
  {
    kpi: 'Stok Menipis',
    formula: 'Produk dengan SUM(availableQty semua gudang) <= Product.minStock',
    source: 'stockbalances + products',
  },
  {
    kpi: 'Pemenuhan Pesanan',
    formula: 'SUM(deliveredQty) / SUM(quantity) untuk Sales Order tidak dibatalkan',
    source: 'salesorders.items',
  },
  {
    kpi: 'Konversi Quote',
    formula: 'Jumlah Quote berstatus converted / total Quote',
    source: 'quotes',
  },
  {
    kpi: 'Kinerja Gudang',
    formula: 'SUM(qty pengiriman) per gudang',
    source: 'deliveries.items',
  },
];

const summary = handle(async (req, res) => {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  // tandai invoice jatuh tempo
  await M('Invoice').updateMany(
    { removed: false, paymentStatus: { $ne: 'paid' }, expiredDate: { $lt: now }, isOverdue: { $ne: true } },
    { $set: { isOverdue: true } }
  );
  await M('Invoice').updateMany(
    { removed: false, $or: [{ paymentStatus: 'paid' }, { expiredDate: { $gte: now } }], isOverdue: true },
    { $set: { isOverdue: false } }
  );

  const [salesAgg] = await M('Invoice').aggregate([
    { $match: { removed: false } },
    {
      $group: {
        _id: null,
        invoices: { $sum: 1 },
        gross: { $sum: '$total' },
        returned: { $sum: { $ifNull: ['$returnedAmount', 0] } },
        net: { $sum: { $subtract: ['$total', { $ifNull: ['$returnedAmount', 0] }] } },
        month: {
          $sum: {
            $cond: [{ $gte: ['$date', monthStart] }, { $subtract: ['$total', { $ifNull: ['$returnedAmount', 0] }] }, 0],
          },
        },
      },
    },
  ]);

  const [arAgg] = await M('Invoice').aggregate([
    { $match: { removed: false } },
    { $project: { out: OUTSTANDING_EXPR, expiredDate: 1 } },
    {
      $group: {
        _id: null,
        receivable: { $sum: '$out' },
        openInvoices: { $sum: { $cond: [{ $gt: ['$out', 0.004] }, 1, 0] } },
        overdue: { $sum: { $cond: [{ $lt: ['$expiredDate', now] }, '$out', 0] } },
        overdueCount: {
          $sum: { $cond: [{ $and: [{ $lt: ['$expiredDate', now] }, { $gt: ['$out', 0.004] }] }, 1, 0] },
        },
      },
    },
  ]);

  const [marginAgg] = await M('Invoice').aggregate([
    { $match: { removed: false } },
    { $unwind: '$items' },
    { $match: { 'items.costPrice': { $exists: true, $ne: null } } },
    {
      $project: {
        qty: { $subtract: ['$items.quantity', { $ifNull: ['$items.returnedQty', 0] }] },
        net: { $multiply: ['$items.price', { $subtract: [1, { $divide: [{ $ifNull: ['$discountPercent', 0] }, 100] }] }] },
        cost: '$items.costPrice',
      },
    },
    {
      $group: {
        _id: null,
        revenue: { $sum: { $multiply: ['$qty', '$net'] } },
        cost: { $sum: { $multiply: ['$qty', '$cost'] } },
      },
    },
  ]);

  const [stockAgg] = await M('StockBalance').aggregate([
    { $match: { removed: false } },
    {
      $group: {
        _id: null,
        physical: { $sum: '$physicalQty' },
        reserved: { $sum: '$reservedQty' },
        available: { $sum: '$availableQty' },
      },
    },
  ]);

  const perWarehouse = await M('StockBalance').aggregate([
    { $match: { removed: false } },
    {
      $group: {
        _id: '$warehouse',
        physical: { $sum: '$physicalQty' },
        reserved: { $sum: '$reservedQty' },
        available: { $sum: '$availableQty' },
      },
    },
    { $lookup: { from: 'warehouses', localField: '_id', foreignField: '_id', as: 'wh' } },
    { $unwind: { path: '$wh', preserveNullAndEmptyArrays: true } },
    { $project: { _id: 0, code: '$wh.code', name: '$wh.name', city: '$wh.city', physical: 1, reserved: 1, available: 1 } },
    { $sort: { code: 1 } },
  ]);

  const lowStock = await M('StockBalance').aggregate([
    { $match: { removed: false } },
    { $group: { _id: '$product', available: { $sum: '$availableQty' } } },
    { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'p' } },
    { $unwind: '$p' },
    { $match: { 'p.removed': false } },
    { $match: { $expr: { $lte: ['$available', { $ifNull: ['$p.minStock', 0] }] } } },
    { $project: { _id: 0, sku: '$p.sku', name: '$p.name', available: 1, minStock: '$p.minStock' } },
    { $sort: { available: 1 } },
    { $limit: 10 },
  ]);

  const orderStatus = await M('SalesOrder').aggregate([
    { $match: { removed: false } },
    { $group: { _id: '$status', count: { $sum: 1 }, total: { $sum: '$total' } } },
  ]);

  const [fulfil] = await M('SalesOrder').aggregate([
    { $match: { removed: false, status: { $ne: 'CANCELLED' } } },
    { $unwind: '$items' },
    { $group: { _id: null, ordered: { $sum: '$items.quantity' }, delivered: { $sum: '$items.deliveredQty' } } },
  ]);

  const warehousePerformance = await M('Delivery').aggregate([
    { $match: { removed: false } },
    { $unwind: '$items' },
    { $group: { _id: '$items.warehouse', deliveredQty: { $sum: '$items.quantity' }, deliveries: { $addToSet: '$_id' } } },
    { $lookup: { from: 'warehouses', localField: '_id', foreignField: '_id', as: 'wh' } },
    { $unwind: { path: '$wh', preserveNullAndEmptyArrays: true } },
    { $project: { _id: 0, code: '$wh.code', city: '$wh.city', deliveredQty: 1, deliveries: { $size: '$deliveries' } } },
    { $sort: { deliveredQty: -1 } },
  ]);

  const quoteAgg = await M('Quote').aggregate([
    { $match: { removed: false } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  const quoteTotal = quoteAgg.reduce((a, q) => a + q.count, 0);
  const quoteConverted = (quoteAgg.find((q) => q._id === 'converted') || {}).count || 0;
  const pendingApprovals = await M('Quote').countDocuments({ removed: false, approvalStatus: 'pending' });

  const revenue = (marginAgg && marginAgg.revenue) || 0;
  const cost = (marginAgg && marginAgg.cost) || 0;

  return res.status(200).json({
    success: true,
    result: {
      generatedAt: now,
      sales: {
        invoices: (salesAgg && salesAgg.invoices) || 0,
        gross: round((salesAgg && salesAgg.gross) || 0),
        returned: round((salesAgg && salesAgg.returned) || 0),
        net: round((salesAgg && salesAgg.net) || 0),
        thisMonth: round((salesAgg && salesAgg.month) || 0),
      },
      receivables: {
        outstanding: round((arAgg && arAgg.receivable) || 0),
        openInvoices: (arAgg && arAgg.openInvoices) || 0,
        overdue: round((arAgg && arAgg.overdue) || 0),
        overdueInvoices: (arAgg && arAgg.overdueCount) || 0,
      },
      margin: {
        revenue: round(revenue),
        cost: round(cost),
        grossMargin: round(revenue - cost),
        percent: revenue > 0 ? round(((revenue - cost) / revenue) * 100) : 0,
      },
      stock: {
        physical: (stockAgg && stockAgg.physical) || 0,
        reserved: (stockAgg && stockAgg.reserved) || 0,
        available: (stockAgg && stockAgg.available) || 0,
        perWarehouse,
        lowStock,
      },
      orders: {
        byStatus: orderStatus,
        ordered: (fulfil && fulfil.ordered) || 0,
        delivered: (fulfil && fulfil.delivered) || 0,
        fulfillmentPercent:
          fulfil && fulfil.ordered > 0 ? round((fulfil.delivered / fulfil.ordered) * 100) : 0,
        warehousePerformance,
      },
      quotes: {
        total: quoteTotal,
        converted: quoteConverted,
        conversionPercent: quoteTotal > 0 ? round((quoteConverted / quoteTotal) * 100) : 0,
        pendingApprovals,
      },
      definitions: DEFINITIONS,
    },
    message: 'Ringkasan KPI',
  });
});

const PHYSICAL_TYPES = ['IN', 'OUT', 'ADJUSTMENT', 'TRANSFER_IN', 'TRANSFER_OUT', 'RETURN'];
const RESERVE_TYPES = ['RESERVE', 'RELEASE'];
const eq = (a, b) => Math.abs(Number(a) - Number(b)) < 0.005;

const reconciliation = handle(async (req, res) => {
  const checks = [];

  // 1. saldo stok vs buku besar mutasi
  const ledger = await M('StockLedger').aggregate([
    { $match: { removed: false } },
    {
      $group: {
        _id: { product: '$product', warehouse: '$warehouse' },
        physical: { $sum: { $cond: [{ $in: ['$type', PHYSICAL_TYPES] }, '$qtyChange', 0] } },
        reservedNeg: { $sum: { $cond: [{ $in: ['$type', RESERVE_TYPES] }, '$qtyChange', 0] } },
      },
    },
  ]);
  const ledgerMap = new Map(ledger.map((l) => [`${l._id.product}|${l._id.warehouse}`, l]));
  const balances = await M('StockBalance').find({ removed: false }).lean();
  const stockMismatch = [];
  const seen = new Set();
  const key = (b) => `${b.product && b.product._id ? b.product._id : b.product}|${b.warehouse && b.warehouse._id ? b.warehouse._id : b.warehouse}`;
  for (const b of balances) {
    const k = key(b);
    seen.add(k);
    const l = ledgerMap.get(k) || { physical: 0, reservedNeg: 0 };
    const expectedReserved = -l.reservedNeg;
    if (!eq(b.physicalQty, l.physical) || !eq(b.reservedQty, expectedReserved) || !eq(b.availableQty, b.physicalQty - b.reservedQty)) {
      stockMismatch.push({
        ref: k,
        saldo: { physical: b.physicalQty, reserved: b.reservedQty, available: b.availableQty },
        ledger: { physical: l.physical, reserved: expectedReserved },
      });
    }
  }
  for (const [k, l] of ledgerMap.entries()) {
    if (!seen.has(k) && (l.physical !== 0 || l.reservedNeg !== 0)) {
      stockMismatch.push({ ref: k, saldo: null, ledger: { physical: l.physical, reserved: -l.reservedNeg } });
    }
  }
  checks.push({
    name: 'Saldo stok = buku besar mutasi',
    description: 'physical = SUM(IN, OUT, ADJUSTMENT, TRANSFER, RETURN); reserved = -SUM(RESERVE, RELEASE); available = physical - reserved',
    source: 'stockbalances vs stockledgers',
    checked: balances.length,
    mismatches: stockMismatch,
    ok: stockMismatch.length === 0,
  });

  // 2. qty terkirim di Sales Order vs Delivery
  const orders = await M('SalesOrder').find({ removed: false }).lean();
  const deliveries = await M('Delivery').find({ removed: false }).lean();
  const deliveredMap = new Map();
  for (const d of deliveries) {
    for (const i of d.items) {
      const k = String(i.orderItem);
      deliveredMap.set(k, (deliveredMap.get(k) || 0) + i.quantity);
    }
  }
  const delMismatch = [];
  let itemCount = 0;
  for (const o of orders) {
    for (const i of o.items) {
      itemCount += 1;
      const sum = deliveredMap.get(String(i._id)) || 0;
      if (sum !== i.deliveredQty) {
        delMismatch.push({ ref: `${o.code} / ${i.sku}`, order: i.deliveredQty, deliveries: sum });
      }
      if (i.deliveredQty > i.quantity) delMismatch.push({ ref: `${o.code} / ${i.sku}`, issue: 'deliveredQty melebihi quantity' });
    }
  }
  checks.push({
    name: 'Qty terkirim Sales Order = total Delivery',
    description: 'SalesOrder.items.deliveredQty harus sama dengan SUM(Delivery.items.quantity) per item',
    source: 'salesorders vs deliveries',
    checked: itemCount,
    mismatches: delMismatch,
    ok: delMismatch.length === 0,
  });

  // 3. pembayaran vs saldo kredit invoice
  const invoices = await M('Invoice').find({ removed: false }).lean();
  const pays = await M('Payment').aggregate([
    { $match: { removed: false } },
    { $group: { _id: '$invoice', total: { $sum: '$amount' } } },
  ]);
  const payMap = new Map(pays.map((p) => [String(p._id), p.total]));
  const payMismatch = [];
  for (const inv of invoices) {
    const sum = payMap.get(String(inv._id)) || 0;
    if (!eq(sum, inv.credit || 0)) {
      payMismatch.push({ ref: `INV-${inv.year}-${inv.number}`, invoiceCredit: inv.credit || 0, payments: sum });
    }
    const due = (inv.total || 0) - (inv.discount || 0) - (inv.returnedAmount || 0);
    const eff = (inv.credit || 0) - (inv.refundedAmount || 0);
    if (eff - due > 0.005) {
      payMismatch.push({ ref: `INV-${inv.year}-${inv.number}`, issue: 'pembayaran efektif melebihi tagihan', due, paid: eff });
    }
  }
  checks.push({
    name: 'Kredit invoice = total pembayaran',
    description: 'Invoice.credit harus sama dengan SUM(Payment.amount); pembayaran efektif tidak boleh melebihi tagihan bersih',
    source: 'invoices vs payments',
    checked: invoices.length,
    mismatches: payMismatch,
    ok: payMismatch.length === 0,
  });

  // 4. invoice vs delivery
  const invDelMismatch = [];
  const deliveryById = new Map(deliveries.map((d) => [String(d._id), d]));
  let linked = 0;
  for (const inv of invoices) {
    if (!inv.delivery) continue;
    linked += 1;
    const d = deliveryById.get(String(inv.delivery));
    if (!d) {
      invDelMismatch.push({ ref: `INV-${inv.year}-${inv.number}`, issue: 'Delivery tidak ditemukan' });
      continue;
    }
    const dq = d.items.reduce((a, i) => a + i.quantity, 0);
    const iq = inv.items.reduce((a, i) => a + i.quantity, 0);
    if (dq !== iq) invDelMismatch.push({ ref: `INV-${inv.year}-${inv.number}`, invoiceQty: iq, deliveryQty: dq });
  }
  checks.push({
    name: 'Qty invoice = qty pengiriman',
    description: 'Total qty item invoice yang berasal dari Delivery harus sama dengan qty Delivery',
    source: 'invoices vs deliveries',
    checked: linked,
    mismatches: invDelMismatch,
    ok: invDelMismatch.length === 0,
  });

  // 5. retur
  const returns = await M('SalesReturn').find({ removed: false }).lean();
  const retMap = new Map();
  for (const r of returns) {
    for (const i of r.items) {
      const k = String(i.invoiceItem);
      retMap.set(k, (retMap.get(k) || 0) + i.quantity);
    }
  }
  const retMismatch = [];
  let retItems = 0;
  for (const inv of invoices) {
    for (const i of inv.items) {
      const sum = retMap.get(String(i._id)) || 0;
      if (sum || i.returnedQty) {
        retItems += 1;
        if (sum !== (i.returnedQty || 0)) {
          retMismatch.push({ ref: `INV-${inv.year}-${inv.number} / ${i.itemName}`, invoice: i.returnedQty || 0, returns: sum });
        }
        if ((i.returnedQty || 0) > i.quantity) {
          retMismatch.push({ ref: `INV-${inv.year}-${inv.number} / ${i.itemName}`, issue: 'retur melebihi qty invoice' });
        }
      }
    }
  }
  checks.push({
    name: 'Qty retur invoice = total dokumen retur',
    description: 'Invoice.items.returnedQty harus sama dengan SUM(SalesReturn.items.quantity); tidak boleh melebihi qty tagihan',
    source: 'invoices vs salesreturns',
    checked: retItems,
    mismatches: retMismatch,
    ok: retMismatch.length === 0,
  });

  return res.status(200).json({
    success: true,
    result: { ok: checks.every((c) => c.ok), generatedAt: new Date(), checks },
    message: 'Rekonsiliasi selesai',
  });
});

module.exports = { summary, reconciliation };
