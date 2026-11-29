const mongoose = require('mongoose');

const pad = (n, len = 4) => String(n).padStart(len, '0');

/**
 * Nomor urut atomik per kunci (tidak pernah ganda, aman untuk request bersamaan).
 */
async function nextSequence(key, { session } = {}) {
  const Counter = mongoose.model('Counter');
  try {
    await Counter.updateOne({ key }, { $setOnInsert: { seq: 0 } }, { upsert: true });
  } catch (e) {
    if (!e || e.code !== 11000) throw e;
  }
  const doc = await Counter.findOneAndUpdate(
    { key },
    { $inc: { seq: 1 } },
    { new: true, ...(session ? { session } : {}) }
  );
  return doc.seq;
}

/** Naikkan nilai setting (mis. last_invoice_number) secara atomik dan kembalikan nilai barunya. */
async function nextSettingNumber(settingKey, { session } = {}) {
  const Setting = mongoose.model('Setting');
  const doc = await Setting.findOneAndUpdate(
    { settingKey },
    { $inc: { settingValue: 1 } },
    { new: true, ...(session ? { session } : {}) }
  );
  if (doc) return Number(doc.settingValue);
  return nextSequence(`setting-${settingKey}`, { session });
}

const formatCode = (prefix, year, seq) => `${prefix}-${year}-${pad(seq)}`;

module.exports = { nextSequence, nextSettingNumber, formatCode, pad };
