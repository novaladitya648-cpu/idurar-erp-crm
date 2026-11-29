const mongoose = require('mongoose');
const HttpError = require('../utils/httpError');
const stock = require('./stockService');
const { computeTotals, round, num, paymentStatusOf, outstanding } = require('../utils/money');
const { nextSequence, nextSettingNumber, formatCode } = require('../utils/numbering');
const audit = require('../utils/audit');

const M = (name) => mongoose.model(name);
const idOf = (x) => (x && x._id ? x._id : x);

const remainingToReserve = (it) => Math.max(0, it.quantity - it.deliveredQty - it.reservedQty);

/** Status Sales Order dihitung dari kuantitas item. */
function computeOrderStatus(items) {
  const ordered = items.reduce((a, i) => a + i.quantity, 0);
  const delivered = items.reduce((a, i) => a + i.deliveredQty, 0);
  if (delivered >= ordered) return 'DELIVERED';
  if (delivered > 0) return 'PARTIALLY_DELIVERED';
  const backorder = items.some((i) => remainingToReserve(i) > 0);
  return backorder ? 'BACKORDER' : 'CONFIRMED';
}

/**
 * Reservasi satu baris order. mode: strict | partial | transfer.
 * Menambah shortages/transfers, mengubah item.reservedQty.
 */
async function reserveLine(session, { item, mode, refNumber, admin, shortages, transfers }) {
  const need = remainingToReserve(item);
  if (need <= 0) return;
  const base = { referenceType: 'SALES_RESERVATION', referenceNumber: refNumber, admin };

  const ok = await stock.tryReserve(session, {
    product: item.product,
    warehouse: item.warehouse,
    qty: need,
    notes: `Reservasi ${item.sku} untuk ${refNumber}`,
    ...base,
  });
  if (ok) {
    item.reservedQty += need;
    return;
  }

  const bal = await stock.getBalance(session, item.product, item.warehouse);
  const avail = bal ? bal.availableQty : 0;
  let reservable = 0;

  if (mode === 'transfer') {
    const pull = await stock.pullFromOthers(session, {
      product: item.product,
      warehouse: item.warehouse,
      qty: need - avail,
      referenceNumber: refNumber,
      admin,
      notes: `Transfer otomatis untuk memenuhi ${refNumber}`,
    });
    transfers.push(...pull.moves.map((m) => ({ ...m, sku: item.sku })));
    reservable = Math.min(need, avail + pull.moved);
  } else if (mode === 'partial') {
    reservable = avail;
  }

  if (reservable > 0) {
    const r = await stock.tryReserve(session, {
      product: item.product,
      warehouse: item.warehouse,
      qty: reservable,
      notes: `Reservasi parsial ${item.sku} untuk ${refNumber}`,
      ...base,
    });
    if (!r) throw new HttpError(409, `Gagal mereservasi ${item.sku}, coba lagi.`);
    item.reservedQty += reservable;
  }

  if (reservable < need) {
    const all = await stock.availabilityOf(session, item.product);
    shortages.push({
      sku: item.sku,
      itemName: item.itemName,
      warehouseId: item.warehouse,
      requested: need,
      reserved: reservable,
      short: need - reservable,
      availableAtWarehouse: avail,
      otherWarehouses: all.map((w) => ({ code: w.code, available: w.available })),
    });
  }
}

