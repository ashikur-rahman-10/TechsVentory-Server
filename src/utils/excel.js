const ExcelJS = require('exceljs');
const { CATEGORIES, STATUSES, normalizeCategory, normalizeStatus } = require('./constants');
const { parseDate, toText, fmtDot } = require('./parse');

/* ---------------------------------------------------------------------------
 * Layout copied from the customer's sample sheet:
 *   row 1-3  : company name / list title / "As of dd.mm.yyyy"  (merged, centred)
 *   row 4    : blue header row
 *   row 5    : italic hint row (example values)
 *   row 6+   : data (drop-downs on Brand, Processor, RAM, Storage, OS, Location, Status)
 * ------------------------------------------------------------------------- */

const FIRST_DATA_ROW = 6;

const deviceCols = (brandHeader, noun) => [
  { key: 'sl', header: 'SL No.', width: 7, align: 'center' },
  { key: 'assetId', header: 'Asset ID', width: 20, hint: 'LAP001', align: 'left' },
  { key: 'brand', header: brandHeader, width: 13, hint: 'Dell, HP', align: 'center', list: 'brand' },
  { key: 'model', header: 'Model', width: 24, hint: 'ABC 5410', align: 'center' },
  { key: 'processor', header: 'Processor', width: 19, hint: 'Intel i5 10th Gen', align: 'center', list: 'processor' },
  { key: 'ram', header: 'RAM', width: 10, hint: '8GB, 16GB', align: 'center', list: 'ram' },
  { key: 'storageSSD', header: 'Storage', width: 12, hint: '512GB SSD', align: 'center', list: 'storageSSD' },
  { key: 'storageHDD', header: 'Storage', width: 12, hint: '512GB HDD', align: 'center', list: 'storageHDD' },
  { key: 'purchaseDate', header: 'Purchase Date', width: 15, hint: 'Date of purchase', align: 'center' },
  { key: 'os', header: 'Operating System', width: 17, hint: 'Windows 10', align: 'center', list: 'os' },
  { key: 'assignedTo', header: 'Assigned To', width: 32, hint: `Name of employee using the ${noun}`, align: 'left' },
  { key: 'empId', header: 'EMP. ID', width: 11, hint: '12345', align: 'center' },
  { key: 'department', header: 'Department', width: 30, hint: 'Department the employee belongs to', align: 'left' },
  { key: 'location', header: 'Location', width: 20, hint: 'Office or branch location', align: 'center', list: 'location' },
  { key: 'status', header: 'Status', width: 22, hint: 'Active, In Repair, Returned, Spare.', align: 'center', list: 'status' },
  { key: 'remarks', header: 'Remarks', width: 18, hint: '', align: 'left' },
];

const ACCESSORY_COLS = [
  { key: 'sl', header: 'SL No.', width: 7, align: 'center' },
  { key: 'assetId', header: 'Asset ID', width: 20, hint: 'ACC001', align: 'left' },
  { key: 'category', header: 'Item Type', width: 16, hint: 'Mouse, UPS, Pen Drive', align: 'center', list: 'category' },
  { key: 'brand', header: 'Brand', width: 14, hint: 'Logitech, APC', align: 'center' },
  { key: 'model', header: 'Model', width: 24, hint: 'M221', align: 'center' },
  { key: 'serialNo', header: 'Serial No.', width: 20, hint: 'SN123456', align: 'center' },
  { key: 'capacity', header: 'Capacity / Size', width: 16, hint: '32GB, 1TB, 650VA', align: 'center' },
  { key: 'purchaseDate', header: 'Purchase Date', width: 15, hint: 'Date of purchase', align: 'center' },
  { key: 'assignedTo', header: 'Assigned To', width: 32, hint: 'Name of employee using the item', align: 'left' },
  { key: 'empId', header: 'EMP. ID', width: 11, hint: '12345', align: 'center' },
  { key: 'department', header: 'Department', width: 30, hint: 'Department the employee belongs to', align: 'left' },
  { key: 'location', header: 'Location', width: 20, hint: 'Office or branch location', align: 'center', list: 'location' },
  { key: 'status', header: 'Status', width: 22, hint: 'Active, In Repair, Returned, Spare.', align: 'center', list: 'status' },
  { key: 'remarks', header: 'Remarks', width: 18, hint: '', align: 'left' },
];

