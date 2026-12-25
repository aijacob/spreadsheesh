import { def } from '../engine.js';
import { E, strictNum } from '../values.js';
import { fromYMD, toYMD, daysInMonth } from '../dates.js';
import { eachNum, nums, flat } from './util.js';
import { days360, yearFrac } from './date.js';

const ok = (t) => { if (!t) throw E.NUM; };
/** (1+r)^n - 1 without losing the digits of a very small rate. */
const grow = (r, n) => (Math.abs(r) < 1e-3 ? Math.expm1(n * Math.log1p(r)) : (1 + r) ** n - 1);
const pmt = (r, n, pv, fv = 0, t = 0) => { ok(n !== 0 && r > -1); if (r === 0) return -(pv + fv) / n; const g = grow(r, n); return (-r * (pv * (g + 1) + fv)) / ((1 + (t ? r : 0)) * g); };
const fvOf = (r, n, p, pv = 0, t = 0) => { if (r === 0) return -(pv + p * n); const g = grow(r, n); return -(pv * (g + 1) + (p * (1 + (t ? r : 0)) * g) / r); };
def('PMT', 'nnn?nn', pmt); def('FV', 'nnn?nn', fvOf);
def('PV', 'nnn?nn', (r, n, p, fv = 0, t = 0) => { if (r === 0) return -(fv + p * n); if (r === -1) throw E.DIV0; const g = grow(r, n); return -(fv + (p * (1 + (t ? r : 0)) * g) / r) / (g + 1); });
def('NPER', 'nnn?nn', (r, p, pv, fv = 0, t = 0) => { if (r === 0) { if (p === 0) throw E.DIV0; return -(pv + fv) / p; } const k = (p * (1 + (t ? r : 0))) / r, a = (k - fv) / (pv + k); ok(a > 0); return Math.log(a) / Math.log(1 + r); });
def('RATE', 'nnn?nnn', (n, p, pv, fv = 0, t = 0, guess = 0.1) => {
  ok(n > 0 && guess > -1); t = t ? 1 : 0;
  const f = (r) => { if (Math.abs(r) < 1e-10) return pv + p * n + fv; const g = (1 + r) ** n; return pv * g + (p * (1 + r * t) * (g - 1)) / r + fv; };
  let r0 = guess, r1 = guess * 1.1 + 0.001, y0 = f(r0), y1 = f(r1);
  for (let i = 0; i < 100; i++) { if (y1 === y0) break; const r = r1 - (y1 * (r1 - r0)) / (y1 - y0); if (!Number.isFinite(r) || r <= -1) break; r0 = r1; y0 = y1; r1 = r; y1 = f(r); if (Math.abs(r1 - r0) < 1e-13 * Math.max(1, Math.abs(r1)) || y1 === 0) return r1; }
  let prev = -0.9999, yp = f(prev); // the quick method got lost, so look for a sign change
  for (const next of [-0.99, -0.9, -0.5, -0.2, -0.1, -0.05, -0.01, -1e-4, 1e-4, 0.01, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 100]) { const y = f(next); if (yp * y <= 0) { let a = prev, b = next, ya = yp; for (let i = 0; i < 200; i++) { const m = (a + b) / 2, ym = f(m); if (ya * ym <= 0) b = m; else { a = m; ya = ym; } } return (a + b) / 2; } prev = next; yp = y; }
  throw E.NUM;
});
const ipmt = (r, k, n, pv, fv = 0, t = 0) => { ok(k >= 1 && k < n + 1); const p = pmt(r, n, pv, fv, t); if (t && k === 1) return 0; const v = fvOf(r, k - 1, p, pv, t) * r; return t ? v / (1 + r) : v; };
def('IPMT', 'nnnn?nn', ipmt); def('PPMT', 'nnnn?nn', (r, k, n, pv, fv = 0, t = 0) => pmt(r, n, pv, fv, t) - ipmt(r, k, n, pv, fv, t));
def('ISPMT', 'nnnn', (r, k, n, pv) => { if (n === 0) throw E.DIV0; return pv * r * (k / n - 1); });
const cum = (part) => (r, n, pv, a, b, t) => { a = Math.ceil(a); b = Math.trunc(b); ok(r > 0 && n > 0 && pv > 0 && a >= 1 && b >= a && b <= n && (t === 0 || t === 1) && b < 1e5); let s = 0; for (let k = a; k <= b; k++) { const i = ipmt(r, k, n, pv, 0, t); s += part ? pmt(r, n, pv, 0, t) - i : i; } return s; };
def('CUMIPMT', 'kkkkkk', cum(false)); def('CUMPRINC', 'kkkkkk', cum(true));
const npv = (r, a) => { let s = 0, g = 1; for (const v of a) { g *= 1 + r; s += v / g; } return s; };
def('NPV', 'n+x', (r, ...a) => { if (r === -1) throw E.DIV0; return npv(r, nums(a)); });
/** Newton steps first, then a scan for a sign change, so a bad first guess still finds the answer. */
const root = (f, guess) => {
  let r = guess;
  for (let i = 0; i < 60; i++) { const y = f(r), h = 1e-6 * Math.max(1, Math.abs(r)), d = (f(r + h) - f(r - h)) / (2 * h); if (!Number.isFinite(y) || !d) break; const n = r - y / d; if (!Number.isFinite(n) || n <= -1) break; if (Math.abs(n - r) < 1e-13) return n; r = n; }
  const pts = [-0.9999, -0.99, -0.9, -0.75, -0.5, -0.3, -0.2, -0.1, -0.05, 0, 0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1, 2, 5, 10, 100, 1000];
  let best = null;
  for (let i = 1; i < pts.length; i++) { let a = pts[i - 1], b = pts[i], ya = f(a); if (!(ya * f(b) <= 0)) continue; for (let k = 0; k < 200; k++) { const m = (a + b) / 2, y = f(m); if (ya * y <= 0) b = m; else { a = m; ya = y; } } const x = (a + b) / 2; if (best === null || Math.abs(x - guess) < Math.abs(best - guess)) best = x; }
  if (best === null) throw E.NUM; return best;
};
def('IRR', 'a?n', (v, g = 0.1) => { const a = nums([v]); if (g <= -1) throw E.VALUE; ok(a.some((x) => x > 0) && a.some((x) => x < 0)); return root((r) => { let s = 0; for (let i = a.length - 1; i >= 0; i--) s = s / (1 + r) + a[i]; return s; }, g); });
def('MIRR', 'ann', (v, fin, re) => { const a = nums([v]), n = a.length, pos = npv(re, a.map((x) => Math.max(x, 0))), neg = npv(fin, a.map((x) => Math.min(x, 0))); if (!neg) throw E.DIV0; if (!pos) return -1; return ((-pos * (1 + re) ** n) / (neg * (1 + fin))) ** (1 / (n - 1)) - 1; });
const flows = (v, d) => { const a = flat(v), b = flat(d); ok(a.length === b.length && a.length > 0); const V = a.map(strictNum), D = b.map((x) => Math.trunc(strictNum(x))); ok(D.every((x) => x >= 0)); return [V, D.map((x) => (x - D[0]) / 365)]; };
def('XNPV', 'nxx', (r, v, d) => { ok(r >= 0); const [V, t] = flows(v, d); return V.reduce((s, x, i) => s + x / (1 + r) ** t[i], 0); });
def('XIRR', 'xx?n', (v, d, g = 0.1) => { const [V, t] = flows(v, d); ok(V.some((x) => x > 0) && V.some((x) => x < 0) && g > -1); return root((r) => V.reduce((s, x, i) => s + x / (1 + r) ** t[i], 0), g); });