/** Konversi Quote -> Sales Order + reservasi stok. */
async function createFromQuote(req, quoteId, mode = 'strict') {
  const runInTransaction = require('../utils/runInTransaction');
  if (!['strict', 'partial', 'transfer'].includes(mode)) mode = 'strict';

  const out = await runInTransaction(async (session) => {
    const quote = await M('Quote').findOne({ _id: quoteId, removed: false }).session(session);
    if (!quote) throw new HttpError(404, 'Quote tidak ditemukan.');
    if (quote.status === 'converted' || quote.salesOrder) {
      throw new HttpError(409, 'Quote ini sudah dikonversi menjadi Sales Order.');
    }
    if (quote.status !== 'accepted') {
      throw new HttpError(400, 'Hanya Quote berstatus "accepted" (disetujui pelanggan) yang dapat dikonversi.');
    }
    if (quote.approvalStatus === 'pending') {
      throw new HttpError(
        400,
        `Diskon ${quote.discountPercent}% melebihi kewenangan pembuat dan belum disetujui. Minta persetujuan Manager/Owner dulu.`
      );
    }
    if (quote.approvalStatus === 'rejected') {
      throw new HttpError(400, 'Diskon Quote ini ditolak. Ubah Quote lalu ajukan ulang.');
    }

    const year = new Date().getFullYear();
    const seq = await nextSequence(`salesorder-${year}`, { session });
    const code = formatCode('SO', year, seq);

    const items = [];
    for (const qi of quote.items) {
      if (!qi.product) {
        throw new HttpError(400, `Item "${qi.itemName}" tidak terhubung ke produk master, tidak dapat dikonversi.`);
      }
      const warehouse = qi.warehouse || (await stock.pickWarehouse(session, qi.product, qi.quantity));
      if (!warehouse) throw new HttpError(400, 'Belum ada gudang aktif. Buat gudang terlebih dahulu.');
      items.push({
        product: qi.product,
        warehouse,
        sku: qi.sku,
        itemName: qi.itemName,
        description: qi.description,
        costPrice: qi.costPrice || 0,
        quantity: qi.quantity,
        price: qi.price,
        total: qi.total,
        reservedQty: 0,
        deliveredQty: 0,
        returnedQty: 0,
      });
    }

    const shortages = [];
    const transfers = [];
    for (const item of items) {
      await reserveLine(session, { item, mode, refNumber: code, admin: req.admin, shortages, transfers });
    }

    if (shortages.length && (mode === 'strict' || mode === 'transfer')) {
      throw new HttpError(
        409,
        mode === 'strict'
          ? 'Stok tidak mencukupi untuk memenuhi pesanan. Pilih: penuhi sebagian (backorder) atau transfer antar-gudang.'
          : 'Stok total seluruh gudang tidak mencukupi walau sudah ditransfer. Pilih penuhi sebagian (backorder).',
        { shortages, options: ['partial', 'transfer'] }
      );
    }

    const [so] = await M('SalesOrder').create(
      [
        {
          createdBy: req.admin._id,
          code,
          number: seq,
          year,
          client: idOf(quote.client),
          quote: quote._id,
          quoteCode: quote.code,
          items,
          discountPercent: quote.discountPercent,
          discountAmount: quote.discountAmount,
          taxRate: quote.taxRate,
          subTotal: quote.subTotal,
          taxTotal: quote.taxTotal,
          total: quote.total,
          approvalStatus: quote.approvalStatus,
          notes: quote.notes,
          status: computeOrderStatus(items),
        },
      ],
      { session }
    );

    quote.status = 'converted';
    quote.salesOrder = so._id;
    quote.updated = new Date();
    await quote.save({ session });

    await audit(req, {
      action: 'QUOTE_CONVERTED',
      entity: 'salesorder',
      entityId: so._id,
      reference: code,
      details: { quote: quote.code, mode, shortages: shortages.length, transfers },
      session,
    });

    return { so, shortages, transfers };
  });

  const warnings = [];
  if (out.shortages.length) {
    warnings.push(
      `${out.shortages.length} item belum terpenuhi penuh (backorder). Gunakan "Coba Reservasi Ulang" setelah stok masuk.`
    );
  }
  if (out.transfers.length) warnings.push('Transfer antar-gudang otomatis dilakukan untuk memenuhi pesanan.');
  return { ...out, warnings };
}

/** Coba reservasi ulang item backorder pada Sales Order. */
async function reserveOrder(req, orderId, mode = 'partial') {
  const runInTransaction = require('../utils/runInTransaction');
  if (!['strict', 'partial', 'transfer'].includes(mode)) mode = 'partial';
  return runInTransaction(async (session) => {
    const so = await M('SalesOrder').findOne({ _id: orderId, removed: false }).session(session);
    if (!so) throw new HttpError(404, 'Sales Order tidak ditemukan.');
    if (so.status === 'CANCELLED' || so.status === 'DELIVERED') {
      throw new HttpError(409, `Sales Order berstatus ${so.status}, tidak dapat direservasi.`);
    }
    const shortages = [];
    const transfers = [];
    for (const item of so.items) {
      await reserveLine(session, { item, mode, refNumber: so.code, admin: req.admin, shortages, transfers });
    }
    if (shortages.length && mode !== 'partial') {
      throw new HttpError(409, 'Stok masih belum mencukupi.', { shortages, options: ['partial', 'transfer'] });
    }
    so.status = computeOrderStatus(so.items);
    so.updated = new Date();
    await so.save({ session });
    await audit(req, {
      action: 'ORDER_RESERVE',
      entity: 'salesorder',
      entityId: so._id,
      reference: so.code,
      details: { mode, shortages: shortages.length, transfers },
      session,
    });
    return { so, shortages, transfers };
  });
}

