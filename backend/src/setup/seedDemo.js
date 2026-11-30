// Data contoh transaksi PT NDD untuk demo (dibuat lewat alur asli sistem, bukan insert mentah).
//   npm run seed:demo           -> isi data demo
//   npm run seed:demo:reset     -> hapus semua transaksi & kembalikan stok awal
// Prasyarat: npm run setup  &&  npm run seed
require('dns').setServers(['8.8.8.8', '1.1.1.1']);
require('module-alias/register');
require('dotenv').config({ path: '.env' });
require('dotenv').config({ path: '.env.local' });
const mongoose = require('mongoose');

const DAY = 86400000;
const daysAgo = (n) => new Date(Date.now() - n * DAY);

const fakeRes = () => {
  const r = {
    statusCode: 200,
    body: null,
    status(c) {
      r.statusCode = c;
      return r;
    },
    json(b) {
      r.body = b;
      return r;
    },
  };
  return r;
};

(async () => {
  let step = 'koneksi database';
  try {
    await mongoose.connect(process.env.DATABASE);

    // daftarkan semua model
    const Admin = require('../models/coreModels/Admin');
    require('../models/coreModels/AdminPassword');
    require('../models/coreModels/Setting');
    require('../models/coreModels/Counter');
    const Client = require('../models/appModels/Client');
    const Product = require('../models/appModels/Product');
    const Warehouse = require('../models/appModels/Warehouse');
    require('../models/appModels/Supplier');
    require('../models/appModels/StockBalance');
    require('../models/appModels/StockLedger');
    const PaymentMode = require('../models/appModels/PaymentMode');
    require('../models/appModels/Taxes');
    const Invoice = require('../models/appModels/Invoice');
    const Payment = require('../models/appModels/Payment');
    const Quote = require('../models/appModels/Quote');
    const SalesOrder = require('../models/appModels/SalesOrder');
    const Delivery = require('../models/appModels/Delivery');
    require('../models/appModels/SalesReturn');
    const AuditLog = require('../models/appModels/AuditLog');

    const stock = require('../services/stockService');
    const sales = require('../services/salesService');
    const runInTransaction = require('../utils/runInTransaction');
    const audit = require('../utils/audit');
    const { computeTotals, round } = require('../utils/money');
    const { evaluateDiscount } = require('../utils/discount');
    const { nextSettingNumber, formatCode } = require('../utils/numbering');
    const payCreate = require('../controllers/appControllers/paymentController/create');

    // ---------- prasyarat ----------
    step = 'pengecekan prasyarat';
    const need = async (email) => {
      const u = await Admin.findOne({ email, removed: false });
      if (!u) throw new Error(`User ${email} belum ada. Jalankan dulu: npm run setup  lalu  npm run seed`);
      return u;
    };
    const owner = await need('admin@admin.com');
    const manager = await need('manager@ndd.test');
    const salesUser = await need('sales@ndd.test');
    const whUser = await need('warehouse@ndd.test');
    const finUser = await need('finance@ndd.test');

    if ((await Quote.countDocuments({ notes: /^\[DEMO\]/ })) > 0) {
      console.log('⚠️  Data demo sudah ada. Jalankan dulu:  npm run seed:demo:reset  (lalu seed:demo lagi).');
      return;
    }

    const clientsByName = {};
    for (const n of ['PT Sinar Jaya Teknologi', 'CV Kreasi Digital Nusantara', 'PT Bumi Data Semarang']) {
      const c = await Client.findOne({ name: n, removed: false });
      if (!c) throw new Error(`Pelanggan "${n}" belum ada. Jalankan: npm run seed`);
      clientsByName[n] = c;
    }
    const [c1, c2, c3] = Object.values(clientsByName);

    const products = {};
    for (const p of await Product.find({ removed: false })) products[p.sku] = p;
    for (const sku of ['NET-RTR-01', 'NET-SWT-24', 'NET-AP-01', 'NET-FW-01', 'NET-CBL-305']) {
      if (!products[sku]) throw new Error(`Produk ${sku} belum ada. Jalankan: npm run seed`);
    }
    const wh = {};
    for (const city of ['Surabaya', 'Jakarta', 'Semarang']) {
      const w = await Warehouse.findOne({ city, removed: false });
      if (!w) throw new Error(`Gudang ${city} belum ada. Jalankan: npm run seed`);
      wh[city] = w;
    }
    const modes = {};
    for (const m of await PaymentMode.find({ removed: false })) modes[m.name] = m;

    const reqOf = (user) => ({ admin: user, headers: {}, ip: '127.0.0.1' });
    const TAX = 11;

    // ---------- helper ----------
    const makeQuote = async ({ user, client, lines, discount = 0, status, ago = 0, note }) => {
      const items = lines.map((l) => {
        const p = products[l.sku];
        return {
          product: p._id,
          warehouse: l.city ? wh[l.city]._id : undefined,
          sku: p.sku,
          itemName: p.name,
          costPrice: p.costPrice,
          quantity: l.qty,
          price: p.sellingPrice,
        };
      });
      const t = computeTotals(items, { discountPercent: discount, taxRate: TAX });
      const verdict = evaluateDiscount(discount, user.role);
      const number = await nextSettingNumber('last_quote_number');
      const date = daysAgo(ago);
      const year = new Date().getFullYear();
      const q = await Quote.create({
        createdBy: user._id,
        number,
        year,
        code: formatCode('QT', year, number),
        date,
        expiredDate: new Date(date.getTime() + 14 * DAY),
        client: client._id,
        items: t.items,
        taxRate: TAX,
        subTotal: t.subTotal,
        discountPercent: discount,
        discountAmount: t.discountAmount,
        taxTotal: t.taxTotal,
        total: t.total,
        currency: 'IDR',
        approvalStatus: verdict.requiresApproval ? 'pending' : 'not_required',
        status,
        notes: `[DEMO] ${note}`,
        created: date,
      });
      await audit(reqOf(user), {
        action: 'QUOTE_CREATED',
        entity: 'quote',
        entityId: q._id,
        reference: q.code,
        details: { total: q.total, discountPercent: discount, approvalStatus: q.approvalStatus },
      });
      return q;
    };

    const shift = async ({ quote, so, delivery, invoice }, ago) => {
      const d = daysAgo(ago);
      if (quote) await Quote.updateOne({ _id: quote._id }, { $set: { date: d, created: d, expiredDate: new Date(d.getTime() + 14 * DAY) } });
      if (so) await SalesOrder.updateOne({ _id: so._id }, { $set: { date: d, created: d } });
      if (delivery) await Delivery.updateOne({ _id: delivery._id }, { $set: { date: d, created: d } });
      if (invoice) {
        await Invoice.updateOne(
          { _id: invoice._id },
          { $set: { date: d, created: d, expiredDate: new Date(d.getTime() + 30 * DAY) } }
        );
      }
    };

    const pay = async (invoice, amount, modeName, ref, description, ago) => {
      const res = fakeRes();
      await payCreate(
        {
          admin: finUser,
          headers: {},
          ip: '127.0.0.1',
          body: {
            invoice: invoice._id,
            amount,
            paymentMode: modes[modeName]._id,
            date: daysAgo(ago),
            ref,
            description,
          },
        },
        res
      );
      if (res.statusCode !== 200) throw new Error(`Pembayaran gagal: ${res.body && res.body.message}`);
      const d = daysAgo(ago);
      await Payment.updateOne({ _id: res.body.result._id }, { $set: { date: d, created: d } });
      return res.body.result;
    };

    const fullFlow = async ({ client, lines, discount, quoteNote, ago, convertMode = 'strict' }) => {
      const quote = await makeQuote({ user: salesUser, client, lines, discount, status: 'accepted', ago, note: quoteNote });
      const { so } = await sales.createFromQuote(reqOf(salesUser), quote._id, convertMode);
      return { quote, so };
    };

    const deliverAll = async (so) => {
      const lines = so.items.map((i) => ({ itemId: i._id, quantity: i.reservedQty }));
      const { delivery } = await sales.deliverOrder(reqOf(whUser), so._id, lines, 'Pengiriman lengkap');
      return delivery;
    };

    // =====================================================================
    // A. Alur lengkap, LUNAS  (PT Sinar Jaya, 20 Switch dari Surabaya)  + retur barang rusak
    // =====================================================================
    step = 'A. alur lengkap lunas + retur rusak';
    const A = await fullFlow({
      client: c1,
      lines: [{ sku: 'NET-SWT-24', qty: 20, city: 'Surabaya' }],
      discount: 0,
      quoteNote: 'Switch 24-port untuk kantor cabang (alur lengkap, lunas).',
      ago: 20,
    });
    const delA = await deliverAll(A.so);
    const { invoice: invA } = await sales.invoiceFromDelivery(reqOf(finUser), delA._id, 30);
    await shift({ quote: A.quote, so: A.so, delivery: delA, invoice: invA }, 20);
    await pay(invA, invA.total, 'Transfer Bank', 'TRF-BCA-001', 'Pelunasan invoice', 15);
    await sales.createReturn(reqOf(whUser), {
      invoice: invA._id,
      items: [{ itemId: invA.items[0]._id, quantity: 2, condition: 'damaged', reason: 'Unit rusak saat diterima pelanggan' }],
      settlement: 'credit',
      notes: '[DEMO] Retur sebagian karena kerusakan (tidak masuk stok, jadi kredit pelanggan).',
    });
    console.log('✔ A. Alur lengkap + lunas + retur barang rusak');

    // =====================================================================
    // B. Pembayaran PARSIAL 60%  (CV Kreasi Digital, 30 Router dari Jakarta, diskon 5%)
    // =====================================================================
    step = 'B. pembayaran parsial';
    const B = await fullFlow({
      client: c2,
      lines: [{ sku: 'NET-RTR-01', qty: 30, city: 'Jakarta' }],
      discount: 5,
      quoteNote: 'Router dual-band untuk proyek kantor (bayar bertahap).',
      ago: 8,
    });
    const delB = await deliverAll(B.so);
    const { invoice: invB } = await sales.invoiceFromDelivery(reqOf(finUser), delB._id, 30);
    await shift({ quote: B.quote, so: B.so, delivery: delB, invoice: invB }, 8);
    await pay(invB, round(invB.total * 0.6), 'Virtual Account', 'VA-8801-0002', 'Pembayaran tahap 1 (60%)', 3);
    console.log('✔ B. Invoice dibayar parsial 60%');

    // =====================================================================
    // C. Invoice JATUH TEMPO belum dibayar  (PT Bumi Data, 8 Firewall dari Jakarta)
    // =====================================================================
    step = 'C. invoice jatuh tempo';
    const C = await fullFlow({
      client: c3,
      lines: [{ sku: 'NET-FW-01', qty: 8, city: 'Jakarta' }],
      discount: 0,
      quoteNote: 'Firewall untuk keamanan jaringan kantor (belum dibayar, jatuh tempo).',
      ago: 45,
    });
    const delC = await deliverAll(C.so);
    const { invoice: invC } = await sales.invoiceFromDelivery(reqOf(finUser), delC._id, 30);
    await shift({ quote: C.quote, so: C.so, delivery: delC, invoice: invC }, 45);
    console.log('✔ C. Invoice jatuh tempo (belum dibayar)');

    // =====================================================================
    // E. Sales Order CONFIRMED siap kirim  (PT Sinar Jaya, 15 Kabel UTP dari Surabaya)
    // =====================================================================
    step = 'E. sales order siap kirim';
    await fullFlow({
      client: c1,
      lines: [{ sku: 'NET-CBL-305', qty: 15, city: 'Surabaya' }],
      discount: 0,
      quoteNote: 'Kabel UTP Cat6 (stok sudah direservasi, siap dikirim).',
      ago: 2,
    });
    console.log('✔ E. Sales Order CONFIRMED (siap Kirim Barang)');

    // =====================================================================
    // F. Sales Order PARTIALLY_DELIVERED + pengiriman belum ditagih  (CV Kreasi, 20 Switch dari Semarang, kirim 12)
    // =====================================================================
    step = 'F. pengiriman sebagian';
    const F = await fullFlow({
      client: c2,
      lines: [{ sku: 'NET-SWT-24', qty: 20, city: 'Semarang' }],
      discount: 0,
      quoteNote: 'Switch untuk gedung baru (dikirim bertahap).',
      ago: 1,
    });
    await sales.deliverOrder(
      reqOf(whUser),
      F.so._id,
      [{ itemId: F.so.items[0]._id, quantity: 12 }],
      'Pengiriman tahap 1 (12 unit)'
    );
    console.log('✔ F. Sales Order terkirim sebagian + pengiriman belum ditagih');

    // =====================================================================
    // G. Sales Order BACKORDER (stok kurang)  (PT Bumi Data, 12 Firewall dari Semarang, stok 5)
    // =====================================================================
    step = 'G. backorder stok kurang';
    await fullFlow({
      client: c3,
      lines: [{ sku: 'NET-FW-01', qty: 12, city: 'Semarang' }],
      discount: 0,
      quoteNote: 'Firewall tambahan (stok gudang kurang, dipenuhi sebagian / backorder).',
      ago: 0,
      convertMode: 'partial',
    });
    console.log('✔ G. Sales Order BACKORDER (stok kurang, reservasi sebagian)');

    // =====================================================================
    // Quote lain untuk demo langsung
    // =====================================================================
    step = 'quote demo (siap konversi, menunggu persetujuan, ditolak)';
    await makeQuote({
      user: salesUser,
      client: c1,
      lines: [{ sku: 'NET-RTR-01', qty: 100, city: 'Surabaya' }],
      discount: 3,
      status: 'accepted',
      ago: 1,
      note: 'Pesanan 100 Router (SIAP KONVERSI: stok Surabaya hanya 60, untuk demo stok kurang).',
    });
    await makeQuote({
      user: salesUser,
      client: c2,
      lines: [{ sku: 'NET-SWT-24', qty: 15, city: 'Jakarta' }],
      discount: 10,
      status: 'sent',
      ago: 0,
      note: 'Diskon 10% melebihi batas Sales 5% (MENUNGGU PERSETUJUAN Manager).',
    });
    await makeQuote({
      user: salesUser,
      client: c3,
      lines: [{ sku: 'NET-AP-01', qty: 3, city: 'Surabaya' }],
      discount: 0,
      status: 'declined',
      ago: 6,
      note: 'Access point (ditolak pelanggan).',
    });
    console.log('✔ Quote: siap konversi, menunggu persetujuan diskon, ditolak pelanggan');

    // =====================================================================
    // Mutasi stok manual: masuk, transfer, opname
    // =====================================================================
    step = 'mutasi stok manual';
    await runInTransaction((s) =>
      stock.receive(s, {
        product: products['NET-AP-01']._id,
        warehouse: wh.Semarang._id,
        qty: 30,
        type: 'IN',
        referenceType: 'GOODS_RECEIPT',
        referenceNumber: 'GR-DEMO-001',
        admin: whUser,
        notes: 'Penerimaan barang dari PT Distribusi Jaringan Indonesia',
      })
    );
    await audit(reqOf(whUser), { action: 'STOCK_IN', entity: 'stock', reference: 'GR-DEMO-001', details: { sku: 'NET-AP-01', warehouse: 'SMG', qty: 30 } });

    await runInTransaction((s) =>
      stock.transfer(s, {
        product: products['NET-CBL-305']._id,
        from: wh.Jakarta._id,
        to: wh.Semarang._id,
        qty: 15,
        referenceNumber: 'TRF-DEMO-001',
        admin: whUser,
        notes: 'Transfer Jakarta ke Semarang untuk menyeimbangkan stok kabel',
      })
    );
    await audit(reqOf(whUser), { action: 'STOCK_TRANSFER', entity: 'stock', reference: 'TRF-DEMO-001', details: { sku: 'NET-CBL-305', from: 'JKT', to: 'SMG', qty: 15 } });

    await runInTransaction((s) =>
      stock.adjust(s, {
        product: products['NET-AP-01']._id,
        warehouse: wh.Surabaya._id,
        target: 24,
        referenceNumber: 'OPN-DEMO-001',
        admin: manager,
        notes: 'Stock opname: selisih 1 unit (rusak di rak)',
      })
    );
    await audit(reqOf(manager), { action: 'STOCK_ADJUSTMENT', entity: 'stock', reference: 'OPN-DEMO-001', details: { sku: 'NET-AP-01', warehouse: 'SBY', target: 24 } });
    console.log('✔ Mutasi stok: penerimaan, transfer antar-gudang, opname');

    // Firewall dibuat "stok menipis" agar tampil di dashboard
    await Product.updateOne({ sku: 'NET-FW-01' }, { $set: { minStock: 20 } });

    // contoh akses ditolak untuk audit trail
    await AuditLog.create({
      user: salesUser._id,
      userName: `${salesUser.name} ${salesUser.surname}`,
      role: 'sales',
      action: 'ACCESS_DENIED',
      entity: 'salesorder',
      reference: 'salesorder:deliver',
      details: { allowedRoles: ['owner', 'manager', 'warehouse'], note: 'contoh data demo' },
    });

    console.log('\n🥳 Data demo selesai dibuat.');
    console.log('   Quote: 9 | Sales Order: 6 | Pengiriman: 4 | Invoice: 3 | Pembayaran: 2 | Retur: 1');
    console.log('   Buka halaman Rekonsiliasi: semua pemeriksaan harus OK.');
  } catch (err) {
    console.error(`\n🚫 Gagal pada langkah: ${step}`);
    console.error(err && err.message ? err.message : err);
    if (/replica set|Transaction/i.test(String(err && err.message))) {
      console.error('Catatan: transaksi Mongo butuh replica set (MongoDB Atlas sudah mendukung).');
    }
    console.error('\nJika data setengah jadi, jalankan:  npm run seed:demo:reset  lalu ulangi  npm run seed:demo');
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
    process.exit();
  }
})();
