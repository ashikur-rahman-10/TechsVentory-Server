// Builds a sample export from made-up data, re-imports it and checks the round trip.
// Run: npm run test:excel   (nothing is written to the database)
const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const { buildWorkbook, parseWorkbook, parseAccessories } = require('../src/utils/excel');

const d = (s) => new Date(s + 'T00:00:00Z');
const laptop = (n, who, date, extra = {}) => ({
  category: 'Laptop', assetId: `DEMO/${String(n).padStart(5, '0')}`, brand: 'Dell', model: 'Model A1',
  serialNo: `SN-${n}`, processor: 'Intel Core i5', ram: '8GB', storageSSD: '512GB SSD', storageHDD: '', os: 'Windows 11 Pro',
  assignedTo: who, empId: '', department: 'IT', location: 'Head Office', status: 'Active', purchaseDate: d(date),
  accessories: [], ...extra,
});

const assets = [
  laptop(1, 'Employee One', '2026-01-10', { empId: '1001', accessories: [{ type: 'Mouse', detail: '' }, { type: 'Keyboard', detail: 'Wireless' }, { type: 'Carry Bag', detail: '' }] }),
  laptop(2, 'Employee Two', '2026-02-11', { brand: 'HP', model: 'Model B2', accessories: [{ type: 'Pen Drive', detail: '64GB' }] }),
  laptop(3, 'In Stock', '2026-03-12', { status: 'Spare' }),
  laptop(4, 'Employee One', '2026-04-13', { category: 'Desktop', storageHDD: '1TB HDD', accessories: [{ type: 'UPS', detail: '650VA' }] }),
];

(async () => {
  const fail = (m) => { console.error('FAIL:', m); process.exit(1); };

  const buf = await buildWorkbook({ companyName: 'Demo Company', assets });
  const out = path.join(__dirname, '..', 'tmp-export.xlsx');
  fs.writeFileSync(out, Buffer.from(buf));
  console.log('written', out, buf.byteLength, 'bytes');

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(buf));
  const names = wb.worksheets.map((w) => w.name);
  console.log('sheets:', names.join(', '));
  if (!['Laptops', 'Desktops', 'Employee Wise'].every((n) => names.includes(n))) fail('missing sheet');

  const emp = wb.getWorksheet('Employee Wise');
  const nameAt = (r) => emp.getRow(r).getCell(2).value;
  // one row per device: Employee One has 2 devices -> 2 rows, Employee Two -> 1 row (stock is not listed)
  if (nameAt(6) !== 'Employee One' || nameAt(7) !== 'Employee One' || nameAt(8) !== 'Employee Two' || nameAt(9)) {
    fail('employee sheet should have one row per device: ' + [6, 7, 8, 9].map(nameAt).join(' | '));
  }
  if (emp.getRow(7).getCell(7).value !== 'DEMO/00004') fail('second Employee One row should be the desktop');
  if (!String(emp.getRow(6).getCell(12).value).includes('Mouse')) fail('accessories missing on employee row');

  const { rows, errors, skipped } = await parseWorkbook(Buffer.from(buf));
  console.log('re-imported rows:', rows.length, 'skipped hint rows:', skipped, 'errors:', errors);
  if (rows.length !== assets.length) fail(`expected ${assets.length} rows, got ${rows.length}`);
  if (skipped !== 2) fail(`expected the 2 hint rows to be skipped, got ${skipped}`);

  const one = rows.find((r) => r.assetId === 'DEMO/00001');
  if (one.serialNo !== 'SN-1') fail('serial lost');
  if (one.storageHDD !== '' || one.storageSSD !== '512GB SSD') fail('N/A storage should import as blank');
  if (one.purchaseDate.toISOString().slice(0, 10) !== '2026-01-10') fail('date round trip wrong');
  if (JSON.stringify(one.accessories) !== JSON.stringify(assets[0].accessories)) fail('accessories round trip wrong: ' + JSON.stringify(one.accessories));
  const desk = rows.find((r) => r.assetId === 'DEMO/00004');
  if (desk.category !== 'Desktop' || desk.storageHDD !== '1TB HDD') fail('desktop round trip wrong');

  const p = parseAccessories('Mouse, Keyboard (Dell KB216, wired), usb drive');
  if (p.length !== 3 || p[1].detail !== 'Dell KB216, wired' || p[2].type !== 'Pen Drive') fail('accessory parser: ' + JSON.stringify(p));
  console.log('ROUND TRIP OK');

  const tpl = await buildWorkbook({ companyName: 'Demo Company', template: true });
  const t = await parseWorkbook(Buffer.from(tpl));
  if (t.rows.length !== 0) fail('template should have no data rows');
  console.log('TEMPLATE OK');

  // old-style sheet: type kept in the Brand column, stray rows with only an EMP. ID
  const old = new ExcelJS.Workbook();
  const ws = old.addWorksheet('User Wise Laptop List');
  ws.addRow(['SL No.', 'Asset ID', 'Laptop Brand', 'Model', 'Assigned To', 'EMP. ID']);
  ws.addRow([1, 'X/00001', 'Desktop', 'Optiplex', 'Person A', '11']);
  ws.addRow([2, 'X/00002', 'Laptop', 'Vostro', 'Person B', '12']);
  ws.addRow([null, null, null, null, null, '22024']);
  ws.addRow([null, null, null, null, 'Person C', '15970']);
  const o = await parseWorkbook(Buffer.from(await old.xlsx.writeBuffer()));
  if (o.rows.length !== 2 || o.skipped !== 2) fail(`stray rows should be skipped: rows ${o.rows.length}, skipped ${o.skipped}`);
  if (o.rows[0].category !== 'Desktop' || o.rows[1].category !== 'Laptop') fail('type in Brand column not detected');
  console.log('OLD SHEET OK');
  fs.unlinkSync(out);
})().catch((e) => { console.error(e); process.exit(1); });
