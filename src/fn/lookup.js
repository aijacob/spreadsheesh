import { def, Ref, Union, evaluate, FN, Unsupported, blankIsDefault } from '../engine.js';
import { E, Err, Arr, isErr, num, fold, compare, str, cmpText } from '../values.js';
import { colName, quoteSheet, MAX_ROW, MAX_COL } from '../a1.js';
import { parse, BadFormula } from '../formula.js';
import { toArr, areas, flat } from './util.js';
import { equals } from './criteria.js';

const asTable = (t) => { if (isErr(t)) throw t; if (t instanceof Ref) return t.clip(); if (t instanceof Union) return t.areas[0].clip(); return toArr(t); };
const vec = (t, i, col) => (col ? (n) => t.at(n, i) : (n) => t.at(i, n));

/** First position that equals the key, with a remembered index for big columns. */
const exact = (t, col, count, key, i = 0, wild = true) => {
  const at = vec(t, i, col);
  const plain = typeof key === 'number' || (typeof key === 'string' && !(wild && /[*?~]/.test(key)));
  if (count > 40 && plain && t instanceof Ref) {
    const book = t.book, id = `${t.s}|${t.r1}|${t.c1}|${count}|${i}|${col}`;
    book.lookups ??= new Map();
    let ix = book.lookups.get(id);
    if (!ix) { ix = new Map(); book.tick(count); for (let n = 0; n < count; n++) { const v = at(n), k = typeof v === 'number' ? Number(v.toPrecision(15)) : typeof v === 'string' ? `s${fold(v)}` : null; if (k !== null && !ix.has(k)) ix.set(k, n); } book.lookups.set(id, ix); }
    return ix.get(typeof key === 'number' ? Number(key.toPrecision(15)) : `s${fold(key)}`) ?? -1;
  }
  const same = equals(key, wild);
  if (t instanceof Ref) t.book.tick(count);
  for (let n = 0; n < count; n++) if (same(at(n))) return n;
  return -1;
};
const kind = (v) => (v === null || isErr(v) ? 'none' : typeof v);
/** Last position not above the key. The same binary search as Excel, so unsorted lists give the same surprise. */
const approx = (at, count, key) => {
  let lo = 0, hi = count - 1, hit = -1;
  const k = kind(key ?? 0);
  if (key === null) key = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    let m = mid;
    while (m <= hi && kind(at(m)) !== k) m++;
    if (m > hi) { hi = mid - 1; continue; }
    if (compare(at(m), key) <= 0) { hit = m; lo = m + 1; } else hi = mid - 1;
  }
  return hit;
};
def('VLOOKUP', 'vxn?v', (key, t, col, near = true) => {
  t = asTable(t); col = Math.trunc(col);
  if (col < 1) throw E.VALUE; if (col > t.cols) throw E.REF;
  const n = near === true || (near !== false && num(near) !== 0) ? approx(vec(t, 0, true), t.rows, key) : exact(t, true, t.rows, key);
  if (n < 0) throw E.NA;
  return t.at(n, col - 1) ?? 0;
});
def('HLOOKUP', 'vxn?v', (key, t, row, near = true) => {
  t = asTable(t); row = Math.trunc(row);
  if (row < 1) throw E.VALUE; if (row > t.rows) throw E.REF;
  const n = near === true || (near !== false && num(near) !== 0) ? approx(vec(t, 0, false), t.cols, key) : exact(t, false, t.cols, key);
  if (n < 0) throw E.NA;
  return t.at(row - 1, n) ?? 0;
});
def('MATCH', 'vx?n', (key, t, type = 1) => {
  t = asTable(t);
  if (t.rows > 1 && t.cols > 1) throw E.NA;
  const col = t.cols === 1, count = col ? t.rows : t.cols, at = vec(t, 0, col);
  let n;
  if (type === 0) n = exact(t, col, count, key);
  else if (type > 0) n = approx(at, count, key);
  else { n = -1; const k = kind(key ?? 0); for (let i = 0; i < count; i++) { const v = at(i); if (kind(v) !== k) continue; const d = compare(v, key); if (d < 0) break; n = i; if (d === 0) break; } }
  if (n < 0) throw E.NA;
  return n + 1;
});
const slice = (t, r, c, rows, cols) => (t instanceof Ref ? new Ref(t.book, t.s, t.r1 + r, t.c1 + c, t.r1 + r + rows - 1, t.c1 + c + cols - 1) : rows === 1 && cols === 1 ? t.at(r, c) : Arr.make(rows, cols, (i, j) => t.at(r + i, c + j)));
def('INDEX', 'a?nnn', (t, r, c, area = 1) => {
  if (isErr(t)) throw t;
  if (t instanceof Union) { t = t.areas[Math.trunc(area) - 1]; if (!t) throw E.REF; } else if (!(t instanceof Ref)) t = toArr(t);
  if (c === undefined && t.rows === 1 && t.cols > 1) { c = r; r = undefined; }
  r = Math.trunc(r ?? 0); c = Math.trunc(c ?? 0);
  if (r < 0 || c < 0) throw E.VALUE;
  if (r > t.rows || c > t.cols) throw E.REF;
  return slice(t, r ? r - 1 : 0, c ? c - 1 : 0, r ? 1 : t.rows, c ? 1 : t.cols);
});
def('LOOKUP', 'va?a', (key, t, res) => {
  t = asTable(t);
  const across = res === undefined && t.rows > 1 && t.cols > 1 ? t.cols > t.rows : t.cols > t.rows;
  const n = approx(vec(t, 0, !across), across ? t.cols : t.rows, key);
  if (n < 0) throw E.NA;
  if (res === undefined) return (across ? t.at(t.rows - 1, n) : t.at(n, t.cols - 1)) ?? 0;
  res = res instanceof Ref ? res : asTable(res);
  return (res.cols > res.rows ? res.at(0, n) : res.at(n, 0)) ?? 0;
});
/** Position for XMATCH and XLOOKUP. mode: 0 exact, -1 or next smaller, 1 or next larger, 2 wildcards. way: 1 first, -1 last. */
const xpos = (key, t, mode, way) => {
  if (t.rows > 1 && t.cols > 1) throw E.VALUE;
  const col = t.cols === 1, count = col ? t.rows : t.cols, at = vec(t, 0, col);
  if (key === null && mode === 0) { for (let i = 0; i < count; i++) if (at(i) === null) return i; return -1; }
  if ((mode === 0 || mode === 2) && way !== -1) return exact(t, col, count, key, 0, mode === 2);
  const same = equals(key, mode === 2), k = kind(key ?? 0);
  if (t instanceof Ref) t.book.tick(count);
  let best = -1, bv;
  for (let j = 0; j < count; j++) {
    const i = way === -1 || way === -2 ? count - 1 - j : j, v = at(i);
    if (same(v)) return i;
    if ((mode === -1 || mode === 1) && kind(v) === k) { const d = compare(v, key); if ((mode === -1 ? d < 0 : d > 0) && (best < 0 || (mode === -1 ? compare(v, bv) > 0 : compare(v, bv) < 0))) { best = i; bv = v; } }
  }
  return best;
};
def('XMATCH', 'va?nn', (key, t, mode = 0, way = 1) => { const n = xpos(key, asTable(t), mode, way); if (n < 0) throw E.NA; return n + 1; });
def('XLOOKUP', 'vaa?enn', (key, t, res, none, mode = 0, way = 1) => {
  const l = asTable(t), r = res instanceof Ref ? res : toArr(res), col = l.cols === 1 && !(l.rows === 1 && r.cols > 1 && r.rows === 1), n = xpos(key, l, mode, way);
  if (n < 0) { if (none === undefined || none === null) throw E.NA; return none; }
  if (col ? n >= r.rows : n >= r.cols) throw E.VALUE;
  return col ? slice(r, n, 0, 1, r.cols) : slice(r, 0, n, r.rows, 1);
});

