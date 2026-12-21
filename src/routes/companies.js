const express = require('express');
const multer = require('multer');
const mongoose = require('mongoose');
const { Company, Member, Asset } = require('../models');
const companyAccess = require('../middleware/companyAccess');
const { PERMISSIONS } = require('../utils/permissions');
const { shapeCompany, shapeMembership, defaultPrefix } = require('../utils/shape');
const { cleanOptions, withDefaults } = require('../utils/constants');
const { parseBackup, applyBackup } = require('../utils/backup');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const HEX = /^#[0-9a-fA-F]{6}$/;

function cleanCompanyFields(body, partial = false, base = null) {
  const out = {};
  if (body.name !== undefined || !partial) {
    const name = String(body.name || '').trim();
    if (!name) throw Object.assign(new Error('Company name is required'), { status: 400 });
    out.name = name.slice(0, 120);
  }
  if (body.themeColor !== undefined) {
    if (!HEX.test(body.themeColor)) throw Object.assign(new Error('Theme color must look like #1d6ff2'), { status: 400 });
    out.themeColor = body.themeColor.toLowerCase();
  }
  if (body.logoUrl !== undefined) {
    const url = String(body.logoUrl || '').trim();
    if (url && !/^https?:\/\//i.test(url)) throw Object.assign(new Error('Invalid logo URL'), { status: 400 });
    out.logoUrl = url;
  }
  if (body.assetPrefix !== undefined) {
    out.assetPrefix = String(body.assetPrefix || '').trim().slice(0, 30) || 'AST';
  }
  if (body.options !== undefined) {
    if (!body.options || typeof body.options !== 'object') throw Object.assign(new Error('Invalid lists'), { status: 400 });
    out.options = cleanOptions(body.options, withDefaults(base));
  }
  return out;
}

// Create a company (creator becomes admin + owner)
router.post('/', async (req, res, next) => {
  try {
    const owned = await Company.countDocuments({ owner: req.user._id });
    if (owned >= 10) return res.status(400).json({ message: 'You can own up to 10 companies' });

    const fields = cleanCompanyFields(req.body);
    if (!fields.assetPrefix) fields.assetPrefix = defaultPrefix(fields.name);

    const company = await Company.create({ ...fields, owner: req.user._id });
    const member = await Member.create({
      company: company._id,
      user: req.user._id,
      email: req.user.email,
      name: req.user.name,
      role: 'admin',
      permissions: PERMISSIONS,
      status: 'active',
    });
    member.company = company;
    res.status(201).json(shapeMembership(member));
  } catch (err) {
    next(err);
  }
});

// Create a brand-new company straight from a backup file (used on the first screen after login)
router.post('/restore', upload.single('file'), async (req, res, next) => {
  let company = null;
  let member = null;
  try {
    const data = parseBackup(req.file);
    const owned = await Company.countDocuments({ owner: req.user._id });
    if (owned >= 10) return res.status(400).json({ message: 'You can own up to 10 companies' });

    const c = data.company || {};
    const name = String(c.name || '').trim().slice(0, 120) || 'Restored company';
    company = await Company.create({ name, assetPrefix: String(c.assetPrefix || '').trim().slice(0, 30) || defaultPrefix(name), owner: req.user._id });
    member = await Member.create({
      company: company._id, user: req.user._id, email: req.user.email, name: req.user.name,
      role: 'admin', permissions: PERMISSIONS, status: 'active',
    });
    const summary = await applyBackup({ company, data, mode: 'replace', withProfile: true, userId: req.user._id });
    member.company = company;
    res.status(201).json({ membership: shapeMembership(member), summary });
  } catch (err) {
    if (member) await Member.deleteOne({ _id: member._id }).catch(() => {});
    if (company) {
      await Promise.all([Asset.deleteMany({ company: company._id }), Company.deleteOne({ _id: company._id })]).catch(() => {});
    }
    next(err);
  }
});

router.get('/:cid', companyAccess(), (req, res) => {
  res.json({ ...shapeCompany(req.company), role: req.member.role, permissions: req.perms });
});

router.patch('/:cid', companyAccess('manageCompany'), async (req, res, next) => {
  try {
    const fields = cleanCompanyFields(req.body, true, req.company.options);
    Object.assign(req.company, fields);
    await req.company.save();
    res.json(shapeCompany(req.company));
  } catch (err) {
    next(err);
  }
});

// Only the owner can delete the company with everything in it
router.delete('/:cid', companyAccess(), async (req, res, next) => {
  try {
    if (!req.isOwner) return res.status(403).json({ message: 'Only the company owner can delete it' });
    await Promise.all([
      Asset.deleteMany({ company: req.company._id }),
      Member.deleteMany({ company: req.company._id }),
      Company.deleteOne({ _id: req.company._id }),
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Hand the company over to another active team member (owner only)
router.post('/:cid/transfer-owner', companyAccess(), async (req, res, next) => {
  try {
    if (!req.isOwner) return res.status(403).json({ message: 'Only the company owner can transfer ownership' });
    if (String(req.body.confirmName || '').trim() !== req.company.name) {
      return res.status(400).json({ message: 'Type the company name exactly to confirm' });
    }
    if (!mongoose.isValidObjectId(req.body.memberId)) return res.status(400).json({ message: 'Choose a team member' });

    const target = await Member.findOne({ _id: req.body.memberId, company: req.company._id, status: 'active' }).populate('user');
    if (!target || !target.user) return res.status(404).json({ message: 'Choose an active team member (they must have logged in once)' });
    if (String(target.user._id) === String(req.user._id)) return res.status(400).json({ message: 'You are already the owner' });

    target.role = 'admin';
    target.permissions = PERMISSIONS;
    await target.save();
    req.company.owner = target.user._id;
    await req.company.save();
    // the previous owner stays in the team as an admin
    res.json({ ok: true, owner: { name: target.user.name, email: target.user.email } });
  } catch (err) {
    next(err);
  }
});

router.use('/:cid/members', require('./members'));
router.use('/:cid/assets', require('./assets'));
router.use('/:cid/data', require('./data'));

module.exports = router;
