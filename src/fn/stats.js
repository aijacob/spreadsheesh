import { def, Ref, blankIsDefault } from '../engine.js';
import { E, Arr, isErr, num } from '../values.js';
import { eachNum, nums, numsA, flat, toArr, pairs, sum, mean } from './util.js';
import { invert, setStats, combin, criterionRows } from './math.js';

const ok = (t) => { if (!t) throw E.NUM; };
const asc = (a) => Float64Array.from(a).sort();
const dev = (a) => { const m = mean(a); let s = 0, c = 0; for (const v of a) { s += (v - m) ** 2; c += v - m; } return s - (c * c) / a.length; };
const varS = (a) => { if (a.length < 2) throw E.DIV0; return dev(a) / (a.length - 1); };
const varP = (a) => { if (!a.length) throw E.DIV0; return dev(a) / a.length; };
const agg = (names, fn) => def(names, '+x', (...a) => fn(nums(a)));

agg('AVERAGE', mean); def('AVERAGEA', '+x', (...a) => mean(numsA(a)));
const max = (a) => { let m = -Infinity; for (const v of a) if (v > m) m = v; return a.length ? m : 0; }, min = (a) => { let m = Infinity; for (const v of a) if (v < m) m = v; return a.length ? m : 0; };
agg('MAX', max); agg('MIN', min); def('MAXA', '+x', (...a) => max(numsA(a))); def('MINA', '+x', (...a) => min(numsA(a)));
const counted = (args, test) => { let n = 0; for (const a of args) { if (a instanceof Ref) a.each((v) => { if (test(v, true)) n++; }); else if (a instanceof Arr) { for (const v of a.d) if (test(v, true)) n++; } else if (a?.areas) n += counted(a.areas, test); else if (test(a, false)) n++; } return n; };
def('COUNT', '+x', (...a) => counted(a, (v, inside) => { if (typeof v === 'number') return true; if (inside || isErr(v)) return false; try { num(v); return true; } catch { return false; } }));
def('COUNTA', '+x', (...a) => counted(a, (v, inside) => !inside || v !== null));
def('COUNTBLANK', 'x', (r) => { if (!(r instanceof Ref)) throw E.VALUE; let n = 0; r.each((v) => { if (v !== '') n++; }); return r.rows * r.cols - n; });
const median = (a) => { ok(a.length); const s = asc(a), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
agg('MEDIAN', median);
const tally = (a) => { const m = new Map(); for (const v of a) m.set(v, (m.get(v) ?? 0) + 1); return m; };
const mode = (a) => { let best = 1, r = null; for (const [v, n] of tally(a)) if (n > best) { best = n; r = v; } if (r === null) throw E.NA; return r; };
agg('MODE MODE.SNGL', mode); agg('MODE.MULT', (a) => { const t = tally(a), top = Math.max(...t.values()); if (!(top > 1)) throw E.NA; const l = [...t].filter(([, n]) => n === top).map(([v]) => v); return Arr.make(l.length, 1, (r) => l[r]); });
agg('STDEV STDEV.S', (a) => Math.sqrt(varS(a))); agg('STDEVP STDEV.P', (a) => Math.sqrt(varP(a))); agg('VAR VAR.S', varS); agg('VARP VAR.P', varP);
const aggA = (n, fn) => def(n, '+x', (...a) => fn(numsA(a)));
aggA('STDEVA', (a) => Math.sqrt(varS(a))); aggA('STDEVPA', (a) => Math.sqrt(varP(a))); aggA('VARA', varS); aggA('VARPA', varP);
agg('DEVSQ', (a) => { ok(a.length); return dev(a); }); agg('AVEDEV', (a) => { ok(a.length); const m = mean(a); return mean(a.map((v) => Math.abs(v - m))); });
agg('GEOMEAN', (a) => { ok(a.length && a.every((v) => v > 0)); return Math.exp(mean(a.map(Math.log))); }); agg('HARMEAN', (a) => { ok(a.length && a.every((v) => v > 0)); return a.length / sum(a.map((v) => 1 / v)); });
agg('SKEW', (a) => { const n = a.length; if (n < 3) throw E.DIV0; const m = mean(a), s = Math.sqrt(varS(a)); if (!s) throw E.DIV0; return (n / ((n - 1) * (n - 2))) * sum(a.map((v) => ((v - m) / s) ** 3)); });
agg('SKEW.P', (a) => { const n = a.length; if (n < 3) throw E.DIV0; const m = mean(a), s = Math.sqrt(varP(a)); if (!s) throw E.DIV0; return sum(a.map((v) => ((v - m) / s) ** 3)) / n; });
agg('KURT', (a) => { const n = a.length; if (n < 4) throw E.DIV0; const m = mean(a), s = Math.sqrt(varS(a)); if (!s) throw E.DIV0; return ((n * (n + 1)) / ((n - 1) * (n - 2) * (n - 3))) * sum(a.map((v) => ((v - m) / s) ** 4)) - (3 * (n - 1) ** 2) / ((n - 2) * (n - 3)); });
const large = (a, k) => { ok(k >= 1); k = Math.ceil(k); ok(k <= a.length); return asc(a)[a.length - k]; }, small = (a, k) => { k = Math.trunc(k); ok(k >= 1 && k <= a.length); return asc(a)[k - 1]; };
const pctInc = (a, p) => { ok(a.length && p >= 0 && p <= 1); const s = asc(a), i = p * (s.length - 1), f = Math.floor(i); return s[f] + (i - f) * ((s[f + 1] ?? s[f]) - s[f]); };
const pctExc = (a, p) => { const n = a.length, i = p * (n + 1); ok(n && p > 0 && p < 1 && i >= 1 && i <= n); const s = asc(a), f = Math.floor(i); return s[f - 1] + (i - f) * ((s[f] ?? s[f - 1]) - s[f - 1]); };
const quart = (f) => (a, q) => { q = Math.trunc(q); ok(q >= 0 && q <= 4); return f(a, q / 4); };
const withK = (names, fn) => def(names, 'xn', (r, k) => fn(nums([r]), k));
withK('LARGE', large); withK('SMALL', small); withK('PERCENTILE PERCENTILE.INC', pctInc); withK('PERCENTILE.EXC', pctExc); withK('QUARTILE QUARTILE.INC', quart(pctInc)); withK('QUARTILE.EXC', quart(pctExc));
withK('TRIMMEAN', (a, p) => { ok(a.length && p >= 0 && p < 1); const cut = Math.floor((a.length * p) / 2); return mean([...asc(a)].slice(cut, a.length - cut)); });
const rank = (avg) => (v, r, dir = 0) => { const a = nums([r]); let above = 0, same = 0; for (const n of a) { if (n === v) same++; else if (dir ? n < v : n > v) above++; } if (!same) throw E.NA; return above + 1 + (avg ? (same - 1) / 2 : 0); };
def('RANK RANK.EQ', 'nx?n', rank(false)); def('RANK.AVG', 'nx?n', rank(true));
const prank = (exc) => (r, x, sig = 3) => { const a = asc(nums([r])), n = a.length; ok(n && sig >= 1); if (x < a[0] || x > a[n - 1]) throw E.NA; let i = a.findIndex((v) => v >= x), p = i; if (a[i] !== x) p = i - 1 + (x - a[i - 1]) / (a[i] - a[i - 1]); const v = exc ? (p + 1) / (n + 1) : n === 1 ? 1 : p / (n - 1), t = 10 ** Math.trunc(sig); return Math.floor(v * t + 1e-9) / t; };
def('PERCENTRANK PERCENTRANK.INC', 'xn?n', prank(false)); def('PERCENTRANK.EXC', 'xn?n', prank(true));
def('FREQUENCY', 'aa', (d, b) => { if ([d, b].some((v) => typeof v === 'string' || typeof v === 'boolean')) throw E.VALUE; const data = nums([d]), bins = nums([b]), ord = [...bins.keys()].sort((x, y) => bins[x] - bins[y]), out = new Array(bins.length + 1).fill(0); for (const v of data) { const i = ord.find((k) => v <= bins[k]); out[i ?? bins.length]++; } return Arr.make(out.length, 1, (r) => out[r]); });
setStats({ AVERAGE: mean, COUNT: (a) => a.length, COUNTA: (a) => a.length, MAX: max, MIN: min, PRODUCT: (a) => (a.length ? a.reduce((p, v) => p * v, 1) : 0), STDEV: (a) => Math.sqrt(varS(a)), STDEVP: (a) => Math.sqrt(varP(a)), SUM: sum, VAR: varS, VARP: varP, MEDIAN: median, MODE: mode, LARGE: large, SMALL: small, PERCENTILE: pctInc, QUARTILE: quart(pctInc), 'PERCENTILE.EXC': pctExc, 'QUARTILE.EXC': quart(pctExc) });

// Lines through points
const fit = (ys, xs) => { const [x, y] = pairs(xs, ys); if (!x.length) throw E.DIV0; const mx = mean(x), my = mean(y); let sxx = 0, sxy = 0, syy = 0; for (let i = 0; i < x.length; i++) { sxx += (x[i] - mx) ** 2; sxy += (x[i] - mx) * (y[i] - my); syy += (y[i] - my) ** 2; } return { n: x.length, mx, my, sxx, sxy, syy }; };
const div = (a, b) => { if (b === 0) throw E.DIV0; return a / b; };
def('SLOPE', 'aa', (y, x) => { const f = fit(y, x); return div(f.sxy, f.sxx); }); def('INTERCEPT', 'aa', (y, x) => { const f = fit(y, x); return f.my - div(f.sxy, f.sxx) * f.mx; });
const corr = (a, b) => { const f = fit(a, b); return div(f.sxy, Math.sqrt(f.sxx * f.syy)); };
def('CORREL PEARSON', 'aa', corr); def('RSQ', 'aa', (a, b) => corr(a, b) ** 2);
def('FORECAST FORECAST.LINEAR', 'naa', (v, y, x) => { const f = fit(y, x), m = div(f.sxy, f.sxx); return f.my + m * (v - f.mx); });
def('STEYX', 'aa', (y, x) => { const f = fit(y, x); if (f.n < 3) throw E.DIV0; return Math.sqrt((f.syy - div(f.sxy ** 2, f.sxx)) / (f.n - 2)); });
def('COVAR COVARIANCE.P', 'aa', (a, b) => { const f = fit(a, b); return f.sxy / f.n; }); def('COVARIANCE.S', 'aa', (a, b) => { const f = fit(a, b); return div(f.sxy, f.n - 1); });
const lin = (Y, X, constant, stats, logs) => {
  const real = (v) => { if (isErr(v)) throw v; if (typeof v !== 'number') throw E.VALUE; return v; };
  const y = toArr(Y).d.map((v) => { v = real(v); if (!logs) return v; ok(v > 0); return Math.log(v); }), n = y.length, down = toArr(Y).cols === 1;
  let cols;
  if (X === undefined || X === null) cols = [y.map((_, i) => i + 1)];
  else { const g = toArr(X); const flatY = toArr(Y); cols = (down ? g.cols : g.rows) === 1 && g.d.length === n ? [g.d.map(real)] : flatY.rows > 1 && flatY.cols > 1 && g.d.length === n ? [g.d.map(real)] : down ? Array.from({ length: g.cols }, (_, c) => Array.from({ length: g.rows }, (__, r) => real(g.at(r, c)))) : Array.from({ length: g.rows }, (_, r) => Array.from({ length: g.cols }, (__, c) => real(g.at(r, c)))); }
  if (cols.some((c) => c.length !== n)) throw E.REF;
  const k = cols.length; if (k > 64) throw E.NUM;
  const mx = cols.map((c) => (constant ? mean(c) : 0)), my = constant ? mean(y) : 0;
  const Z = cols.map((c, i) => c.map((v) => v - mx[i])), yy = y.map((v) => v - my);
  const xtx = Z.map((a) => Z.map((b) => a.reduce((s, v, i) => s + v * b[i], 0))), xty = Z.map((a) => a.reduce((s, v, i) => s + v * yy[i], 0));
  // A column that is a copy or a multiple of the others adds nothing: Excel gives it a 0.
  const keep = [];
  for (let i = 0; i < k; i++) { const at = [...keep, i]; try { const t = invert(at.map((p) => at.map((s) => xtx[p][s]))); if (xtx[i][i] * t[at.length - 1][at.length - 1] < 1e12) keep.push(i); } catch { /* singular */ } }
  const sub = keep.length ? invert(keep.map((p) => keep.map((s) => xtx[p][s]))) : [], iv = xtx.map((r, i) => r.map((_, j) => (keep.includes(i) && keep.includes(j) ? sub[keep.indexOf(i)][keep.indexOf(j)] : 0)));
  const b = iv.map((r) => r.reduce((s, v, i) => s + v * xty[i], 0)), b0 = constant ? my - b.reduce((s, v, i) => s + v * mx[i], 0) : 0;
  let sse = 0, sst = 0; for (let i = 0; i < n; i++) { const e = yy[i] - b.reduce((s, v, j) => s + v * Z[j][i], 0); sse += e * e; sst += yy[i] ** 2; }
  const df = n - keep.length - (constant ? 1 : 0), mse = df > 0 ? sse / df : 0, up = (v) => (logs ? Math.exp(v) : v);
  const top = [...b.map(up)].reverse().concat(up(b0));
  if (!stats) return { b, b0, grid: Arr.of([top]) };
  const se = b.map((_, i) => Math.sqrt(mse * iv[i][i])).reverse(), se0 = constant ? Math.sqrt(mse * (1 / n + mx.reduce((s, a, i) => s + mx.reduce((t, c, j) => t + a * c * iv[i][j], 0), 0))) : E.NA;
  const pad = (a) => [...a, ...new Array(k + 1 - a.length).fill(E.NA)];
  return { b, b0, grid: Arr.of([top, [...se, se0], pad([sst ? 1 - sse / sst : 1, Math.sqrt(mse)]), pad([sse && df > 0 ? (sst - sse) / k / mse : E.NUM, df]), pad([sst - sse, sse])]) };
};
def('LINEST', 'a?abb', (y, x, c = true, s = false) => lin(y, x, c, s, false).grid); def('LOGEST', 'a?abb', (y, x, c = true, s = false) => lin(y, x, c, s, true).grid);
const trend = (logs) => (y, x, nx, c = true) => {
  const f = lin(y, x, c, false, logs), k = f.b.length, at = (v) => { const r = f.b0 + f.b.reduce((s, b, i) => s + b * v[i], 0); return logs ? Math.exp(r) : r; };
  const Y = toArr(y), g = nx !== undefined && nx !== null ? toArr(nx) : x !== undefined && x !== null ? toArr(x) : Arr.make(Y.rows, Y.cols, (r, q) => r * Y.cols + q + 1);
  if (k === 1) return Arr.make(g.rows, g.cols, (r, q) => at([num(g.at(r, q))]));
  return Y.cols === 1 ? Arr.make(g.rows, 1, (r) => at(Array.from({ length: k }, (_, i) => num(g.at(r, i))))) : Arr.make(1, g.cols, (_, q) => at(Array.from({ length: k }, (__, i) => num(g.at(i, q)))));
};
def('TREND', 'a?aab', trend(false)); def('GROWTH', 'a?aab', trend(true)); blankIsDefault('LINEST LOGEST TREND GROWTH');

// Distributions
const LG = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
export const lnGamma = (x) => { if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lnGamma(1 - x); x -= 1; let a = 0.99999999999980993; LG.forEach((g, i) => { a += g / (x + i + 1); }); const t = x + 7.5; return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a); };
const gammaP = (a, x) => { // regularised lower incomplete gamma
  if (x <= 0) return 0;
  const lead = Math.exp(-x + a * Math.log(x) - lnGamma(a));
  if (x < a + 1) { let s = 1 / a, t = s; for (let n = 1; n < 5000; n++) { t *= x / (a + n); s += t; if (Math.abs(t) < Math.abs(s) * 1e-17) break; } return Math.min(1, s * lead); }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 5000; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const q = d * c; h *= q; if (Math.abs(q - 1) < 1e-16) break; }
  return 1 - lead * h;
};
const gammaQ = (a, x) => { if (x <= 0) return 1; if (x < a + 1) return 1 - gammaP(a, x); const lead = Math.exp(-x + a * Math.log(x) - lnGamma(a)); let b = x + 1 - a, c = 1e300, d = 1 / b, h = d; for (let i = 1; i < 5000; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const q = d * c; h *= q; if (Math.abs(q - 1) < 1e-16) break; } return lead * h; };
const betaCF = (x, a, b) => { let c = 1, d = 1 - ((a + b) * x) / (a + 1); if (Math.abs(d) < 1e-300) d = 1e-300; d = 1 / d; let h = d; for (let m = 1; m < 5000; m++) { let an = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)); d = 1 + an * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; h *= d * c; an = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1)); d = 1 + an * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const q = d * c; h *= q; if (Math.abs(q - 1) < 1e-16) break; } return h; };
const betaI = (x, a, b) => { if (x <= 0) return 0; if (x >= 1) return 1; const f = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log1p(-x)); return x < (a + 1) / (a + b + 2) ? (f * betaCF(x, a, b)) / a : 1 - (f * betaCF(1 - x, b, a)) / b; };
const erf = (x) => (x < 0 ? -gammaP(0.5, x * x) : gammaP(0.5, x * x)), erfc = (x) => (x < 0 ? 2 - gammaQ(0.5, x * x) : gammaQ(0.5, x * x));
const phi = (z) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI), Phi = (z) => 0.5 * erfc(-z / Math.SQRT2);
export const PhiInv = (p) => {
  ok(p > 0 && p < 1);
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572], c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  let x; const tail = (q) => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  if (p < 0.02425) x = tail(Math.sqrt(-2 * Math.log(p))); else if (p > 1 - 0.02425) x = -tail(Math.sqrt(-2 * Math.log(1 - p)));
  else { const q = p - 0.5, r = q * q; x = ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
  for (let i = 0; i < 3; i++) { const e = (p < 0.5 ? Phi(x) - p : 1 - p - Phi(-x)), u = (e * Math.sqrt(2 * Math.PI)) * Math.exp((x * x) / 2); if (!Number.isFinite(u)) break; x -= u / (1 + (x * u) / 2); }
  return x;
};
/** Turns a rising distribution function around by bracketing and bisection. */
const solve = (cdf, p, lo, hi) => { if (!Number.isFinite(hi)) { hi = Math.max(1, lo + 1); for (let i = 0; i < 1100 && cdf(hi) < p; i++) hi *= 2; } if (!Number.isFinite(lo)) { lo = Math.min(-1, hi - 1); for (let i = 0; i < 1100 && cdf(lo) > p; i++) lo *= 2; } for (let i = 0; i < 400; i++) { const m = (lo + hi) / 2; if (m === lo || m === hi) break; if (cdf(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; };
def('ERF', 'k?k', (a, b) => (b === undefined ? erf(a) : erf(b) - erf(a))); def('ERF.PRECISE', 'k', erf); def('ERFC ERFC.PRECISE', 'k', erfc);
def('GAMMALN GAMMALN.PRECISE', 'n', (x) => { ok(x > 0); return lnGamma(x); });
def('GAMMA', 'n', (x) => { ok(!(x <= 0 && Number.isInteger(x)) && x < 172); if (Number.isInteger(x)) { let r = 1; for (let i = 2; i < x; i++) r *= i; return r; } return x > 0 ? Math.exp(lnGamma(x)) : Math.PI / (Math.sin(Math.PI * x) * Math.exp(lnGamma(1 - x))); });
def('GAUSS', 'n', (z) => Phi(z) - 0.5); def('PHI', 'n', phi);
const normal = (x, m, s, c) => { ok(s > 0); return c ? Phi((x - m) / s) : phi((x - m) / s) / s; };
def('NORM.DIST NORMDIST', 'nnnb', normal); def('NORM.S.DIST', 'nb', (z, c) => (c ? Phi(z) : phi(z))); def('NORMSDIST', 'n', Phi);
def('NORM.INV NORMINV', 'nnn', (p, m, s) => { ok(s > 0); return m + s * PhiInv(p); }); def('NORM.S.INV NORMSINV', 'n', PhiInv);
def('STANDARDIZE', 'nnn', (x, m, s) => { ok(s > 0); return (x - m) / s; }); def('FISHER', 'n', (x) => { ok(Math.abs(x) < 1); return Math.atanh(x); }); def('FISHERINV', 'n', Math.tanh);
def('CONFIDENCE CONFIDENCE.NORM', 'nnn', (a, s, n) => { n = Math.trunc(n); ok(a > 0 && a < 1 && s > 0 && n >= 1); return (-PhiInv(a / 2) * s) / Math.sqrt(n); });
def('LOGNORM.DIST', 'nnnb', (x, m, s, c) => { ok(x > 0 && s > 0); const z = (Math.log(x) - m) / s; return c ? Phi(z) : phi(z) / (x * s); }); def('LOGNORMDIST', 'nnn', (x, m, s) => { ok(x > 0 && s > 0); return Phi((Math.log(x) - m) / s); }); def('LOGNORM.INV LOGINV', 'nnn', (p, m, s) => { ok(s > 0); return Math.exp(m + s * PhiInv(p)); });
const binom = (k, n, p) => (p === 0 ? (k === 0 ? 1 : 0) : p === 1 ? (k === n ? 1 : 0) : Math.exp(lnGamma(n + 1) - lnGamma(k + 1) - lnGamma(n - k + 1) + k * Math.log(p) + (n - k) * Math.log1p(-p)));
def('BINOM.DIST BINOMDIST', 'nnnb', (k, n, p, c) => { k = Math.trunc(k); n = Math.trunc(n); ok(k >= 0 && k <= n && p >= 0 && p <= 1); return c ? (k === n ? 1 : p === 0 ? 1 : p === 1 ? 0 : betaI(1 - p, n - k, k + 1)) : binom(k, n, p); });
def('BINOM.DIST.RANGE', 'nnn?n', (n, p, a, b = a) => { n = Math.trunc(n); a = Math.trunc(a); b = Math.trunc(b); ok(p >= 0 && p <= 1 && a >= 0 && b >= a && b <= n && n <= 1e6); let s = 0; for (let k = a; k <= b; k++) s += binom(k, n, p); return s; });
def('BINOM.INV CRITBINOM', 'nnn', (n, p, a) => { n = Math.trunc(n); ok(n >= 0 && n <= 1e6 && p > 0 && p < 1 && a > 0 && a < 1); let s = 0; for (let k = 0; k <= n; k++) { s += binom(k, n, p); if (s >= a * (1 - 1e-14)) return k; } return n; });
def('NEGBINOM.DIST', 'nnnb', (f, s, p, c) => { f = Math.trunc(f); s = Math.trunc(s); ok(f >= 0 && s >= 1 && p > 0 && p <= 1); return c ? betaI(p, s, f + 1) : combin(f + s - 1, s - 1) * p ** s * (1 - p) ** f; }); def('NEGBINOMDIST', 'nnn', (f, s, p) => { f = Math.trunc(f); s = Math.trunc(s); ok(f >= 0 && s >= 1 && p > 0 && p < 1); return combin(f + s - 1, s - 1) * p ** s * (1 - p) ** f; });
const hyper = (k, n, K, N) => (k < Math.max(0, n + K - N) || k > Math.min(n, K) ? 0 : Math.exp([[K, k], [N - K, n - k]].reduce((s, [a, b]) => s + lnGamma(a + 1) - lnGamma(b + 1) - lnGamma(a - b + 1), 0) - (lnGamma(N + 1) - lnGamma(n + 1) - lnGamma(N - n + 1))));
const hyp = (k, n, K, N, c) => { [k, n, K, N] = [k, n, K, N].map(Math.trunc); ok(k >= 0 && n >= 0 && K >= 0 && N > 0 && k <= Math.min(n, K) && n <= N && K <= N && k < 1e6); if (!c) return hyper(k, n, K, N); let s = 0; for (let i = 0; i <= k; i++) s += hyper(i, n, K, N); return s; };
def('HYPGEOM.DIST', 'nnnnb', hyp); def('HYPGEOMDIST', 'nnnn', (k, n, K, N) => hyp(k, n, K, N, false));
def('POISSON.DIST POISSON', 'nnb', (k, m, c) => { k = Math.trunc(k); ok(k >= 0 && m >= 0); return c ? (m === 0 ? 1 : gammaQ(k + 1, m)) : m === 0 ? (k ? 0 : 1) : Math.exp(k * Math.log(m) - m - lnGamma(k + 1)); });
def('EXPON.DIST EXPONDIST', 'nnb', (x, l, c) => { ok(x >= 0 && l > 0); return c ? -Math.expm1(-l * x) : l * Math.exp(-l * x); });
def('WEIBULL.DIST WEIBULL', 'nnnb', (x, a, b, c) => { ok(x >= 0 && a > 0 && b > 0); return c ? -Math.expm1(-((x / b) ** a)) : (a / b ** a) * x ** (a - 1) * Math.exp(-((x / b) ** a)); });
def('GAMMA.DIST GAMMADIST', 'nnnb', (x, a, b, c) => { ok(x >= 0 && a > 0 && b > 0); return c ? gammaP(a, x / b) : x === 0 ? (a === 1 ? 1 / b : 0) : Math.exp((a - 1) * Math.log(x) - x / b - a * Math.log(b) - lnGamma(a)); });
def('GAMMA.INV GAMMAINV', 'nnn', (p, a, b) => { ok(p >= 0 && p < 1 && a > 0 && b > 0); return p === 0 ? 0 : b * solve((x) => gammaP(a, x), p, 0, Infinity); });
const beta = (x, a, b, c, lo, hi) => { ok(a > 0 && b > 0 && hi > lo && x >= lo && x <= hi); const t = (x - lo) / (hi - lo); return c ? betaI(t, a, b) : Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + (a - 1) * Math.log(t) + (b - 1) * Math.log1p(-t)) / (hi - lo); };
def('BETA.DIST', 'nnnb?nn', (x, a, b, c, lo = 0, hi = 1) => beta(x, a, b, c, lo, hi)); def('BETADIST', 'nnn?nn', (x, a, b, lo = 0, hi = 1) => beta(x, a, b, true, lo, hi));
def('BETA.INV BETAINV', 'nnn?nn', (p, a, b, lo = 0, hi = 1) => { ok(p > 0 && p < 1 && a > 0 && b > 0 && hi > lo); return lo + (hi - lo) * solve((x) => betaI(x, a, b), p, 0, 1); });
const deg = (d) => { d = Math.trunc(d); ok(d >= 1 && d <= 1e10); return d; };
const tCdf = (x, d) => { const p = 0.5 * betaI(d / (d + x * x), d / 2, 0.5); return x > 0 ? 1 - p : p; }, tTail = (x, d) => 0.5 * betaI(d / (d + x * x), d / 2, 0.5);
const tPdf = (x, d) => Math.exp(lnGamma((d + 1) / 2) - lnGamma(d / 2)) / Math.sqrt(d * Math.PI) / (1 + (x * x) / d) ** ((d + 1) / 2);
const tInv2 = (p, d) => { ok(p > 0 && p <= 1); return p === 1 ? 0 : solve((x) => -2 * tTail(x, d), -p, 0, Infinity); };
def('T.DIST', 'nnb', (x, d, c) => { d = deg(d); return c ? tCdf(x, d) : tPdf(x, d); }); def('T.DIST.RT', 'nn', (x, d) => { d = deg(d); return x >= 0 ? tTail(x, d) : 1 - tTail(x, d); }); def('T.DIST.2T', 'nn', (x, d) => { ok(x >= 0); return 2 * tTail(x, deg(d)); });
def('TDIST', 'nnn', (x, d, t) => { t = Math.trunc(t); ok(x >= 0 && (t === 1 || t === 2)); return t * tTail(x, deg(d)); }); def('T.INV.2T TINV', 'nn', (p, d) => tInv2(p, deg(d))); def('T.INV', 'nn', (p, d) => { ok(p > 0 && p < 1); d = deg(d); return p < 0.5 ? -tInv2(2 * p, d) : tInv2(2 * (1 - p), d); });
def('CONFIDENCE.T', 'nnn', (a, s, n) => { n = Math.trunc(n); ok(a > 0 && a < 1 && s > 0); if (n < 2) throw E.DIV0; return (tInv2(a, n - 1) * s) / Math.sqrt(n); });
def('CHISQ.DIST', 'nnb', (x, d, c) => { d = deg(d); ok(x >= 0); return c ? gammaP(d / 2, x / 2) : x === 0 ? (d === 2 ? 0.5 : 0) : Math.exp((d / 2 - 1) * Math.log(x) - x / 2 - (d / 2) * Math.LN2 - lnGamma(d / 2)); }); def('CHISQ.DIST.RT CHIDIST', 'nn', (x, d) => { ok(x >= 0); return gammaQ(deg(d) / 2, x / 2); });
def('CHISQ.INV', 'nn', (p, d) => { ok(p >= 0 && p < 1); d = deg(d); return p === 0 ? 0 : solve((x) => gammaP(d / 2, x / 2), p, 0, Infinity); }); def('CHISQ.INV.RT CHIINV', 'nn', (p, d) => { ok(p > 0 && p <= 1); d = deg(d); return p === 1 ? 0 : solve((x) => -gammaQ(d / 2, x / 2), -p, 0, Infinity); });
def('CHISQ.TEST CHITEST', 'aa', (a, b) => { const o = toArr(a), e = toArr(b); if (o.rows !== e.rows || o.cols !== e.cols) throw E.NA; if (e.d.every((v) => v === null) || o.d.every((v) => v === null)) throw E.DIV0; let s = 0; o.d.forEach((v, i) => { const w = e.d[i]; if (typeof v !== 'number' || typeof w !== 'number') { if (isErr(v)) throw v; if (isErr(w)) throw w; return; } if (w === 0) throw E.DIV0; s += (v - w) ** 2 / w; }); ok(s >= 0); const d = o.rows === 1 || o.cols === 1 ? o.d.length - 1 : (o.rows - 1) * (o.cols - 1); if (!d) throw E.NA; return gammaQ(d / 2, s / 2); });
const fTail = (x, a, b) => betaI(b / (b + a * x), b / 2, a / 2), fCdf = (x, a, b) => betaI((a * x) / (b + a * x), a / 2, b / 2);
def('F.DIST', 'nnnb', (x, a, b, c) => { a = deg(a); b = deg(b); ok(x >= 0); return c ? fCdf(x, a, b) : x === 0 ? (a === 2 ? 1 : 0) : Math.exp((a / 2) * Math.log(a) + (b / 2) * Math.log(b) + (a / 2 - 1) * Math.log(x) - ((a + b) / 2) * Math.log(b + a * x) + lnGamma((a + b) / 2) - lnGamma(a / 2) - lnGamma(b / 2)); });
def('F.DIST.RT FDIST', 'nnn', (x, a, b) => { ok(x >= 0); return fTail(x, deg(a), deg(b)); }); def('F.INV', 'nnn', (p, a, b) => { ok(p >= 0 && p < 1); a = deg(a); b = deg(b); return p === 0 ? 0 : solve((x) => fCdf(x, a, b), p, 0, Infinity); }); def('F.INV.RT FINV', 'nnn', (p, a, b) => { ok(p > 0 && p <= 1); a = deg(a); b = deg(b); return p === 1 ? 0 : solve((x) => -fTail(x, a, b), -p, 0, Infinity); });
def('F.TEST FTEST', 'aa', (p, q) => { const a = nums([p]), b = nums([q]), r = div(varS(a), varS(b)), t = fTail(r, a.length - 1, b.length - 1); return 2 * Math.min(t, 1 - t); });
def('T.TEST TTEST', 'aann', (p, q, tails, type) => {
  tails = Math.trunc(tails); type = Math.trunc(type); ok((tails === 1 || tails === 2) && type >= 1 && type <= 3);
  if (type === 1) { const [x, y] = pairs(p, q), d = x.map((v, i) => v - y[i]); return tails * tTail(Math.abs(div(mean(d), Math.sqrt(varS(d) / d.length))), d.length - 1); }
  const a = nums([p]), b = nums([q]), va = varS(a), vb = varS(b), na = a.length, nb = b.length, dm = mean(a) - mean(b);
  if (type === 2) return tails * tTail(Math.abs(div(dm, Math.sqrt((((na - 1) * va + (nb - 1) * vb) / (na + nb - 2)) * (1 / na + 1 / nb)))), na + nb - 2);
  const sa = va / na, sb = vb / nb; return tails * tTail(Math.abs(div(dm, Math.sqrt(sa + sb))), (sa + sb) ** 2 / (sa ** 2 / (na - 1) + sb ** 2 / (nb - 1)));
});
def('Z.TEST ZTEST', 'an?n', (r, x, s) => { const a = nums([r]); if (!a.length) throw E.NA; return 1 - Phi(div(mean(a) - x, (s ?? Math.sqrt(varS(a))) / Math.sqrt(a.length))); });
def('PROB', 'aan?n', (x, p, lo, hi = lo) => { const [a, b] = pairs(x, p); ok(b.every((v) => v >= 0 && v <= 1) && Math.abs(sum(b) - 1) < 1e-9); return sum(b.filter((_, i) => a[i] >= lo && a[i] <= hi)); });

// Database functions: a table with headings, a column and a block of conditions
const dbase = (names, pick, all) => def(names, 'xex', (db, field, crit) => {
  const t = toArr(db), k = toArr(crit), head = Array.from({ length: t.cols }, (_, c) => String(t.at(0, c) ?? '').toLowerCase());
  let col = null;
  if (typeof field === 'number') { col = Math.trunc(field) - 1; if (col < 0 || col >= t.cols) throw E.VALUE; } else if (field !== null) { col = head.indexOf(String(field).toLowerCase()); if (col < 0) throw E.VALUE; }
  if (col === null && !all) throw E.VALUE;
  const tests = criterionRows(k, head), out = [];
  for (let r = 1; r < t.rows; r++) if (tests((c) => t.at(r, c))) out.push(col === null ? 1 : t.at(r, col));
  return pick(out);
});
const only = (f) => (a) => { for (const v of a) if (isErr(v)) throw v; return f(a.filter((v) => typeof v === 'number')); };
dbase('DSUM', only(sum)); dbase('DAVERAGE', only(mean)); dbase('DCOUNT', only((a) => a.length), true); dbase('DCOUNTA', (a) => a.filter((v) => v !== null).length, true); dbase('DMAX', only(max)); dbase('DMIN', only(min)); dbase('DPRODUCT', only((a) => a.reduce((p, v) => p * v, a.length ? 1 : 0)));
dbase('DSTDEV', only((a) => Math.sqrt(varS(a)))); dbase('DSTDEVP', only((a) => Math.sqrt(varP(a)))); dbase('DVAR', only(varS)); dbase('DVARP', only(varP)); dbase('DGET', (a) => { if (!a.length) throw E.VALUE; if (a.length > 1) throw E.NUM; return a[0]; });
export { eachNum, flat };
