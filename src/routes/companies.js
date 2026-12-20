const express = require('express');
const { Company, Member, Asset } = require('../models');
const companyAccess = require('../middleware/companyAccess');
const { PERMISSIONS } = require('../utils/permissions');
const { shapeCompany, shapeMembership, defaultPrefix } = require('../utils/shape');
const { cleanOptions, withDefaults } = require('../utils/constants');

const router = express.Router();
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

router.use('/:cid/members', require('./members'));
router.use('/:cid/assets', require('./assets'));
router.use('/:cid/data', require('./data'));

module.exports = router;
