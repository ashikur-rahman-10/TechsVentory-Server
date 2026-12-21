const ExcelJS = require('exceljs');
const { STATUSES, withDefaults, normalizeAccessoryType, normalizeCategory, normalizeStatus } = require('./constants');
const { parseDate, toText, fmtDot } = require('./parse');
const { groupEmployees, accessoryLabel } = require('./employees');

/* ---------------------------------------------------------------------------
 * Layout copied from the customer's sample sheet:
 *   row 1-3  : company name / list title / "As of dd.mm.yyyy"  (merged, centred)
 *   row 4    : blue header row
 *   row 5    : italic hint row (example values)
 *   row 6+   : data (drop-downs on Brand, Processor, RAM, Storage, OS, Location, Status)
 * Extra columns compared with the sample: "Serial No." and "Accessories".
 * ------------------------------------------------------------------------- */

const FIRST_DATA_ROW = 6;

const deviceCols = (brandHeader, noun) => [
  { key: 'sl', header: 'SL No.', width: 7, align: 'center' },
  { key: 'assetId', header: 'Asset ID', width: 20, hint: 'LAP001', align: 'left' },
  { key: 'brand', header: brandHeader, width: 13, hint: 'Dell, HP', align: 'center', list: 'brand' },
  { key: 'model', header: 'Model', width: 24, hint: 'ABC 5410', align: 'center' },
  { key: 'serialNo', header: 'Serial No.', width: 20, hint: 'SN123456', align: 'center' },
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
  { key: 'accessories', header: 'Accessories', width: 34, hint: 'Mouse, Keyboard (Dell KB216), UPS', align: 'left' },
  { key: 'remarks', header: 'Remarks', width: 18, hint: '', align: 'left' },
];

const EMPLOYEE_COLS = [
  { key: 'sl', header: 'SL No.', width: 7, align: 'center' },
  { key: 'name', header: 'Employee Name', width: 30, hint: 'Name of employee', align: 'left' },
  { key: 'empId', header: 'EMP. ID', width: 11, hint: '12345', align: 'center' },
  { key: 'department', header: 'Department', width: 28, hint: 'Department', align: 'left' },
  { key: 'location', header: 'Location', width: 18, hint: 'Office or branch location', align: 'center' },
  { key: 'type', header: 'Device Type', width: 13, hint: 'Laptop / Desktop', align: 'center' },
  { key: 'assetId', header: 'Asset ID', width: 20, hint: 'LAP001', align: 'left' },
  { key: 'brand', header: 'Brand', width: 13, hint: 'Dell, HP', align: 'center' },
  { key: 'model', header: 'Model', width: 24, hint: 'ABC 5410', align: 'center' },
  { key: 'serialNo', header: 'Serial No.', width: 20, hint: 'SN123456', align: 'center' },
  { key: 'status', header: 'Status', width: 14, hint: 'Active', align: 'center' },
  { key: 'accessories', header: 'Accessories', width: 38, hint: 'Mouse, Keyboard, Carry Bag', align: 'left' },
];