const refOnly = (v) => { if (v instanceof Ref) return v; throw isErr(v) ? v : E.VALUE; };
def('ROW', '?x', function (v) { if (v === undefined) return this.r + 1; const k = refOnly(v); return k.rows === 1 ? k.r1 + 1 : Arr.make(k.clip().rows, 1, (r) => k.r1 + r + 1); });
def('COLUMN', '?x', function (v) { if (v === undefined) return this.c + 1; const k = refOnly(v); return k.cols === 1 ? k.c1 + 1 : Arr.make(1, k.cols, (_, c) => k.c1 + c + 1); });
def('ROWS', 'x', (v) => (v instanceof Ref ? v.rows : toArr(v).rows)); def('COLUMNS', 'x', (v) => (v instanceof Ref ? v.cols : toArr(v).cols)); def('AREAS', 'x', (v) => areas(v)?.length ?? 1);
def('OFFSET', 'xnn?vv', (ref, dr, dc, h, w) => {
  const k = refOnly(ref), one = (v, d) => { if (v === undefined || v === null) return d; const n = Math.trunc(num(v)); if (n === 0) throw E.REF; return n; };
  let r1 = k.r1 + Math.trunc(dr), c1 = k.c1 + Math.trunc(dc); const H = one(h, k.rows), W = one(w, k.cols);
  let r2 = r1 + H - Math.sign(H), c2 = c1 + W - Math.sign(W);
  if (r2 < r1) [r1, r2] = [r2, r1]; if (c2 < c1) [c1, c2] = [c2, c1];
  if (r1 < 0 || c1 < 0 || r2 > MAX_ROW || c2 > MAX_COL) throw E.REF;
  return new Ref(k.book, k.s, r1, c1, r2, c2);
});
const r1c1 = (s, x) => { // R2C[-1] style
  const at = s.lastIndexOf('!'), body = s.slice(at + 1), one = /^(R(\[-?\d+\]|\d+)?)?(C(\[-?\d+\]|\d+)?)?$/i, [u, v = u] = body.split(':'), a = one.exec(u), b = one.exec(v);
  const ids = at > 0 ? x.book.sheetIds(s.slice(0, at).replace(/^'|'$/g, '').replace(/''/g, "'"), x.s) : [x.s];
  if (!u || !v || !a || !b || !ids || body.split(':').length > 2) throw E.REF;
  const wrap = (n, size) => ((n % size) + size) % size, p = (t, own, size) => (t === undefined ? own : t[0] === '[' ? wrap(own + +t.slice(1, -1), size) : +t - 1);
  const box = (m) => ({ r1: m[1] ? p(m[2], x.r, MAX_ROW + 1) : 0, r2: m[1] ? p(m[2], x.r, MAX_ROW + 1) : MAX_ROW, c1: m[3] ? p(m[4], x.c, MAX_COL + 1) : 0, c2: m[3] ? p(m[4], x.c, MAX_COL + 1) : MAX_COL }), k = box(a), l = box(b);
  const r1 = Math.min(k.r1, l.r1), c1 = Math.min(k.c1, l.c1), r2 = Math.max(k.r2, l.r2), c2 = Math.max(k.c2, l.c2);
  if (r1 < 0 || c1 < 0 || r2 > MAX_ROW || c2 > MAX_COL) throw E.REF;
  return new Ref(x.book, ids[0], r1, c1, r2, c2);
};
def('INDIRECT', 's?b', function (s, a1 = true) {
  if (!a1) return r1c1(s.trim(), this);
  let v;
  try { const t = parse(s); if (!['ref', 'name', 'tab', 'range'].includes(t.t)) throw E.REF; this.book.tick(20); v = evaluate(t, this); } catch (e) { if (e instanceof Err || e instanceof BadFormula || e instanceof Unsupported) throw E.REF; throw e; }
  if (!(v instanceof Ref || v instanceof Union)) throw E.REF;
  return v;
});
def('ADDRESS', 'nn?nbs', (r, c, abs = 1, a1 = true, sheet) => {
  r = Math.trunc(r); c = Math.trunc(c); abs = Math.trunc(abs);
  if (r < 1 || c < 1 || r > MAX_ROW + 1 || c > MAX_COL + 1 || abs < 1 || abs > 4) throw E.VALUE;
  const pre = sheet === undefined ? '' : `${sheet === '' ? '' : quoteSheet(sheet)}!`;
  if (!a1) return `${pre}R${abs === 1 || abs === 2 ? r : `[${r}]`}C${abs === 1 || abs === 3 ? c : `[${c}]`}`;
  return `${pre}${abs === 1 || abs === 3 ? '$' : ''}${colName(c - 1)}${abs === 1 || abs === 2 ? '$' : ''}${r}`;
});
def('HYPERLINK', 'v?v', (url, name) => (name === undefined ? str(url) : name)); // shows the text, never opens anything

