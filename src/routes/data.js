const express = require('express');
const multer = require('multer');
const { Asset } = require('../models');
const companyAccess = require('../middleware/companyAccess');
const { httpError } = require('../utils/assetFields');
const { withDefaults } = require('../utils/constants');
const { parseBackup, applyBackup } = require('../utils/backup');

const router = express.Router({ mergeParams: true });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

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
    const data = parseBackup(req.file);
    const mode = req.body.mode === 'replace' ? 'replace' : 'merge';
    const summary = await applyBackup({
      company: req.company, data, mode, withProfile: req.body.profile === 'true', userId: req.user._id,
    });
    res.json(summary);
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
