const { Asset } = require('../models');
const { sanitize, httpError } = require('./assetFields');
const { cleanOptions, withDefaults } = require('./constants');

const HEX = /^#[0-9a-fA-F]{6}$/;

/** multer file -> validated backup object */
function parseBackup(file) {
  if (!file) throw httpError(400, 'Choose a backup (.json) file first');
  let data;
  try {
    data = JSON.parse(file.buffer.toString('utf8'));
  } catch (e) {
    throw httpError(400, 'This file is not valid JSON');
  }
  if (!data || data.app !== 'techsventory-backup' || !Array.isArray(data.assets)) {
    throw httpError(400, 'This is not a TechsVentory backup file');
  }
  if (data.assets.length > 20000) throw httpError(400, 'Backup is too large (max 20,000 items)');
  return data;
}

/** Loads the devices + settings of a backup into `company` (and saves it). */
async function applyBackup({ company, data, mode, withProfile, userId }) {
  const items = new Map();
  const warnings = [];
  data.assets.forEach((raw, i) => {
    try {
      const f = sanitize(raw || {}, { lenient: true });
      if (!f.assetId) { warnings.push(`Item ${i + 1}: no Asset ID - skipped`); return; }
      items.set(f.assetId, f);
    } catch (e) {
      warnings.push(`Item ${i + 1}: ${e.message}`);
    }
  });

  if (mode === 'replace') await Asset.deleteMany({ company: company._id });

  let created = 0;
  let updated = 0;
  if (items.size) {
    const ops = [...items.values()].map((f) => ({
      updateOne: {
        filter: { company: company._id, assetId: f.assetId },
        update: { $set: f, $setOnInsert: { createdBy: userId } },
        upsert: true,
      },
    }));
    const r = await Asset.bulkWrite(ops, { ordered: false });
    created = r.upsertedCount;
    updated = r.matchedCount;
  }

  const c = data.company || {};
  if (c.options && typeof c.options === 'object') company.options = cleanOptions(c.options, withDefaults(company.options));
  if (typeof c.assetPrefix === 'string' && c.assetPrefix.trim()) company.assetPrefix = c.assetPrefix.trim().slice(0, 30);
  if (withProfile) {
    if (typeof c.name === 'string' && c.name.trim()) company.name = c.name.trim().slice(0, 120);
    if (typeof c.themeColor === 'string' && HEX.test(c.themeColor)) company.themeColor = c.themeColor.toLowerCase();
    if (typeof c.logoUrl === 'string' && (!c.logoUrl || /^https?:\/\//i.test(c.logoUrl))) company.logoUrl = c.logoUrl;
  }

  // keep the Asset ID counter ahead of every restored id, so new ids never collide
  const escaped = company.assetPrefix.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const tail = new RegExp(`^${escaped}/(\\d+)$`);
  let maxSeq = mode === 'replace' ? 0 : company.assetSeq;
  maxSeq = Math.max(maxSeq, Number(c.assetSeq) || 0);
  items.forEach((_, id) => {
    const m = tail.exec(id);
    if (m) maxSeq = Math.max(maxSeq, Number(m[1]));
  });
  company.assetSeq = maxSeq;
  await company.save();

  return { mode, created, updated, total: items.size, warnings: warnings.slice(0, 50) };
}

module.exports = { parseBackup, applyBackup, HEX };
