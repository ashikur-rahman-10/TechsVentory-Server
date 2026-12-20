const express = require('express');
const { Member } = require('../models');
const { shapeMembership } = require('../utils/shape');

const router = express.Router();

// Current user + every company they belong to
router.get('/', async (req, res, next) => {
  try {
    const user = req.user;

    // Attach pending invitations - only for verified emails (stops someone claiming an
    // invite by registering with another person's address).
    if (user.emailVerified) {
      await Member.updateMany(
        { email: user.email, user: null },
        { $set: { user: user._id, status: 'active' } }
      );
    }

    const members = await Member.find({ user: user._id, status: 'active' }).populate('company');
    const memberships = members.filter((m) => m.company).map(shapeMembership);
    const pendingInvites = user.emailVerified
      ? 0
      : await Member.countDocuments({ email: user.email, user: null });

    res.json({
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        photoURL: user.photoURL,
        emailVerified: user.emailVerified,
      },
      memberships,
      pendingInvites,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
