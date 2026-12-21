const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const byAssetId = (a, b) => collator.compare(a.assetId || '', b.assetId || '');

const accessoryLabel = (a) => (a.detail ? `${a.type} (${a.detail})` : a.type);

const isStockName = (n) => !n || /^(in\s*stock|stock|unassigned|n\/a|-)$/i.test(String(n).trim());

/** Groups devices (with their accessories) by the employee they are issued to. */
function groupEmployees(assets) {
  const map = new Map();
  const stock = [];
  for (const a of assets) {
    const name = String(a.assignedTo || '').trim();
    if (isStockName(name)) {
      stock.push(a);
      continue;
    }
    const key = name.toLowerCase().replace(/\s+/g, ' ');
    let e = map.get(key);
    if (!e) {
      e = { name, empId: '', department: '', location: '', devices: [], accessories: [] };
      map.set(key, e);
    }
    e.empId = e.empId || a.empId || '';
    e.department = e.department || a.department || '';
    e.location = e.location || a.location || '';
    e.devices.push(a);
    (a.accessories || []).forEach((x) => e.accessories.push({ type: x.type, detail: x.detail || '', assetId: a.assetId }));
  }
  const employees = [...map.values()].sort((x, y) => x.name.localeCompare(y.name));
  employees.forEach((e) => e.devices.sort(byAssetId));
  stock.sort(byAssetId);
  return { employees, stock };
}

module.exports = { groupEmployees, accessoryLabel, isStockName, byAssetId };
