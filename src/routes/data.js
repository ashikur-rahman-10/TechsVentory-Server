const express = require('express');
const multer = require('multer');
const { Asset } = require('../models');
const companyAccess = require('../middleware/companyAccess');
const { sanitize, httpError } = require('../utils/assetFields');
const { cleanOptions, withDefaults } = require('../utils/constants');

const router = express.Router({ mergeParams: true });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const HEX = /^#[0-9a-fA-F]{6}$/;

// Backup / restore / wipe are owner-only
const ownerOnly = [
  companyAccess(),
  (req, res, next) => (req.isOwner ? next() : res.status(403).json({ message: 'Only the company owner can do this' })),
];

const BACKUP_FIELDS = [
  'category', 'assetId', 'brand', 'model', 'serialNo', 'processor', 'ram', 'storageSSD', 'storageHDD', 'os',
  'purchaseDate', 'assignedTo', 'empId', 'department', 'location', 'status', 'remarks', 'accessories',
];

/* ------------------------------ backup ------------------------------ */
router.get('/backup', ownerOnly, async (req, res, next) => {
  try {
    const c = req.company;
    const assets = await Asset.find({ company: c._id }).sort({ createdAt: 1, _id: 1 }).lean();
    const backup = {
      app: 'techsventory-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      company: {
        name: c.name,
        logoUrl: c.logoUrl || '',
        themeColor: c.themeColor,
        assetPrefix: c.assetPrefix,
        assetSeq: c.assetSeq,
        options: withDefaults(c.options),
      },
      assets: assets.map((a) => {
        const row = {};
        BACKUP_FIELDS.forEach((k) => { row[k] = a[k] === undefined ? (k === 'accessories' ? [] : '') : a[k]; });
        return row;
      }),
    };
    const safe = String(c.name).replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'company';
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${safe}-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.send(JSON.stringify(backup, null, 2));
  } catch (err) {
    next(err);
  }
});

/* ------------------------------ restore ----------------------------- */
router.post('/restore', ownerOnly, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw httpError(400, 'Choose a backup (.json) file first');
    let data;
    try {
      data = JSON.parse(req.file.buffer.toString('utf8'));
    } catch (e) {
      throw httpError(400, 'This file is not valid JSON');
    }
    if (!data || data.app !== 'techsventory-backup' || !Array.isArray(data.assets)) {
      throw httpError(400, 'This is not a TechsVentory backup file');
    }
    if (data.assets.length > 20000) throw httpError(400, 'Backup is too large (max 20,000 items)');

    const mode = req.body.mode === 'replace' ? 'replace' : 'merge';
    const withProfile = req.body.profile === 'true';
    const company = req.company;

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
          update: { $set: f, $setOnInsert: { createdBy: req.user._id } },
          upsert: true,
        },
      }));
      const r = await Asset.bulkWrite(ops, { ordered: false });
      created = r.upsertedCount;
      updated = r.matchedCount;
    }

    // company settings stored in the backup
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

    res.json({ mode, created, updated, total: items.size, warnings: warnings.slice(0, 50) });
  } catch (err) {
    next(err);
  }
});

/* ------------------------------- wipe ------------------------------- */
router.delete('/', ownerOnly, async (req, res, next) => {
  try {
    const company = req.company;
    if (String((req.body || {}).confirmName || '').trim() !== company.name) {
      throw httpError(400, 'Type the company name exactly to confirm');
    }
    const r = await Asset.deleteMany({ company: company._id });
    company.assetSeq = 0;
    if (req.body.resetOptions) company.options = null;
    await company.save();
    res.json({ deleted: r.deletedCount });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
