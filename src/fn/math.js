import { def, callLambda, Ref, power, blankIsDefault } from '../engine.js';
import { E, Err, Arr, num, isErr, finite, text } from '../values.js';
import { eachNum, nums, numsA, flat, toArr, sum, Total, pairs, areas } from './util.js';
import { criterion } from './criteria.js';

const near = (n) => Number(n.toPrecision(15)); // 0.3/0.1 is meant to be 3
const digits = (n) => Math.trunc(Math.max(-400, Math.min(400, n)));
/** Rounds the decimal number a person sees, not its binary neighbour: 2.675 becomes 2.68. */
export const round = (n, d = 0, how = 'half') => {
  if (n === 0 || d < -308) return how === 'up' && n !== 0 ? Math.sign(n) * Infinity : 0;
  if (d > 300) return n;
  const p = 10 ** Math.abs(d), up = (v) => (d >= 0 ? v * p : v / p), down = (v) => (d >= 0 ? v / p : v * p);
  let v = up(Math.abs(n));
  if (!Number.isFinite(v)) return n;
  if (v < 1e15) v = Number(v.toPrecision(15));
  v = how === 'half' ? Math.floor(v + 0.5) : how === 'up' ? Math.ceil(v) : Math.floor(v);
  return Math.sign(n) * down(v);
};
const one = (names, fn) => def(names, 'n', fn);
const ok = (t, v) => { if (!t) throw E.NUM; return v; };

one('ABS', Math.abs); one('SIGN', Math.sign); one('EXP', Math.exp);
one('SIN', Math.sin); one('COS', Math.cos); one('TAN', Math.tan); one('ATAN', Math.atan);
one('ASIN', (n) => ok(Math.abs(n) <= 1, Math.asin(n))); one('ACOS', (n) => ok(Math.abs(n) <= 1, Math.acos(n)));
one('SINH', Math.sinh); one('COSH', Math.cosh); one('TANH', Math.tanh); one('ASINH', Math.asinh);
one('ACOSH', (n) => ok(n >= 1, Math.acosh(n))); one('ATANH', (n) => ok(Math.abs(n) < 1, Math.atanh(n)));
const inv = (v) => { if (v === 0) throw E.DIV0; return 1 / v; };
one('COT', (n) => inv(Math.tan(n))); one('SEC', (n) => 1 / Math.cos(n)); one('CSC', (n) => inv(Math.sin(n)));
one('COTH', (n) => inv(Math.tanh(n))); one('SECH', (n) => 1 / Math.cosh(n)); one('CSCH', (n) => inv(Math.sinh(n)));
one('ACOT', (n) => Math.PI / 2 - Math.atan(n)); one('ACOTH', (n) => ok(Math.abs(n) > 1, Math.atanh(1 / n)));
def('ATAN2', 'nn', (x, y) => { if (x === 0 && y === 0) throw E.DIV0; return Math.atan2(y, x); });
def('PI', '', () => Math.PI);
one('SQRT', (n) => ok(n >= 0, Math.sqrt(n))); def('SQRTPI', 'k', (n) => ok(n >= 0, Math.sqrt(n * Math.PI)));
one('RADIANS', (n) => (n * Math.PI) / 180); one('DEGREES', (n) => (n * 180) / Math.PI);
one('LN', (n) => ok(n > 0, Math.log(n))); one('LOG10', (n) => ok(n > 0, Math.log10(n)));
def('LOG', 'n?n', (n, b = 10) => { ok(n > 0 && b > 0); if (b === 1) throw E.DIV0; return b === 10 ? Math.log10(n) : b === 2 ? Math.log2(n) : Math.log(n) / Math.log(b); });
def('POWER', 'nn', power);
def('MOD', 'nn', (a, b) => { if (b === 0) throw E.DIV0; const q = a / b; if (Math.abs(q) > 1.125899906842624e15) throw E.NUM; return a - b * Math.floor(q); });
def('QUOTIENT', 'kk', (a, b) => { if (b === 0) throw E.DIV0; return Math.trunc(a / b); });
one('INT', (n) => Math.floor(Number(n.toPrecision(15)))); def('TRUNC', 'n?n', (n, d = 0) => round(n, digits(d), 'down'));
def('ROUND', 'nn', (n, d) => round(n, digits(d))); def('ROUNDUP', 'nn', (n, d) => round(n, digits(d), 'up')); def('ROUNDDOWN', 'nn', (n, d) => round(n, digits(d), 'down'));
one('EVEN', (n) => Math.sign(n) * 2 * Math.ceil(near(Math.abs(n) / 2)) || 0);
one('ODD', (n) => { if (n === 0) return 1; const a = Math.ceil(near(Math.abs(n))); return Math.sign(n) * (a % 2 ? a : a + 1); });
const step = (n, s, f) => (s === 0 ? 0 : f(near(n / s)) * s);
def('MROUND', 'kk', (n, m) => { if (m === 0) return 0; ok(n * m >= 0); return round(n / m, 0) * m; });
def('CEILING', 'nn', (n, s) => { ok(!(n > 0 && s < 0)); return step(n, s, Math.ceil); });
def('FLOOR', 'nn', (n, s) => { ok(!(n > 0 && s < 0)); if (s === 0) { if (n === 0) return 0; throw E.DIV0; } return step(n, s, Math.floor); });
def('CEILING.PRECISE ISO.CEILING', 'n?n', (n, s = 1) => step(n, Math.abs(s), Math.ceil)); def('FLOOR.PRECISE', 'n?n', (n, s = 1) => step(n, Math.abs(s), Math.floor));
def('CEILING.MATH', 'n?nn', (n, s = 1, m = 0) => { s = Math.abs(s); return n < 0 && m ? step(n, s, Math.floor) : step(n, s, Math.ceil); });
def('FLOOR.MATH', 'n?nn', (n, s = 1, m = 0) => { s = Math.abs(s); return n < 0 && m ? step(n, s, Math.ceil) : step(n, s, Math.floor); });