def('TRANSPOSE', 'a', (a) => { const g = toArr(a); return Arr.make(g.cols, g.rows, (r, c) => g.at(c, r)); });
const order = (a, b) => { const e = (v) => (v === null || v === '' ? 2 : isErr(v) ? 1 : 0), x = e(a), y = e(b); return x || y ? { fixed: x - y } : { d: typeof a === 'string' && typeof b === 'string' ? cmpText(a, b) : compare(a, b) }; };
const sorted = (n, keys) => Array.from({ length: n }, (_, i) => i).sort((i, j) => { for (const [at, dir] of keys) { const o = order(at(i), at(j)); if (o.fixed) return o.fixed; if (o.d) return o.d * dir; } return i - j; });
const rowsOf = (g, idx) => Arr.make(idx.length, g.cols, (r, c) => g.at(idx[r], c)), colsOf = (g, idx) => Arr.make(g.rows, idx.length, (r, c) => g.at(r, idx[c]));
def('SORT', 'a?xxb', (a, by = 1, dir = 1, across = false) => {
  const g = toArr(a), n = across ? g.cols : g.rows, w = across ? g.rows : g.cols, dirs = flat(dir ?? 1);
  const keys = flat(by ?? 1).map((k, i) => { k = Math.trunc(num(k)); const d = num(dirs[i] ?? dirs[0]); if (k < 1 || k > w || (d !== 1 && d !== -1)) throw E.VALUE; return [across ? (j) => g.at(k - 1, j) : (j) => g.at(j, k - 1), d]; });
  const idx = sorted(n, keys);
  return across ? colsOf(g, idx) : rowsOf(g, idx);
});
def('SORTBY', 'a+ax', (a, ...by) => {
  const g = toArr(a), keys = []; let across = null;
  for (let i = 0; i < by.length; i += 2) { const k = toArr(by[i]), d = by[i + 1] === undefined ? 1 : num(flat(by[i + 1])[0]); across = k.rows === 1 && k.cols > 1; if ((across ? k.cols : k.rows) !== (across ? g.cols : g.rows)) throw E.VALUE; keys.push([(j) => k.d[j], d]); }
  const idx = sorted(across ? g.cols : g.rows, keys);
  return across ? colsOf(g, idx) : rowsOf(g, idx);
});
FN.get('SORTBY').min = 2; // the direction is optional
def('FILTER', 'aa?e', (a, inc, none) => {
  const g = toArr(a), k = toArr(inc), across = k.rows === 1 && k.cols === g.cols && g.cols > 1;
  if (!across && (k.cols !== 1 || k.rows !== g.rows)) throw E.VALUE;
  const idx = []; k.d.forEach((v, i) => { if (isErr(v)) throw v; if (typeof v === 'string') throw E.VALUE; if (v) idx.push(i); });
  if (!idx.length) { if (none === undefined) throw E.CALC; return none; }
  return across ? colsOf(g, idx) : rowsOf(g, idx);
});
def('UNIQUE', 'a?bb', (a, across = false, once = false) => {
  const g = toArr(a), n = across ? g.cols : g.rows, w = across ? g.rows : g.cols, seen = new Map();
  for (let i = 0; i < n; i++) { let k = ''; for (let j = 0; j < w; j++) { const v = across ? g.at(j, i) : g.at(i, j); k += `${typeof v}:${isErr(v) ? v.code : typeof v === 'string' ? fold(v) : v}\u0001`; } const s = seen.get(k); if (s) s.n++; else seen.set(k, { i, n: 1 }); }
  const idx = [...seen.values()].filter((s) => !once || s.n === 1).map((s) => s.i);
  if (!idx.length) throw E.CALC;
  return across ? colsOf(g, idx) : rowsOf(g, idx);
});
const range = (n, k, drop) => { // first k (or last -k) positions, or everything but them
  if (k === undefined || k === null) return [0, n]; k = Math.trunc(k);
  if (drop) { const r = k >= 0 ? [k, n] : [0, n + k]; if (r[0] >= r[1]) throw E.CALC; return r; }
  if (k === 0) throw E.CALC; return k > 0 ? [0, Math.min(k, n)] : [Math.max(0, n + k), n];
};
const part = (drop) => (a, r, c) => { const g = toArr(a), [r1, r2] = range(g.rows, r === null ? undefined : r === undefined ? undefined : num(r), drop), [c1, c2] = range(g.cols, c === undefined || c === null ? undefined : num(c), drop); return Arr.make(r2 - r1, c2 - c1, (i, j) => g.at(r1 + i, c1 + j)); };
def('TAKE', 'av?v', part(false)); def('DROP', 'av?v', part(true));
const picks = (n, list) => list.flatMap(flat).map((k) => { k = Math.trunc(num(k)); const i = k > 0 ? k - 1 : n + k; if (k === 0 || i < 0 || i >= n) throw E.VALUE; return i; });
def('CHOOSECOLS', 'a+x', (a, ...k) => { const g = toArr(a); return colsOf(g, picks(g.cols, k)); }); def('CHOOSEROWS', 'a+x', (a, ...k) => { const g = toArr(a); return rowsOf(g, picks(g.rows, k)); });
def('VSTACK', '+a', (...a) => { const g = a.map(toArr), w = Math.max(...g.map((q) => q.cols)), from = []; g.forEach((q) => { for (let r = 0; r < q.rows; r++) from.push([q, r]); }); return Arr.make(from.length, w, (r, c) => { const [q, i] = from[r]; return c < q.cols ? q.at(i, c) : E.NA; }); });
def('HSTACK', '+a', (...a) => { const g = a.map(toArr), h = Math.max(...g.map((q) => q.rows)), from = []; g.forEach((q) => { for (let c = 0; c < q.cols; c++) from.push([q, c]); }); return Arr.make(h, from.length, (r, c) => { const [q, i] = from[c]; return r < q.rows ? q.at(r, i) : E.NA; }); });
const line = (a, skip = 0, byCol = false) => { const g = toArr(a), out = []; if (byCol) for (let c = 0; c < g.cols; c++) for (let r = 0; r < g.rows; r++) out.push(g.at(r, c)); else out.push(...g.d); return out.filter((v) => !((skip & 1 && v === null) || (skip & 2 && isErr(v)))); };
def('TOCOL', 'a?nb', (a, s, b) => { const l = line(a, s, b); return Arr.make(l.length, 1, (r) => l[r]); }); def('TOROW', 'a?nb', (a, s, b) => { const l = line(a, s, b); return Arr.make(1, l.length, (_, c) => l[c]); });
def('WRAPROWS', 'an?e', (a, n, pad = E.NA) => { const l = line(a); n = Math.trunc(n); if (n < 1) throw E.NUM; return Arr.make(Math.ceil(l.length / n), n, (r, c) => (r * n + c < l.length ? l[r * n + c] : pad)); });
def('WRAPCOLS', 'an?e', (a, n, pad = E.NA) => { const l = line(a); n = Math.trunc(n); if (n < 1) throw E.NUM; return Arr.make(n, Math.ceil(l.length / n), (r, c) => (c * n + r < l.length ? l[c * n + r] : pad)); });
def('EXPAND', 'av?ve', (a, r, c, pad = E.NA) => { const g = toArr(a), R = r === null ? g.rows : Math.trunc(num(r)), C = c === undefined || c === null ? g.cols : Math.trunc(num(c)); if (R < g.rows || C < g.cols) throw E.VALUE; return Arr.make(R, C, (i, j) => (i < g.rows && j < g.cols ? g.at(i, j) : pad)); });
def('ANCHORARRAY', 'x', (v) => { const k = refOnly(v); return k.book.spill(k); }); def('SINGLE', 'x', function (v) { return v instanceof Ref ? (v.one ? v : v.c1 === v.c2 ? new Ref(v.book, v.s, this.r, v.c1, this.r, v.c1) : new Ref(v.book, v.s, v.r1, this.c, v.r1, this.c)) : v; });
blankIsDefault('XLOOKUP XMATCH SORT SORTBY UNIQUE FILTER TOCOL TOROW WRAPROWS WRAPCOLS EXPAND TAKE DROP');
