import { def } from '../engine.js';
import { E, num, isErr } from '../values.js';
import { fromYMD, toYMD, toHMS, weekday, daysInMonth, isLeap, nowSerial, parseDateText } from '../dates.js';
import { flat } from './util.js';

const ok = (n) => { if (n < 0 || n >= 2958466) throw E.NUM; return n; };
const day = (n) => Math.floor(ok(n));
def('DATE', 'nnn', (y, m, d) => { y = Math.trunc(y); if (y < 0 || y > 9999) throw E.NUM; if (y < 1900) y += 1900; m = Math.trunc(m); d = Math.min(32767, Math.trunc(d)); if (Math.abs(m) >= 32767 || d < -32768) throw E.NUM; return ok(fromYMD(y, m, 1) + d - 1); });
def('TIME', 'nnn', (h, m, s) => { if (Math.max(h, m, s) >= 32768) throw E.NUM; const t = Math.trunc(h) * 3600 + Math.trunc(m) * 60 + Math.trunc(s); if (t < 0) throw E.NUM; return (t % 86400) / 86400; });
const parsed = (s) => { const v = parseDateText(s); if (v === null) throw E.VALUE; return v; };
def('DATEVALUE', 's', (s) => Math.floor(parsed(s))); def('TIMEVALUE', 's', (s) => { const v = parsed(s); return v - Math.floor(v); });
def('YEAR', 'n', (n) => toYMD(ok(n)).y); def('MONTH', 'n', (n) => toYMD(ok(n)).m); def('DAY', 'n', (n) => toYMD(ok(n)).d);
def('HOUR', 'n', (n) => toHMS(ok(n)).h); def('MINUTE', 'n', (n) => toHMS(ok(n)).m); def('SECOND', 'n', (n) => toHMS(ok(n)).s);
def('NOW', '', function () { return (this.book.now ??= this.book.clock?.() ?? nowSerial()); }); def('TODAY', '', function () { return Math.floor(this.book.now ??= this.book.clock?.() ?? nowSerial()); });
def('WEEKDAY', 'n?n', (n, t = 1) => { const w = weekday(day(n)), k = Math.trunc(t); if (k === 1) return w; if (k === 2) return ((w + 5) % 7) + 1; if (k === 3) return (w + 5) % 7; if (k >= 11 && k <= 17) return ((w - 1 - (k - 10) + 7) % 7) + 1; throw E.NUM; });
const isoWeek = (n) => { const w = (weekday(n) + 5) % 7, thu = n - w + 3, y = toYMD(thu).y; return Math.floor((thu - fromYMD(y, 1, 1)) / 7) + 1; };
def('ISOWEEKNUM', 'n', (n) => isoWeek(day(n)));
def('WEEKNUM', 'k?k', (n, t = 1) => { n = day(n); t = Math.trunc(t); if (t === 21) return isoWeek(n); const first = t === 1 ? 0 : t === 2 ? 1 : t >= 11 && t <= 17 ? (t - 10) % 7 : -1; if (first < 0) throw E.NUM; const jan = fromYMD(toYMD(n).y, 1, 1), lead = (weekday(jan) - 1 - first + 7) % 7; return Math.floor((n - jan + lead) / 7) + 1; });
const moved = (n, by, end) => { const { y, m, d } = toYMD(day(n)); by = Math.trunc(by); if (Math.abs(by) > 120000) throw E.NUM; const k = y * 12 + m - 1 + by, Y = Math.floor(k / 12), M = (((k % 12) + 12) % 12) + 1; return ok(fromYMD(Y, M, end ? daysInMonth(Y, M) : Math.min(d, daysInMonth(Y, M)))); };
def('EDATE', 'kk', (n, m) => moved(n, m, false)); def('EOMONTH', 'kk', (n, m) => moved(n, m, true));
def('DAYS', 'nn', (b, a) => day(b) - day(a));
export const days360 = (a, b, eu = false) => {
  const s = toYMD(day(a)), e = toYMD(day(b)); let d1 = s.d, d2 = e.d;
  if (eu) { d1 = Math.min(d1, 30); d2 = Math.min(d2, 30); } else {
    const last = s.m === 2 && s.d === daysInMonth(s.y, 2);
    if (last && e.m === 2 && e.d === daysInMonth(e.y, 2)) d2 = 30;
    if (last) d1 = 30; if (d2 === 31 && d1 >= 30) d2 = 30; if (d1 === 31) d1 = 30;
  }
  return (e.y - s.y) * 360 + (e.m - s.m) * 30 + d2 - d1;
};
def('DAYS360', 'nn?b', (a, b, eu = false) => { // here February is only stretched for the first date
  if (eu) return days360(a, b, true); const s = toYMD(day(a)), e = toYMD(day(b)); let d1 = s.d, d2 = e.d;
  if (d1 === 31 || (s.m === 2 && s.d === daysInMonth(s.y, 2))) d1 = 30; if (d2 === 31) { if (d1 < 30) { d2 = 1; e.m++; } else d2 = 30; }
  return (e.y - s.y) * 360 + (e.m - s.m) * 30 + d2 - d1;
});
export const yearFrac = (a, b, basis = 0) => {
  basis = Math.trunc(basis); a = day(a); b = day(b); if (a > b) [a, b] = [b, a]; if (a === b) return 0;
  if (basis < 0 || basis > 4) throw E.NUM;
  if (basis === 0 || basis === 4) return Math.abs(days360(a, b, basis === 4)) / 360;
  if (basis === 2) return (b - a) / 360; if (basis === 3) return (b - a) / 365;
  const s = toYMD(a), e = toYMD(b);
  if (s.y === e.y || (e.y === s.y + 1 && (s.m > e.m || (s.m === e.m && s.d >= e.d)))) {
    const feb = (y) => { const t = fromYMD(y, 2, 29); return isLeap(y) && t >= a && t <= b; };
    return (b - a) / ((s.y === e.y ? isLeap(s.y) : feb(s.y) || feb(e.y)) ? 366 : 365);
  }
  return (b - a) / ((fromYMD(e.y + 1, 1, 1) - fromYMD(s.y, 1, 1)) / (e.y - s.y + 1));
};
def('YEARFRAC', 'kk?k', yearFrac);
def('DATEDIF', 'nns', (a, b, u) => {
  a = day(a); b = day(b); if (a > b) throw E.NUM; const s = toYMD(a), e = toYMD(b), months = (e.y - s.y) * 12 + e.m - s.m - (e.d < s.d ? 1 : 0);
  switch (u.toLowerCase()) {
    case 'd': return b - a; case 'm': return months; case 'y': return Math.floor(months / 12); case 'ym': return months % 12;
    case 'md': { if (e.d >= s.d) return e.d - s.d; const pm = e.m === 1 ? 12 : e.m - 1, py = e.m === 1 ? e.y - 1 : e.y; return b - fromYMD(py, pm, s.d); }
    case 'yd': { const y = e.m < s.m || (e.m === s.m && e.d < s.d) ? e.y - 1 : e.y; return b - fromYMD(y, s.m, s.d); }
    default: throw E.NUM;
  }
});
const WEEKENDS = { 1: '0000011', 2: '1000001', 3: '1100000', 4: '0110000', 5: '0011000', 6: '0001100', 7: '0000110', 11: '0000001', 12: '1000000', 13: '0100000', 14: '0010000', 15: '0001000', 16: '0000100', 17: '0000010' };
const off = (w) => { if (typeof w === 'boolean') throw E.VALUE; if (typeof w === 'string') { if (!/^[01]{7}$/.test(w)) throw E.VALUE; return w; } const m = WEEKENDS[Math.trunc(num(w ?? 1))]; if (!m) throw E.NUM; return m; };
const holidays = (h) => { const s = new Set(); if (h !== undefined) for (const v of flat(h)) { if (isErr(v)) throw v; if (typeof v === 'boolean') throw E.VALUE; if (v !== null && v !== '') s.add(day(num(v))); } return s; };
const isOff = (n, w, h) => w[(weekday(n) + 5) % 7] === '1' || h.has(n);
const between = (a, b, w, h) => {
  a = day(a); b = day(b); const sign = a > b ? -1 : 1; if (sign < 0) [a, b] = [b, a];
  const per = [...w].filter((c) => c === '0').length, full = Math.floor((b - a + 1) / 7); let n = full * per;
  for (let d = a + full * 7; d <= b; d++) if (w[(weekday(d) + 5) % 7] === '0') n++;
  for (const d of h) if (d >= a && d <= b && w[(weekday(d) + 5) % 7] === '0') n--;
  return n * sign;
};
const after = (a, n, w, h) => { a = day(a); n = Math.trunc(n); if (w === '1111111') throw E.VALUE; if (Math.abs(n) > 3e6) throw E.NUM; const s = Math.sign(n); let left = Math.abs(n); while (left > 0) { a += s; if (a < 0 || a > 2958465) throw E.NUM; if (!isOff(a, w, h)) left--; } return a; };
def('NETWORKDAYS', 'kk?x', (a, b, h) => between(a, b, WEEKENDS[1], holidays(h))); def('NETWORKDAYS.INTL', 'kk?vx', (a, b, w, h) => between(a, b, off(w), holidays(h)));
def('WORKDAY', 'kk?x', (a, n, h) => after(a, n, WEEKENDS[1], holidays(h))); def('WORKDAY.INTL', 'kk?vx', (a, n, w, h) => after(a, n, off(w), holidays(h)));
