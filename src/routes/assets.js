const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const { Asset, Company } = require('../models');
const companyAccess = require('../middleware/companyAccess');
const { CATEGORIES, normalizeStatus } = require('../utils/constants');
const { parseDate } = require('../utils/parse');
const { buildWorkbook, parseWorkbook } = require('../utils/excel');

const router = express.Router({ mergeParams: true });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024 } });

const httpError = (status, message) => Object.assign(new Error(message), { status });

const TEXT_FIELDS = [
  'assetId', 'brand', 'model', 'processor', 'ram', 'storageSSD', 'storageHDD', 'os',
  'serialNo', 'capacity', 'assignedTo', 'empId', 'department', 'location', 'remarks',
];

function sanitize(body) {
  const out = {};
  TEXT_FIELDS.forEach((k) => {
    if (body[k] !== undefined) out[k] = String(body[k] ?? '').trim().slice(0, 300);
  });
  if (body.category !== undefined) {
    if (!CATEGORIES.includes(body.category)) throw httpError(400, 'Unknown category');
    out.category = body.category;
  }
  if (body.status !== undefined) out.status = normalizeStatus(body.status);
  if (body.purchaseDate !== undefined) out.purchaseDate = parseDate(body.purchaseDate);
  return out;
}

/** Reserve `n` sequential asset ids like  LLD/00123  for this company */
async function reserveAssetIds(companyId, n) {
  const c = await Company.findByIdAndUpdate(companyId, { $inc: { assetSeq: n } }, { new: true });
  const start = c.assetSeq - n + 1;
  return Array.from({ length: n }, (_, i) => `${c.assetPrefix}/${String(start + i).padStart(5, '0')}`);
}

const safeName = (s) => String(s).replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'company';

/* ------------------------------ list ------------------------------ */
router.get('/', companyAccess('view'), async (req, res, next) => {
  try {
    const filter = { company: req.company._id };
    if (req.query.category) filter.category = req.query.category;
    if (req.query.status) filter.status = req.query.status;
    const assets = await Asset.find(filter).sort({ createdAt: 1, _id: 1 }).limit(10000);
    res.json(assets);
  } catch (err) {
    next(err);
  }
});

/* --------------------------- export / template --------------------------- */
async function sendWorkbook(req, res, template) {
  const which = ['laptops', 'desktops', 'accessories'].includes(req.query.sheet) ? req.query.sheet : 'all';
  const assets = template ? [] : await Asset.find({ company: req.company._id }).sort({ createdAt: 1, _id: 1 }).lean();
  const buffer = await buildWorkbook({
    companyName: req.company.name,
    assets,
    which,
    template,
    timezone: process.env.EXPORT_TIMEZONE || 'Asia/Dhaka',
  });
  const stamp = new Date().toISOString().slice(0, 10);
  const file = template
    ? `${safeName(req.company.name)}-import-template.xlsx`
    : `${safeName(req.company.name)}-IT-Inventory-${stamp}.xlsx`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
  res.send(Buffer.from(buffer));
}

router.get('/export', companyAccess('export'), (req, res, next) => sendWorkbook(req, res, false).catch(next));
router.get('/template', companyAccess('view'), (req, res, next) => sendWorkbook(req, res, true).catch(next));

/* ------------------------------- import ------------------------------- */
router.post('/import', companyAccess('import'), upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw httpError(400, 'Choose an .xlsx file first');
    const fallback = CATEGORIES.includes(req.body.category) ? req.body.category : 'Laptop';

    let parsed;
    try {
      parsed = await parseWorkbook(req.file.buffer, fallback);
    } catch (e) {
      throw httpError(400, 'Could not read this file. Please upload an .xlsx Excel file.');
    }
    const { rows, errors, skipped } = parsed;
    if (!rows.length) {
      return res.json({ created: 0, updated: 0, skipped, total: 0, errors: errors.length ? errors : [{ sheet: '-', row: 0, message: 'No data rows found' }] });
    }

    // auto-generate ids for rows without one
    const blanks = rows.filter((r) => !r.assetId);
    if (blanks.length) {
      const ids = await reserveAssetIds(req.company._id, blanks.length);
      blanks.forEach((r, i) => { r.assetId = ids[i]; });
    }

    // same Asset ID twice in the file: the last row wins
    const byId = new Map();
    rows.forEach((r) => {
      if (byId.has(r.assetId)) errors.push({ sheet: r._sheet, row: r._row, message: `Duplicate Asset ID ${r.assetId} - earlier row replaced` });
      byId.set(r.assetId, r);
    });

    const ops = [...byId.values()].map((r) => {
      const { _sheet, _row, assetId, ...fields } = r;
      return {
        updateOne: {
          filter: { company: req.company._id, assetId },
          update: { $set: fields, $setOnInsert: { createdBy: req.user._id } },
          upsert: true,
        },
      };
    });

    const result = await Asset.bulkWrite(ops, { ordered: true });
    res.json({
      created: result.upsertedCount,
      updated: result.matchedCount,
      skipped,
      total: ops.length,
      errors: errors.slice(0, 100),
    });
  } catch (err) {
    next(err);
  }
});

/* ------------------------------ create ------------------------------- */
router.post('/', companyAccess('create'), async (req, res, next) => {
  try {
    const data = sanitize(req.body);
    if (!data.assetId) [data.assetId] = await reserveAssetIds(req.company._id, 1);
    const asset = await Asset.create({ ...data, company: req.company._id, createdBy: req.user._id });
    res.status(201).json(asset);
  } catch (err) {
    if (err.code === 11000) return next(httpError(409, 'This Asset ID already exists in your company'));
    next(err);
  }
});

/* ------------------------------ update ------------------------------- */
router.patch('/:id', companyAccess('edit'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw httpError(404, 'Asset not found');
    const data = sanitize(req.body);
    if (data.assetId === '') throw httpError(400, 'Asset ID cannot be empty');
    const asset = await Asset.findOneAndUpdate(
      { _id: req.params.id, company: req.company._id },
      { $set: data },
      { new: true, runValidators: true }
    );
    if (!asset) throw httpError(404, 'Asset not found');
    res.json(asset);
  } catch (err) {
    if (err.code === 11000) return next(httpError(409, 'This Asset ID already exists in your company'));
    next(err);
  }
});

/* ------------------------------ delete ------------------------------- */
router.delete('/:id', companyAccess('delete'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw httpError(404, 'Asset not found');
    const r = await Asset.deleteOne({ _id: req.params.id, company: req.company._id });
    if (!r.deletedCount) throw httpError(404, 'Asset not found');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