def('SLN', 'nnn', (c, s, l) => { if (l === 0) throw E.DIV0; return (c - s) / l; }); def('SYD', 'nnnn', (c, s, l, p) => { ok(l > 0 && p >= 1 && p <= l); return ((c - s) * (l - p + 1) * 2) / (l * (l + 1)); });
def('DB', 'nnnn?n', (c, s, l, p, m = 12) => { l = Math.trunc(l); p = Math.trunc(p); m = Math.trunc(m); ok(c >= 0 && s >= 0 && l > 0 && l < 1e4 && p >= 1 && m >= 1 && m <= 12 && p <= l + (m < 12 ? 1 : 0)); if (c === 0) return 0; const r = Math.round((1 - (s / c) ** (1 / l)) * 1000) / 1000; let t = (c * r * m) / 12, d = t; for (let k = 2; k <= p; k++) { d = k === l + 1 ? ((c - t) * r * (12 - m)) / 12 : (c - t) * r; t += d; } return d; });
const ddb = (c, s, l, p, f) => { const r = Math.min(1, f / l), before = r === 1 ? (p === 1 ? c : 0) : c * (1 - r) ** (p - 1), after = c * (1 - r) ** p; return Math.max(0, before - Math.max(after, s)); };
def('DDB', 'nnnn?n', (c, s, l, p, f = 2) => { ok(c >= 0 && s >= 0 && l > 0 && p >= 1 && p <= l && f > 0); return ddb(c, s, l, p, f); });
def('VDB', 'nnnnn?nb', (c, s, l, a, b, f = 2, no = false) => {
  ok(c >= 0 && s >= 0 && l > 0 && a >= 0 && b >= a && b <= l && f > 0 && l < 1e5);
  let left = c, total = 0, line = false, sl = 0;
  for (let k = 1; k <= Math.ceil(b); k++) { let d; if (no) d = ddb(c, s, l, k, f); else { const x = Math.min(left - s, (left * f) / l), y = (left - s) / (l - k + 1); if (!line && y > x) { line = true; sl = y; } d = Math.max(0, line ? sl : x); } const from = Math.max(a, k - 1), to = Math.min(b, k); if (to > from) total += d * (to - from); left -= d; }
  return total;
});
def('EFFECT', 'kk', (r, n) => { n = Math.trunc(n); ok(r > 0 && n >= 1); return (1 + r / n) ** n - 1; }); def('NOMINAL', 'kk', (r, n) => { n = Math.trunc(n); ok(r > 0 && n >= 1); return ((1 + r) ** (1 / n) - 1) * n; });
def('RRI', 'nnn', (n, pv, fv) => { ok(n > 0 && pv !== 0); return (fv / pv) ** (1 / n) - 1; }); def('PDURATION', 'nnn', (r, pv, fv) => { ok(r > 0 && pv > 0 && fv > 0); return Math.log(fv / pv) / Math.log(1 + r); });
def('FVSCHEDULE', 'nx', (p, s) => { eachNum([s], (r) => { p *= 1 + r; }); return p; });
const parts = (n, f, back) => { f = Math.trunc(f); ok(f >= 0); if (f === 0) throw E.DIV0; const s = Math.sign(n), w = Math.trunc(Math.abs(n)), r = Math.abs(n) - w, p = 10 ** Math.ceil(Math.log10(f) || (f === 1 ? 1 : 0)); return s * (w + (back ? (r * f) / p : (r * p) / f)); };
def('DOLLARDE', 'kk', (n, f) => parts(n, f, false)); def('DOLLARFR', 'kk', (n, f) => parts(n, f, true));

