const CATEGORIES = [
  'Laptop',
  'Desktop',
  'Carry Bag',
  'Mouse',
  'Keyboard',
  'UPS',
  'Pen Drive',
  'LAN Adapter',
  'External SSD',
  'External HDD',
  'Other',
];

const DEVICE_CATEGORIES = ['Laptop', 'Desktop'];
const STATUSES = ['Active', 'In Repair', 'Returned', 'Spare', 'Lost', 'Retired'];

const CATEGORY_ALIASES = {
  laptop: 'Laptop',
  notebook: 'Laptop',
  desktop: 'Desktop',
  pc: 'Desktop',
  'carry bag': 'Carry Bag',
  carrybag: 'Carry Bag',
  bag: 'Carry Bag',
  'laptop bag': 'Carry Bag',
  mouse: 'Mouse',
  keyboard: 'Keyboard',
  'extra keyboard': 'Keyboard',
  ups: 'UPS',
  'pen drive': 'Pen Drive',
  pendrive: 'Pen Drive',
  'usb drive': 'Pen Drive',
  'flash drive': 'Pen Drive',
  'lan adapter': 'LAN Adapter',
  'lan adaptor': 'LAN Adapter',
  'ethernet adapter': 'LAN Adapter',
  'external ssd': 'External SSD',
  'external hdd': 'External HDD',
  'external hard disk': 'External HDD',
  'external hard drive': 'External HDD',
  other: 'Other',
};

function normalizeCategory(value, fallback = 'Other') {
  const key = String(value || '').trim().toLowerCase();
  if (!key) return fallback;
  return CATEGORY_ALIASES[key] || fallback;
}

function normalizeStatus(value) {
  const text = String(value || '').trim();
  if (!text) return 'Active';
  const hit = STATUSES.find((s) => s.toLowerCase() === text.toLowerCase());
  return hit || text;
}

module.exports = { CATEGORIES, DEVICE_CATEGORIES, STATUSES, normalizeCategory, normalizeStatus };
