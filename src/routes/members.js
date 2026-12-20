const express = require('express');
const mongoose = require('mongoose');
const { Member, User } = require('../models');
const companyAccess = require('../middleware/companyAccess');
const { PERMISSIONS, ROLES, ROLE_PRESETS, sanitizePermissions } = require('../utils/permissions');
const { shapeMember } = require('../utils/shape');

const router = express.Router({ mergeParams: true });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const httpError = (status, message) => Object.assign(new Error(message), { status });
const actorIsAdmin = (req) => req.member.role === 'admin';

/** Resolve role + permissions from the request and make sure the actor is allowed to hand them out. */
function resolveGrant(req, body) {
  const role = ROLES.includes(body.role) ? body.role : 'viewer';
  if (role === 'admin' && !actorIsAdmin(req)) throw httpError(403, 'Only an admin can make someone an admin');

  const permissions = role === 'admin'
    ? [...PERMISSIONS]
    : sanitizePermissions(body.permissions || ROLE_PRESETS[role]);

  if (!actorIsAdmin(req)) {
    const extra = permissions.filter((p) => !req.perms.includes(p));
    if (extra.length) throw httpError(403, `You cannot grant permissions you do not have (${extra.join(', ')})`);
  }
  return { role, permissions };
}

async function activeAdminCount(companyId) {
  return Member.countDocuments({ company: companyId, role: 'admin', status: 'active' });
}

// Everyone in the company can see the team list
router.get('/', companyAccess(), async (req, res, next) => {
  try {
    const members = await Member.find({ company: req.company._id }).populate('user').sort({ createdAt: 1 });
    res.json(members.map((m) => shapeMember(m, req.company.owner)));
  } catch (err) {
    next(err);
  }
});

// Invite / add a member by email
router.post('/', companyAccess('manageMembers'), async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!EMAIL.test(email)) throw httpError(400, 'Enter a valid email address');
    const { role, permissions } = resolveGrant(req, req.body);

    const existing = await Member.findOne({ company: req.company._id, email });
    if (existing) throw httpError(409, 'This email is already in the team');

    // If that person already has a verified TechsVentory account they join immediately
    const user = await User.findOne({ email, emailVerified: true });
    const member = await Member.create({
      company: req.company._id,
      user: user ? user._id : null,
      email,
      name: String(req.body.name || '').trim(),
      role,
      permissions,
      status: user ? 'active' : 'invited',
      invitedBy: req.user._id,
    });
    await member.populate('user');
    res.status(201).json(shapeMember(member, req.company.owner));
  } catch (err) {
    next(err);
  }
});

async function loadTarget(req) {
  if (!mongoose.isValidObjectId(req.params.mid)) throw httpError(404, 'Member not found');
  const target = await Member.findOne({ _id: req.params.mid, company: req.company._id }).populate('user');
  if (!target) throw httpError(404, 'Member not found');
  return target;
}

const isOwnerMember = (req, target) => target.user && String(target.user._id) === String(req.company.owner);

// Change role / permissions
router.patch('/:mid', companyAccess('manageMembers'), async (req, res, next) => {
  try {
    const target = await loadTarget(req);
    if (isOwnerMember(req, target)) throw httpError(403, 'The company owner always stays admin');
    if (target.role === 'admin' && !actorIsAdmin(req)) throw httpError(403, 'Only an admin can change another admin');

    const { role, permissions } = resolveGrant(req, req.body);
    if (target.role === 'admin' && role !== 'admin' && (await activeAdminCount(req.company._id)) <= 1) {
      throw httpError(400, 'The company needs at least one admin');
    }
    target.role = role;
    target.permissions = permissions;
    await target.save();
    res.json(shapeMember(target, req.company.owner));
  } catch (err) {
    next(err);
  }
});

// Remove a member (or leave the company yourself)
router.delete('/:mid', companyAccess(), async (req, res, next) => {
  try {
    const target = await loadTarget(req);
    const self = target.user && String(target.user._id) === String(req.user._id);

    if (!self && !req.perms.includes('manageMembers')) throw httpError(403, 'You cannot remove other members');
    if (isOwnerMember(req, target)) throw httpError(403, 'The company owner cannot be removed');
    if (!self && target.role === 'admin' && !actorIsAdmin(req)) throw httpError(403, 'Only an admin can remove another admin');
    if (target.role === 'admin' && (await activeAdminCount(req.company._id)) <= 1) {
      throw httpError(400, 'The company needs at least one admin');
    }
    await target.deleteOne();
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
