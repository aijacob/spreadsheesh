import { def } from '../engine.js';
import { E } from '../values.js';

const U = {
  mass: { g: 1, sg: 14593.902937206364, lbm: 453.59237, u: 1.66053100460465e-24, ozm: 28.349523125, grain: 0.06479891, cwt: 45359.237, shweight: 45359.237, uk_cwt: 50802.34544, lcwt: 50802.34544, hweight: 50802.34544, stone: 6350.29318, ton: 907184.74, uk_ton: 1016046.9088, LTON: 1016046.9088, brton: 1016046.9088 },
  length: { m: 1, mi: 1609.344, Nmi: 1852, in: 0.0254, ft: 0.3048, yd: 0.9144, ang: 1e-10, ell: 1.143, ly: 9460730472580800, parsec: 30856775812815500, pc: 30856775812815500, Picapt: 0.0254 / 72, Pica: 0.0254 / 72, pica: 0.0254 / 6, survey_mi: 1609.3472186944374 },
  time: { yr: 31557600, day: 86400, d: 86400, hr: 3600, mn: 60, min: 60, sec: 1, s: 1 },
  pressure: { Pa: 1, p: 1, atm: 101325, at: 101325, mmHg: 133.322, psi: 6894.757293168361, Torr: 133.32236842105263 },
  force: { N: 1, dyn: 1e-5, dy: 1e-5, lbf: 4.4482216152605, pond: 0.00980665 },
  energy: { J: 1, e: 1e-7, c: 4.184, cal: 4.1868, eV: 1.602176487e-19, ev: 1.602176487e-19, HPh: 2684519.5376961734, hh: 2684519.5376961734, Wh: 3600, wh: 3600, flb: 1.3558179483314004, BTU: 1055.05585262, btu: 1055.05585262 },
  power: { HP: 745.6998715822702, h: 745.6998715822702, PS: 735.49875, W: 1, w: 1 }, magnetism: { T: 1, ga: 1e-4 },
  volume: { tsp: 0.00492892159375, tspm: 0.005, tbs: 0.01478676478125, oz: 0.0295735295625, cup: 0.2365882365, pt: 0.473176473, us_pt: 0.473176473, uk_pt: 0.56826125, qt: 0.946352946, uk_qt: 1.1365225, gal: 3.785411784, uk_gal: 4.54609, l: 1, L: 1, lt: 1, ang3: 1e-27, barrel: 158.987294928, bushel: 35.23907016688, ft3: 28.316846592, in3: 0.016387064, m3: 1000, mi3: 4168181825440.579584, yd3: 764.554857984, Nmi3: 6352182208000, GRT: 2831.6846592, regton: 2831.6846592, MTON: 1132.67386368 },
  area: { uk_acre: 4046.8564224, us_acre: 4046.872609874252, ang2: 1e-20, ar: 100, ft2: 0.09290304, ha: 10000, in2: 0.00064516, m2: 1, Morgen: 2500, mi2: 2589988.110336, Nmi2: 3429904, yd2: 0.83612736 },
  info: { bit: 1, byte: 8 }, speed: { admkn: 0.514773333333333, kn: 0.514444444444444, 'm/h': 1 / 3600, 'm/hr': 1 / 3600, 'm/s': 1, 'm/sec': 1, mph: 0.44704 },
};
const PRE = { Y: 1e24, Z: 1e21, E: 1e18, P: 1e15, T: 1e12, G: 1e9, M: 1e6, k: 1e3, h: 100, da: 10, e: 10, d: 0.1, c: 0.01, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15, a: 1e-18, z: 1e-21, y: 1e-24 };
const BI = { ki: 2 ** 10, Mi: 2 ** 20, Gi: 2 ** 30, Ti: 2 ** 40, Pi: 2 ** 50, Ei: 2 ** 60, Zi: 2 ** 70, Yi: 2 ** 80 };
const METRIC = new Set(['g', 'u', 'm', 'ang', 'ly', 'parsec', 'pc', 'sec', 's', 'Pa', 'p', 'atm', 'at', 'mmHg', 'N', 'dyn', 'dy', 'pond', 'J', 'e', 'c', 'cal', 'eV', 'ev', 'Wh', 'wh', 'W', 'w', 'T', 'ga', 'l', 'L', 'lt', 'ang3', 'm3', 'ang2', 'ar', 'm2', 'bit', 'byte', 'm/s', 'm/sec', 'm/h', 'm/hr']);
const find = (u) => {
  const p2 = /^(.+?)\^?([23])$/.exec(u); // m^2, ft3, ly2
  if (p2 && !Object.hasOwn(U.volume, u) && !Object.hasOwn(U.area, u)) { const b = Object.hasOwn(U.length, p2[1]) || /(?:^|[^a-z])m$|^[A-Za-z]{1,2}m$|ang$/.test(p2[1]) ? find(p2[1]) : null; if (b?.[0] === 'length') return p2[2] === '2' ? ['area', b[1] ** 2] : ['volume', b[1] ** 3 * 1000]; }
  for (const [k, t] of Object.entries(U)) if (Object.hasOwn(t, u)) return [k, t[u]];
  for (const n of [2, 1]) {
    const p = u.slice(0, n), b = u.slice(n);
    for (const [k, t] of Object.entries(U)) if (Object.hasOwn(t, b) && METRIC.has(b)) { if (Object.hasOwn(PRE, p)) { const e = /2$/.test(b) ? 2 : /3$/.test(b) ? 3 : 1; return [k, t[b] * PRE[p] ** e]; } if (k === 'info' && Object.hasOwn(BI, p)) return [k, t[b] * BI[p]]; }
  }
  return null;
};
const KELVIN = { C: [1, 273.15], cel: [1, 273.15], F: [5 / 9, 459.67 * (5 / 9)], fah: [5 / 9, 459.67 * (5 / 9)], K: [1, 0], kel: [1, 0], Rank: [5 / 9, 0], Reau: [1.25, 273.15] };
def('CONVERT', 'kss', (n, a, b) => {
  if (Object.hasOwn(KELVIN, a) && Object.hasOwn(KELVIN, b)) { if (a === b) return n; const [m, c] = KELVIN[a], [p, q] = KELVIN[b]; return Number(((n * m + c - q) / p).toPrecision(15)); }
  const x = find(a), y = find(b);
  if (!x || !y || x[0] !== y[0]) throw E.NA;
  return (n * x[1]) / y[1];
});
