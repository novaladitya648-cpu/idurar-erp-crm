const mongoose = require('mongoose');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const handle = require('@/utils/handle');
const HttpError = require('@/utils/httpError');
const runInTransaction = require('@/utils/runInTransaction');
const audit = require('@/utils/audit');
const stock = require('@/services/stockService');
const { matrix } = require('@/config/permissions');

const methods = createCRUDController('StockBalance');

const MANUAL_TYPES = ['IN', 'OUT', 'TRANSFER', 'ADJUSTMENT'];

/** POST /stock/movement  { type, product, warehouse, targetWarehouse, qty, notes, referenceNumber } */
methods.recordMovement = handle(async (req, res) => {
  const b = req.body || {};
  const product = b.productId || b.product;
  const warehouse = b.warehouseId || b.warehouse || b.sourceWarehouseId;
  const target = b.targetWarehouseId || b.targetWarehouse || b.destinationWarehouseId;
  const type = String(b.type || '').toUpperCase().trim();

  if (!product || !warehouse || !type) {
    throw new HttpError(400, 'Field product, warehouse, dan type wajib diisi.');
  }
  if (!MANUAL_TYPES.includes(type)) {
    throw new HttpError(400, `Tipe mutasi manual harus salah satu dari: ${MANUAL_TYPES.join(', ')}. RESERVE/RELEASE/RETURN hanya lewat proses penjualan.`);
  }
  if (type === 'ADJUSTMENT') {
    const roles = matrix['stock:adjustment'] || [];
    const role = (req.admin && req.admin.role) || 'owner';
    if (!roles.includes(role)) {
      throw new HttpError(403, `Penyesuaian stok (stock opname) hanya boleh oleh: ${roles.join(', ')}.`);
    }
  }

  const [p, w] = await Promise.all([
    mongoose.model('Product').findOne({ _id: product, removed: false }),
    mongoose.model('Warehouse').findOne({ _id: warehouse, removed: false }),
  ]);
  if (!p) throw new HttpError(404, 'Produk tidak ditemukan.');
  if (!w) throw new HttpError(404, 'Gudang tidak ditemukan.');

  const ref = {
    referenceType: b.referenceType,
    referenceNumber: b.referenceNumber || `${type}-${Date.now()}`,
    notes: b.notes,
    admin: req.admin,
  };

  const result = await runInTransaction(async (session) => {
    if (type === 'IN') return stock.receive(session, { product, warehouse, qty: b.qty, type: 'IN', ...ref, referenceType: ref.referenceType || 'GOODS_RECEIPT' });
    if (type === 'OUT') return stock.issue(session, { product, warehouse, qty: b.qty, type: 'OUT', ...ref, referenceType: ref.referenceType || 'MANUAL_OUT' });
    if (type === 'TRANSFER') {
      if (!target) throw new HttpError(400, 'Untuk TRANSFER, gudang tujuan wajib diisi.');
      return stock.transfer(session, { product, from: warehouse, to: target, qty: b.qty, ...ref });
    }
    return stock.adjust(session, { product, warehouse, target: b.qty, ...ref });
  });

  await audit(req, {
    action: `STOCK_${type}`,
    entity: 'stock',
    reference: ref.referenceNumber,
    details: { sku: p.sku, warehouse: w.code, target, qty: b.qty },
  });

  return res.status(200).json({
    success: true,
    result,
    message: `Mutasi stok (${type}) ${p.sku} berhasil dicatat.`,
  });
});

/** GET /stock/ledger */
methods.listLedger = handle(async (req, res) => {
  const { warehouse, product, type, referenceNumber, limit = 100 } = req.query;
  const filter = { removed: false };
  if (warehouse) filter.warehouse = warehouse;
  if (product) filter.product = product;
  if (type) filter.type = String(type).toUpperCase().trim();
  if (referenceNumber) {
    const esc = String(referenceNumber).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.referenceNumber = { $regex: esc, $options: 'i' };
  }
  const items = await mongoose
    .model('StockLedger')
    .find(filter)
    .sort({ created: -1 })
    .limit(Math.min(Math.max(Number(limit) || 100, 1), 500));
  return res.status(200).json({ success: true, result: items, message: 'Berhasil mengambil riwayat mutasi stok.' });
});

/** GET /stock/summary */
methods.summary = handle(async (req, res) => {
  const { warehouse, product, lowStockOnly } = req.query;
  const filter = {};
  if (warehouse) filter.warehouse = warehouse;
  if (product) filter.product = product;
  let balances = await mongoose.model('StockBalance').find(filter).sort({ updated: -1 });
  if (String(lowStockOnly).toLowerCase() === 'true') {
    balances = balances.filter((b) => Number(b.availableQty || 0) <= Number((b.product && b.product.minStock) ?? 0));
  }
  const sum = (k) => balances.reduce((a, b) => a + Number(b[k] || 0), 0);
  return res.status(200).json({
    success: true,
    result: {
      totals: {
        records: balances.length,
        physicalQty: sum('physicalQty'),
        reservedQty: sum('reservedQty'),
        availableQty: sum('availableQty'),
      },
      balances,
    },
    message: 'Berhasil mengambil ringkasan saldo stok.',
  });
});

/** POST /stock/check  { items:[{product, quantity, warehouse?}] } -> peringatan stok kurang */
methods.check = handle(async (req, res) => {
  const items = (req.body && req.body.items) || [];
  if (!Array.isArray(items) || !items.length) throw new HttpError(400, 'Items wajib diisi.');
  const rows = [];
  for (const it of items) {
    if (!it.product) continue;
    const prod = await mongoose.model('Product').findOne({ _id: it.product, removed: false });
    if (!prod) continue;
    const list = await stock.availabilityOf(null, it.product);
    const total = list.reduce((a, w) => a + w.available, 0);
    const qty = Number(it.quantity) || 0;
    const chosen = it.warehouse ? list.find((w) => String(w.warehouse) === String(it.warehouse)) : list[0];
    const atChosen = chosen ? chosen.available : 0;
    rows.push({
      product: prod._id,
      sku: prod.sku,
      itemName: prod.name,
      requested: qty,
      totalAvailable: total,
      availableAtWarehouse: atChosen,
      warehouse: chosen ? chosen.code : null,
      sufficientAtWarehouse: atChosen >= qty,
      sufficientInNetwork: total >= qty,
      warehouses: list,
      advice:
        atChosen >= qty
          ? 'Stok cukup.'
          : total >= qty
          ? 'Stok di gudang terpilih kurang, tetapi cukup jika ditransfer dari gudang lain.'
          : 'Stok seluruh gudang tidak cukup: penuhi sebagian (backorder) atau tunggu pengadaan.',
    });
  }
  return res.status(200).json({ success: true, result: rows, message: 'Pengecekan stok selesai.' });
});

module.exports = methods;
