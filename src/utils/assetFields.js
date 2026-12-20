const { CATEGORIES, normalizeStatus, normalizeAccessoryType } = require('./constants');
const { parseDate } = require('./parse');

const TEXT_FIELDS = [
  'assetId', 'brand', 'model', 'serialNo', 'processor', 'ram', 'storageSSD', 'storageHDD', 'os',
  'assignedTo', 'empId', 'department', 'location', 'remarks',
];

const httpError = (status, message) => Object.assign(new Error(message), { status });

/** Cleans a request body (or a backup row) into fields that are safe to save. Only sent keys are returned. */
function sanitize(body, { lenient = false } = {}) {
  const out = {};
  TEXT_FIELDS.forEach((k) => {
    if (body[k] !== undefined) out[k] = String(body[k] ?? '').trim().slice(0, 300);
  });
  if (body.category !== undefined) {
    if (CATEGORIES.includes(body.category)) out.category = body.category;
    else if (lenient) out.category = 'Laptop';
    else throw httpError(400, 'Item type must be Laptop or Desktop');
  }
  if (body.status !== undefined) out.status = normalizeStatus(body.status);
  if (body.purchaseDate !== undefined) out.purchaseDate = parseDate(body.purchaseDate);
  if (body.accessories !== undefined) {
    out.accessories = (Array.isArray(body.accessories) ? body.accessories : [])
      .slice(0, 40)
      .map((a) => ({
        type: normalizeAccessoryType(a && a.type),
        detail: String((a && a.detail) ?? '').trim().slice(0, 200),
      }))
      .filter((a) => a.type);
  }
  return out;
}

module.exports = { sanitize, httpError, TEXT_FIELDS };