// Bills and bonds
const yf = (a, b, basis) => yearFrac(a, b, basis), dates = (a, b) => { a = Math.trunc(a); b = Math.trunc(b); ok(a < b); return [a, b]; };
def('DISC', 'kkkk?k', (a, b, p, r, k = 0) => { [a, b] = dates(a, b); ok(p > 0 && r > 0); return (1 - p / r) / yf(a, b, k); }); def('INTRATE', 'kkkk?k', (a, b, i, r, k = 0) => { [a, b] = dates(a, b); ok(i > 0 && r > 0); return (r / i - 1) / yf(a, b, k); });
def('RECEIVED', 'kkkk?k', (a, b, i, d, k = 0) => { [a, b] = dates(a, b); ok(i > 0 && d > 0); return i / (1 - d * yf(a, b, k)); }); def('PRICEDISC', 'kkkk?k', (a, b, d, r, k = 0) => { [a, b] = dates(a, b); ok(d > 0 && r > 0); return r * (1 - d * yf(a, b, k)); });
def('YIELDDISC', 'kkkk?k', (a, b, p, r, k = 0) => { [a, b] = dates(a, b); ok(p > 0 && r > 0); return (r / p - 1) / yf(a, b, k); }); def('ACCRINTM', 'kkkk?k', (a, b, r, par, k = 0) => { [a, b] = dates(a, b); ok(r > 0 && par > 0); return par * r * yf(a, b, k); });
def('PRICEMAT', 'kkkkk?k', (s, m, i, r, y, k = 0) => { [s, m] = dates(s, m); ok(r >= 0 && y >= 0); const a = yf(i, s, k); return (100 * (1 + r * yf(i, m, k))) / (1 + y * yf(s, m, k)) - 100 * r * a; }); def('YIELDMAT', 'kkkkk?k', (s, m, i, r, p, k = 0) => { [s, m] = dates(s, m); ok(r >= 0 && p > 0); const a = yf(i, s, k); return ((1 + r * yf(i, m, k)) / (p / 100 + r * a) - 1) / yf(s, m, k); });
const bill = (a, b) => { [a, b] = dates(a, b); ok(b - a <= 365 || back(b, 12) <= a); return b - a; };
def('TBILLPRICE', 'kkk', (a, b, d) => { const n = bill(a, b); ok(d > 0); const p = 100 * (1 - (d * n) / 360); ok(p > 0); return p; }); def('TBILLYIELD', 'kkk', (a, b, p) => { const n = bill(a, b); ok(p > 0); return ((100 - p) / p) * (360 / n); });
def('TBILLEQ', 'kkk', (a, b, d) => { const n = bill(a, b); ok(d > 0); if (n <= 182) return (365 * d) / (360 - d * n); const p = (100 - (d * 100 * n) / 360) / 100, y = n === 366 ? 366 : 365, t = n / y; return (-2 * t + 2 * Math.sqrt(t * t - (2 * t - 1) * (1 - 1 / p))) / (2 * t - 1); });
const back = (m, k) => { const { y, m: mo, d } = toYMD(m), t = y * 12 + mo - 1 - k, Y = Math.floor(t / 12), M = (((t % 12) + 12) % 12) + 1, last = d === daysInMonth(y, mo); return fromYMD(Y, M, last ? daysInMonth(Y, M) : Math.min(d, daysInMonth(Y, M))); };
const coupon = (s, m, f, basis = 0) => {
  s = Math.trunc(s); m = Math.trunc(m); f = Math.trunc(f); basis = Math.trunc(basis); ok(s < m && [1, 2, 4].includes(f) && basis >= 0 && basis <= 4 && m - s < 4e5);
  const step = 12 / f; let k = 0; while (back(m, (k + 1) * step) > s) k++;
  const next = back(m, k * step), prev = back(m, (k + 1) * step), gap = (a, b) => (basis === 0 || basis === 4 ? days360(a, b, basis === 4) : b - a);
  const E_ = basis === 1 ? next - prev : basis === 3 ? 365 / f : 360 / f, A = gap(prev, s);
  return { next, prev, n: k + 1, E: E_, A, DSC: basis === 0 || basis === 4 ? E_ - A : next - s, PSC: basis === 1 ? next - s : E_ - A, f };
};
def('COUPPCD', 'kkk?k', (s, m, f, b) => coupon(s, m, f, b).prev); def('COUPNCD', 'kkk?k', (s, m, f, b) => coupon(s, m, f, b).next); def('COUPNUM', 'kkk?k', (s, m, f, b) => coupon(s, m, f, b).n);
def('COUPDAYBS', 'kkk?k', (s, m, f, b) => coupon(s, m, f, b).A); def('COUPDAYS', 'kkk?k', (s, m, f, b) => coupon(s, m, f, b).E); def('COUPDAYSNC', 'kkk?k', (s, m, f, b) => coupon(s, m, f, b).DSC);
const price = (c, r, y, red) => { const p = (100 * r) / c.f, e = c.PSC / c.E, a = c.A / c.E; if (c.n === 1) return (red + p) / (1 + (e * y) / c.f) - a * p; let s = red / (1 + y / c.f) ** (c.n - 1 + e); for (let k = 0; k < c.n; k++) s += p / (1 + y / c.f) ** (k + e); return s - p * a; };
def('PRICE', 'kkkkkk?k', (s, m, r, y, red, f, b = 0) => { ok(r >= 0 && y >= 0 && red > 0); return price(coupon(s, m, f, b), r, y, red); });
def('YIELD', 'kkkkkk?k', (s, m, r, p, red, f, b = 0) => { ok(r >= 0 && p > 0 && red > 0); const c = coupon(s, m, f, b); return root((y) => price(c, r, y, red) - p, r || 0.05); });
const duration = (s, m, r, y, f, b = 0) => { ok(r >= 0 && y >= 0); const c = coupon(s, m, f, b), e = c.DSC / c.E, p = (100 * r) / c.f; let w = 0, t = 0; for (let k = 0; k < c.n; k++) { const v = (p + (k === c.n - 1 ? 100 : 0)) / (1 + y / c.f) ** (k + e); w += v * (k + e); t += v; } return w / t / c.f; };
def('DURATION', 'kkkkk?k', duration); def('MDURATION', 'kkkkk?k', (s, m, r, y, f, b = 0) => duration(s, m, r, y, f, b) / (1 + y / Math.trunc(f)));
