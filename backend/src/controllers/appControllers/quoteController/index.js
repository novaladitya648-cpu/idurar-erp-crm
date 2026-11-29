const mongoose = require('mongoose');
const Joi = require('joi');
const createCRUDController = require('@/controllers/middlewaresControllers/createCRUDController');
const { paginatedList, readOne } = require('@/utils/listHelper');
const handle = require('@/utils/handle');
const HttpError = require('@/utils/httpError');
const audit = require('@/utils/audit');
const { computeTotals, round } = require('@/utils/money');
const { evaluateDiscount, canApprove } = require('@/utils/discount');
const { nextSettingNumber, formatCode } = require('@/utils/numbering');
const stock = require('@/services/stockService');
const sales = require('@/services/salesService');

const Quote = () => mongoose.model('Quote');
const POPULATE = ['client', 'items.product', 'items.warehouse', 'createdBy', 'approvedBy'];
const EDITABLE_STATUS = ['draft', 'pending', 'sent'];

const itemSchema = Joi.object({
  product: Joi.string().length(24).hex().allow(null, ''),
  warehouse: Joi.string().length(24).hex().allow(null, ''),
  itemName: Joi.string().allow('', null),
  description: Joi.string().allow('', null),
  quantity: Joi.number().integer().min(1).required(),
  price: Joi.number().min(0).allow(null),
}).unknown(true);

const quoteSchema = Joi.object({
  client: Joi.string().length(24).hex().required(),
  date: Joi.date().required(),
  expiredDate: Joi.date().required(),
  items: Joi.array().items(itemSchema).min(1).required(),
  taxRate: Joi.number().min(0).max(100).default(0),
  discountPercent: Joi.number().min(0).default(0),
  notes: Joi.string().allow('', null),
}).unknown(true);

/** Validasi + hitung ulang seluruh nilai di server (nilai dari klien tidak dipercaya). */
async function buildQuoteData(req, body) {
  const { error, value } = quoteSchema.validate(body);
  if (error) throw new HttpError(400, error.details[0].message);
  if (new Date(value.expiredDate) < new Date(value.date)) {
    throw new HttpError(400, 'Tanggal berlaku harus setelah tanggal quote.');
  }

  const client = await mongoose.model('Client').findOne({ _id: value.client, removed: false });
  if (!client) throw new HttpError(404, 'Pelanggan tidak ditemukan.');

  const role = (req.admin && req.admin.role) || 'owner';
  const items = [];
  for (const it of value.items) {
    let product = null;
    if (it.product) {
      product = await mongoose.model('Product').findOne({ _id: it.product, removed: false });
      if (!product) throw new HttpError(404, 'Produk pada item tidak ditemukan.');
      if (product.enabled === false) throw new HttpError(400, `Produk ${product.sku} nonaktif.`);
    }
    const price = it.price !== undefined && it.price !== null ? Number(it.price) : product ? product.sellingPrice : null;
    if (price === null) throw new HttpError(400, 'Harga item wajib diisi.');
    if (product && price < product.costPrice && !['owner', 'manager'].includes(role)) {
      throw new HttpError(
        400,
        `Harga ${product.sku} (${price}) di bawah harga pokok (${product.costPrice}). Hanya Manager/Owner yang boleh.`
      );
    }
    const name = it.itemName || (product && product.name);
    if (!name) throw new HttpError(400, 'Nama item wajib diisi.');
    items.push({
      product: product ? product._id : undefined,
      warehouse: it.warehouse || undefined,
      sku: product ? product.sku : undefined,
      itemName: name,
      description: it.description,
      costPrice: product ? product.costPrice : 0,
      quantity: it.quantity,
      price,
    });
  }

  const verdict = evaluateDiscount(value.discountPercent, role);
  if (!verdict.allowed) throw new HttpError(400, verdict.reason);

  const t = computeTotals(items, { discountPercent: value.discountPercent, taxRate: value.taxRate });
  const cur = await mongoose.model('Setting').findOne({ settingKey: 'default_currency_code' });

  return {
    client: client._id,
    date: value.date,
    expiredDate: value.expiredDate,
    items: t.items,
    taxRate: value.taxRate,
    discountPercent: value.discountPercent,
    discountAmount: t.discountAmount,
    subTotal: t.subTotal,
    taxTotal: t.taxTotal,
    total: t.total,
    currency: (cur && cur.settingValue) || 'IDR',
    notes: value.notes,
    approvalStatus: verdict.requiresApproval ? 'pending' : 'not_required',
    requiresApproval: verdict.requiresApproval,
    limit: verdict.limit,
  };
}