/** Pengiriman barang (Delivery) berdasarkan reservasi. */
async function deliverOrder(req, orderId, lines, note) {
  const runInTransaction = require('../utils/runInTransaction');
  if (!Array.isArray(lines) || !lines.length) throw new HttpError(400, 'Pilih minimal satu item untuk dikirim.');

  return runInTransaction(async (session) => {
    const so = await M('SalesOrder').findOne({ _id: orderId, removed: false }).session(session);
    if (!so) throw new HttpError(404, 'Sales Order tidak ditemukan.');
    if (so.status === 'CANCELLED') throw new HttpError(409, 'Sales Order sudah dibatalkan.');
    if (so.status === 'DELIVERED') throw new HttpError(409, 'Sales Order sudah terkirim seluruhnya.');
    if (so.approvalStatus === 'pending' || so.approvalStatus === 'rejected') {
      throw new HttpError(409, 'Sales Order belum disetujui (diskon).');
    }

    const year = new Date().getFullYear();
    const seq = await nextSequence(`delivery-${year}`, { session });
    const code = formatCode('DO', year, seq);

    const seen = new Set();
    const dItems = [];
    for (const l of lines) {
      const q = Number(l.quantity);
      if (!Number.isFinite(q) || q <= 0 || !Number.isInteger(q)) {
        throw new HttpError(400, 'Qty kirim harus bilangan bulat lebih besar dari 0.');
      }
      const key = String(l.itemId);
      if (seen.has(key)) throw new HttpError(400, 'Item yang sama muncul dua kali pada pengiriman.');
      seen.add(key);
      const it = so.items.id(l.itemId);
      if (!it) throw new HttpError(404, 'Item order tidak ditemukan.');
      if (q > it.reservedQty) {
        throw new HttpError(
          409,
          `Qty kirim ${q} untuk ${it.sku} melebihi stok yang sudah direservasi (${it.reservedQty}). Lakukan reservasi ulang terlebih dahulu.`
        );
      }
      if (q > it.quantity - it.deliveredQty) {
        throw new HttpError(409, `Qty kirim ${q} untuk ${it.sku} melebihi sisa pesanan.`);
      }
      await stock.deliverReserved(session, {
        product: it.product,
        warehouse: it.warehouse,
        qty: q,
        referenceType: 'DELIVERY',
        referenceNumber: code,
        admin: req.admin,
        notes: `Pengiriman ${it.sku} untuk ${so.code}`,
      });
      it.deliveredQty += q;
      it.reservedQty -= q;
      dItems.push({
        orderItem: it._id,
        product: it.product,
        warehouse: it.warehouse,
        sku: it.sku,
        itemName: it.itemName,
        quantity: q,
        price: it.price,
        costPrice: it.costPrice || 0,
      });
    }

    so.status = computeOrderStatus(so.items);
    so.updated = new Date();
    await so.save({ session });

    const [delivery] = await M('Delivery').create(
      [
        {
          createdBy: req.admin._id,
          code,
          number: seq,
          year,
          salesOrder: so._id,
          salesOrderCode: so.code,
          client: idOf(so.client),
          items: dItems,
          note,
        },
      ],
      { session }
    );

    await audit(req, {
      action: 'DELIVERY_CREATED',
      entity: 'delivery',
      entityId: delivery._id,
      reference: code,
      details: { salesOrder: so.code, items: dItems.map((d) => ({ sku: d.sku, qty: d.quantity })) },
      session,
    });
    return { so, delivery };
  });
}

