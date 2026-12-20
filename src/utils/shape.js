const { effectivePermissions } = require('./permissions');
const { withDefaults } = require('./constants');

const shapeCompany = (c) => ({
  id: String(c._id),
  name: c.name,
  logoUrl: c.logoUrl || '',
  themeColor: c.themeColor || '#1d6ff2',
  assetPrefix: c.assetPrefix || 'AST',
  options: withDefaults(c.options),
  ownerId: String(c.owner),
});

const shapeMembership = (m) => ({
  id: String(m._id),
  role: m.role,
  permissions: effectivePermissions(m),
  isOwner: String(m.company.owner) === String(m.user),
  company: shapeCompany(m.company),
});

const shapeMember = (m, ownerId) => ({
  id: String(m._id),
  email: m.email,
  name: m.user && m.user.name ? m.user.name : m.name || '',
  photoURL: m.user && m.user.photoURL ? m.user.photoURL : '',
  role: m.role,
  permissions: effectivePermissions(m),
  status: m.status,
  isOwner: !!(m.user && String(m.user._id) === String(ownerId)),
});

const defaultPrefix = (name) => {
  const letters = String(name || '')
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z]/g, '')[0])
    .filter(Boolean)
    .join('')
    .toUpperCase()
    .slice(0, 4);
  return letters || 'AST';
};

module.exports = { shapeCompany, shapeMembership, shapeMember, defaultPrefix };