const SHEETS = [
  {
    key: 'laptops', name: 'Laptops', title: 'User Wise Laptop List',
    cols: deviceCols('Laptop Brand', 'laptop'), match: (a) => a.category === 'Laptop', defaultCategory: 'Laptop',
  },
  {
    key: 'desktops', name: 'Desktops', title: 'User Wise Desktop List',
    cols: deviceCols('Desktop Brand', 'desktop'), match: (a) => a.category === 'Desktop', defaultCategory: 'Desktop',
  },
  {
    key: 'accessories', name: 'Accessories', title: 'User Wise IT Accessories List',
    cols: ACCESSORY_COLS, match: (a) => a.category !== 'Laptop' && a.category !== 'Desktop', defaultCategory: null,
  },
];

const STATUS_STYLE = {
  Active: { fill: 'FFC6E0B4', font: 'FF3C8D2F' },
  Spare: { fill: 'FFBDD7EE', font: 'FF1F5FA8' },
  'In Repair': { fill: 'FFFFE699', font: 'FF7F6000' },
  Returned: { fill: 'FFF8CBAD', font: 'FF843C0C' },
  Lost: { fill: 'FFFFC7CE', font: 'FF9C0006' },
  Retired: { fill: 'FFD9D9D9', font: 'FF404040' },
};

const DEFAULT_LISTS = {
  brand: ['Dell', 'HP', 'Lenovo', 'Acer', 'Asus', 'Apple', 'MSI', 'Microsoft', 'Samsung', 'Other'],
  processor: [
    'Intel Core 3 100U', 'Intel Core i3', 'Intel Core i5', 'Intel Core i7',
    'Intel Core i5 10th Gen', 'Intel Core i5 12th Gen', 'Intel Core i7 12th Gen',
    'Ryzen 3 5425U', 'Ryzen 5 5625U', 'RYZEN 5 7th Gen', 'RYZEN 7 7th Gen', 'Apple M1', 'Apple M2',
  ],
  ram: ['4GB', '8GB', '16GB', '24GB', '32GB', '64GB'],
  storageSSD: ['128GB SSD', '256GB SSD', '512GB SSD', '1TB SSD', '2TB SSD', 'N/A'],
  storageHDD: ['500GB HDD', '1TB HDD', '2TB HDD', 'N/A'],
  os: ['Windows 10', 'Windows 10 Pro', 'Windows 11 Home', 'Windows 11 Pro', 'Ubuntu', 'macOS', 'Other'],
  status: STATUSES,
  location: [],
  category: CATEGORIES.filter((c) => c !== 'Laptop' && c !== 'Desktop'),
};
const LIST_KEYS = Object.keys(DEFAULT_LISTS);

const thin = (argb) => ({ style: 'thin', color: { argb } });
const BORDER_DATA = { top: thin('FFBFBFBF'), left: thin('FFBFBFBF'), bottom: thin('FFBFBFBF'), right: thin('FFBFBFBF') };
const BORDER_HEAD = { top: thin('FF000000'), left: thin('FF000000'), bottom: thin('FF000000'), right: thin('FF000000') };

function buildLists(assets) {
  const lists = {};
  for (const key of LIST_KEYS) {
    const seen = new Map();
    const add = (v) => {
      const t = String(v || '').trim();
      if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
    };
    DEFAULT_LISTS[key].forEach(add);
    if (key !== 'status' && key !== 'category') assets.forEach((a) => add(a[key]));
    if (key === 'status') assets.forEach((a) => add(a.status));
    lists[key] = [...seen.values()];
  }
  if (!lists.location.length) lists.location = ['Head Office'];
  return lists;
}