/** Batalkan Sales Order (hanya jika belum ada pengiriman) dan lepas reservasi. */
async function cancelOrder(req, orderId) {
  const runInTransaction = require('../utils/runInTransaction');
  return runInTransaction(async (session) => {
    const so = await M('SalesOrder').findOne({ _id: orderId, removed: false }).session(session);
    if (!so) throw new HttpError(404, 'Sales Order tidak ditemukan.');
    if (so.status === 'CANCELLED') throw new HttpError(409, 'Sales Order sudah dibatalkan.');
    if (so.items.some((i) => i.deliveredQty > 0)) {
      throw new HttpError(409, 'Sales Order yang sudah dikirim (sebagian/seluruhnya) tidak dapat dibatalkan. Gunakan Retur.');
    }
    for (const it of so.items) {
      if (it.reservedQty > 0) {
        await stock.release(session, {
          product: it.product,
          warehouse: it.warehouse,
          qty: it.reservedQty,
          referenceType: 'ORDER_CANCEL',
          referenceNumber: so.code,
          admin: req.admin,
          notes: `Pembatalan ${so.code}`,
        });
        it.reservedQty = 0;
      }
    }
    so.status = 'CANCELLED';
    so.updated = new Date();
    await so.save({ session });
    await audit(req, {
      action: 'ORDER_CANCELLED',
      entity: 'salesorder',
      entityId: so._id,
      reference: so.code,
      session,
    });
    return { so };
  });
}

/** Buat Invoice dari Delivery (menghubungkan pengiriman -> faktur). */
async function invoiceFromDelivery(req, deliveryId, termDays = 30) {
  const runInTransaction = require('../utils/runInTransaction');
  return runInTransaction(async (session) => {
    const d = await M('Delivery').findOne({ _id: deliveryId, removed: false }).session(session);
    if (!d) throw new HttpError(404, 'Delivery tidak ditemukan.');
    if (d.invoice) throw new HttpError(409, 'Delivery ini sudah ditagih (sudah memiliki invoice).');
    const so = await M('SalesOrder').findOne({ _id: d.salesOrder }).session(session);
    if (!so) throw new HttpError(404, 'Sales Order asal tidak ditemukan.');

    const lines = d.items.map((i) => ({
      product: i.product,
      warehouse: i.warehouse,
      sku: i.sku,
      costPrice: i.costPrice,
      itemName: i.itemName,
      description: i.sku,
      quantity: i.quantity,
      price: i.price,
    }));
    const t = computeTotals(lines, { discountPercent: so.discountPercent, taxRate: so.taxRate });

    const cur = await M('Setting').findOne({ settingKey: 'default_currency_code' }).session(session);
    const currency = (cur && cur.settingValue) || 'IDR';

    const number = await nextSettingNumber('last_invoice_number', { session });
    const date = new Date();
    const expiredDate = new Date(date.getTime() + Number(termDays || 30) * 86400000);

    const [inv] = await M('Invoice').create(
      [
        {
          createdBy: req.admin._id,
          number,
          year: date.getFullYear(),
          date,
          expiredDate,
          client: idOf(d.client),
          items: t.items,
          taxRate: so.taxRate,
          subTotal: t.subTotal,
          taxTotal: t.taxTotal,
          total: t.total,
          discountPercent: so.discountPercent,
          discountAmount: t.discountAmount,
          currency,
          paymentStatus: 'unpaid',
          status: 'pending',
          salesOrder: so._id,
          delivery: d._id,
          notes: `Penagihan pengiriman ${d.code} (${so.code})`,
        },
      ],
      { session }
    );
    await M('Invoice').updateOne({ _id: inv._id }, { pdf: `invoice-${inv._id}.pdf` }, { session });

    d.invoice = inv._id;
    await d.save({ session });

    await audit(req, {
      action: 'INVOICE_FROM_DELIVERY',
      entity: 'invoice',
      entityId: inv._id,
      reference: `INV-${inv.year}-${inv.number}`,
      details: { delivery: d.code, salesOrder: so.code, total: inv.total },
      session,
    });
    return { invoice: inv, delivery: d };
  });
}