const methods = createCRUDController('Quote');

methods.create = handle(async (req, res) => {
  const data = await buildQuoteData(req, req.body);
  const { requiresApproval, limit, ...doc } = data;
  const number = await nextSettingNumber('last_quote_number');
  const year = new Date().getFullYear();
  const q = await Quote().create({
    ...doc,
    createdBy: req.admin._id,
    number,
    year,
    code: formatCode('QT', year, number),
    status: 'draft',
  });
  await audit(req, {
    action: 'QUOTE_CREATED',
    entity: 'quote',
    entityId: q._id,
    reference: q.code,
    details: { total: q.total, discountPercent: q.discountPercent, approvalStatus: q.approvalStatus },
  });
  return res.status(200).json({
    success: true,
    result: q,
    message: requiresApproval
      ? `Quote ${q.code} dibuat. Diskon ${q.discountPercent}% melebihi kewenangan Anda (${limit}%), menunggu persetujuan Manager/Owner.`
      : `Quote ${q.code} berhasil dibuat.`,
  });
});

methods.update = handle(async (req, res) => {
  const q = await Quote().findOne({ _id: req.params.id, removed: false });
  if (!q) throw new HttpError(404, 'Quote tidak ditemukan.');
  if (!EDITABLE_STATUS.includes(q.status)) {
    throw new HttpError(409, `Quote berstatus "${q.status}" tidak dapat diubah.`);
  }
  const data = await buildQuoteData(req, req.body);
  const { requiresApproval, limit, ...doc } = data;
  Object.assign(q, doc, { updated: new Date() });
  if (!requiresApproval) {
    q.approvedBy = undefined;
    q.approvedAt = undefined;
  }
  await q.save();
  await audit(req, {
    action: 'QUOTE_UPDATED',
    entity: 'quote',
    entityId: q._id,
    reference: q.code,
    details: { total: q.total, discountPercent: q.discountPercent, approvalStatus: q.approvalStatus },
  });
  return res.status(200).json({
    success: true,
    result: q,
    message: requiresApproval
      ? `Quote ${q.code} diperbarui; diskon ${q.discountPercent}% menunggu persetujuan.`
      : `Quote ${q.code} berhasil diperbarui.`,
  });
});

methods.read = handle((req, res) => readOne(Quote(), req, res, { populate: POPULATE }));

methods.list = handle((req, res) =>
  paginatedList(Quote(), req, res, { populate: ['client'], filterable: ['status', 'approvalStatus'] })
);

methods.delete = handle(async (req, res) => {
  const q = await Quote().findOne({ _id: req.params.id, removed: false });
  if (!q) throw new HttpError(404, 'Quote tidak ditemukan.');
  if (q.status === 'converted') throw new HttpError(409, 'Quote yang sudah menjadi Sales Order tidak dapat dihapus.');
  q.removed = true;
  await q.save();
  await audit(req, { action: 'QUOTE_DELETED', entity: 'quote', entityId: q._id, reference: q.code });
  return res.status(200).json({ success: true, result: q, message: 'Quote berhasil dihapus.' });
});

methods.summary = handle(async (req, res) => {
  const rows = await Quote().aggregate([
    { $match: { removed: false } },
    { $group: { _id: '$status', count: { $sum: 1 }, total: { $sum: '$total' } } },
  ]);
  return res.status(200).json({ success: true, result: rows, message: 'Ringkasan quote' });
});

methods.mail = handle(async (req, res) => {
  return res.status(200).json({
    success: true,
    result: null,
    message: 'Pengiriman email belum dikonfigurasi pada lingkungan ini.',
  });
});

const ALLOWED_STATUS = ['draft', 'pending', 'sent', 'accepted', 'declined', 'cancelled'];

