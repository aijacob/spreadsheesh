// A packed workbook as one object: give it answers, get results. Used by the web page, the terminal,
// the JavaScript export and the AI tool, so all four always agree.
import { Book } from './engine.js';
import './functions.js';
import { isErr } from './values.js';
import { parseA1 } from './a1.js';
import { formatValue } from './format.js';
import { fromYMD, toYMD } from './dates.js';

const latin = (s) => s.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) & 15)).replace(/\u066b/g, '.').replace(/[\u066c\u060c]/g, ',').replace(/\u066a/g, '%').replace(/[\u2212\u2013]/g, '-');
/** "1,250.50", "1.250,50", "AED 1 250" and Arabic digits all mean what a person expects. */
export const readNumber = (raw) => {
  if (String(raw).length > 100) return NaN;
  let s = latin(String(raw)).replace(/[\s\u00a0\u202f'\u2019]/g, '').replace(/^([+-]?)(?:\p{Sc}|[A-Z]{3}|Rs\.?|Dhs?\.?|\u062f\.\u0625\.?)([+-]?)(?=[\d.,])/u, '$1$2').replace(/(?<=[\d.,])(?:\p{Sc}|%|\p{L}{1,14}\.?|\u062f\.\u0625\.?)$/u, '');
  if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d{1,3})?$/i.test(s)) return Number(s);
  if (/^[+-]?\d{1,3}(?:,\d{2,3})*,\d{3}(?:\.\d*)?$/.test(s)) s = s.replace(/,/g, '');
  else if (/^[+-]?\d{1,3}(?:\.\d{3})+,\d*$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^[+-]?\d*,\d+$/.test(s)) s = s.replace(',', '.');
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s) ? Number(s) : NaN;
};
const iso = (n) => { const { y, m, d } = toYMD(n); return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; };
const trim = (n) => String(Number(n.toPrecision(12)));

