// Only real devices carry an Asset ID. Mouse, keyboard, bag etc. are "accessories" issued together with a device.
const CATEGORIES = ['Laptop', 'Desktop'];
const DEVICE_CATEGORIES = CATEGORIES;
const STATUSES = ['Active', 'In Repair', 'Returned', 'Spare', 'Lost', 'Retired'];

/** Generic starting values. Every company can change these lists in Settings. */
const DEFAULT_OPTIONS = {
  location: ['Head Office'],
  department: ['Accounts', 'Admin', 'HR', 'IT', 'Marketing', 'Operations', 'Sales'],
  os: ['Windows 10 Pro', 'Windows 11 Home', 'Windows 11 Pro', 'Ubuntu', 'macOS'],
  ram: ['4GB', '8GB', '16GB', '32GB', '64GB'],
  storageSSD: ['128GB SSD', '256GB SSD', '512GB SSD', '1TB SSD', '2TB SSD'],
  storageHDD: ['500GB HDD', '1TB HDD', '2TB HDD'],
  brand: ['Acer', 'Apple', 'Asus', 'Dell', 'HP', 'Lenovo', 'MSI'],
  processor: ['Intel Core i3', 'Intel Core i5', 'Intel Core i7', 'AMD Ryzen 5', 'AMD Ryzen 7', 'Apple M1', 'Apple M2'],
  accessoryTypes: ['Mouse', 'Keyboard', 'Carry Bag', 'UPS', 'Pen Drive', 'LAN Adapter', 'External SSD', 'External HDD', 'Headphone', 'Other'],
};
const OPTION_KEYS = Object.keys(DEFAULT_OPTIONS);

function cleanList(list) {
  const seen = new Set();
  const out = [];
  (Array.isArray(list) ? list : []).forEach((v) => {
    const t = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      out.push(t);
    }
  });
  return out.slice(0, 200);
}

/** stored value (may be null / partial) -> complete options object */
function withDefaults(stored) {
  const out = {};
  OPTION_KEYS.forEach((k) => {
    out[k] = stored && Array.isArray(stored[k]) ? stored[k] : [...DEFAULT_OPTIONS[k]];
  });
  return out;
}

/** merge user input over a base (keys not sent keep their current value) */
function cleanOptions(input, base = withDefaults(null)) {
  const out = {};
  OPTION_KEYS.forEach((k) => {
    out[k] = input && Array.isArray(input[k]) ? cleanList(input[k]) : base[k];
  });
  return out;
}

const ACCESSORY_ALIASES = {
  mouse: 'Mouse',
  keyboard: 'Keyboard',
  'extra keyboard': 'Keyboard',
  'carry bag': 'Carry Bag',
  carrybag: 'Carry Bag',
  bag: 'Carry Bag',
  'laptop bag': 'Carry Bag',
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
  headphone: 'Headphone',
  headphones: 'Headphone',
  other: 'Other',
};

function normalizeAccessoryType(value) {
  const t = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!t) return '';
  return ACCESSORY_ALIASES[t.toLowerCase()] || t.charAt(0).toUpperCase() + t.slice(1);
}

function normalizeCategory(value, fallback = 'Laptop') {
  const k = String(value ?? '').trim().toLowerCase();
  if (k === 'laptop' || k === 'notebook') return 'Laptop';
  if (k === 'desktop' || k === 'pc') return 'Desktop';
  return fallback;
}

function normalizeStatus(value) {
  const text = String(value ?? '').trim();
  if (!text) return 'Active';
  return STATUSES.find((s) => s.toLowerCase() === text.toLowerCase()) || text;
}

module.exports = {
  CATEGORIES, DEVICE_CATEGORIES, STATUSES, DEFAULT_OPTIONS, OPTION_KEYS,
  cleanList, cleanOptions, withDefaults,
  normalizeAccessoryType, normalizeCategory, normalizeStatus,
};
