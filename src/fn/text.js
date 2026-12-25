import { def, Ref, blankIsDefault } from '../engine.js';
import { E, Arr, text, str, num, isErr, fold, numText, finite } from '../values.js';
import { MONTHS, parseNumberText } from '../dates.js';
import { formatValue } from '../format.js';
import { eachNum, flat, toArr } from './util.js';
import { round } from './math.js';
import { wild } from './criteria.js';

const len = (n) => { if (n < 0) throw E.VALUE; return Math.trunc(n); };
/** Excel never makes text longer by changing its case, so ß stays ß. */
const upper = (c) => { const u = c.toUpperCase(); return u.length === c.length ? u : c; };
def('LEN', 's', (s) => s.length); def('LENB', 's', (s) => s.length);
def('LEFT LEFTB', 's?n', (s, n = 1) => s.slice(0, len(n))); def('RIGHT RIGHTB', 's?n', (s, n = 1) => { n = len(n); return n ? s.slice(-n) : ''; });
def('MID MIDB', 'snn', (s, a, n) => { a = Math.trunc(a); if (a < 1) throw E.VALUE; return s.substr(a - 1, len(n)); });
def('LOWER', 's', (s) => s.toLowerCase()); def('UPPER', 's', (s) => [...s].map(upper).join(''));
def('PROPER', 's', (s) => s.toLowerCase().replace(/\p{L}+/gu, (w) => upper(w[0]) + w.slice(1)));
def('TRIM', 's', (s) => s.replace(/ +/g, ' ').replace(/^ | $/g, '')); def('CLEAN', 's', (s) => s.replace(/[\x00-\x1f]/g, ''));
def('EXACT', 'ss', (a, b) => a === b); def('T', 'x', (v) => { v = v instanceof Ref ? v.at(0, 0) : v instanceof Arr ? v.d[0] : v; if (isErr(v)) throw v; return typeof v === 'string' ? v : ''; });
const WIN = '\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178';
def('CHAR', 'n', (n) => { n = Math.trunc(n); if (n < 1 || n > 255) throw E.VALUE; return n >= 128 && n < 160 ? WIN[n - 128] : String.fromCharCode(n); });
def('CODE', 's', (s) => { if (!s) throw E.VALUE; const i = WIN.indexOf(s[0]), c = s.charCodeAt(0); return i >= 0 ? 128 + i : c > 255 ? 63 : c; });
def('UNICHAR', 'n', (n) => { n = Math.trunc(n); if (n < 1 || n > 0x10ffff || (n >= 0xd800 && n < 0xe000)) throw E.VALUE; return String.fromCodePoint(n); });
def('UNICODE', 's', (s) => { if (!s) throw E.VALUE; return s.codePointAt(0); });
const join = (a, sep, skip) => { let out = '', first = true; for (const g of a) for (const v of flat(g)) { if (isErr(v)) throw v; if (skip && (v === null || v === '')) continue; out += (first ? '' : typeof sep === 'function' ? sep() : sep) + str(v); first = false; text(out); } return out; };
def('CONCATENATE', '+s', (...a) => text(a.join(''))); def('CONCAT', '+x', (...a) => join(a, '', false));
def('TEXTJOIN', 'xb+x', (d, skip, ...a) => { const ds = flat(d).map(str); let i = 0; return join(a, () => ds[i++ % ds.length], skip); });
def('REPT', 'sn', (s, n) => { n = len(n); if (s.length * n > 32767) throw E.VALUE; return s.repeat(n); });
def('REPLACE REPLACEB', 'snns', (s, a, n, t) => { a = Math.trunc(a); if (a < 1) throw E.VALUE; return text(s.slice(0, a - 1) + t + s.slice(a - 1 + len(n))); });
def('SUBSTITUTE', 'sss?k', (s, a, b, k) => {
  if (k !== undefined && (k = Math.trunc(k)) < 1) throw E.VALUE;
  if (!a) return s;
  if (k === undefined) { const n = s.split(a).length - 1; if (s.length + n * (b.length - a.length) > 32767) throw E.VALUE; return s.split(a).join(b); }
  let i = -a.length;
  while (k--) { i = s.indexOf(a, i + a.length); if (i < 0) return s; }
  return text(s.slice(0, i) + b + s.slice(i + a.length));
});
def('FIND FINDB', 'ss?n', (a, s, from = 1) => { from = Math.trunc(from); if (from < 1 || from > s.length + 1) throw E.VALUE; const i = s.indexOf(a, from - 1); if (i < 0) throw E.VALUE; return i + 1; });
def('SEARCH SEARCHB', 'ss?n', function (a, s, from = 1) {
  from = Math.trunc(from); if (from < 1 || from > s.length + 1) throw E.VALUE;
  if (!s) throw E.VALUE;
  a = fold(a); s = fold(s);
  if (!/[*?~]/.test(a)) { const i = s.indexOf(a, from - 1); if (i < 0) throw E.VALUE; return i + 1; }
  for (let i = from - 1; i <= s.length; i++) { this.book.tick(1 + (s.length >> 3)); if (wild(`${a}*`, s.slice(i))) return i + 1; }
  throw E.VALUE;
});
def('VALUE', 'v', (v) => { if (typeof v === 'boolean') throw E.VALUE; return num(v); });
def('NUMBERVALUE', 's?ss', (s, dec = '.', grp = ',') => { dec = dec[0]; grp = grp[0]; if (!dec || !grp) throw E.VALUE; if (dec === grp) throw E.VALUE; let t = s.replace(/[ \t\n]/g, ''), p = 0; if (!t) return 0; while (t.endsWith('%')) { p++; t = t.slice(0, -1); } const at = t.indexOf(dec); const l = (at < 0 ? t : t.slice(0, at)).split(grp).join(''), r = at < 0 ? '' : t.slice(at + 1); if (r.includes(grp)) throw E.VALUE; const q = at < 0 ? l : `${l}.${r}`; if (!/^[-+]?(\d+(?:\.\d*)?|\.\d+)(e[-+]?\d+)?$/i.test(q)) throw E.VALUE; return finite(Number(q) / 100 ** p); });
def('TEXT', 'vs', (v, f) => { if (typeof v === 'string') { const n = parseNumberText(v); if (n === null) return formatValue(v, f); v = n; } if (f === '') return ''; return text(formatValue(v ?? 0, f)); });
const money = (n, d, comma) => { d = Math.trunc(d); if (d > 127) throw E.VALUE; const r = round(n, d), p = Math.max(0, Math.min(d, 20)); let [i, f] = Math.abs(r).toFixed(p).split('.'); if (comma) i = i.replace(/\B(?=(\d{3})+$)/g, ','); return [r < 0, i + (f ? `.${f}` : '')]; };
def('FIXED', 'n?nb', (n, d = 2, plain = false) => { const [neg, s] = money(n, d, !plain); return (neg ? '-' : '') + s; });
def('DOLLAR', 'n?n', (n, d = 2) => { const [neg, s] = money(n, d, true); return neg ? `($${s})` : `$${s}`; });
const cuts = (s, delims, how, end) => { // every place where one of the delimiters starts
  const out = [], hay = how ? fold(s) : s, ds = delims.map((d) => (how ? fold(d) : d));
  for (let i = 0; i <= hay.length;) { const d = ds.filter((q) => q && hay.startsWith(q, i)).sort((a, b) => b.length - a.length)[0]; if (d) { out.push([i, i + d.length]); i += d.length; } else i++; }
  if (end) { out.push([s.length, s.length]); out.unshift([0, 0]); }
  return out;
};
const side = (before) => (s, d, n = 1, how = 0, end = 0, none) => {
  n = Math.floor(n); if (n === 0) throw E.VALUE;
  const ds = flat(d).map(str);
  if (s && ds.every((q) => q.length > s.length)) throw E.VALUE;
  if (ds.includes('')) return before ? (n > 0 ? '' : s) : n > 0 ? s : '';
  let c = cuts(s, ds, how, false);
  if (end) { if (n > 0) c.push([s.length, s.length]); else c.unshift([0, 0]); }
  const hit = n > 0 ? c[n - 1] : c[c.length + n];
  if (!hit) { if (none === undefined) throw E.NA; return none; }
  return before ? s.slice(0, hit[0]) : s.slice(hit[1]);
};
def('TEXTBEFORE', 'sx?nnne', side(true)); def('TEXTAFTER', 'sx?nnne', side(false));
def('TEXTSPLIT', 's?xxbne', function (s, col, row, skip = false, how = 0, pad = E.NA) {
  const cut = (t, d) => { if (d === undefined || d === null) return [t]; const ds = flat(d).map(str).filter(Boolean); if (!ds.length) throw E.VALUE; const out = []; let at = 0; for (const [a, b] of cuts(t, ds, how, false)) { out.push(t.slice(at, a)); at = b; } out.push(t.slice(at)); return skip ? out.filter((x) => x !== '') : out; };
  const g = cut(s, row).map((r) => cut(r, col)), w = Math.max(...g.map((r) => r.length));
  this.book.tick(s.length);
  return Arr.make(g.length, w, (r, c) => g[r][c] ?? pad);
});
blankIsDefault('TEXTBEFORE TEXTAFTER TEXTSPLIT');
const show = (v, strict) => (isErr(v) ? v.code : typeof v === 'string' && strict ? `"${v.replace(/"/g, '""')}"` : str(v));
def('VALUETOTEXT', 'e?n', (v, f = 0) => show(v, f)); def('ARRAYTOTEXT', 'x?n', (a, f = 0) => { const g = toArr(a), rows = []; for (let r = 0; r < g.rows; r++) rows.push(g.d.slice(r * g.cols, (r + 1) * g.cols).map((v) => show(v, f))); return text(f ? `{${rows.map((r) => r.join(',')).join(';')}}` : rows.flat().join(', ')); });
def('ENCODEURL', 's', (s) => { try { return text(encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)); } catch { throw E.VALUE; } });
export { MONTHS, numText, eachNum };
