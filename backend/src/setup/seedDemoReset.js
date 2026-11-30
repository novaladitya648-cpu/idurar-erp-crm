// Hapus SEMUA data transaksi dan kembalikan stok ke angka awal.
// Master data (pelanggan, produk, gudang, pajak, metode bayar, user) TIDAK dihapus.
//   npm run seed:demo:reset            (akan minta konfirmasi)
//   npm run seed:demo:reset -- --yes   (tanpa konfirmasi)
require('dns').setServers(['8.8.8.8', '1.1.1.1']);
require('dotenv').config({ path: '.env' });
require('dotenv').config({ path: '.env.local' });
const readline = require('readline');
const mongoose = require('mongoose');

// Harus sama dengan stok awal di seedNdd.js
const BASE_STOCK = {
  'NET-RTR-01': { Surabaya: 60, Jakarta: 120, Semarang: 30 },
  'NET-SWT-24': { Surabaya: 80, Jakarta: 50, Semarang: 40 },
  'NET-AP-01': { Surabaya: 25, Jakarta: 70, Semarang: 20 },
  'NET-FW-01': { Surabaya: 10, Jakarta: 15, Semarang: 5 },
  'NET-CBL-305': { Surabaya: 40, Jakarta: 40, Semarang: 40 },
};
const BASE_MIN_STOCK = { 'NET-FW-01': 5 };

const ask = (q) =>
  new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(q, (a) => {
      rl.close();
      resolve(a);
    });
  });

(async () => {
  try {
    if (!process.argv.includes('--yes')) {
      console.log('PERINGATAN: ini menghapus SEMUA Quote, Sales Order, Pengiriman, Invoice, Pembayaran, Retur,');
      console.log('Audit Trail, dan riwayat stok (termasuk yang Anda buat manual), lalu mengembalikan stok awal.');
      const a = await ask('Ketik YA untuk melanjutkan: ');
      if (String(a).trim().toUpperCase() !== 'YA') {
        console.log('Dibatalkan.');
        return;
      }
    }

    await mongoose.connect(process.env.DATABASE);
    const m = (p) => require(p);
    const Setting = m('../models/coreModels/Setting');
    const Counter = m('../models/coreModels/Counter');
    const Client = m('../models/appModels/Client');
    const Product = m('../models/appModels/Product');
    const Warehouse = m('../models/appModels/Warehouse');
    const StockBalance = m('../models/appModels/StockBalance');
    const StockLedger = m('../models/appModels/StockLedger');
    const Quote = m('../models/appModels/Quote');
    const SalesOrder = m('../models/appModels/SalesOrder');
    const Delivery = m('../models/appModels/Delivery');
    const Invoice = m('../models/appModels/Invoice');
    const Payment = m('../models/appModels/Payment');
    const SalesReturn = m('../models/appModels/SalesReturn');
    const AuditLog = m('../models/appModels/AuditLog');

    for (const Model of [Quote, SalesOrder, Delivery, Invoice, Payment, SalesReturn, AuditLog, Counter]) {
      const r = await Model.deleteMany({});
      console.log(`  ${Model.modelName}: ${r.deletedCount} dihapus`);
    }

    await StockLedger.deleteMany({});
    await StockBalance.deleteMany({});
    const wh = {};
    for (const city of ['Surabaya', 'Jakarta', 'Semarang']) {
      wh[city] = await Warehouse.findOne({ city, removed: false });
      if (!wh[city]) throw new Error(`Gudang ${city} tidak ditemukan. Jalankan: npm run seed`);
    }
    for (const [sku, perCity] of Object.entries(BASE_STOCK)) {
      const p = await Product.findOne({ sku });
      if (!p) throw new Error(`Produk ${sku} tidak ditemukan. Jalankan: npm run seed`);
      for (const [city, qty] of Object.entries(perCity)) {
        const w = wh[city];
        await StockBalance.create({ product: p._id, warehouse: w._id, physicalQty: qty, reservedQty: 0, availableQty: qty });
        await StockLedger.create({
          product: p._id,
          warehouse: w._id,
          type: 'IN',
          qtyChange: qty,
          balanceAfter: qty,
          referenceType: 'SEED',
          referenceNumber: `SEED-${sku}-${w.code}`,
          notes: 'Stok awal (data uji)',
        });
      }
    }
    for (const [sku, min] of Object.entries(BASE_MIN_STOCK)) await Product.updateOne({ sku }, { $set: { minStock: min } });

    await Client.updateMany({}, { $set: { creditBalance: 0 } });
    await Setting.updateMany(
      { settingKey: { $in: ['last_invoice_number', 'last_quote_number', 'last_payment_number'] } },
      { $set: { settingValue: 0 } }
    );

    console.log('\n✅ Reset selesai: transaksi kosong, stok kembali ke angka awal.');
    console.log('   Isi lagi data contoh dengan:  npm run seed:demo');
  } catch (e) {
    console.error('Reset gagal:', e.message || e);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
    process.exit();
  }
})();