/** How a stored value looks inside the form. */
export const showInput = (f, v) => {
  if (v === null || v === undefined) return '';
  if (f.type === 'date' && typeof v === 'number') return v >= 1 && v < 2958466 ? iso(v) : '';
  if (f.type === 'time' && typeof v === 'number') { const m = Math.round((v - Math.floor(v)) * 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
  if (f.type === 'percent' && typeof v === 'number') return trim(v * 100);
  if (f.type === 'number' && typeof v === 'number') { const s = trim(v); if (/e/i.test(s)) return s; const [i, d] = s.split('.'); return i.replace(/\B(?=(\d{3})+$)/g, ',') + (d ? `.${d}` : ''); }
  return String(v);
};
const inRange = (f, v, W) => {
  const show = (n) => (f.type === 'percent' ? `${trim(n * 100)}%` : f.type === 'date' ? formatValue(n, 'd mmm yyyy') : showInput(f, n)), lo = f.min !== undefined, hi = f.max !== undefined;
  if ((lo && v < f.min - 1e-12) || (hi && v > f.max + 1e-12)) return lo && hi ? W.between(show(f.min), show(f.max)) : lo ? W.atLeast(show(f.min)) : W.atMost(show(f.max));
  return f.whole && !Number.isInteger(Number(v.toPrecision(15))) ? W.whole : null;
};
export const WORDS_EN = { number: 'Enter a number', whole: 'Use a whole number', date: 'Pick a date', pick: 'Pick one of the options', between: (a, b) => `Between ${a} and ${b}`, atLeast: (a) => `At least ${a}`, atMost: (a) => `At most ${a}`, none: 'These numbers do not give an answer' };

/** Turns what somebody typed into a cell value, or into a sentence about what is wrong. It is never read as a formula. */
export const readInput = (f, raw, W = WORDS_EN) => {
  if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) { const e = f.type === 'number' || f.type === 'percent' ? inRange(f, 0, W) : f.type === 'choice' ? W.pick : null; return e ? { error: e } : { v: null }; }
  if (typeof raw === 'object') return { error: W.number };
  switch (f.type) {
    case 'choice': { const s = String(raw).trim().toLowerCase(), hit = f.options.find((o) => o === raw) ?? f.options.find((o) => String(o).toLowerCase() === s); return hit === undefined ? { error: W.pick } : { v: hit }; }
    case 'toggle': { if (typeof raw === 'boolean') return { v: raw }; const s = String(raw).trim().toLowerCase(); return /^(?:true|yes|on|1)$/.test(s) ? { v: true } : /^(?:false|no|off|0)$/.test(s) ? { v: false } : { error: W.pick }; }
    case 'date': {
      if (typeof raw === 'number') return raw >= 1 && raw < 2958466 ? { v: Math.floor(raw) } : { error: W.date };
      const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(latin(String(raw)).trim()); if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > new Date(Date.UTC(+m[1], +m[2], 0)).getUTCDate() || +m[1] < 1900) return { error: W.date };
      const v = fromYMD(+m[1], +m[2], +m[3]), e = inRange(f, v, W); return e ? { error: e } : { v };
    }
    case 'time': { const m = /^(\d{1,2}):(\d{2})$/.exec(latin(String(raw)).trim()); return m && +m[1] < 24 && +m[2] < 60 ? { v: (+m[1] * 60 + +m[2]) / 1440 } : { error: W.date }; }
    case 'text': return { v: String(raw).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, 2000) };
    default: {
      let n = typeof raw === 'number' ? raw : readNumber(raw); if (!Number.isFinite(n)) return { error: W.number };
      if (f.type === 'percent') n = Number((n / 100).toPrecision(15)); // 5 means 5%
      const e = inRange(f, n, W); return e ? { error: e } : { v: n };
    }
  }
};
/** How a result is written for a reader. A cell without a format gets separators and sensible rounding. */
export const showResult = (f, v) => {
  if (isErr(v)) return null;
  if (typeof v === 'number' && /^general$/i.test(f.fmt ?? 'General')) { const a = Math.abs(v), d = a >= 1000 ? 0 : a >= 1 ? 2 : 4; const s = Number(v.toFixed(Number.isInteger(v) ? 0 : d)); return `${s.toLocaleString('en-US', { maximumFractionDigits: 6 })}${f.after ? ` ${f.after}` : ''}`; }
  const s = formatValue(v, f.fmt).trim();
  return f.after && typeof v === 'number' && !s.endsWith(f.after) ? `${s} ${f.after}` : s;
};

