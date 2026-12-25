// Excel dates are day counts from 1900, including its famous 29 February 1900 that never happened.
const DAY = 86400000, EPOCH = Date.UTC(1899, 11, 30);
let shift1904 = 0;
/** Old Mac workbooks count from 1904. Everything below works on 1900 serials and adds this shift. */
export const use1904 = (on) => { shift1904 = on ? 1462 : 0; };

export const fromYMD = (y, m, d) => {
  const t = new Date(0); t.setUTCFullYear(y, m - 1, d); // Date.UTC would move years 0 to 99 into the 1900s
  const n = Math.round((t.getTime() - EPOCH) / DAY);
  return (n < 61 ? n - 1 : n) - shift1904;
};
export const toYMD = (serial) => {
  const n = Math.floor(serial + 1e-9) + shift1904;
  if (!shift1904 && n === 60) return { y: 1900, m: 2, d: 29 };
  if (n === 0) return { y: 1900, m: 1, d: 0 };
  const t = new Date(EPOCH + (n < 60 ? n + 1 : n) * DAY);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
};
/** 1 is Sunday. Follows the serial, so the phantom leap day keeps its weekday. */
export const weekday = (serial) => ((((Math.floor(serial) + shift1904 - 1) % 7) + 7) % 7) + 1;
export const daysInMonth = (y, m) => new Date(Date.UTC(2000 + (y % 400), m, 0)).getUTCDate();
export const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const toHMS = (serial) => {
  let s = Math.round((serial - Math.floor(serial)) * 86400);
  if (s === 86400) s = 0;
  return { h: Math.floor(s / 3600), m: Math.floor(s / 60) % 60, s: s % 60 };
};
export const nowSerial = () => { const t = new Date(); return fromYMD(t.getFullYear(), t.getMonth() + 1, t.getDate()) + (t.getHours() * 3600 + t.getMinutes() * 60 + t.getSeconds()) / 86400; };

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const monthOf = (s) => { const i = MONTHS.findIndex((m) => m.slice(0, 3).toLowerCase() === s.slice(0, 3).toLowerCase() && m.toLowerCase().startsWith(s.toLowerCase())); return i < 0 && /^sept$/i.test(s) ? 9 : i + 1; };
const year = (s) => { if (s === undefined) return new Date().getFullYear(); const y = +s; return s.length > 2 ? y : y < 30 ? 2000 + y : 1900 + y; };

const timeOf = (s) => {
  const m = /^(\d{1,5})(?::(\d{1,2}))?(?::(\d{1,2}(?:\.\d+)?))? *([ap]m?)?$/i.exec(s);
  if (!m || (m[2] === undefined && !m[4])) return null;
  let h = +m[1];
  if (m[4]) { if (h > 12 || h < 1) return null; h = (h % 12) + (/^p/i.test(m[4]) ? 12 : 0); }
  if (+(m[2] ?? 0) > 59 || +(m[3] ?? 0) >= 60) return null;
  return (h * 3600 + +(m[2] ?? 0) * 60 + +(m[3] ?? 0)) / 86400;
};
/** Date text to a serial, month first like Excel in English (US). Returns null when it is not a date. */
export const parseDateText = (raw) => {
  let s = raw.trim(), time = 0, day = null;
  if (s.length > 60 || !/\d/.test(s)) return null;
  const t = /(?:^|[\sT,]+)(\d{1,5}:\d{1,2}(?::\d{1,2}(?:\.\d+)?)? *(?:[ap]m?)?|\d{1,2} *[ap]m)$/i.exec(s);
  if (t) { time = timeOf(t[1].trim()); if (time === null) return null; s = s.slice(0, t.index).trim(); if (!s) return time; }
  const ok = (y, m, d) => (m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m) && y >= 1900 && y <= 9999 ? fromYMD(y, m, d) : y === 1900 && m === 2 && d === 29 ? 60 : null);
  s = s.replace(/^(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*,?\s+/i, '');
  let m;
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s))) day = ok(+m[1], +m[2], +m[3]);
  else if ((m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4}|\d{2})$/.exec(s))) day = ok(year(m[3]), +m[1], +m[2]) ?? ok(year(m[3]), +m[2], +m[1]);
  else if ((m = /^(\d{1,2})[-/](\d{1,2})$/.exec(s))) day = ok(year(), +m[1], +m[2]) ?? ok(year(), +m[2], +m[1]);
  else if ((m = /^(\d{1,2})[-/](\d{4})$/.exec(s))) day = ok(+m[2], +m[1], 1);
  else if ((m = /^(\d{1,2})[-\s/]*([a-z]{3,9})\.?(?:[-\s,/]*(\d{4}|\d{2}))?$/i.exec(s))) day = ok(year(m[3]), monthOf(m[2]), +m[1]);
  else if ((m = /^([a-z]{3,9})\.?[-\s]+(\d{1,2})(?:(?:,\s*|\s+)(\d{4}))?$/i.exec(s))) day = ok(year(m[3]), monthOf(m[1]), +m[2]) ?? (+m[2] > 31 ? ok(year(m[2]), monthOf(m[1]), 1) : null);
  else if ((m = /^([a-z]{3,9})\.?[-\s,]+(\d{4})$/i.exec(s))) day = ok(+m[2], monthOf(m[1]), 1);
  return day === null ? null : day + time;
};

/** Text that Excel would accept as a number: 1,234.50  $5  12%  (40)  1e3  3 1/2  or a date. */
export const parseNumberText = (raw) => {
  let s = raw.replace(/^[ \t\n]+|[ \t\n]+$/g, ''); // a non-breaking space makes it text, as in Excel
  if (!s || s.length > 64 || s.includes('\u00a0')) return null;
  if (/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(s)) { const n = Number(s); return Number.isFinite(n) ? n : null; }
  let sign = 1, m = /^\((.+)\)$/.exec(s);
  if (m && !/[-+]/.test(m[1])) { sign = -1; s = m[1].trim(); }
  m = /^([-+]?)\s*[$\u00a3\u20ac\u00a5\u20b9]?\s*([-+]?)\s*((?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d*)?(?:e[-+]?\d+)?)\s*[$\u00a3\u20ac\u00a5]?\s*(%?)$/i.exec(s);
  if (m && /\d/.test(m[3]) && !(m[1] && m[2])) {
    const n = Number(m[3].replace(/,/g, ''));
    if (Number.isFinite(n)) return (m[1] === '-' || m[2] === '-' ? -1 : 1) * sign * (m[4] ? n / 100 : n);
  }
  if (/^%\s*[\d.]+$/.test(s)) return (sign * Number(s.slice(1))) / 100;
  m = /^([-+]?)(\d+)\s+(\d+)\/(\d+)$/.exec(s);
  if (m && +m[4]) return (m[1] === '-' ? -1 : 1) * sign * (+m[2] + +m[3] / +m[4]);
  return sign === 1 && s === raw ? parseDateText(s) : null;
};
