const { getAuth } = require('../config/firebase');
const { User } = require('../models');

/** Verifies the Firebase ID token and loads (or creates) the matching User document. */
module.exports = async function auth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: 'Please log in to continue' });

    let decoded;
    try {
      decoded = await getAuth().verifyIdToken(token);
    } catch (e) {
      return res.status(401).json({ message: 'Your session has expired. Please log in again.' });
    }

    const email = (decoded.email || '').toLowerCase();
    if (!email) return res.status(401).json({ message: 'This account has no email address' });

    const patch = {
      email,
      emailVerified: !!decoded.email_verified,
      photoURL: decoded.picture || '',
    };
    if (decoded.name) patch.name = decoded.name;

    let user = await User.findOne({ uid: decoded.uid });
    if (!user) {
      user = await User.findOneAndUpdate(
        { uid: decoded.uid },
        { $set: { ...patch, name: decoded.name || email.split('@')[0] } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    } else {
      const changed = Object.keys(patch).some((k) => user[k] !== patch[k]);
      if (changed) {
        Object.assign(user, patch);
        await user.save();
      }
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
};
