// What a cell can hold: number, string, boolean, null (empty) or an Err. Ranges travel as Ref, computed grids as Arr.
// Errors are thrown as plain objects while a formula runs, which is cheap because no stack trace is captured.
import { parseNumberText } from './dates.js';

export class Err { constructor(code) { this.code = code; } toString() { return this.code; } toJSON() { return { e: this.code }; } }
export const E = {};
for (const [k, code] of Object.entries({ NULL: '#NULL!', DIV0: '#DIV/0!', VALUE: '#VALUE!', REF: '#REF!', NAME: '#NAME?', NUM: '#NUM!', NA: '#N/A', DATA: '#GETTING_DATA', SPILL: '#SPILL!', CALC: '#CALC!' })) E[k] = new Err(code);
const BY_CODE = new Map(Object.values(E).map((e) => [e.code, e]));
export const errOf = (code) => BY_CODE.get(String(code).toUpperCase()) ?? E.VALUE;
export const isErr = (v) => v instanceof Err;

/** Raised when a workbook asks for an unreasonable amount of work. Never turned into a cell error. */
export class TooMuch extends Error {}

/** Excel refuses text longer than this, and so do we. It also stops REPT from eating the memory. */
export const MAX_TEXT = 32767;
export const text = (s) => { if (s.length > MAX_TEXT) throw E.VALUE; return s; };
const MAX_CELLS = 2e6;

export class Arr {
  constructor(rows, cols, d) { this.rows = rows; this.cols = cols; this.d = d; }
  static make(rows, cols, fn) {
    if (!(rows >= 1 && cols >= 1)) throw E.CALC;
    if (rows * cols > MAX_CELLS) throw E.NUM;
    const d = new Array(rows * cols);
    for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++) d[i++] = fn(r, c);
    return new Arr(rows, cols, d);
  }
  static of(grid) { return Arr.make(grid.length, grid[0]?.length ?? 0, (r, c) => grid[r][c] ?? null); }
  at(r, c) { return this.d[r * this.cols + c]; }
  /** Broadcast the way Excel does: single rows and columns repeat, anything else past the edge is #N/A. */
  spread(r, c) {
    if (this.rows === 1) r = 0;
    if (this.cols === 1) c = 0;
    return r < this.rows && c < this.cols ? this.d[r * this.cols + c] : E.NA;
  }
}

/** Compares the first 15 digits, like Excel, so 0.1+0.2 equals 0.3. */
export const sameNum = (a, b) => a === b || (Math.abs(a - b) <= Math.abs(a) * 1e-14 && a.toPrecision(15) === b.toPrecision(15));

/** Numbers for the functions that used to live in the Analysis ToolPak: they refuse TRUE and FALSE. */
export const strictNum = (v) => { if (typeof v === 'boolean') throw E.VALUE; return num(v); };

const plain = (digits, exp) => {
  if (exp >= digits.length - 1) return digits + '0'.repeat(exp - digits.length + 1);
  if (exp >= 0) return `${digits.slice(0, exp + 1)}.${digits.slice(exp + 1)}`;
  return `0.${'0'.repeat(-exp - 1)}${digits}`;
};
/** A number as text, the way & does it: 15 digits at most, and E+ notation when it gets long. */
export const numText = (n) => {
  if (Object.is(n, -0) || n === 0) return '0';
  const [m, e] = Math.abs(n).toExponential(14).split('e'), exp = +e;
  const digits = m.replace('.', '').replace(/0+$/, '') || '0', sign = n < 0 ? '-' : '';
  if (exp >= 21 || exp < -19 || (exp < 0 && digits.length - exp > 20) || (exp >= 15 && digits.length > 15)) return `${sign}${digits[0]}${digits.length > 1 ? `.${digits.slice(1)}` : ''}E${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
  return sign + plain(digits, exp);
};

export const num = (v) => {
  if (typeof v === 'number') return v;
  if (v == null) return 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') { const n = parseNumberText(v); if (n === null) throw E.VALUE; return n; }
  throw v instanceof Err ? v : E.VALUE;
};
export const str = (v) => {
  if (typeof v === 'string') return v;
  if (v == null) return '';
  if (typeof v === 'number') return numText(v);
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  throw v instanceof Err ? v : E.VALUE;
};
export const bool = (v) => {
  if (typeof v === 'boolean') return v;
  if (v == null) return false;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') { const s = v.toUpperCase(); if (s === 'TRUE') return true; if (s === 'FALSE') return false; throw E.VALUE; }
  throw v instanceof Err ? v : E.VALUE;
};
/** Every result passes here: Excel has no infinity and no NaN. */
export const finite = (n) => { if (!Number.isFinite(n)) throw E.NUM; return n; };

const collator = new Intl.Collator('en', { sensitivity: 'accent', caseFirst: 'false' });
export const fold = (s) => s.toLowerCase();
export const cmpText = (a, b) => { const x = fold(a), y = fold(b); return x === y ? 0 : collator.compare(x, y) || (x < y ? -1 : 1); };
const rank = (v) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2);
/** Order used by =, <, sorting and approximate lookups: numbers, then text, then FALSE and TRUE. */
export const compare = (a, b) => {
  if (a instanceof Err) throw a;
  if (b instanceof Err) throw b;
  if (a == null) a = b == null ? 0 : typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0;
  if (b == null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0;
  const x = rank(a), y = rank(b);
  if (x !== y) return x - y;
  if (x === 0) return sameNum(a, b) ? 0 : a - b;
  if (x === 1) return cmpText(a, b);
  return a === b ? 0 : a ? 1 : -1;
};
