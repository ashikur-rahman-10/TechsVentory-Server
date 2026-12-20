const PERMISSIONS = [
  'view',
  'create',
  'edit',
  'delete',
  'import',
  'export',
  'manageMembers',
  'manageCompany',
];

const ROLE_PRESETS = {
  admin: [...PERMISSIONS],
  manager: ['view', 'create', 'edit', 'delete', 'import', 'export'],
  editor: ['view', 'create', 'edit', 'export'],
  viewer: ['view', 'export'],
  custom: ['view'],
};

const ROLES = Object.keys(ROLE_PRESETS);

function effectivePermissions(member) {
  if (!member) return [];
  if (member.role === 'admin') return [...PERMISSIONS];
  const own = Array.isArray(member.permissions) ? member.permissions : [];
  return PERMISSIONS.filter((p) => own.includes(p));
}

function sanitizePermissions(list) {
  const set = new Set(Array.isArray(list) ? list : []);
  set.add('view'); // every member can at least view
  return PERMISSIONS.filter((p) => set.has(p));
}

module.exports = { PERMISSIONS, ROLE_PRESETS, ROLES, effectivePermissions, sanitizePermissions };