function addSheet(wb, def, ctx) {
  const { companyName, rows, asOf, listRange, template } = ctx;
  const ws = wb.addWorksheet(def.name, {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 5, showGridLines: true }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });

  def.cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.width; });

  // ---- title block (rows 1-3) ----
  const span = 7;
  [[companyName, 1], [def.title, 2], [`As of ${asOf}`, 3]].forEach(([text, r]) => {
    ws.mergeCells(r, 1, r, span);
    const cell = ws.getCell(r, 1);
    cell.value = text;
    cell.font = { name: 'Calibri', bold: true, size: 11 };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  // ---- header (row 4) + hint (row 5) ----
  const head = ws.getRow(4);
  const hint = ws.getRow(5);
  def.cols.forEach((c, i) => {
    const h = head.getCell(i + 1);
    h.value = c.header;
    h.font = { name: 'Calibri', bold: true, size: 11 };
    h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF8EA9DB' } };
    h.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    h.border = BORDER_HEAD;

    const t = hint.getCell(i + 1);
    t.value = c.hint || null;
    t.font = { name: 'Calibri', italic: true, size: 10, color: { argb: 'FF404040' } };
    t.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
    t.alignment = { horizontal: 'center', vertical: 'middle' };
    t.border = BORDER_HEAD;
  });
  head.height = 18;
  hint.height = 16;

  // ---- data ----
  rows.forEach((a, idx) => {
    const row = ws.getRow(FIRST_DATA_ROW + idx);
    def.cols.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      let v;
      if (c.key === 'sl') v = idx + 1;
      else if (c.key === 'purchaseDate') v = a.purchaseDate ? new Date(a.purchaseDate) : null;
      else if (c.key === 'storageSSD' || c.key === 'storageHDD') v = a[c.key] || 'N/A';
      else v = a[c.key] || null;

      cell.value = v === '' ? null : v;
      cell.font = { name: 'Calibri', size: 11 };
      cell.alignment = { horizontal: c.align || 'left', vertical: 'middle' };
      cell.border = BORDER_DATA;
      if (c.key === 'purchaseDate') cell.numFmt = 'dd-mmm-yyyy';

      if ((c.key === 'storageSSD' || c.key === 'storageHDD') && v === 'N/A') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC00000' } };
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      }
      if (c.key === 'status') {
        const st = STATUS_STYLE[a.status] || { fill: 'FFEDEDED', font: 'FF404040' };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: st.fill } };
        cell.font = { name: 'Calibri', size: 11, color: { argb: st.font } };
      }
    });
  });

  // ---- drop-downs (free typing is still allowed) ----
  const lastRow = FIRST_DATA_ROW + Math.max(rows.length, 0) + (template ? 500 : 300);
  def.cols.forEach((c, i) => {
    if (!c.list) return;
    const letter = ws.getColumn(i + 1).letter;
    ws.dataValidations.add(`${letter}${FIRST_DATA_ROW}:${letter}${lastRow}`, {
      type: 'list',
      allowBlank: true,
      showErrorMessage: false,
      formulae: [listRange[c.list]],
    });
  });

  return ws;
}

/**
 * @param {object} o
 * @param {string} o.companyName
 * @param {Array}  o.assets      plain asset objects
 * @param {string} o.which       all | laptops | desktops | accessories
 * @param {boolean} o.template   true => empty file with hint row only
 */
async function buildWorkbook({ companyName, assets = [], which = 'all', template = false, timezone = 'Asia/Dhaka' }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'TechsVentory';
  wb.created = new Date();

  const data = template ? [] : assets;
  const lists = buildLists(data);
  const listRange = {};
  LIST_KEYS.forEach((k, i) => {
    const letter = String.fromCharCode(65 + i);
    listRange[k] = `Lists!$${letter}$2:$${letter}$${lists[k].length + 1}`;
  });

  const asOf = fmtDot(new Date(), timezone);
  const chosen = SHEETS.filter((s) => which === 'all' || s.key === which);
  for (const def of chosen) {
    addSheet(wb, def, {
      companyName, asOf, listRange, template,
      rows: data.filter(def.match),
    });
  }

  const ls = wb.addWorksheet('Lists', { state: 'hidden' });
  LIST_KEYS.forEach((k, i) => {
    ls.getCell(1, i + 1).value = k;
    lists[k].forEach((v, r) => { ls.getCell(r + 2, i + 1).value = v; });
  });

  return wb.xlsx.writeBuffer();
}

/* ------------------------------ IMPORT ------------------------------ */

const HEADER_MAP = {
  'sl no.': 'sl', 'sl no': 'sl', sl: 'sl', 'sl.': 'sl',
  'asset id': 'assetId', 'asset no': 'assetId',
  'laptop brand': 'brand', 'desktop brand': 'brand', brand: 'brand', 'item brand': 'brand',
  model: 'model',
  processor: 'processor', cpu: 'processor',
  ram: 'ram', memory: 'ram',
  'storage (ssd)': 'storageSSD', ssd: 'storageSSD',
  'storage (hdd)': 'storageHDD', hdd: 'storageHDD',
  'purchase date': 'purchaseDate', 'date of purchase': 'purchaseDate',
  'operating system': 'os', os: 'os',
  'assigned to': 'assignedTo', 'user name': 'assignedTo', user: 'assignedTo',
  'emp. id': 'empId', 'emp id': 'empId', 'emp.id': 'empId', 'employee id': 'empId',
  department: 'department',
  location: 'location',
  status: 'status',
  remarks: 'remarks', remark: 'remarks',
  'item type': 'category', type: 'category', category: 'category',
  'serial no.': 'serialNo', 'serial no': 'serialNo', serial: 'serialNo', 'serial number': 'serialNo',
  'capacity / size': 'capacity', capacity: 'capacity', size: 'capacity',
};

