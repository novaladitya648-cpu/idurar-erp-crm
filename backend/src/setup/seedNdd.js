// Seed data uji PT NDD (aman dijalankan berulang, tidak menimpa data yang sudah ada).
//   npm run seed
require('dns').setServers(['8.8.8.8', '1.1.1.1']);
require('dotenv').config({ path: '.env' });
require('dotenv').config({ path: '.env.local' });
const mongoose = require('mongoose');
const { generate: uniqueId } = require('shortid');

const warehouses = [
  { code: 'SBY', name: 'Gudang Surabaya', city: 'Surabaya', address: 'Jl. Rungkut Industri III No. 45, Surabaya', picName: 'Budi Santoso', phone: '031-8472910' },
  { code: 'JKT', name: 'Gudang Jakarta', city: 'Jakarta', address: 'Jl. Mangga Dua Raya No. 12, Jakarta', picName: 'Andi Wijaya', phone: '021-6230451' },
  { code: 'SMG', name: 'Gudang Semarang', city: 'Semarang', address: 'Jl. Pemuda No. 88, Semarang', picName: 'Dedi Kurniawan', phone: '024-3519820' },
];

const products = [
  { sku: 'NET-RTR-01', name: 'Router Dual-Band AX1800', category: 'Router', costPrice: 650000, sellingPrice: 850000, minStock: 20, stock: { Surabaya: 60, Jakarta: 120, Semarang: 30 } },
  { sku: 'NET-SWT-24', name: 'Switch 24-Port Gigabit', category: 'Switch', costPrice: 1800000, sellingPrice: 2400000, minStock: 15, stock: { Surabaya: 80, Jakarta: 50, Semarang: 40 } },
  { sku: 'NET-AP-01', name: 'Access Point Ceiling', category: 'Access Point', costPrice: 900000, sellingPrice: 1200000, minStock: 15, stock: { Surabaya: 25, Jakarta: 70, Semarang: 20 } },
  { sku: 'NET-FW-01', name: 'Firewall Appliance SMB', category: 'Firewall', costPrice: 4500000, sellingPrice: 6000000, minStock: 5, stock: { Surabaya: 10, Jakarta: 15, Semarang: 5 } },
  { sku: 'NET-CBL-305', name: 'Kabel UTP Cat6 305m', category: 'Cabling', unit: 'Box', costPrice: 1100000, sellingPrice: 1450000, minStock: 30, stock: { Surabaya: 40, Jakarta: 40, Semarang: 40 } },
];

const suppliers = [
  { code: 'SUP-01', name: 'PT Distribusi Jaringan Indonesia', contactPerson: 'Hendra', phone: '021-5551234', email: 'sales@dji-net.co.id', address: 'Jakarta Pusat', leadTimeDays: 2 },
  { code: 'SUP-02', name: 'CV Mitra Infrastruktur Global', contactPerson: 'Rina', phone: '031-7778899', email: 'order@mig-tech.id', address: 'Surabaya Barat', leadTimeDays: 3 },
];

const clients = [
  { name: 'PT Sinar Jaya Teknologi', phone: '031-5551001', country: 'Indonesia', address: 'Surabaya', email: 'purchasing@sinarjaya.test' },
  { name: 'CV Kreasi Digital Nusantara', phone: '021-5552002', country: 'Indonesia', address: 'Jakarta', email: 'order@kreasidigital.test' },
  { name: 'PT Bumi Data Semarang', phone: '024-5553003', country: 'Indonesia', address: 'Semarang', email: 'finance@bumidata.test' },
];

const users = [
  { email: 'manager@ndd.test', name: 'Mira', surname: 'Manager', role: 'manager' },
  { email: 'sales@ndd.test', name: 'Sari', surname: 'Sales', role: 'sales' },
  { email: 'warehouse@ndd.test', name: 'Wawan', surname: 'Gudang', role: 'warehouse' },
  { email: 'finance@ndd.test', name: 'Fina', surname: 'Keuangan', role: 'finance' },
];
const USER_PASSWORD = 'ndd12345';