export const fact = (n) => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
one('FACT', (n) => { n = Math.trunc(n); ok(n >= 0 && n <= 170); return fact(n); });
def('FACTDOUBLE', 'k', (n) => { n = Math.trunc(n); ok(n >= -1 && n <= 300); let r = 1; for (; n > 1; n -= 2) r *= n; return r; });
export const combin = (n, k) => { k = Math.min(k, n - k); let r = 1; for (let i = 1; i <= k; i++) { r = (r * (n - k + i)) / i; if (!Number.isFinite(r)) throw E.NUM; } return r < 9e15 ? Math.round(r) : r; };
def('COMBIN', 'nn', (n, k) => { n = Math.trunc(n); k = Math.trunc(k); ok(n >= 0 && k >= 0 && k <= n && Math.min(k, n - k) < 1e6); return combin(n, k); });
def('COMBINA', 'nn', (n, k) => { n = Math.trunc(n); k = Math.trunc(k); ok(n >= 0 && k >= 0 && k < 1e6 && (n > 0 || k === 0)); return k === 0 ? 1 : combin(n + k - 1, k); });
def('PERMUT', 'nn', (n, k) => { n = Math.trunc(n); k = Math.trunc(k); ok(n >= 0 && k >= 0 && k <= n && k < 1e6); let r = 1; for (let i = 0; i < k; i++) r *= n - i; return r; });
def('PERMUTATIONA', 'nn', (n, k) => { n = Math.trunc(n); k = Math.trunc(k); ok(n >= 0 && k >= 0); return n ** k; });
def('MULTINOMIAL', '+x', (...a) => { let t = 0, d = 1; strict(a).forEach((v) => { t += v; d *= fact(ok(v <= 170, v)); }); return Math.round(fact(ok(t <= 170, t)) / d); });
/** Every filled cell must be a number here, even inside a range. */
const strict = (args) => { const out = []; for (const a of args) for (const v of flat(a)) { if (v === null) continue; if (typeof v === 'boolean') throw E.VALUE; const n = num(v); if (n < 0 || n >= 2 ** 53) throw E.NUM; out.push(Math.trunc(n)); } if (!out.length && !args.some((a) => a instanceof Ref && !a.one)) throw E.VALUE; return out; };
const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
def('GCD', '+x', (...a) => strict(a).reduce(gcd, 0));
def('LCM', '+x', (...a) => { const n = strict(a); if (!n.length) return 0; const l = n.reduce((p, v) => (v === 0 || p === 0 ? 0 : (p / gcd(p, v)) * v), 1); return ok(l < 2 ** 53, l); });
def('RAND', '', () => Math.random()); def('RANDBETWEEN', 'kk', (a, b) => { a = Math.ceil(a); b = Math.floor(b); ok(a <= b); return a + Math.floor(Math.random() * (b - a + 1)); });
def('RANDARRAY', '?nnnnb', (r = 1, c = 1, lo = 0, hi = 1, int = false) => { ok(lo <= hi); return Arr.make(Math.trunc(r), Math.trunc(c), () => (int ? lo + Math.floor(Math.random() * (hi - lo + 1)) : lo + Math.random() * (hi - lo))); });
def('SEQUENCE', '?nnnn', (r = 1, c = 1, from = 1, by = 1) => { c = Math.trunc(c) || 1; return Arr.make(Math.trunc(r), c, (i, j) => from + (i * c + j) * by); });