const looksLikeHint = (r) =>
  /^(lap|dsk|desk|acc)\d{3}$/i.test(r.assetId) &&
  (r.model.toLowerCase() === 'abc 5410' || r.brand.toLowerCase() === 'dell, hp' ||
    r.assignedTo.toLowerCase().startsWith('name of employee') || r.status.toLowerCase().startsWith('active, in repair'));

function sheetCategory(name, fallback) {
  const n = name.toLowerCase();
  if (n.includes('laptop')) return 'Laptop';
  if (n.includes('desktop')) return 'Desktop';
  if (n.includes('accessor')) return null; // read from "Item Type" column
  return fallback;
}

/** Reads a workbook in the same layout produced by buildWorkbook (header row detected by "Asset ID"). */
async function parseWorkbook(buffer, fallbackCategory = 'Laptop') {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const rows = [];
  const errors = [];
  let skipped = 0;

  wb.eachSheet((ws) => {
    if (ws.name.toLowerCase() === 'lists' || ws.state !== 'visible') return;

    let headerRow = 0;
    for (let r = 1; r <= Math.min(ws.rowCount, 25) && !headerRow; r++) {
      ws.getRow(r).eachCell((cell) => {
        if (toText(cell.value).toLowerCase() === 'asset id') headerRow = r;
      });
    }
    if (!headerRow) {
      errors.push({ sheet: ws.name, row: 0, message: 'Header row with "Asset ID" was not found - sheet skipped' });
      return;
    }

    // column index -> field
    const colMap = {};
    let storageSeen = 0;
    ws.getRow(headerRow).eachCell((cell, col) => {
      const text = toText(cell.value).toLowerCase().replace(/\s+/g, ' ').trim();
      if (text === 'storage') {
        colMap[col] = storageSeen === 0 ? 'storageSSD' : 'storageHDD';
        storageSeen += 1;
      } else if (HEADER_MAP[text]) {
        colMap[col] = HEADER_MAP[text];
      }
    });

    const fixedCategory = sheetCategory(ws.name, fallbackCategory);
    const hasTypeCol = Object.values(colMap).includes('category');

    for (let r = headerRow + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const rec = {
        assetId: '', brand: '', model: '', processor: '', ram: '', storageSSD: '', storageHDD: '',
        os: '', assignedTo: '', empId: '', department: '', location: '', status: '', remarks: '',
        category: '', serialNo: '', capacity: '',
      };
      let purchaseRaw = null;

      Object.entries(colMap).forEach(([col, key]) => {
        const v = row.getCell(Number(col)).value;
        if (key === 'sl') return;
        if (key === 'purchaseDate') { purchaseRaw = v && v.result !== undefined ? v.result : v; return; }
        rec[key] = toText(v);
      });

      if (!rec.assetId && !rec.model && !rec.assignedTo && !rec.brand && !rec.empId && !rec.serialNo) continue;
      if (looksLikeHint(rec)) { skipped += 1; continue; }

      ['storageSSD', 'storageHDD'].forEach((k) => {
        if (/^n\/?a$/i.test(rec[k]) || rec[k] === '-') rec[k] = '';
      });

      const purchaseDate = parseDate(purchaseRaw);
      if (purchaseRaw && !purchaseDate) {
        errors.push({ sheet: ws.name, row: r, message: `Purchase date "${toText(purchaseRaw)}" not understood - left blank` });
      }

      const category = fixedCategory || (hasTypeCol ? normalizeCategory(rec.category) : 'Other');

      rows.push({
        ...rec,
        category,
        purchaseDate,
        status: normalizeStatus(rec.status),
        _sheet: ws.name,
        _row: r,
      });
    }
  });

  return { rows, errors, skipped };
}

module.exports = { buildWorkbook, parseWorkbook, SHEETS };