/** Retur penjualan: stok kembali (jika baik) + koreksi piutang/kredit tanpa mengubah riwayat. */
async function createReturn(req, body) {
  const runInTransaction = require('../utils/runInTransaction');
  const { invoice: invoiceId, items: lines, settlement = 'credit', notes } = body || {};
  if (!invoiceId) throw new HttpError(400, 'Invoice wajib dipilih.');
  if (!Array.isArray(lines) || !lines.length) throw new HttpError(400, 'Pilih minimal satu item retur.');
  if (!['credit', 'refund'].includes(settlement)) throw new HttpError(400, 'Penyelesaian harus "credit" atau "refund".');

  return runInTransaction(async (session) => {
    const inv = await M('Invoice').findOne({ _id: invoiceId, removed: false }).session(session);
    if (!inv) throw new HttpError(404, 'Invoice tidak ditemukan.');

    const year = new Date().getFullYear();
    const seq = await nextSequence(`salesreturn-${year}`, { session });
    const code = formatCode('RT', year, seq);

    const discPct = num(inv.discountPercent);
    const taxPct = num(inv.taxRate);
    const seen = new Set();
    const rItems = [];
    let totalValue = 0;

    for (const l of lines) {
      const q = Number(l.quantity);
      if (!Number.isFinite(q) || q <= 0 || !Number.isInteger(q)) {
        throw new HttpError(400, 'Qty retur harus bilangan bulat lebih besar dari 0.');
      }
      const key = String(l.itemId);
      if (seen.has(key)) throw new HttpError(400, 'Item yang sama muncul dua kali pada retur.');
      seen.add(key);
      const it = inv.items.id(l.itemId);
      if (!it) throw new HttpError(404, 'Item invoice tidak ditemukan.');
      const returnable = it.quantity - (it.returnedQty || 0);
      if (q > returnable) {
        throw new HttpError(
          409,
          `Qty retur ${q} untuk "${it.itemName}" melebihi sisa yang dapat diretur (${returnable}). Mencegah pengembalian ganda.`
        );
      }
      const condition = l.condition === 'damaged' ? 'damaged' : 'good';
      const unitValue = round(it.price * (1 - discPct / 100) * (1 + taxPct / 100));
      const value = round(unitValue * q);
      totalValue = round(totalValue + value);

      let restocked = false;
      if (condition === 'good' && it.product && it.warehouse) {
        await stock.receive(session, {
          product: it.product,
          warehouse: it.warehouse,
          qty: q,
          type: 'RETURN',
          referenceType: 'SALES_RETURN',
          referenceNumber: code,
          admin: req.admin,
          notes: `Retur ${it.sku || it.itemName} dari invoice ${inv.number}`,
        });
        restocked = true;
      }
      it.returnedQty = (it.returnedQty || 0) + q;

      if (inv.salesOrder) {
        await M('SalesOrder').updateOne(
          { _id: inv.salesOrder, 'items.product': it.product },
          { $inc: { 'items.$.returnedQty': q } },
          { session }
        );
      }

      rItems.push({
        invoiceItem: it._id,
        product: it.product,
        warehouse: it.warehouse,
        sku: it.sku,
        itemName: it.itemName,
        quantity: q,
        unitValue,
        value,
        reason: l.reason,
        condition,
        restocked,
      });
    }

    const before = outstanding(inv);
    const applied = Math.min(totalValue, before);
    const excess = round(totalValue - applied);

    inv.returnedAmount = round(num(inv.returnedAmount) + totalValue);
    if (excess > 0) {
      inv.refundedAmount = round(num(inv.refundedAmount) + excess);
      if (settlement === 'credit') {
        await M('Client').updateOne({ _id: idOf(inv.client) }, { $inc: { creditBalance: excess } }, { session });
      }
    }
    inv.paymentStatus = paymentStatusOf(inv);
    const allReturned = inv.items.every((x) => (x.returnedQty || 0) >= x.quantity);
    if (allReturned) inv.status = 'refunded';
    inv.updated = new Date();
    await inv.save({ session });

    const [ret] = await M('SalesReturn').create(
      [
        {
          createdBy: req.admin._id,
          code,
          number: seq,
          year,
          invoice: inv._id,
          salesOrder: inv.salesOrder,
          client: idOf(inv.client),
          items: rItems,
          totalValue,
          appliedToInvoice: applied,
          excessValue: excess,
          settlement,
          notes,
        },
      ],
      { session }
    );

    await audit(req, {
      action: 'SALES_RETURN',
      entity: 'salesreturn',
      entityId: ret._id,
      reference: code,
      details: { invoice: inv.number, totalValue, applied, excess, settlement },
      session,
    });
    return { ret, invoice: inv };
  });
}

module.exports = {
  computeOrderStatus,
  createFromQuote,
  reserveOrder,
  deliverOrder,
  cancelOrder,
  invoiceFromDelivery,
  createReturn,
};