const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
const SHORT = [[], [[950, 'LM'], [450, 'LD'], [95, 'VC'], [45, 'VL']], [[990, 'XM'], [490, 'XD'], [99, 'IC'], [49, 'IL']], [[995, 'VM'], [495, 'VD']], [[999, 'IM'], [499, 'ID']]];
def('ROMAN', 'n?v', (n, form = 0) => { n = Math.trunc(n); if (n < 0 || n > 3999) throw E.VALUE; const lv = form === true ? 0 : form === false ? 4 : Math.trunc(num(form)); if (lv < 0 || lv > 4) throw E.VALUE; const t = [...ROMAN, ...SHORT.slice(1, lv + 1).flat()].sort((a, b) => b[0] - a[0]); let s = ''; for (const [v, r] of t) while (n >= v) { s += r; n -= v; } return s; });
def('ARABIC', 's', (s) => { const m = /^(-?)([MDCLXVI]*)$/i.exec(s.trim()); if (!m) throw E.VALUE; const V = { M: 1000, D: 500, C: 100, L: 50, X: 10, V: 5, I: 1 }; let t = 0; const u = m[2].toUpperCase(); for (let i = 0; i < u.length; i++) t += V[u[i]] < (V[u[i + 1]] ?? 0) ? -V[u[i]] : V[u[i]]; return m[1] ? -t : t; });
def('BASE', 'nn?n', (n, b, w = 0) => { n = Math.trunc(n); b = Math.trunc(b); ok(n >= 0 && n < 2 ** 53 && b >= 2 && b <= 36 && w >= 0 && w <= 255); return n.toString(b).toUpperCase().padStart(Math.trunc(w), '0'); });
def('DECIMAL', 'sn', (s, b) => { b = Math.trunc(b); ok(b >= 2 && b <= 36 && s.length <= 255); let r = 0; for (const ch of s.trim().toLowerCase()) { const d = parseInt(ch, 36); if (!(d < b)) throw E.NUM; r = r * b + d; } return r; });

def('SUM', '+x', (...a) => { const t = new Total(); eachNum(a, (v) => t.add(v)); return t.value; });
def('PRODUCT', '+x', (...a) => { let p = 1, any = false; eachNum(a, (v) => { p *= v; any = true; }); return any ? p : 0; });
def('SUMSQ', '+x', (...a) => { let s = 0; eachNum(a, (v) => { s += v * v; }); return s; });
def('SUMPRODUCT', '+a', (...a) => {
  const g = a.map(toArr);
  if (g.some((q) => q.rows !== g[0].rows || q.cols !== g[0].cols)) throw E.VALUE;
  let s = 0;
  for (let i = 0; i < g[0].d.length; i++) { let p = 1; for (const q of g) { const v = q.d[i]; if (isErr(v)) throw v; p *= typeof v === 'number' ? v : 0; } s += p; }
  return s;
});
const xy = (f) => (a, b) => { const [x, y] = pairs(a, b); if (!x.length) throw E.DIV0; let s = 0; for (let i = 0; i < x.length; i++) s += f(x[i], y[i]); return s; };
def('SUMX2MY2', 'aa', xy((x, y) => x * x - y * y)); def('SUMX2PY2', 'aa', xy((x, y) => x * x + y * y)); def('SUMXMY2', 'aa', xy((x, y) => (x - y) ** 2));
def('SERIESSUM', 'kkkx', (x, n, m, a) => { let s = 0, i = 0; ok(!(x === 0 && n === 0)); eachNum([a], (v) => { s += v * x ** (n + i++ * m); }); return s; });

