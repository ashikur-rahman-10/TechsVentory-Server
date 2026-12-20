const mongoose = require('mongoose');
const { Member } = require('../models');
const { effectivePermissions } = require('../utils/permissions');

/**
 * companyAccess('edit') -> only members that hold the permission can pass.
 * companyAccess()       -> any active member.
 * Expects :cid in the route.
 */
module.exports = (permission) => async (req, res, next) => {
  try {
    const { cid } = req.params;
    if (!mongoose.isValidObjectId(cid)) return res.status(404).json({ message: 'Company not found' });

    const member = await Member.findOne({ company: cid, user: req.user._id, status: 'active' }).populate('company');
    if (!member || !member.company) {
      return res.status(403).json({ message: 'You are not a member of this company' });
    }

    const perms = effectivePermissions(member);
    if (permission && !perms.includes(permission)) {
      return res.status(403).json({ message: `You do not have permission to do this (${permission})` });
    }

    req.member = member;
    req.company = member.company;
    req.perms = perms;
    req.isOwner = String(member.company.owner) === String(req.user._id);
    next();
  } catch (err) {
    next(err);
  }
};
