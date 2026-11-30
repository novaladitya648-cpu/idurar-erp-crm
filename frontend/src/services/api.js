import axios from 'axios';
import { API_BASE_URL } from '@/config/serverApiConfig';
import storePersist from '@/redux/storePersist';

// Klien HTTP ringan untuk halaman-halaman modul NDD.
// Mengembalikan response.data ({ success, result, message, ... }) dan melempar error untuk 4xx/5xx.
const http = axios.create({ baseURL: API_BASE_URL, withCredentials: true });

http.interceptors.request.use((config) => {
  const auth = storePersist.get('auth');
  if (auth && auth.current && auth.current.token) {
    config.headers.Authorization = `Bearer ${auth.current.token}`;
  }
  return config;
});

http.interceptors.response.use(
  (r) => r,
  (error) => {
    const data = error && error.response && error.response.data;
    if (data && (data.jwtExpired || (data.error && data.error.name === 'JsonWebTokenError'))) {
      window.localStorage.removeItem('auth');
      window.localStorage.removeItem('isLogout');
      window.location.href = '/logout';
    }
    return Promise.reject(error);
  }
);

const OK = { validateStatus: (s) => (s >= 200 && s < 300) || s === 203 };

export const get = async (path, params) => (await http.get(path, { params, ...OK })).data;
export const post = async (path, data) => (await http.post(path, data || {}, OK)).data;
export const patch = async (path, data) => (await http.patch(path, data || {}, OK)).data;
export const del = async (path) => (await http.delete(path, OK)).data;

/** Daftar lengkap sebuah entitas (array, kosong jika tidak ada). */
export const listAll = async (entity, params) => {
  const r = await get(`${entity}/listAll`, params);
  return Array.isArray(r.result) ? r.result : [];
};

export const errMsg = (e) =>
  (e && e.response && e.response.data && e.response.data.message) ||
  (e && e.message) ||
  'Terjadi kesalahan';

export const errData = (e) => (e && e.response && e.response.data) || {};

export const currentRole = () => {
  const auth = storePersist.get('auth');
  return (auth && auth.current && auth.current.role) || 'owner';
};

export default { get, post, patch, del, listAll, errMsg, errData, currentRole };