methods.status = handle(async (req, res) => {
  const { status } = req.body || {};
  if (!ALLOWED_STATUS.includes(status)) throw new HttpError(400, 'Status tidak valid.');
  const q = await Quote().findOne({ _id: req.params.id, removed: false });
  if (!q) throw new HttpError(404, 'Quote tidak ditemukan.');
  if (q.status === 'converted') throw new HttpError(409, 'Quote sudah dikonversi, status tidak dapat diubah.');
  if (status === 'accepted' && q.approvalStatus === 'pending') {
    throw new HttpError(400, 'Quote dengan diskon di atas kewenangan harus disetujui Manager/Owner sebelum diterima.');
  }
  if (status === 'accepted' && q.approvalStatus === 'rejected') {
    throw new HttpError(400, 'Diskon Quote ditolak. Ubah Quote terlebih dahulu.');
  }
  const prev = q.status;
  q.status = status;
  q.updated = new Date();
  await q.save();
  await audit(req, {
    action: 'QUOTE_STATUS',
    entity: 'quote',
    entityId: q._id,
    reference: q.code,
    details: { from: prev, to: status },
  });
  return res.status(200).json({ success: true, result: q, message: `Status Quote menjadi "${status}".` });
});

methods.approve = handle(async (req, res) => {
  const q = await Quote().findOne({ _id: req.params.id, removed: false });
  if (!q) throw new HttpError(404, 'Quote tidak ditemukan.');
  if (q.approvalStatus !== 'pending') throw new HttpError(409, 'Quote ini tidak sedang menunggu persetujuan.');
  const role = req.admin.role || 'owner';
  if (String(q.createdBy) === String(req.admin._id)) {
    throw new HttpError(403, 'Pemisahan tugas: pembuat Quote tidak boleh menyetujui diskonnya sendiri.');
  }
  if (!canApprove(q.discountPercent, role)) {
    throw new HttpError(
      403,
      `Diskon ${q.discountPercent}% di atas kewenangan role "${role}". Diperlukan persetujuan level lebih tinggi (Owner).`
    );
  }
  q.approvalStatus = 'approved';
  q.approvedBy = req.admin._id;
  q.approvedAt = new Date();
  q.updated = new Date();
  await q.save();
  await audit(req, {
    action: 'QUOTE_APPROVED',
    entity: 'quote',
    entityId: q._id,
    reference: q.code,
    details: { discountPercent: q.discountPercent },
  });
  return res.status(200).json({ success: true, result: q, message: 'Diskon Quote disetujui.' });
});

methods.reject = handle(async (req, res) => {
  const q = await Quote().findOne({ _id: req.params.id, removed: false });
  if (!q) throw new HttpError(404, 'Quote tidak ditemukan.');
  if (q.approvalStatus !== 'pending') throw new HttpError(409, 'Quote ini tidak sedang menunggu persetujuan.');
  q.approvalStatus = 'rejected';
  q.approvedBy = req.admin._id;
  q.approvedAt = new Date();
  q.updated = new Date();
  await q.save();
  await audit(req, {
    action: 'QUOTE_REJECTED',
    entity: 'quote',
    entityId: q._id,
    reference: q.code,
    details: { reason: (req.body && req.body.reason) || '' },
  });
  return res.status(200).json({ success: true, result: q, message: 'Diskon Quote ditolak.' });
});

// Cek ketersediaan stok untuk item Quote (dipakai sebelum menerbitkan penawaran)
methods.availability = handle(async (req, res) => {
  const q = await Quote().findOne({ _id: req.params.id, removed: false });
  if (!q) throw new HttpError(404, 'Quote tidak ditemukan.');
  const rows = [];
  for (const it of q.items) {
    if (!it.product) continue;
    const list = await stock.availabilityOf(null, it.product);
    const total = list.reduce((a, w) => a + w.available, 0);
    rows.push({
      sku: it.sku,
      itemName: it.itemName,
      requested: it.quantity,
      totalAvailable: total,
      sufficient: total >= it.quantity,
      warehouses: list,
    });
  }
  return res.status(200).json({ success: true, result: rows, message: 'Ketersediaan stok' });
});

methods.convert = handle(async (req, res) => {
  const mode = String(req.query.mode || 'strict');
  const out = await sales.createFromQuote(req, req.params.id, mode);
  return res.status(200).json({
    success: true,
    result: out.so,
    shortages: out.shortages,
    transfers: out.transfers,
    warnings: out.warnings,
    message: `Sales Order ${out.so.code} berhasil dibuat dan stok direservasi.`,
  });
});

module.exports = methods;
