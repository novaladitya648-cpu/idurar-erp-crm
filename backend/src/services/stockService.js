const mongoose = require('mongoose');
const HttpError = require('../utils/httpError');

const SB = () => mongoose.model('StockBalance');
const SL = () => mongoose.model('StockLedger');
const WH = () => mongoose.model('Warehouse');

const posQty = (qty) => {
  const n = Number(qty);
  if (!Number.isFinite(n) || n <= 0) throw new HttpError(400, 'Qty harus berupa angka lebih besar dari 0.');
  return n;
};

async function writeLedger(session, d) {
  const [doc] = await SL().create(
    [
      {
        product: d.product,
        warehouse: d.warehouse,
        type: d.type,
        qtyChange: d.qtyChange,
        balanceAfter: Math.max(0, d.balanceAfter),
        referenceType: d.referenceType || 'MANUAL',
        referenceNumber: d.referenceNumber,
        notes: d.notes,
        ...(d.admin && d.admin._id ? { createdBy: d.admin._id } : {}),
      },
    ],
    { session }
  );
  return doc;
}

async function getBalance(session, product, warehouse) {
  return SB().findOne({ product, warehouse }).session(session);
}

/** Stok masuk (IN / RETURN / TRANSFER_IN). */
async function receive(session, { product, warehouse, qty, type = 'IN', ...ref }) {
  const q = posQty(qty);
  const bal = await SB().findOneAndUpdate(
    { product, warehouse },
    {
      $inc: { physicalQty: q, availableQty: q },
      $set: { updated: new Date() },
      $setOnInsert: { reservedQty: 0, removed: false },
    },
    { new: true, upsert: true, session, setDefaultsOnInsert: true }
  );
  const ledger = await writeLedger(session, {
    ...ref,
    product,
    warehouse,
    type,
    qtyChange: q,
    balanceAfter: bal.physicalQty,
  });
  return { balance: bal, ledger };
}

/** Stok keluar langsung dari stok tersedia (OUT / TRANSFER_OUT). Gagal jika tidak cukup. */
async function issue(session, { product, warehouse, qty, type = 'OUT', ...ref }) {
  const q = posQty(qty);
  const bal = await SB().findOneAndUpdate(
    { product, warehouse, availableQty: { $gte: q } },
    { $inc: { physicalQty: -q, availableQty: -q }, $set: { updated: new Date() } },
    { new: true, session }
  );
  if (!bal) {
    const cur = await getBalance(session, product, warehouse);
    throw new HttpError(
      409,
      `Stok tidak mencukupi. Tersedia: ${cur ? cur.availableQty : 0}, diminta: ${q}.`,
      { available: cur ? cur.availableQty : 0, requested: q }
    );
  }
  const ledger = await writeLedger(session, {
    ...ref,
    product,
    warehouse,
    type,
    qtyChange: -q,
    balanceAfter: bal.physicalQty,
  });
  return { balance: bal, ledger };
}

/** Reservasi stok (atomik). Mengembalikan balance, atau null jika stok tersedia tidak cukup. */
async function tryReserve(session, { product, warehouse, qty, ...ref }) {
  const q = posQty(qty);
  const bal = await SB().findOneAndUpdate(
    { product, warehouse, availableQty: { $gte: q } },
    { $inc: { reservedQty: q, availableQty: -q }, $set: { updated: new Date() } },
    { new: true, session }
  );
  if (!bal) return null;
  await writeLedger(session, {
    ...ref,
    product,
    warehouse,
    type: 'RESERVE',
    qtyChange: -q,
    balanceAfter: bal.physicalQty,
    referenceType: ref.referenceType || 'SALES_RESERVATION',
  });
  return bal;
}

/** Lepas reservasi. */
async function release(session, { product, warehouse, qty, ...ref }) {
  const q = posQty(qty);
  const bal = await SB().findOneAndUpdate(
    { product, warehouse, reservedQty: { $gte: q } },
    { $inc: { reservedQty: -q, availableQty: q }, $set: { updated: new Date() } },
    { new: true, session }
  );
  if (!bal) {
    throw new HttpError(409, 'Qty reservasi di gudang lebih kecil dari qty yang akan dilepas.');
  }
  await writeLedger(session, {
    ...ref,
    product,
    warehouse,
    type: 'RELEASE',
    qtyChange: q,
    balanceAfter: bal.physicalQty,
    referenceType: ref.referenceType || 'RELEASE_RESERVATION',
  });
  return bal;
}

