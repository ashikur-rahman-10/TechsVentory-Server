const MONTHS = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

const utc = (y, m, d) => {
  if (y < 100) y += 2000;
  const date = new Date(Date.UTC(y, m, d));
  if (date.getUTCMonth() !== m || date.getUTCDate() !== d) return null;
  return date;
};

/** Accepts Date, Excel serial, "22-Sep-2026", "22/09/2026", "2026-09-22" ... returns a UTC-midnight Date or null */
function parseDate(v) {
  if (v === null || v === undefined || v === '') return null;

  if (v instanceof Date) {
    if (isNaN(v)) return null;
    return new Date(Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()));
  }
  if (typeof v === 'number') {
    const d = new Date(Math.round((v - 25569) * 86400 * 1000));
    return isNaN(d) ? null : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  }

  const s = String(v).trim();
  if (!s) return null;

  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return utc(+m[1], +m[2] - 1, +m[3]);

  m = s.match(/^(\d{1,2})[-/. ]([A-Za-z]{3,9})[-/. ,]*(\d{2,4})$/);
  if (m) {
    const mon = MONTHS[m[2].slice(0, 3).toLowerCase()];
    if (mon !== undefined) return utc(+m[3], mon, +m[1]);
  }

  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/); // dd/mm/yyyy
  if (m) return utc(+m[3], +m[2] - 1, +m[1]);

  const t = Date.parse(s);
  if (!isNaN(t)) {
    const d = new Date(t);
    return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  }
  return null;
}

/** Plain text out of any exceljs cell value */
function toText(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') {
    if (Array.isArray(v.richText)) return v.richText.map((r) => r.text).join('').trim();
    if (v.result !== undefined && v.result !== null) return toText(v.result);
    if (v.text !== undefined) return toText(v.text);
    if (v.hyperlink) return String(v.hyperlink);
    return '';
  }
  return String(v).trim();
}

const fmtDot = (date, tz = 'Asia/Dhaka') => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric',
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get('day')}.${get('month')}.${get('year')}`;
};

module.exports = { parseDate, toText, fmtDot };