/** Walks the cells that meet every condition and hands over the matching cell of `target`. */
const matching = (target, conds, fn) => {
  const tests = [];
  for (let i = 0; i < conds.length; i += 2) { if (!(conds[i] instanceof Ref)) throw isErr(conds[i]) ? conds[i] : E.VALUE; tests.push([conds[i], criterion(conds[i + 1])]); }
  const base = tests[0][0], k = base.clip(), book = base.book;
  for (const [r] of tests) if (r.rows !== base.rows || r.cols !== base.cols) throw E.VALUE;
  book.tick(k.rows * k.cols * tests.length);
  for (let r = 0; r < k.rows; r++) for (let c = 0; c < k.cols; c++) if (tests.every(([ref, t]) => t(ref.at(r, c)))) fn(target.at(r, c));
};
/** SUMIF lets the second range be any size: only its first cell counts. */
const beside = (range, other) => { if (!(range instanceof Ref)) throw E.VALUE; if (other === undefined || other === null) return range; if (!(other instanceof Ref)) throw E.VALUE; return new Ref(other.book, other.s, other.r1, other.c1, other.r1 + range.rows - 1, other.c1 + range.cols - 1); };
const collect = (target, conds) => { const out = []; if (!(target instanceof Ref)) throw E.VALUE; matching(target, conds, (v) => { if (typeof v === 'number') out.push(v); else if (isErr(v)) throw v; }); return out; };
const sized = (t, conds) => { if (!(t instanceof Ref) || !(conds[0] instanceof Ref) || t.rows !== conds[0].rows || t.cols !== conds[0].cols) throw E.VALUE; return t; };
def('SUMIF', 'xe?x', (r, c, s) => sum(collect(beside(r, s), [r, c]))); def('SUMIFS', 'x+xe', (s, ...c) => sum(collect(sized(s, c), c)));
const avg = (a) => { if (!a.length) throw E.DIV0; return sum(a) / a.length; };
def('AVERAGEIF', 'xe?x', (r, c, s) => avg(collect(beside(r, s), [r, c]))); def('AVERAGEIFS', 'x+xe', (s, ...c) => avg(collect(sized(s, c), c)));
def('MINIFS', 'x+xe', (s, ...c) => { const a = collect(sized(s, c), c); return a.length ? a.reduce((p, q) => Math.min(p, q)) : 0; });
def('MAXIFS', 'x+xe', (s, ...c) => { const a = collect(sized(s, c), c); return a.length ? a.reduce((p, q) => Math.max(p, q)) : 0; });
def('COUNTIF COUNTIFS', '+xe', (...c) => {
  let n = 0;
  if (c.length === 2 && c[0] instanceof Ref) { // empty cells past the used area count too
    const t = criterion(c[1]), k = c[0].clip();
    k.book.tick(k.rows * k.cols);
    for (let r = 0; r < k.rows; r++) for (let q = 0; q < k.cols; q++) if (t(k.at(r, q))) n++;
    return n + (t(null) ? c[0].rows * c[0].cols - k.rows * k.cols : 0);
  }
  matching({ at: () => 0 }, c, () => n++);
  return n;
});

/** Condition block of the D functions: columns in a row must all match, any row may match. */
export const criterionRows = (k, head) => {
  const rows = [];
  for (let r = 1; r < k.rows; r++) {
    const row = [];
    for (let c = 0; c < k.cols; c++) { const v = k.at(r, c), at = head.indexOf(String(k.at(0, c) ?? '').toLowerCase()); if (v === null) continue; if (at < 0) { row.push(() => false); continue; } const t = criterion(typeof v === 'string' && !/^[<>=]/.test(v) ? `${v}*` : v); row.push((get) => t(get(at))); }
    rows.push(row);
  }
  return (get) => rows.some((row) => row.every((t) => t(get)));
};

