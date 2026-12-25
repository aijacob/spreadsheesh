import { Ref, Union } from '../engine.js';
import { Err, E, Arr, num, isErr } from '../values.js';

/** Feeds every number of the arguments to `fn`. Text and TRUE/FALSE inside ranges are skipped, typed-in ones are converted. */
export const eachNum = (args, fn) => {
  for (const a of args) {
    if (a instanceof Ref) a.each((v) => { if (typeof v === 'number') fn(v); else if (v instanceof Err) throw v; });
    else if (a instanceof Union) eachNum(a.areas, fn);
    else if (a instanceof Arr) { for (const v of a.d) { if (typeof v === 'number') fn(v); else if (v instanceof Err) throw v; } }
    else if (a !== undefined) fn(num(a));
  }
};
export const nums = (args) => { const out = []; eachNum(args, (v) => out.push(v)); return out; };
/** The "A" family (AVERAGEA, MAXA): text counts as 0 and TRUE as 1. */
export const numsA = (args) => {
  const out = [], put = (v) => { if (isErr(v)) throw v; if (v !== null) out.push(typeof v === 'number' ? v : v === true ? 1 : 0); };
  for (const a of args) {
    if (a instanceof Ref) a.each(put);
    else if (a instanceof Union) out.push(...numsA(a.areas));
    else if (a instanceof Arr) a.d.forEach(put);
    else out.push(num(a));
  }
  return out;
};
/** Every value, empty cells included, as a flat list. */
export const flat = (a) => {
  if (a instanceof Ref) return a.arr().d;
  if (a instanceof Arr) return a.d;
  if (a instanceof Union) return a.areas.flatMap(flat);
  return [a];
};
export const toArr = (a) => {
  if (a instanceof Ref) return a.arr();
  if (a instanceof Arr) return a;
  if (a instanceof Union) throw E.VALUE;
  if (isErr(a)) throw a;
  return new Arr(1, 1, [a ?? null]);
};
export const areas = (a) => (a instanceof Union ? a.areas : a instanceof Ref ? [a] : null);
/** Two ranges as pairs of numbers; a pair with text or an empty cell is left out. */
export const pairs = (a, b) => {
  const x = flat(a), y = flat(b);
  if (x.length !== y.length) throw E.NA;
  const X = [], Y = [];
  for (let i = 0; i < x.length; i++) {
    if (isErr(x[i])) throw x[i];
    if (isErr(y[i])) throw y[i];
    if (typeof x[i] === 'number' && typeof y[i] === 'number') { X.push(x[i]); Y.push(y[i]); }
  }
  return [X, Y];
};
/** Adds with a running correction, as Excel does. A leftover smaller than the 15th digit of the largest term is noise. */
export class Total {
  constructor() { this.s = 0; this.c = 0; this.top = 0; }
  add(v) { const t = this.s + v, a = Math.abs(v); this.c += Math.abs(this.s) >= a ? this.s - t + v : v - t + this.s; this.s = t; if (a > this.top) this.top = a; }
  get value() { const r = this.s + this.c; return Math.abs(r) < this.top * SNAP ? 0 : r; }
}
const SNAP = 5e-16;
export const sum = (a) => { const t = new Total(); for (const v of a) t.add(v); return t.value; };
export const mean = (a) => { if (!a.length) throw E.DIV0; return sum(a) / a.length; };
export const whole = (n) => Math.trunc(n);
