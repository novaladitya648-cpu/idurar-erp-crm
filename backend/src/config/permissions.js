// Matriks hak akses (role-permission matrix) PT NDD.
// Kunci: `${entity}:${aksi}`. Jika kunci tidak ada -> semua user login boleh.
// Jika nilainya [] -> tidak ada yang boleh (hanya lewat proses sistem).
const ROLES = ['owner', 'manager', 'sales', 'warehouse', 'finance'];

const OM = ['owner', 'manager'];
const SALES = ['owner', 'manager', 'sales'];
const WH = ['owner', 'manager', 'warehouse'];
const FIN = ['owner', 'manager', 'finance'];

// Batas diskon (persen) per role dan batas mutlak sistem.
const DISCOUNT_LIMIT = { owner: 30, manager: 15, sales: 5, warehouse: 0, finance: 0 };
const MAX_DISCOUNT_PERCENT = 30;

const matrix = {
  // master data
  'client:create': SALES,
  'client:update': SALES,
  'client:delete': SALES,
  'product:create': WH,
  'product:update': WH,
  'product:delete': WH,
  'warehouse:create': WH,
  'warehouse:update': WH,
  'warehouse:delete': WH,
  'supplier:create': WH,
  'supplier:update': WH,
  'supplier:delete': WH,
  'taxes:create': FIN,
  'taxes:update': FIN,
  'taxes:delete': FIN,
  'paymentmode:create': FIN,
  'paymentmode:update': FIN,
  'paymentmode:delete': FIN,

  // penjualan
  'quote:create': SALES,
  'quote:update': SALES,
  'quote:delete': SALES,
  'quote:status': SALES,
  'quote:convert': SALES,
  'quote:approve': OM,
  'quote:reject': OM,
  'salesorder:create': [],
  'salesorder:update': [],
  'salesorder:delete': [],
  'salesorder:reserve': SALES,
  'salesorder:cancel': SALES,
  'salesorder:deliver': WH,
  'delivery:create': [],
  'delivery:update': [],
  'delivery:delete': [],
  'delivery:invoice': FIN,
  'salesreturn:create': ['owner', 'manager', 'warehouse', 'sales'],
  'salesreturn:update': [],
  'salesreturn:delete': [],

  // keuangan
  'invoice:create': FIN,
  'invoice:update': FIN,
  'invoice:delete': FIN,
  'payment:create': FIN,
  'payment:update': FIN,
  'payment:delete': FIN,

  // stok (hanya lewat endpoint mutasi)
  'stockbalance:create': [],
  'stockbalance:update': [],
  'stockbalance:delete': [],
  'stockledger:create': [],
  'stockledger:update': [],
  'stockledger:delete': [],
  'stock:movement': WH,
  'stock:adjustment': OM,

  // audit (tidak bisa diubah / dihapus)
  'auditlog:create': [],
  'auditlog:update': [],
  'auditlog:delete': [],
  'auditlog:list': OM,
  'auditlog:listAll': OM,
  'auditlog:read': OM,
  'auditlog:search': OM,
  'auditlog:filter': OM,
  'auditlog:summary': OM,

  // laporan
  'dashboard:reconciliation': OM.concat(['finance']),
};

module.exports = { ROLES, matrix, DISCOUNT_LIMIT, MAX_DISCOUNT_PERCENT };
