const { DISCOUNT_LIMIT, MAX_DISCOUNT_PERCENT } = require('../config/permissions');

/** Evaluasi diskon terhadap kewenangan role pembuat. */
function evaluateDiscount(percent, role) {
  const p = Number(percent || 0);
  if (!Number.isFinite(p) || p < 0) {
    return { allowed: false, requiresApproval: false, reason: 'Diskon tidak valid.' };
  }
  if (p > MAX_DISCOUNT_PERCENT) {
    return {
      allowed: false,
      requiresApproval: false,
      reason: `Diskon ${p}% melebihi batas mutlak sistem (${MAX_DISCOUNT_PERCENT}%).`,
    };
  }
  const limit = DISCOUNT_LIMIT[role] ?? 0;
  return { allowed: true, requiresApproval: p > limit, limit };
}

/** Apakah role tertentu berwenang menyetujui diskon sebesar percent? */
function canApprove(percent, role) {
  const limit = DISCOUNT_LIMIT[role] ?? 0;
  return Number(percent || 0) <= limit;
}

module.exports = { evaluateDiscount, canApprove };
