// Builds a sample export from the data in the customer's screenshot, re-imports it and checks the round trip.
// Run: npm run test:excel   (output: ./tmp-export.xlsx)
const fs = require('fs');
const path = require('path');
const { buildWorkbook, parseWorkbook } = require('../src/utils/excel');

const d = (s) => new Date(s + 'T00:00:00Z');
const dell = (n, who, date, dept, loc, status = 'Active') => ({
  category: 'Laptop', assetId: `LLD/Corp/${String(n).padStart(5, '0')}`, brand: 'Dell', model: 'PV14250',
  processor: 'Intel Core 3 100U', ram: '8GB', storageSSD: '512GB SSD', storageHDD: '', os: 'Windows 11 Pro',
  assignedTo: who, empId: '', department: dept, location: loc, status, remarks: '', purchaseDate: d(date),
});

const assets = [
  { category: 'Laptop', assetId: 'LLD/Corp/00122', brand: 'Acer', model: 'Aspire Lite AI15', processor: 'Ryzen 5 5625U', ram: '16GB', storageSSD: '512GB SSD', storageHDD: '', os: 'Windows 11 Pro', assignedTo: 'Engr. Bishwajit Shing', empId: '', department: 'Mechanical Department', location: '11th Floor', status: 'Active', purchaseDate: d('2026-09-22') },
  dell(124, 'Shantanu Saha', '2026-08-04', 'HR', '9th Floor'),
  dell(125, 'Enamul Hauque', '2026-08-04', 'Finance & Accounts', '9th Floor'),
  dell(131, 'In Stock', '2026-06-14', 'Finance & Accounts', '9th Floor', 'Spare'),
  { category: 'Laptop', assetId: 'LLD/Corp/00139', brand: 'Lenovo', model: 'Lenovo V14 G4 AMN', processor: 'RYZEN 5 7th Gen', ram: '16GB', storageSSD: '512GB SSD', storageHDD: '', os: 'Windows 11 Pro', assignedTo: 'Abdur Rahman Borshon', empId: '23376', department: 'Digital Marketing', location: '11th Floor', status: 'Active', purchaseDate: d('2026-11-18') },
  { category: 'Desktop', assetId: 'LLD/Corp/D0001', brand: 'HP', model: 'ProDesk 400', processor: 'Intel Core i5', ram: '8GB', storageSSD: '256GB SSD', storageHDD: '1TB HDD', os: 'Windows 10 Pro', assignedTo: 'Reception', department: 'Admin', location: '9th Floor', status: 'In Repair', purchaseDate: d('2024-01-10') },
  { category: 'Mouse', assetId: 'ACC/00001', brand: 'Logitech', model: 'M221', assignedTo: 'Shantanu Saha', department: 'HR', location: '9th Floor', status: 'Active', purchaseDate: d('2026-08-04') },
  { category: 'Pen Drive', assetId: 'ACC/00002', brand: 'SanDisk', model: 'Cruzer', capacity: '64GB', serialNo: 'SN-778', assignedTo: 'In Stock', location: '9th Floor', status: 'Spare' },
  { category: 'UPS', assetId: 'ACC/00003', brand: 'APC', model: 'BX650', capacity: '650VA', location: '5th Floor', status: 'Active' },
];

(async () => {
  const buf = await buildWorkbook({ companyName: 'Labaid Limited (Diagnostics)', assets });
  const out = path.join(__dirname, '..', 'tmp-export.xlsx');
  fs.writeFileSync(out, Buffer.from(buf));
  console.log('written', out, buf.byteLength, 'bytes');

  const { rows, errors, skipped } = await parseWorkbook(Buffer.from(buf));
  console.log('re-imported rows:', rows.length, 'skipped hint rows:', skipped, 'errors:', errors);

  const fail = (m) => { console.error('FAIL:', m); process.exit(1); };
  if (rows.length !== assets.length) fail(`expected ${assets.length} rows, got ${rows.length}`);
  if (skipped !== 3) fail(`expected the 3 hint rows to be skipped, got ${skipped}`);
  const a = rows.find((r) => r.assetId === 'LLD/Corp/00139');
  if (a.storageHDD !== '' || a.storageSSD !== '512GB SSD') fail('N/A storage should import as blank');
  if (a.empId !== '23376' || a.category !== 'Laptop') fail('empId / category wrong');
  if (a.purchaseDate.toISOString().slice(0, 10) !== '2026-11-18') fail('date round trip wrong: ' + a.purchaseDate);
  const p = rows.find((r) => r.assetId === 'ACC/00002');
  if (p.category !== 'Pen Drive' || p.capacity !== '64GB') fail('accessory round trip wrong');
  if (rows.find((r) => r.assetId === 'LLD/Corp/D0001').storageHDD !== '1TB HDD') fail('HDD lost');
  console.log('ROUND TRIP OK');

  const tpl = await buildWorkbook({ companyName: 'Demo Co', template: true });
  const t = await parseWorkbook(Buffer.from(tpl));
  if (t.rows.length !== 0) fail('template should have no data rows');
  fs.writeFileSync(path.join(__dirname, '..', 'tmp-template.xlsx'), Buffer.from(tpl));
  console.log('TEMPLATE OK');
})().catch((e) => { console.error(e); process.exit(1); });