(async () => {
  try {
    await mongoose.connect(process.env.DATABASE);

    const Admin = require('../models/coreModels/Admin');
    const AdminPassword = require('../models/coreModels/AdminPassword');
    const Warehouse = require('../models/appModels/Warehouse');
    const Product = require('../models/appModels/Product');
    const Supplier = require('../models/appModels/Supplier');
    const Client = require('../models/appModels/Client');
    const StockBalance = require('../models/appModels/StockBalance');
    const StockLedger = require('../models/appModels/StockLedger');
    const Taxes = require('../models/appModels/Taxes');
    const PaymentMode = require('../models/appModels/PaymentMode');
    const Setting = require('../models/coreModels/Setting');
    require('../models/coreModels/Counter');
    require('../models/appModels/AuditLog');
    require('../models/appModels/Invoice');
    require('../models/appModels/Payment');
    require('../models/appModels/Quote');
    require('../models/appModels/SalesOrder');
    require('../models/appModels/Delivery');
    require('../models/appModels/SalesReturn');

    // koleksi harus ada sebelum dipakai di dalam transaksi
    for (const m of Object.values(mongoose.models)) {
      try { await m.createCollection(); } catch (e) { /* sudah ada */ }
      try { await m.syncIndexes(); } catch (e) { console.log(`(info) index ${m.modelName}: ${e.message}`); }
    }

    // --- pajak & metode bayar
    const taxes = [
      { taxName: 'PPN 11%', taxValue: 11, isDefault: true },
      { taxName: 'Tanpa Pajak 0%', taxValue: 0, isDefault: false },
    ];
    for (const t of taxes) {
      if (!(await Taxes.findOne({ taxName: t.taxName, removed: false }))) await Taxes.create(t);
    }
    if ((await Taxes.countDocuments({ isDefault: true, removed: false })) === 0) {
      await Taxes.updateOne({ taxName: 'PPN 11%' }, { isDefault: true });
    }
    const modes = [
      { name: 'Transfer Bank', description: 'Transfer antar bank', isDefault: true },
      { name: 'Virtual Account', description: 'Pembayaran via virtual account' },
      { name: 'Tunai', description: 'Pembayaran tunai di kasir' },
    ];
    for (const m of modes) {
      if (!(await PaymentMode.findOne({ name: m.name, removed: false }))) await PaymentMode.create(m);
    }
    console.log('👍 Pajak & metode pembayaran siap');

    // --- pengguna per role
    for (const u of users) {
      let a = await Admin.findOne({ email: u.email });
      if (!a) {
        a = await Admin.create({ ...u, enabled: true });
        const salt = uniqueId();
        const pw = new AdminPassword();
        await AdminPassword.create({
          user: a._id,
          salt,
          password: pw.generateHash(salt, USER_PASSWORD),
          emailVerified: true,
        });
      } else if (a.role !== u.role) {
        a.role = u.role;
        await a.save();
      }
    }
    console.log(`👍 Pengguna per role siap (password: ${USER_PASSWORD})`);

    // --- gudang (cocokkan berdasar kota agar tidak ganda dengan seed lama)
    const whMap = {};
    for (const w of warehouses) {
      let doc = await Warehouse.findOne({ city: w.city, removed: false });
      if (!doc) doc = await Warehouse.create(w);
      whMap[w.city] = doc;
    }

    for (const s of suppliers) {
      if (!(await Supplier.findOne({ code: s.code }))) await Supplier.create(s);
    }

    // --- produk + saldo stok awal + ledger
    for (const { stock, ...data } of products) {
      let prod = await Product.findOne({ sku: data.sku });
      if (!prod) prod = await Product.create(data);
      for (const [city, qty] of Object.entries(stock)) {
        const wh = whMap[city];
        if (await StockBalance.findOne({ product: prod._id, warehouse: wh._id })) continue;
        await StockBalance.create({ product: prod._id, warehouse: wh._id, physicalQty: qty, reservedQty: 0, availableQty: qty });
        await StockLedger.create({
          product: prod._id,
          warehouse: wh._id,
          type: 'IN',
          qtyChange: qty,
          balanceAfter: qty,
          referenceType: 'SEED',
          referenceNumber: `SEED-${data.sku}-${wh.code}`,
          notes: 'Stok awal (data uji)',
        });
      }
    }

    for (const c of clients) {
      if (!(await Client.findOne({ name: c.name, removed: false }))) await Client.create(c);
    }

    // pastikan setting nomor ada
    for (const key of ['last_invoice_number', 'last_quote_number', 'last_payment_number']) {
      if (!(await Setting.findOne({ settingKey: key }))) {
        await Setting.create({ settingCategory: 'finance_settings', settingKey: key, settingValue: 0, valueType: 'number' });
      }
    }

    console.log('🥳 Seed selesai: 3 gudang, 5 produk, 2 pemasok, 3 pelanggan, stok awal, 4 user role.');
  } catch (err) {
    console.error('Seed gagal:', err);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
    process.exit();
  }
})();