export class Calculator {
  constructor(data, options) {
    this.data = data; this.book = new Book(data, options); this.title = data.title;
    this.inputs = data.inputs.map((f) => ({ ...f, at: { s: f.s, ...parseA1(f.cell) } }));
    this.outputs = data.outputs.map((f) => ({ ...f, at: { s: f.s, ...parseA1(f.cell) } }));
    this.defaults = Object.fromEntries(this.inputs.map((f) => [f.id, f.value ?? null]));
  }
  /** Finds a field by id or by the words on its label. */
  find(list, name) { const n = String(name).trim().toLowerCase(); return list.find((f) => f.id === name) ?? list.find((f) => f.label.toLowerCase() === n) ?? list.find((f) => f.id === n || f.cell.toLowerCase() === n); }
  raw(values) {
    this.book.set(this.inputs.map((f) => ({ ...f.at, v: Object.hasOwn(values, f.id) ? values[f.id] : this.defaults[f.id] })));
    this.book.calculate();
    return this.outputs.map((f) => this.book.get(f.at.s, f.at.r, f.at.c));
  }
  /** `answers` maps ids or labels to what a person would type. Anything left out keeps the workbook's own value. */
  run(answers = {}, W = WORDS_EN) {
    const values = { ...this.defaults }, errors = Object.create(null);
    for (const [k, raw] of Object.entries(answers)) { const f = this.find(this.inputs, k); if (!f) { errors[k] = 'There is no such input'; continue; } const r = readInput(f, raw, W); if (r.error) errors[f.id] = r.error; else values[f.id] = r.v; }
    if (Object.keys(errors).length) return { ok: false, errors, values, results: [] };
    const got = this.raw(values);
    return { ok: true, errors, values, results: this.outputs.map((f, i) => ({ id: f.id, label: f.label, value: isErr(got[i]) ? null : got[i], text: showResult(f, got[i]), ...(isErr(got[i]) ? { error: got[i].code } : {}), ...(f.main ? { main: true } : {}) })) };
  }
  /** One result for many values of one input, for the "what if" chart. */
  sweep(input, output, values, steps = 40) {
    const f = this.inputs.find((q) => q.id === input), i = this.outputs.findIndex((q) => q.id === output), now = values[input] ?? 0;
    let lo = f.min ?? (now === 0 ? 0 : Math.min(now * 0.5, now * 1.5)), hi = f.max ?? (now === 0 ? (f.type === 'percent' ? 0.2 : 10) : Math.max(now * 0.5, now * 1.5));
    if (f.min !== undefined && f.max === undefined) hi = Math.max(hi, lo + 1); if (f.max !== undefined && f.min === undefined) lo = Math.min(lo, hi);
    if (f.min !== undefined && f.max !== undefined && hi - lo > Math.abs(now) * 8 && now > lo) hi = Math.min(hi, now * 4 || hi);
    const whole = f.whole || (f.type === 'number' && Number.isInteger(now) && hi - lo <= 80 && Math.abs(now) <= 60 && f.places !== 2), out = [];
    if (whole) { lo = Math.round(lo); hi = Math.round(hi); steps = Math.min(steps, Math.max(1, hi - lo)); }
    for (let k = 0; k <= steps; k++) { let x = lo + ((hi - lo) * k) / steps; if (whole) x = Math.round(x); else x = Number(x.toPrecision(6)); if (out.length && out[out.length - 1].x === x) continue; const y = this.raw({ ...values, [input]: x })[i]; out.push({ x, y: typeof y === 'number' ? y : null }); }
    return out;
  }
  /** Finds the input that gives a wanted result. Returns null when there is none in reach. */
  solve(output, target, input, values = this.defaults) {
    const f = this.inputs.find((q) => q.id === input), i = this.outputs.findIndex((q) => q.id === output); if (!f || i < 0) return null;
    const g = (x) => { const y = this.raw({ ...values, [input]: x })[i]; return typeof y === 'number' ? y - target : NaN; }, now = typeof values[input] === 'number' && values[input] ? values[input] : f.type === 'percent' ? 0.05 : 1;
    const lo = f.min ?? (now > 0 ? 0 : -Infinity), hi = f.max ?? Infinity, pts = [now];
    for (let k = 1; k <= 24; k++) { const up = now + Math.abs(now) * 0.05 * 2 ** (k * 0.8), dn = now - Math.abs(now) * 0.05 * 2 ** (k * 0.8); if (up <= hi) pts.push(up); if (dn >= lo) pts.push(dn); }
    if (Number.isFinite(lo)) pts.push(lo); if (Number.isFinite(hi)) pts.push(hi);
    pts.sort((a, b) => a - b);
    let best = null, prev = null;
    for (const x of pts) { const y = g(x); if (Number.isNaN(y)) { prev = null; continue; } if (Math.abs(y) < 1e-9) return x; if (prev && prev.y * y < 0 && (!best || Math.abs(x - now) < Math.abs(best[1] - now))) best = [prev.x, x, prev.y]; prev = { x, y }; }
    if (!best) return null;
    let [a, b, ya] = best;
    for (let k = 0; k < 90; k++) { const m = (a + b) / 2, y = g(m); if (Number.isNaN(y)) return null; if (ya * y <= 0) b = m; else { a = m; ya = y; } }
    const near = (a + b) / 2, tidy = Number(near.toFixed(Math.abs(near) >= 100 ? 2 : 6)), x = f.whole ? Math.round(near) : Math.abs(g(tidy)) <= Math.abs(target) * 1e-6 ? tidy : Number(near.toPrecision(12));
    return Math.abs(g(x)) <= Math.max(Math.abs(target) * (f.whole ? 1 : 1e-4), 1e-6) ? x : null; // a step in the formula is not a solution
  }
}