// SUBTOTAL skips other subtotals, and codes above 100 skip rows hidden by hand.
const STAT = {};
export const setStats = (s) => Object.assign(STAT, s);
const visible = (args, { hidden, subs = true, errors = false, counting = false }) => {
  const out = [];
  for (const a of args) for (const ref of areas(a) ?? (() => { throw E.VALUE; })()) {
    const sh = ref.book.sheets[ref.s];
    ref.each((v, r, c) => { if ((hidden && sh.hidden.has(r)) || sh.filtered.has(r)) return; if (subs && sh.f.get(r * 16384 + c)?.sub) return; if (isErr(v)) { if (!errors) throw v; if (!counting) return; } out.push(v); });
  }
  return out;
};
const KIND = ['', 'AVERAGE', 'COUNT', 'COUNTA', 'MAX', 'MIN', 'PRODUCT', 'STDEV', 'STDEVP', 'SUM', 'VAR', 'VARP', 'MEDIAN', 'MODE', 'LARGE', 'SMALL', 'PERCENTILE', 'QUARTILE', 'PERCENTILE.EXC', 'QUARTILE.EXC'];
def('SUBTOTAL', 'n+x', (code, ...a) => { code = Math.trunc(code); const k = code > 100 ? code - 100 : code; if (k < 1 || k > 11) throw E.VALUE; const v = visible(a, { hidden: code > 100, errors: k === 2 || k === 3, counting: k === 3 }); return STAT[KIND[k]](k === 3 ? v : v.filter((n) => typeof n === 'number')); });
def('AGGREGATE', 'nn+a', (code, opt, ...a) => {
  code = Math.trunc(code); opt = Math.trunc(opt);
  if (code < 1 || code > 19 || opt < 0 || opt > 7) throw E.VALUE;
  const errors = [2, 3, 6, 7].includes(opt), hidden = [1, 3, 5, 7].includes(opt), subs = opt < 4;
  if (code >= 14) { const src = areas(a[0]) ? visible([a[0]], { hidden, subs, errors }) : flat(a[0]).filter((v) => { if (isErr(v) && !errors) throw v; return !isErr(v); }); return STAT[KIND[code]](src.filter((n) => typeof n === 'number'), num(a[1] instanceof Ref ? a[1].at(0, 0) : a[1])); }
  const v = visible(a, { hidden, subs, errors: errors || code === 2 || code === 3, counting: code === 3 && !errors });
  return STAT[KIND[code]](code === 3 ? v : v.filter((n) => typeof n === 'number'));
});

// Matrices
blankIsDefault('SEQUENCE RANDARRAY');
const matrix = (a) => { const g = toArr(a), m = []; for (let r = 0; r < g.rows; r++) m.push(g.d.slice(r * g.cols, (r + 1) * g.cols).map((v) => { if (isErr(v)) throw v; if (typeof v !== 'number') throw E.VALUE; return v; })); return m; };
const square = (a) => { const m = matrix(a); if (m.length !== m[0].length || m.length > 200) throw E.VALUE; return m; };
def('MDETERM', 'a', (a) => { const m = square(a); let d = 1; for (let i = 0; i < m.length; i++) { let p = i; for (let r = i + 1; r < m.length; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r; if (m[p][i] === 0) return 0; if (p !== i) { [m[p], m[i]] = [m[i], m[p]]; d = -d; } d *= m[i][i]; for (let r = i + 1; r < m.length; r++) { const f = m[r][i] / m[i][i]; for (let c = i; c < m.length; c++) m[r][c] -= f * m[i][c]; } } return d; });
export const invert = (m) => {
  const n = m.length, a = m.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r; if (Math.abs(a[p][i]) < 1e-13) throw E.NUM; [a[p], a[i]] = [a[i], a[p]]; const f = a[i][i]; for (let c = 0; c < 2 * n; c++) a[i][c] /= f; for (let r = 0; r < n; r++) if (r !== i) { const g = a[r][i]; if (g) for (let c = 0; c < 2 * n; c++) a[r][c] -= g * a[i][c]; } }
  return a.map((r) => r.slice(n));
};
def('MINVERSE', 'a', (a) => Arr.of(invert(square(a))));
def('MMULT', 'aa', function (a, b) { const x = matrix(a), y = matrix(b); if (x[0].length !== y.length) throw E.VALUE; this.book.tick(x.length * y.length * y[0].length); return Arr.make(x.length, y[0].length, (r, c) => { let s = 0; for (let k = 0; k < y.length; k++) s += x[r][k] * y[k][c]; return s; }); });
def('MUNIT', 'n', (n) => { if (!(n >= 1 && n <= 1000)) throw E.VALUE; return Arr.make(Math.trunc(n), Math.trunc(n), (r, c) => (r === c ? 1 : 0)); });

