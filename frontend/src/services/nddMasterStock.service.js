import axios from 'axios';
import { API_BASE_URL } from '@/config/serverApiConfig';
import storePersist from '@/redux/storePersist';

/**
 * Service Frontend Orang 1: Master Data, Gudang & Saldo Stok
 * PT Nusantara Distribusi Digital (NDD) - Batch 1
 *
 * Hanya menangani operasi GET (read/list) untuk:
 * - warehouse (3 gudang: Surabaya, Jakarta, Semarang)
 * - product (master produk jaringan)
 * - supplier (master pemasok)
 * - stockbalance (saldo stok per gudang & produk)
 */

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
});

apiClient.interceptors.request.use((config) => {
  const auth = storePersist.get('auth');
  if (auth?.current?.token) {
    config.headers.Authorization = `Bearer ${auth.current.token}`;
  }
  return config;
});

// Data dummy DIHAPUS: halaman selalu menampilkan data asli dari API.
// Export dipertahankan (kosong) agar import lama tidak rusak.
export const DUMMY_WAREHOUSES = [];
export const DUMMY_PRODUCTS = [];
export const DUMMY_SUPPLIERS = [];
export const DUMMY_STOCK_BALANCES = [];

/**
 * Normalizer response list / listAll sesuai kontrak Batch 1:
 * - Koleksi kosong mengembalikan status HTTP 203 (di list success: true, di listAll success: false)
 * - Cek Array.isArray(data?.result), perlakukan kosong sebagai [] bukan error
 * - Konversi pagination.page ke Number
 */
function normalizeListResponse(response) {
  const payload = response?.data || {};
  const items = Array.isArray(payload.result) ? payload.result : [];
  const pagination = payload.pagination
    ? {
        page: Number(payload.pagination.page) || 1,
        pages: Number(payload.pagination.pages) || 0,
        count: Number(payload.pagination.count) || items.length,
      }
    : {
        page: 1,
        pages: items.length > 0 ? 1 : 0,
        count: items.length,
      };

  return {
    items,
    pagination,
    message: payload.message || '',
  };
}

/**
 * Normalizer relasi product & warehouse pada StockBalance
 * Mendukung bentuk objek ter-populate maupun string ID mentah
 */
export function normalizeStockBalances(rawBalances = [], warehouses = [], products = []) {
  const warehouseMap = new Map(warehouses.map((w) => [String(w._id), w]));
  const productMap = new Map(products.map((p) => [String(p._id), p]));

  return rawBalances.map((item) => {
    const whObj =
      item.warehouse && typeof item.warehouse === 'object'
        ? item.warehouse
        : warehouseMap.get(String(item.warehouse || item.warehouseId)) || {
            _id: item.warehouse || item.warehouseId || '-',
            code: '-',
            name: 'Gudang Tidak Diketahui',
            city: '-',
          };

    const prdObj =
      item.product && typeof item.product === 'object'
        ? item.product
        : productMap.get(String(item.product || item.productId)) || {
            _id: item.product || item.productId || '-',
            sku: '-',
            name: 'Produk Tidak Diketahui',
            unit: 'Unit',
            minStock: 0,
          };

    const physicalQty = Number(item.physicalQty ?? item.qty ?? 0);
    const reservedQty = Number(item.reservedQty ?? 0);
    const availableQty =
      item.availableQty !== undefined ? Number(item.availableQty) : physicalQty - reservedQty;

    return {
      ...item,
      warehouse: whObj,
      product: prdObj,
      physicalQty,
      reservedQty,
      availableQty,
    };
  });
}

async function fetchEntityWithFallback(endpoint, params, fallbackItems) {
  try {
    const response = await apiClient.get(endpoint, {
      params,
      validateStatus: (status) => (status >= 200 && status < 300) || status === 203,
    });

    const normalized = normalizeListResponse(response);
    return {
      ...normalized,
      isFallback: false,
      error: null,
    };
  } catch (err) {
    const errorMsg =
      err?.response?.data?.message ||
      err?.message ||
      'Gagal terhubung ke server API backend.';

    return {
      items: [],
      pagination: { page: 1, pages: 0, count: 0 },
      message: 'Gagal memuat data dari API',
      isFallback: false,
      error: errorMsg,
    };
  }
}

const nddMasterStockService = {
  getWarehouses: async (params = {}) => {
    return fetchEntityWithFallback('warehouse/listAll', params, DUMMY_WAREHOUSES);
  },

  getProducts: async (params = {}) => {
    return fetchEntityWithFallback('product/listAll', params, DUMMY_PRODUCTS);
  },

  getSuppliers: async (params = {}) => {
    return fetchEntityWithFallback('supplier/listAll', params, DUMMY_SUPPLIERS);
  },

  getStockBalances: async (params = {}) => {
    // Kontrak Batch 1: StockBalance tidak punya field enabled, gunakan sortBy=updated
    const queryParams = {
      sortBy: 'updated',
      sortValue: -1,
      items: 100,
      ...params,
    };
    return fetchEntityWithFallback('stockbalance/list', queryParams, DUMMY_STOCK_BALANCES);
  },
};

export default nddMasterStockService;