/** Pengiriman barang yang sudah direservasi: fisik berkurang, reservasi berkurang. */
async function deliverReserved(session, { product, warehouse, qty, ...ref }) {
  const q = posQty(qty);
  const bal = await SB().findOneAndUpdate(
    { product, warehouse, reservedQty: { $gte: q }, physicalQty: { $gte: q } },
    { $inc: { physicalQty: -q, reservedQty: -q }, $set: { updated: new Date() } },
    { new: true, session }
  );
  if (!bal) {
    throw new HttpError(409, 'Stok reservasi/fisik di gudang tidak cukup untuk pengiriman ini.');
  }
  await writeLedger(session, {
    product,
    warehouse,
    type: 'RELEASE',
    qtyChange: q,
    balanceAfter: bal.physicalQty + q,
    referenceType: ref.referenceType || 'DELIVERY',
    referenceNumber: ref.referenceNumber,
    notes: 'Reservasi dikonversi menjadi pengiriman',
    admin: ref.admin,
  });
  await writeLedger(session, {
    product,
    warehouse,
    type: 'OUT',
    qtyChange: -q,
    balanceAfter: bal.physicalQty,
    referenceType: ref.referenceType || 'DELIVERY',
    referenceNumber: ref.referenceNumber,
    notes: ref.notes || 'Pengiriman barang ke pelanggan',
    admin: ref.admin,
  });
  return bal;
}

/** Transfer antar-gudang (dua ledger, satu transaksi). */
async function transfer(session, { product, from, to, qty, ...ref }) {
  if (String(from) === String(to)) {
    throw new HttpError(400, 'Gudang tujuan transfer harus berbeda dari gudang asal.');
  }
  const dest = await WH().findOne({ _id: to, removed: false }).session(session);
  const src = await WH().findOne({ _id: from, removed: false }).session(session);
  if (!dest || !src) throw new HttpError(404, 'Gudang asal/tujuan tidak ditemukan.');
  const note = ref.notes || `Transfer ${src.code} -> ${dest.code}`;
  const out = await issue(session, {
    product,
    warehouse: from,
    qty,
    type: 'TRANSFER_OUT',
    ...ref,
    referenceType: ref.referenceType || 'STOCK_TRANSFER',
    notes: note,
  });
  const inn = await receive(session, {
    product,
    warehouse: to,
    qty,
    type: 'TRANSFER_IN',
    ...ref,
    referenceType: ref.referenceType || 'STOCK_TRANSFER',
    notes: note,
  });
  return { out, in: inn };
}

/** Penyesuaian stok fisik (stock opname). target = saldo fisik baru. */
async function adjust(session, { product, warehouse, target, ...ref }) {
  const t = Number(target);
  if (!Number.isFinite(t) || t < 0) throw new HttpError(400, 'Target saldo fisik harus angka >= 0.');
  const cur = await getBalance(session, product, warehouse);
  const physical = cur ? cur.physicalQty : 0;
  const reserved = cur ? cur.reservedQty : 0;
  if (t < reserved) {
    throw new HttpError(409, `Saldo fisik tidak boleh lebih kecil dari stok yang direservasi (${reserved}).`);
  }
  const diff = t - physical;
  const bal = await SB().findOneAndUpdate(
    { product, warehouse },
    {
      $set: { physicalQty: t, availableQty: t - reserved, updated: new Date() },
      $setOnInsert: { reservedQty: 0, removed: false },
    },
    { new: true, upsert: true, session, setDefaultsOnInsert: true }
  );
  const ledger = await writeLedger(session, {
    ...ref,
    product,
    warehouse,
    type: 'ADJUSTMENT',
    qtyChange: diff,
    balanceAfter: bal.physicalQty,
    referenceType: ref.referenceType || 'STOCK_OPNAME',
  });
  return { balance: bal, ledger, previous: physical, diff };
}

/** Ketersediaan produk di semua gudang. */
async function availabilityOf(session, productId) {
  const rows = await SB()
    .find({ product: productId })
    .populate('warehouse')
    .session(session || null);
  return rows
    .filter((r) => r.warehouse)
    .map((r) => ({
      warehouse: r.warehouse._id,
      code: r.warehouse.code,
      name: r.warehouse.name,
      city: r.warehouse.city,
      physical: r.physicalQty,
      reserved: r.reservedQty,
      available: r.availableQty,
    }))
    .sort((a, b) => b.available - a.available);
}

/** Pilih gudang terbaik untuk memenuhi qty. */
async function pickWarehouse(session, productId, qty) {
  const list = await availabilityOf(session, productId);
  const enough = list.find((x) => x.available >= qty);
  if (enough) return enough.warehouse;
  if (list.length) return list[0].warehouse;
  const first = await WH().findOne({ removed: false, enabled: { $ne: false } }).session(session || null);
  return first ? first._id : null;
}

/**
 * Tarik stok dari gudang lain ke gudang target (transfer otomatis) sampai qty terpenuhi.
 * Return { moved, remaining, moves[] }
 */
async function pullFromOthers(session, { product, warehouse, qty, ...ref }) {
  let remaining = qty;
  const moves = [];
  const list = (await availabilityOf(session, product)).filter(
    (x) => String(x.warehouse) !== String(warehouse) && x.available > 0
  );
  for (const src of list) {
    if (remaining <= 0) break;
    const take = Math.min(src.available, remaining);
    await transfer(session, { product, from: src.warehouse, to: warehouse, qty: take, ...ref });
    moves.push({ from: src.code, qty: take });
    remaining -= take;
  }
  return { moved: qty - remaining, remaining, moves };
}

module.exports = {
  getBalance,
  receive,
  issue,
  tryReserve,
  release,
  deliverReserved,
  transfer,
  adjust,
  availabilityOf,
  pickWarehouse,
  pullFromOthers,
};