// Functions that call a LAMBDA
const lam = (f) => { if (isErr(f)) throw f; return f; };
const cell = (v) => (v instanceof Arr ? v.d[0] : v instanceof Ref ? v.at(0, 0) : v);
def('MAP', 'a+x', function (...a) { const f = lam(a.pop()), g = a.map(toArr); return Arr.make(g[0].rows, g[0].cols, (r, c) => { try { return cell(callLambda(f, g.map((q) => q.spread(r, c)), this)); } catch (e) { if (e instanceof Err) return e; throw e; } }); });
def('REDUCE', 'eax', function (init, a, f) { let acc = init; for (const v of toArr(a).d) acc = callLambda(lam(f), [acc, v], this); return acc; });
def('SCAN', 'eax', function (init, a, f) { let acc = init; const g = toArr(a); return Arr.make(g.rows, g.cols, (r, c) => (acc = cell(callLambda(lam(f), [acc, g.at(r, c)], this)))); });
def('BYROW', 'ax', function (a, f) { const g = toArr(a); return Arr.make(g.rows, 1, (r) => cell(callLambda(lam(f), [new Arr(1, g.cols, g.d.slice(r * g.cols, (r + 1) * g.cols))], this))); });
def('BYCOL', 'ax', function (a, f) { const g = toArr(a); return Arr.make(1, g.cols, (_, c) => cell(callLambda(lam(f), [Arr.make(g.rows, 1, (r) => g.at(r, c))], this))); });
def('MAKEARRAY', 'nnx', function (r, c, f) { return Arr.make(Math.trunc(r), Math.trunc(c), (i, j) => cell(callLambda(lam(f), [i + 1, j + 1], this))); });

// Number systems
const bits = { BIN: [2, 10], OCT: [8, 10], HEX: [16, 10] };
const fromBase = (s, k) => { const [b, w] = bits[k]; s = String(s).trim(); if (s.length > w || !/^[0-9a-f]*$/i.test(s)) throw E.NUM; const n = s === '' ? 0 : parseInt(s, b); if (s !== '' && (!Number.isFinite(n) || [...s].some((c) => !(parseInt(c, 16) < b)))) throw E.NUM; const top = b ** w; return s.length === w && n >= top / 2 ? n - top : n; };
const toBase = (n, k, places) => { const [b, w] = bits[k], top = b ** w; n = Math.trunc(n); if (n < -top / 2 || n >= top / 2 || (places !== undefined && (places < 1 || places >= 11))) throw E.NUM; if (n < 0) return (n + top).toString(b).toUpperCase(); const s = n.toString(b).toUpperCase(); if (places === undefined) return s; places = Math.trunc(places); if (places < s.length || places > 10) throw E.NUM; return s.padStart(places, '0'); };
const asText = (v) => (typeof v === 'boolean' ? (() => { throw E.VALUE; })() : v ?? '0');
for (const k of ['BIN', 'OCT', 'HEX']) {
  def(`${k}2DEC`, 'v', (s) => fromBase(asText(s), k)); def(`DEC2${k}`, 'k?k', (n, p) => toBase(n, k, p));
  for (const t of ['BIN', 'OCT', 'HEX']) if (t !== k) def(`${k}2${t}`, 'v?k', (s, p) => toBase(fromBase(asText(s), k), t, p));
}
const bit = (n) => { ok(n >= 0 && Number.isInteger(n) && n < 2 ** 48); return BigInt(n); };
def('BITAND', 'nn', (a, b) => Number(bit(a) & bit(b))); def('BITOR', 'nn', (a, b) => Number(bit(a) | bit(b))); def('BITXOR', 'nn', (a, b) => Number(bit(a) ^ bit(b)));
const sh = (a, n) => { bit(a); n = Math.trunc(n); ok(Math.abs(n) <= 53); const r = n >= 0 ? a * 2 ** n : Math.floor(a / 2 ** -n); return ok(r < 2 ** 48, r); };
def('BITLSHIFT', 'nn', (a, n) => sh(a, n)); def('BITRSHIFT', 'nn', (a, n) => sh(a, -n));
def('DELTA', 'k?k', (a, b = 0) => (a === b ? 1 : 0)); def('GESTEP', 'k?k', (a, b = 0) => (a >= b ? 1 : 0));
export { numsA, nums, finite, text };
