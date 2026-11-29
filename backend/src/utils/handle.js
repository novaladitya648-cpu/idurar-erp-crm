const HttpError = require('./httpError');

/**
 * Bungkus handler agar HttpError menjadi respons JSON rapi.
 * Error lain dilempar ulang ke catchErrors (500).
 */
const handle = (fn) => async (req, res) => {
  try {
    return await fn(req, res);
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.statusCode).json({
        success: false,
        result: null,
        message: error.message,
        ...error.extra,
      });
    }
    if (error && error.code === 11000) {
      return res.status(409).json({
        success: false,
        result: null,
        message: 'Data ganda terdeteksi (nomor/kode sudah dipakai).',
      });
    }
    throw error;
  }
};

module.exports = handle;