const SHEETS = [
  {
    key: 'laptops', name: 'Laptops', title: 'User Wise Laptop List',
    cols: deviceCols('Laptop Brand', 'laptop'), match: (a) => a.category === 'Laptop',
  },
  {
    key: 'desktops', name: 'Desktops', title: 'User Wise Desktop List',
    cols: deviceCols('Desktop Brand', 'desktop'), match: (a) => a.category === 'Desktop',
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

const LIST_KEYS = ['brand', 'processor', 'ram', 'storageSSD', 'storageHDD', 'os', 'status', 'location'];

const thin = (argb) => ({ style: 'thin', color: { argb } });
const BORDER_DATA = { top: thin('FFBFBFBF'), left: thin('FFBFBFBF'), bottom: thin('FFBFBFBF'), right: thin('FFBFBFBF') };
const BORDER_HEAD = { top: thin('FF000000'), left: thin('FF000000'), bottom: thin('FF000000'), right: thin('FF000000') };

/** drop-down values = the company's own lists (Settings) + anything already used in the data */
function buildLists(assets, options) {
  const lists = {};
  for (const key of LIST_KEYS) {
    const seen = new Map();
    const add = (v) => {
      const t = String(v || '').trim();
      if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
    };
    (key === 'status' ? STATUSES : options[key] || []).forEach(add);
    assets.forEach((a) => add(a[key]));
    lists[key] = [...seen.values()];
  }
  if (!lists.location.length) lists.location = ['Head Office'];
  return lists;
}

function styleTitleAndHeader(ws, cols, companyName, title, asOf) {
  cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.width; });
  const span = Math.min(7, cols.length);
  [[companyName, 1], [title, 2], [`As of ${asOf}`, 3]].forEach(([text, r]) => {
    ws.mergeCells(r, 1, r, span);
    const cell = ws.getCell(r, 1);
    cell.value = text;
    cell.font = { name: 'Calibri', bold: true, size: 11 };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  const head = ws.getRow(4);
  const hint = ws.getRow(5);
  cols.forEach((c, i) => {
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
}

const newSheet = (wb, name) => wb.addWorksheet(name, {
  views: [{ state: 'frozen', xSplit: 2, ySplit: 5, showGridLines: true }],
  pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
});

function addDeviceSheet(wb, def, ctx) {
  const { companyName, rows, asOf, listRange, template } = ctx;
  const ws = newSheet(wb, def.name);
  styleTitleAndHeader(ws, def.cols, companyName, def.title, asOf);

  rows.forEach((a, idx) => {
    const row = ws.getRow(FIRST_DATA_ROW + idx);
    def.cols.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      let v;
      if (c.key === 'sl') v = idx + 1;
      else if (c.key === 'purchaseDate') v = a.purchaseDate ? new Date(a.purchaseDate) : null;
      else if (c.key === 'storageSSD' || c.key === 'storageHDD') v = a[c.key] || 'N/A';
      else if (c.key === 'accessories') v = (a.accessories || []).map(accessoryLabel).join(', ');
      else v = a[c.key] || null;

      cell.value = v === '' ? null : v;
      cell.font = { name: 'Calibri', size: 11 };
      cell.alignment = { horizontal: c.align || 'left', vertical: 'middle', wrapText: c.key === 'accessories' };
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

  const lastRow = FIRST_DATA_ROW + rows.length + (template ? 500 : 300);
  def.cols.forEach((c, i) => {
    if (!c.list) return;
    const letter = ws.getColumn(i + 1).letter;
    ws.dataValidations.add(`${letter}${FIRST_DATA_ROW}:${letter}${lastRow}`, {
      type: 'list', allowBlank: true, showErrorMessage: false, formulae: [listRange[c.list]],
    });
  });
}

/** One row per device (an employee with 2 devices = 2 rows, 30 agents = 30 rows). */
function addEmployeeSheet(wb, ctx) {
  const { companyName, asOf, assets } = ctx;
  const ws = newSheet(wb, 'Employee Wise');
  styleTitleAndHeader(ws, EMPLOYEE_COLS, companyName, 'Employee Wise Device & Accessories List', asOf);

  const { employees } = groupEmployees(assets);
  let n = 0;
  employees.forEach((e, group) => {
    e.devices.forEach((d) => {
      const row = ws.getRow(FIRST_DATA_ROW + n);
      n += 1;
      const values = {
        sl: n, name: e.name, empId: d.empId || e.empId || null, department: d.department || e.department || null,
        location: d.location || e.location || null, type: d.category, assetId: d.assetId,
        brand: d.brand || null, model: d.model || null, serialNo: d.serialNo || null, status: d.status || null,
        accessories: (d.accessories || []).map(accessoryLabel).join(', ') || null,
      };
      EMPLOYEE_COLS.forEach((c, i) => {
        const cell = row.getCell(i + 1);
        cell.value = values[c.key];
        cell.font = { name: 'Calibri', size: 11 };
        cell.alignment = { horizontal: c.align || 'left', vertical: 'middle', wrapText: c.key === 'accessories' };
        cell.border = BORDER_DATA;
        if (group % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F6FC' } };
        if (c.key === 'status') {
          const st = STATUS_STYLE[d.status];
          if (st) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: st.fill } };
            cell.font = { name: 'Calibri', size: 11, color: { argb: st.font } };
          }
        }
      });
    });
  });
}

/**
 * @param {object} o
 * @param {string} o.companyName
 * @param {Array}  o.assets
 * @param {string} o.which    all | laptops | desktops | employees
 * @param {boolean} o.template true => empty file with hint row only
 * @param {object} o.options   the company's drop-down lists
 */
async function buildWorkbook({ companyName, assets = [], which = 'all', template = false, options = null, timezone = 'Asia/Dhaka' }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'TechsVentory';
  wb.created = new Date();

  const data = template ? [] : assets;
  const lists = buildLists(data, options || withDefaults(null));
  const listRange = {};
  LIST_KEYS.forEach((k, i) => {
    const letter = String.fromCharCode(65 + i);
    listRange[k] = `Lists!$${letter}$2:$${letter}$${Math.max(lists[k].length, 1) + 1}`;
  });

  const asOf = fmtDot(new Date(), timezone);
  for (const def of SHEETS) {
    if (which !== 'all' && which !== def.key) continue;
    addDeviceSheet(wb, def, { companyName, asOf, listRange, template, rows: data.filter(def.match) });
  }
  if (!template && (which === 'all' || which === 'employees')) addEmployeeSheet(wb, { companyName, asOf, assets: data });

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
  'laptop brand': 'brand', 'desktop brand': 'brand', brand: 'brand',
  model: 'model',
  'serial no.': 'serialNo', 'serial no': 'serialNo', serial: 'serialNo', 'serial number': 'serialNo',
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
  accessories: 'accessoriesText', accessory: 'accessoriesText',
  remarks: 'remarks', remark: 'remarks',
  'item type': 'category', type: 'category', category: 'category',
};

const SKIP_SHEETS = ['lists', 'employee wise', 'employees'];

const looksLikeHint = (r) => {
  const g = (k) => String(r[k] || '').toLowerCase();
  return /^(lap|dsk|desk|acc)\d{3}$/i.test(r.assetId || '') &&
    (g('model') === 'abc 5410' || g('brand') === 'dell, hp' ||
      g('assignedTo').startsWith('name of employee') || g('status').startsWith('active, in repair'));
};

/** "Mouse, Keyboard (Dell KB216), UPS"  ->  [{type, detail}] */
function parseAccessories(text) {
  return String(text || '')
    .split(/,(?![^()]*\))/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const m = part.match(/^(.*?)\s*\((.*)\)\s*$/);
      const type = normalizeAccessoryType(m ? m[1] : part);
      return { type, detail: m ? m[2].trim() : '' };
    })
    .filter((a) => a.type);
}

function sheetCategory(name, fallback) {
  const n = name.toLowerCase();
  if (n.includes('laptop')) return 'Laptop';
  if (n.includes('desktop')) return 'Desktop';
  return fallback;
}

/** Reads a workbook in the layout produced by buildWorkbook (header row found by "Asset ID"). */
async function parseWorkbook(buffer, fallbackCategory = 'Laptop') {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const rows = [];
  const errors = [];
  let skipped = 0;

  wb.eachSheet((ws) => {
    if (SKIP_SHEETS.includes(ws.name.toLowerCase()) || ws.state !== 'visible') return;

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
    const present = new Set(Object.values(colMap));
    const sheetDefault = sheetCategory(ws.name, fallbackCategory);

    for (let r = headerRow + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const rec = {};
      let purchaseRaw = null;

      Object.entries(colMap).forEach(([col, key]) => {
        const v = row.getCell(Number(col)).value;
        if (key === 'sl') return;
        if (key === 'purchaseDate') { purchaseRaw = v && v.result !== undefined ? v.result : v; return; }
        rec[key] = toText(v);
      });

      const has = (k) => rec[k];
      if (!has('assetId') && !has('model') && !has('assignedTo') && !has('brand') && !has('empId') && !has('serialNo')) continue;
      if (looksLikeHint(rec)) { skipped += 1; continue; }
      if (rec.assetId === undefined) rec.assetId = '';
      // a row with no Asset ID and no device details (only a stray name / EMP. ID) is not a device
      const emptyVal = (v) => !v || /^(-|n\/?a)$/i.test(v);
      const hasDevice = ['brand', 'model', 'serialNo', 'processor', 'ram', 'storageSSD', 'storageHDD', 'os'].some((k) => !emptyVal(rec[k]));
      if (!rec.assetId && !hasDevice) { skipped += 1; continue; }

      ['storageSSD', 'storageHDD'].forEach((k) => {
        if (rec[k] !== undefined && (/^n\/?a$/i.test(rec[k]) || rec[k] === '-')) rec[k] = '';
      });

      const out = { ...rec };
      delete out.accessoriesText;
      delete out.category;
      if (present.has('purchaseDate')) {
        const purchaseDate = parseDate(purchaseRaw);
        if (purchaseRaw && !purchaseDate) {
          errors.push({ sheet: ws.name, row: r, message: `Purchase date "${toText(purchaseRaw)}" not understood - left blank` });
        }
        out.purchaseDate = purchaseDate;
      }
      if (present.has('status')) out.status = normalizeStatus(rec.status);
      if (present.has('accessoriesText')) out.accessories = parseAccessories(rec.accessoriesText);

      // old sheets keep the type ("Laptop" / "Desktop") in the Brand column
      const typeText = rec.category || (/^(laptop|desktop)$/i.test(rec.brand || '') ? rec.brand : '');
      out.category = typeText ? normalizeCategory(typeText, sheetDefault) : sheetDefault;
      rows.push({ ...out, _sheet: ws.name, _row: r });
    }
  });

  return { rows, errors, skipped };
}

module.exports = { buildWorkbook, parseWorkbook, parseAccessories };
