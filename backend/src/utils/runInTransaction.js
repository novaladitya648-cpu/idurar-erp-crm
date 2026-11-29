const mongoose = require('mongoose');

/** Jalankan fn(session) di dalam transaksi Mongo (auto-retry untuk write conflict). */
async function runInTransaction(fn) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

module.exports = runInTransaction;
