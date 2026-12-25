// The calculator. Formulas become a tree of small functions; nothing is ever turned into code.
import { parse, visit } from './formula.js';
import { parseBox, toA1, MAX_ROW, MAX_COL } from './a1.js';
import { Err, E, errOf, isErr, Arr, TooMuch, num, strictNum, str, bool, compare, text, fold } from './values.js';
import { use1904 } from './dates.js';

export class Unsupported extends Error { constructor(what) { super(what); this.what = what; } }
const COLS = MAX_COL + 1;
export const keyOf = (r, c) => r * COLS + c;

/** One rectangle of cells on one sheet. Reading it is lazy. */
export class Ref {
  constructor(book, s, r1, c1, r2, c2) { this.book = book; this.s = s; this.r1 = r1; this.c1 = c1; this.r2 = r2; this.c2 = c2; }
  get one() { return this.r1 === this.r2 && this.c1 === this.c2; }
  get rows() { return this.r2 - this.r1 + 1; }
  get cols() { return this.c2 - this.c1 + 1; }
  at(r, c) { return this.book.get(this.s, this.r1 + r, this.c1 + c); }
  /** Whole columns stop at the last used row of the workbook. */
  clip() {
    const b = this.book;
    if (this.r2 < b.maxRow + 2 && this.c2 < b.maxCol + 2) return this;
    return new Ref(b, this.s, this.r1, this.c1, Math.max(this.r1, Math.min(this.r2, b.maxRow + 1)), Math.max(this.c1, Math.min(this.c2, b.maxCol + 1)));
  }
  arr() {
    const k = this.clip();
    this.book.tick(k.rows * k.cols);
    return Arr.make(k.rows, k.cols, (r, c) => k.at(r, c));
  }
  /** Every cell that is not empty, in reading order. */
  each(fn) {
    const k = this.clip(), sh = this.book.sheets[this.s], area = k.rows * k.cols;
    if (area <= sh.keys.length * 3 + 64) {
      this.book.tick(area);
      for (let r = k.r1; r <= k.r2; r++) for (let c = k.c1; c <= k.c2; c++) { const v = this.book.get(this.s, r, c); if (v !== null) fn(v, r, c); }
      return;
    }
    this.book.tick(sh.keys.length);
    for (const key of sh.keys) {
      const r = Math.floor(key / COLS), c = key % COLS;
      if (r > k.r2) break;
      if (r >= k.r1 && c >= k.c1 && c <= k.c2) { const v = this.book.get(this.s, r, c); if (v !== null) fn(v, r, c); }
    }
  }
}
/** Several rectangles: (A1,B2) or Jan:Dec!A1. */
export class Union { constructor(areas) { this.areas = areas; } }
export class Lambda { constructor(params, body, ctx) { this.params = params; this.body = body; this.ctx = ctx; } }

export const FN = new Map();
/**
 * Registers a function. The signature has one letter per argument:
 * n number, k number but not TRUE or FALSE, s text, b true/false, v any single value, e any single value with errors passed on,
 * x anything as it is, a anything but calculated as an array, l not calculated yet.
 * "?" marks the start of the optional ones and "+" the start of the part that repeats.
 */
export const def = (names, sig, fn) => {
  const q = sig.replace('+', '').indexOf('?'), bare = sig.replace('?', ''), plus = bare.indexOf('+'), kinds = [...bare.replace('+', '')];
  const d = { kinds, min: q < 0 ? kinds.length : q, cycle: plus < 0 ? 0 : kinds.length - plus, fn };
  for (const n of names.split(' ')) FN.set(n, { ...d, name: n });
};
const kindAt = (d, i) => (i < d.kinds.length ? d.kinds[i] : d.cycle ? d.kinds[d.kinds.length - d.cycle + ((i - d.kinds.length) % d.cycle)] : null);

export const val = (f, x) => { try { return f(x); } catch (e) { if (e instanceof Err) return e; throw e; } };

/** Reduces a range or grid to one value, the way a plain (not array) formula does. */
export const scalar = (v, x) => {
  if (v instanceof Ref) {
    if (v.one) return x.book.get(v.s, v.r1, v.c1);
    if (v.c1 === v.c2 && x.r >= v.r1 && x.r <= v.r2) return x.book.get(v.s, x.r, v.c1);
    if (v.r1 === v.r2 && x.c >= v.c1 && x.c <= v.c2) return x.book.get(v.s, v.r1, x.c);
    return E.VALUE;
  }
  if (v instanceof Arr) v = v.d[0];
  if (typeof v === 'object' && v !== null && !(v instanceof Err)) return v instanceof Lambda ? E.CALC : E.VALUE;
  return v;
};
const checked = (r) => { if (typeof r === 'number' && !Number.isFinite(r)) throw E.NUM; return r; };
const wide = (v) => (v instanceof Ref && !v.one) || (v instanceof Arr && v.d.length > 1);
/** A plain formula still spreads over a typed-in list, as in SUM(COUNTIF(A:A,{"x","y"})), but not over a range. */
const spreads = (v, A) => (A ? wide(v) : v instanceof Arr && v.d.length > 1);
export const grid = (v, x) => (v instanceof Ref ? v.arr() : v instanceof Arr ? v : v instanceof Union ? grid(v.areas[0], x) : new Arr(1, 1, [v]));
/** Runs a single-value function over every cell of its grid arguments. */
export const lift = (vals, x, f) => {
  const g = vals.map((v) => (wide(v) ? grid(v, x) : scalar(v, x)));
  let rows = 1, cols = 1;
  for (const v of g) if (v instanceof Arr) { rows = Math.max(rows, v.rows); cols = Math.max(cols, v.cols); }
  x.book.tick(rows * cols);
  return Arr.make(rows, cols, (r, c) => { x.book.tick(1); try { return checked(f(...g.map((v) => (v instanceof Arr ? v.spread(r, c) : v)))); } catch (e) { if (e instanceof Err) return e; throw e; } });
};
const CONV = { n: num, k: strictNum, s: str, b: bool, v: (v) => { if (v instanceof Err) throw v; return v; }, e: (v) => v };

// Excel turns 1-0.9-0.1 into a clean 0, but only when that sum is the last step of the whole formula.
const add = (a, b) => { const r = a + b; return r !== 0 && a * b < 0 && Math.abs(r) < Math.abs(a) * 3.55e-15 ? 0 : r; };
export const power = (a, b) => { if (a === 0 && b === 0) throw E.NUM; if (a === 0 && b < 0) throw E.DIV0; const r = a ** b; if (b < 0 && Math.abs(r) === Infinity) throw E.DIV0; if (Number.isNaN(r)) { const n = 1 / b; if (Math.abs(n - Math.round(n)) < 1e-12 && Math.round(n) % 2) return -((-a) ** b); throw E.NUM; } return r; };
const OPS = {
  '+': (a, b) => num(a) + num(b), '-': (a, b) => num(a) - num(b), '*': (a, b) => num(a) * num(b),
  '/': (a, b) => { const x = num(a), y = num(b); if (y === 0) throw E.DIV0; return x / y; },
  '^': (a, b) => power(num(a), num(b)), '&': (a, b) => text(str(a) + str(b)), '++': (a, b) => add(num(a), num(b)), '--': (a, b) => add(num(a), -num(b)),
  '=': (a, b) => compare(a, b) === 0, '<>': (a, b) => compare(a, b) !== 0, '<': (a, b) => compare(a, b) < 0,
  '>': (a, b) => compare(a, b) > 0, '<=': (a, b) => compare(a, b) <= 0, '>=': (a, b) => compare(a, b) >= 0,
};

const bounds = (list) => {
  const areas = [];
  for (const v of list) {
    if (v instanceof Ref) areas.push(v); else if (v instanceof Union) areas.push(...v.areas); else throw isErr(v) ? v : E.VALUE;
  }
  if (areas.some((a) => a.s !== areas[0].s)) throw E.VALUE;
  return new Ref(areas[0].book, areas[0].s, Math.min(...areas.map((a) => a.r1)), Math.min(...areas.map((a) => a.c1)), Math.max(...areas.map((a) => a.r2)), Math.max(...areas.map((a) => a.c2)));
};

export const callLambda = (fn, args, x) => {
  if (!(fn instanceof Lambda)) throw isErr(fn) ? fn : E.VALUE;
  if (args.length > fn.params.length) throw E.VALUE;
  const depth = (x.depth ?? 0) + 1;
  if (depth > 400) throw E.NUM;
  x.book.tick(8);
  let env = fn.ctx.env;
  fn.params.forEach((n, i) => { env = { n, v: args[i] === undefined ? null : args[i], up: env }; });
  return fn.body({ ...fn.ctx, env, depth });
};

/** A defined name such as =$B1 means "column B, on my own row". */
const moved = (b, r, c) => { const R = (v, on) => (on ? (v + r) % (MAX_ROW + 1) : v), C = (v, on) => (on ? (v + c) % (MAX_COL + 1) : v), r1 = R(b.r1, b.rel & 1), r2 = R(b.r2, b.rel & 4), c1 = C(b.c1, b.rel & 2), c2 = C(b.c2, b.rel & 8); return { r1: Math.min(r1, r2), r2: Math.max(r1, r2), c1: Math.min(c1, c2), c2: Math.max(c1, c2) }; };

/** Tree node to function. `A` means array maths, `scope` holds the names made by LET and LAMBDA. */
const compile = (n, A, scope, book, sheet) => {
  const go = (m, mode = A, sc = scope) => compile(m, mode, sc, book, sheet);
  switch (n.t) {
    case 'num': case 'str': case 'bool': return () => n.v;
    case 'err': { const e = errOf(n.v); return () => e; }
    case 'nil': return () => null;
    case 'par': return go(n.x);
    case 'arr': { const g = Arr.of(n.rows.map((r) => r.map((v) => (v && typeof v === 'object' ? errOf(v.e) : v)))); return () => g; }
    case 'ref': {
      const b = n.box, ids = book.sheetIds(n.sheet, sheet);
      if (!ids) return () => E.REF;
      if (ids.length > 1) { const u = new Union(ids.map((s) => new Ref(book, s, b.r1, b.c1, b.r2, b.c2))); return () => u; }
      if (b.rel) return (x) => { const m = moved(b, x.r, x.c); return new Ref(book, ids[0], m.r1, m.c1, m.r2, m.c2); };
      const ref = new Ref(book, ids[0], b.r1, b.c1, b.r2, b.c2);
      return () => ref;
    }
    case 'tab': {
      const t = book.table(n, sheet);
      if (!t) return () => E.REF;
      if (t.row) return (x) => { if (x.r < t.box.r1 || x.r > t.box.r2) throw E.VALUE; return new Ref(book, t.s, x.r, t.box.c1, x.r, t.box.c2); };
      const ref = new Ref(book, t.s, t.box.r1, t.box.c1, t.box.r2, t.box.c2);
      return () => ref;
    }
    case 'name': {
      const id = fold(n.n);
      if (/^_xleta\./i.test(n.n)) { // SUM on its own, handed to BYROW or MAP
        const fnName = n.n.slice(7).toUpperCase().replace(/^_XLFN\./, ''), two = /^(?:PERCENTOF)$/.test(fnName), params = two ? ['a', 'b'] : ['a'], tree = { t: 'fn', n: fnName, a: params.map((p) => ({ t: 'name', n: p })) }, body = go(tree, true, params);
        return (x) => new Lambda(params, body, { ...x, env: null });
      }
      if (!n.sheet && scope.includes(id)) return (x) => { for (let e = x.env; e; e = e.up) if (e.n === id) return e.v; throw E.NAME; };
      const d = book.nameTree(n.n, n.sheet, sheet);
      if (!d) return () => E.NAME;
      return d.fn ?? (d.fn = d.busy ? () => E.NAME : ((d.busy = true), compile(d.tree, true, [], book, d.sheet)));
    }
    case 'range': { const l = go(n.l), r = go(n.r); return (x) => bounds([l(x), r(x)]); }
    case 'union': { const a = n.a.map((m) => go(m)); return (x) => { const areas = []; for (const f of a) { const v = f(x); if (v instanceof Ref) areas.push(v); else if (v instanceof Union) areas.push(...v.areas); else throw E.VALUE; } return new Union(areas); }; }
    case 'cross': {
      const l = go(n.l), r = go(n.r);
      return (x) => {
        const p = l(x), q = r(x);
        if (!(p instanceof Ref && q instanceof Ref)) throw isErr(p) ? p : isErr(q) ? q : E.VALUE;
        const r1 = Math.max(p.r1, q.r1), c1 = Math.max(p.c1, q.c1), r2 = Math.min(p.r2, q.r2), c2 = Math.min(p.c2, q.c2);
        if (p.s !== q.s || r1 > r2 || c1 > c2) throw E.NULL;
        return new Ref(book, p.s, r1, c1, r2, c2);
      };
    }
    case 'spill': { const f = go(n.x); return (x) => { const v = f(x); if (!(v instanceof Ref)) throw E.REF; return book.spill(v); }; }
    case 'at': { const f = go(n.x); return (x) => scalar(f(x), x); }
    case 'neg': case 'pct': {
      const f = go(n.x), g = n.t === 'neg' ? (v) => -num(v) : (v) => num(v) / 100;
      return (x) => { const v = f(x); return spreads(v, A) ? lift([v], x, g) : g(scalar(v, x)); };
    }
    case 'op': {
      // A1+A2+A3... is one long list, not a tower of calls, so thousands of terms are fine.
      const steps = []; let base = n;
      for (; base.t === 'op'; base = base.l) steps.push([OPS[base.o], base.r]);
      const first = go(base), rest = steps.reverse().map(([g, r]) => [g, go(r)]);
      return (x) => { let a = first(x); for (const [g, f] of rest) { const b = f(x); a = spreads(a, A) || spreads(b, A) ? lift([a, b], x, g) : checked(g(scalar(a, x), scalar(b, x))); } return a; };
    }
    case 'call': { const f = go(n.f), a = n.a.map((m) => go(m)); return (x) => callLambda(f(x), a.map((g) => val(g, x)), x); }
    case 'fn': break;
    default: throw new Unsupported(n.t);
  }
  const name = n.n, args = n.a;
  if (scope.includes(fold(name)) || (!FN.has(name) && !LAZY[name] && book.nameTree(name, null, sheet))) return go({ t: 'call', f: { t: 'name', n: name }, a: args });
  // An old rule: SUMPRODUCT and friends calculate lists by themselves, but not inside IF, IFERROR or CHOOSE.
  // Those need Ctrl+Shift+Enter, and Excel then marks the whole cell as an array.
  if (A === 'inside' && ['IF', 'IFERROR', 'IFNA', 'CHOOSE'].includes(name)) return compile(n, false, scope, book, sheet);
  if (LAZY[name]) return LAZY[name](args, go, A, scope);
  const d = FN.get(name);
  if (!d) throw new Unsupported(name);
  if (args.length < d.min || (!d.cycle && args.length > d.kinds.length)) return () => E.VALUE;
  const kinds = args.map((_, i) => kindAt(d, i)), subs = args.map((a, i) => go(a, A || (kinds[i] === 'a' && 'inside'))), count = args.length;
  return (x) => {
    const v = new Array(count);
    let many = false;
    for (let i = 0; i < count; i++) {
      const k = kinds[i], a = k === 'e' || k === 'x' || k === 'a' ? val(subs[i], x) : subs[i](x);
      if (k === 'x' || k === 'a') v[i] = args[i].t === 'nil' && d.blank && i >= d.min ? undefined : a;
      else if (spreads(a, A)) { v[i] = a; many = true; }
      else if (args[i].t === 'nil') { if (k === 'k' && i < d.min) throw E.NA; v[i] = d.blank && i >= d.min ? undefined : k === 'v' ? null : CONV[k](null); } else v[i] = CONV[k](scalar(a, x));
    }
    if (!many) { x.book.tick(1); return checked(d.fn.apply(x, v)); }
    const at = [], pick = [];
    v.forEach((a, i) => { if (kinds[i] !== 'x' && kinds[i] !== 'a') { at.push(i); pick.push(a); } });
    return lift(pick, x, (...one) => { const w = v.slice(); one.forEach((q, j) => { w[at[j]] = CONV[kinds[at[j]]](q); }); const r = d.fn.apply(x, w); return checked(r instanceof Arr ? r.d[0] : r instanceof Ref ? scalar(r, x) : r); });
  };
};

/** Runs a parsed formula in the place of a cell, for INDIRECT. */
export const evaluate = (tree, x) => compile(tree, false, [], x.book, x.s)(x);

const need = (args, lo, hi) => { if (args.length < lo || args.length > hi) return () => E.VALUE; return null; };
/** Functions that must not calculate every argument, or that create names. */
const LAZY = Object.assign(Object.create(null), {
  IF(args, go, A) {
    const bad = need(args, 1, 3); if (bad) return bad;
    const [c, a, b] = args.map((m) => go(m));
    return (x) => {
      const t = c(x);
      if (spreads(t, A)) return lift([t, a ? val(a, x) : true, b ? val(b, x) : false], x, (q, y, z) => (bool(q) ? y : z));
      return bool(scalar(t, x)) ? (a ? a(x) : true) : b ? b(x) : false;
    };
  },
  IFERROR: (args, go, A) => need(args, 1, 2) ?? guard(args, go, A, () => true),
  IFNA: (args, go, A) => need(args, 1, 2) ?? guard(args, go, A, (e) => e === E.NA),
  IFS(args, go, A) {
    if (args.length < 2 || args.length % 2) return () => E.NA;
    const f = args.map((m) => go(m));
    const step = (i, x) => {
      if (i >= f.length) throw E.NA;
      const t = f[i](x);
      if (A && wide(t)) return lift([t, val(f[i + 1], x), val((y) => step(i + 2, y), x)], x, (q, y, z) => (bool(q) ? y : z));
      return bool(scalar(t, x)) ? f[i + 1](x) : step(i + 2, x);
    };
    return (x) => step(0, x);
  },
  SWITCH(args, go, A) {
    if (args.length < 3) return () => E.VALUE;
    const f = args.map((m) => go(m)), last = args.length % 2 === 0 ? args.length - 1 : -1;
    const run = (v, x) => { for (let i = 1; i + 1 < f.length; i += 2) if (compare(v, scalar(f[i](x), x)) === 0) return f[i + 1](x); if (last > 0) return f[last](x); throw E.NA; };
    return (x) => { const v = f[0](x); return spreads(v, A) ? lift([v], x, (q) => scalar(run(q, x), x)) : run(scalar(v, x), x); };
  },
  CHOOSE(args, go, A) {
    if (args.length < 2) return () => E.VALUE;
    const f = args.map((m) => go(m));
    const pick = (k, x) => { const i = Math.trunc(num(k)); if (i < 1 || i >= f.length) throw E.VALUE; return f[i](x); };
    return (x) => {
      const k = f[0](x);
      if (!spreads(k, A)) return pick(scalar(k, x), x);
      const all = f.map((g, i) => (i ? val(g, x) : 0)); // CHOOSE({1,2},A:A,B:B) glues columns together
      const g = grid(k, x), parts = all.slice(1).map((v) => grid(v, x)), rows = Math.max(g.rows, ...parts.map((p) => p.rows)), cols = Math.max(g.cols, ...parts.map((p) => p.cols));
      return Arr.make(rows, cols, (r, c) => { const i = Math.trunc(num(g.spread(r, c))); return i < 1 || i > parts.length ? E.VALUE : parts[i - 1].spread(r, c); });
    };
  },
  LET(args, go, A, scope) {
    if (args.length < 3 || args.length % 2 === 0) return () => E.VALUE;
    const names = [], subs = [];
    let sc = scope;
    for (let i = 0; i + 1 < args.length; i += 2) {
      if (args[i].t !== 'name') return () => E.NAME;
      subs.push(go(args[i + 1], A, sc)); names.push(fold(args[i].n)); sc = [...sc, names[names.length - 1]];
    }
    const body = go(args[args.length - 1], A, sc);
    return (x) => { let y = x; subs.forEach((f, i) => { y = { ...y, env: { n: names[i], v: val(f, y), up: y.env } }; }); return body(y); };
  },
  LAMBDA(args, go, A, scope) {
    if (!args.length || args.slice(0, -1).some((a) => a.t !== 'name')) return () => E.VALUE;
    const params = args.slice(0, -1).map((a) => fold(a.n)), body = go(args[args.length - 1], true, [...scope, ...params]);
    return (x) => new Lambda(params, body, x);
  },
});
const guard = (args, go, A, when) => {
  const f = go(args[0]), g = args[1] ? go(args[1]) : () => null;
  return (x) => {
    const v = val(f, x);
    if (spreads(v, A)) return lift([v, val(g, x)], x, (a, b) => (isErr(a) && when(a) ? b ?? 0 : a));
    const s = scalar(v, x);
    return isErr(s) && when(s) ? g(x) ?? 0 : v;
  };
};
/** Newer functions read an empty argument as "use the default", older ones as 0. */
export const blankIsDefault = (names) => { for (const n of names.split(' ')) FN.get(n).blank = true; };
export const isFunction = (n) => FN.has(n) || n in LAZY;
export const functionNames = () => [...new Set([...FN.keys(), ...Object.keys(LAZY)])].sort();

/** Functions whose reach cannot be known before they run. */
export const REACHES = new Set(['INDIRECT', 'OFFSET']);
export const VOLATILE = new Set(['NOW', 'TODAY', 'RAND', 'RANDBETWEEN', 'RANDARRAY']);
const BUSY = Symbol('busy');
const MAX_FORMULAS = 250000;

export class Book {
  /**
   * `data.sheets` is a list of { name, cells } where cells maps "B4" to a value, or to { f: "A1*2", v: saved answer, a: "B4:B9" for array formulas }.
   * `data.names` maps a defined name to { f, sheet? }, `data.tables` lists Excel tables.
   */
  constructor(data, { limit = 3e8, time = 30000, strict = false } = {}) {
    this.limit = limit; this.time = time; this.strict = strict; this.work = 0; this.calls = 0; this.start = performance.now(); this.now = null;
    this.date1904 = !!data.date1904;
    this.sheets = []; this.byName = new Map(); this.maxRow = 0; this.maxCol = 0;
    this.formulas = []; this.issues = []; this.circular = new Set();
    this.names = data.names ?? []; this.tables = data.tables ?? []; this.trees = new Map();
    // Looked up by key: a workbook may hold a hundred thousand names.
    this.nameAt = new Map(); for (const d of this.names) { const id = fold(d.name); for (const k of [`${d.sheet ?? ''}|${id}`, `*|${id}`]) if (!this.nameAt.has(k)) this.nameAt.set(k, d); }
    this.tableAt = new Map(); for (const t of this.tables) { if (!this.tableAt.has(fold(t.name))) this.tableAt.set(fold(t.name), t); if (!this.tableAt.has(t.sheet)) this.tableAt.set(t.sheet, t); }
    data.sheets.forEach((s, i) => { this.byName.set(fold(s.name), i); this.sheets.push({ name: s.name, v: new Map(), f: new Map(), out: new Map(), keys: [], hidden: new Set(s.hiddenRows ?? []), filtered: new Set((s.hiddenRows ?? []).filter((r) => (s.filters ?? []).some((b) => r > b.r1 && r <= b.r2))) }); });
    data.sheets.forEach((s, i) => this.load(this.sheets[i], i, s.cells));
    for (const sh of this.sheets) sh.keys = [...new Set([...sh.v.keys(), ...sh.f.keys()])].sort((a, b) => a - b);
    this.plan();
  }

  load(sh, s, cells) {
    for (const [a1, raw] of cells instanceof Map ? cells : Object.entries(cells)) {
      const box = parseBox(a1);
      if (!box) continue;
      const key = keyOf(box.r1, box.c1);
      if (box.r1 > this.maxRow) this.maxRow = box.r1;
      if (box.c1 > this.maxCol) this.maxCol = box.c1;
      if (raw && typeof raw === 'object' && raw.f !== undefined) {
        const rec = { s, r: box.r1, c: box.c1, key, text: raw.f, saved: raw.v, fn: null, tree: null, deps: [], grid: null, box: raw.a ? parseBox(raw.a) : null };
        sh.f.set(key, rec); if (this.formulas.push(rec) > MAX_FORMULAS) throw new TooMuch('This workbook has more than 250,000 formulas');
      } else if (raw !== null && raw !== undefined) sh.v.set(key, raw && typeof raw === 'object' ? errOf(raw.e) : raw);
    }
    // The other cells of an array formula read their value from its first cell.
    for (const rec of this.formulas) if (rec.s === s && rec.box && !rec.from) {
      const b = rec.box;
      if ((b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1) > 2e5) { rec.box = null; continue; }
      for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) {
        const key = keyOf(r, c);
        if (key !== rec.key && !sh.f.has(key)) { sh.v.delete(key); sh.f.set(key, { from: rec, dr: r - rec.r, dc: c - rec.c, s, r, c, key }); if (r > this.maxRow) this.maxRow = r; if (c > this.maxCol) this.maxCol = c; }
      }
    }
  }

  /** Compiles every formula and works out an order, so a 50,000 row running total never recurses. */
  plan() {
    for (const rec of this.formulas) {
      try {
        rec.tree = parse(rec.text);
        const top = rec.tree.t === 'op' && (rec.tree.o === '+' || rec.tree.o === '-') ? { ...rec.tree, o: rec.tree.o + rec.tree.o } : rec.tree;
        rec.fn = compile(top, !!rec.box || rec.array === true, [], this, rec.s);
        this.deps(rec);
      } catch (e) {
        if (e instanceof TooMuch) throw e;
        const why = e instanceof Unsupported ? e.what : e instanceof RangeError ? 'too deep' : 'unreadable';
        rec.fn = null; rec.why = why;
        this.issues.push({ s: rec.s, r: rec.r, c: rec.c, why, formula: rec.text });
      }
    }
    this.order = [];
    const state = new Map();
    for (const first of this.formulas) {
      if (state.has(first)) continue;
      const stack = [[first, null, 0]];
      state.set(first, 1);
      while (stack.length) {
        const top = stack[stack.length - 1];
        top[1] ??= this.before(top[0]);
        if (top[2] < top[1].length) { const nx = top[1][top[2]++]; if (!state.has(nx)) { state.set(nx, 1); stack.push([nx, null, 0]); } } else { stack.pop(); this.order.push(top[0]); }
      }
    }
  }
  /** Boxes a formula reads, found without running it. */
  deps(rec) {
    const seen = new Set();
    const add = (tree, sheet) => visit(tree, (n) => {
      if (n.t === 'ref') { const ids = this.sheetIds(n.sheet, sheet); for (const s of ids ?? []) rec.deps.push({ s, ...(n.box.rel ? moved(n.box, rec.r, rec.c) : n.box) }); }
      else if (n.t === 'tab') { const t = this.table(n, sheet); if (t) rec.deps.push({ s: t.s, ...t.box, ...(t.row ? { r1: rec.r, r2: rec.r } : null) }); }
      else if (n.t === 'range') { // A1:INDEX(...) can reach further than its two ends
        const refs = [];
        visit(n, (m) => { if (m.t === 'ref') { const ids = this.sheetIds(m.sheet, sheet); if (ids) refs.push({ s: ids[0], ...m.box }); } });
        if (refs.length) rec.deps.push({ s: refs[0].s, r1: Math.min(...refs.map((b) => b.r1)), c1: Math.min(...refs.map((b) => b.c1)), r2: Math.max(...refs.map((b) => b.r2)), c2: Math.max(...refs.map((b) => b.c2)) });
      } else if (n.t === 'name' || n.t === 'fn') {
        if (n.t === 'fn') { if (REACHES.has(n.n)) rec.reaches = n.n === 'INDIRECT' || rec.reaches === 'INDIRECT' ? 'INDIRECT' : 'OFFSET'; if (VOLATILE.has(n.n)) rec.volatile = true; }
        const d = isFunction(n.n) ? null : this.nameTree(n.n, n.sheet ?? null, sheet);
        if (d && !seen.has(d)) { seen.add(d); add(d.tree, d.sheet); }
      }
    });
    add(rec.tree, rec.s);
    visit(rec.tree, (n) => { if (n.t === 'fn' && (n.n === 'SUBTOTAL' || n.n === 'AGGREGATE')) rec.sub = true; }); // other subtotals skip this cell
  }
  /** Formula cells inside the boxes that `rec` reads. */
  before(rec) {
    const out = new Set();
    for (const b of rec.deps) {
      const sh = this.sheets[b.s], area = (b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1);
      const add = (f) => { if (f) { f = f.from ?? f; if (f !== rec) out.add(f); } };
      if (area <= sh.f.size * 2 + 16) { this.tick(area); for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) add(sh.f.get(keyOf(r, c))); }
      else { this.tick(sh.f.size); for (const f of sh.f.values()) if (f.r >= b.r1 && f.r <= b.r2 && f.c >= b.c1 && f.c <= b.c2) add(f); }
    }
    return [...out];
  }

  /** Counts work and looks at the clock now and then, so no workbook can hang the page or the terminal. */
  tick(n) { this.work += n; if (this.work > this.limit) throw new TooMuch('This workbook needs too much calculating'); if ((++this.calls & 7) === 0 && performance.now() - this.start > this.time) throw new TooMuch('This workbook takes too long to calculate'); }

  sheetIds(name, own) {
    if (name === undefined || name === null) return [own];
    if (name[0] === '[') throw new Unsupported('another workbook');
    const one = this.byName.get(fold(name));
    if (one !== undefined) return [one];
    const i = name.indexOf(':');
    if (i > 0) { const a = this.byName.get(fold(name.slice(0, i))), b = this.byName.get(fold(name.slice(i + 1))); if (a !== undefined && b !== undefined) { const out = []; for (let s = Math.min(a, b); s <= Math.max(a, b); s++) out.push(s); return out; } }
    return null;
  }
  nameTree(name, sheetName, own) {
    if (sheetName?.[0] === '[') throw new Unsupported('another workbook');
    const s = sheetName ? this.byName.get(fold(sheetName)) : own, id = fold(name), k = `${s}|${id}`;
    if (this.trees.has(k)) return this.trees.get(k);
    const hit = this.nameAt.get(`${s}|${id}`) ?? this.nameAt.get(`|${id}`) ?? (sheetName ? this.nameAt.get(`*|${id}`) : undefined);
    let t = null;
    if (hit) { try { t = { tree: parse(hit.f, true), sheet: hit.sheet ?? own }; } catch { throw new Unsupported(`the name ${name}`); } }
    else { const table = !sheetName && this.tableAt.get(id); if (table) t = { tree: { t: 'tab', n: name, rows: null, from: null, to: null }, sheet: own }; }
    this.trees.set(k, t);
    return t;
  }
  table(n, own) {
    const t = this.tableAt.get(n.n ? fold(n.n) : own); // [@Col] means the table on this sheet
    if (!t) return null;
    const b = parseBox(t.ref);
    if (!b) return null;
    const head = t.headers ?? 1, foot = t.totals ?? 0, at = (c) => t.columns.findIndex((q) => fold(q) === fold(c));
    let c1 = b.c1, c2 = b.c2;
    if (n.from != null) { const i = at(n.from), j = at(n.to); if (i < 0 || j < 0) return null; c1 = b.c1 + Math.min(i, j); c2 = b.c1 + Math.max(i, j); }
    const rows = n.rows ?? ['data'];
    if (rows.includes('this')) return { s: t.sheet, row: true, box: { r1: b.r1 + head, r2: b.r2 - foot, c1, c2 } };
    let r1 = Infinity, r2 = -Infinity;
    const span = (a, z) => { r1 = Math.min(r1, a); r2 = Math.max(r2, z); };
    for (const k of rows) {
      if (k === 'all') span(b.r1, b.r2);
      else if (k === 'headers' && head) span(b.r1, b.r1 + head - 1);
      else if (k === 'totals' && foot) span(b.r2 - foot + 1, b.r2);
      else if (k === 'data') span(b.r1 + head, b.r2 - foot);
    }
    return r1 > r2 ? null : { s: t.sheet, box: { r1, r2, c1, c2 } };
  }

  get(s, r, c) {
    const sh = this.sheets[s], key = r * COLS + c;
    const k = sh.v.get(key);
    if (k !== undefined) return k;
    const o = sh.out.get(key);
    if (o !== undefined) { if (o === BUSY) { this.circular.add(`${s}|${key}`); return 0; } return o; }
    const f = sh.f.get(key);
    return f ? this.run(sh, f) : null;
  }
  run(sh, f) {
    if (f.from) {
      const g = f.from, root = this.get(f.s, g.r, g.c), a = g.grid;
      const v = a ? a.spread(f.dr, f.dc) ?? 0 : root;
      sh.out.set(f.key, v);
      return v;
    }
    if (!f.fn) { const v = f.saved && typeof f.saved === 'object' ? errOf(f.saved.e) : f.saved ?? E.NAME; sh.out.set(f.key, v); return v; }
    sh.out.set(f.key, BUSY);
    this.tick(1);
    let v;
    try {
      const x = { book: this, s: f.s, r: f.r, c: f.c, env: null };
      v = f.fn(x);
      f.grid = null;
      if (f.box) { if (v instanceof Ref && !v.one) v = v.arr(); if (v instanceof Arr) { f.grid = v; v = v.d[0]; } }
      v = scalar(v, x);
    } catch (e) {
      sh.out.delete(f.key);
      if (e instanceof RangeError && /call stack/i.test(e.message)) throw new TooMuch('This workbook is nested too deeply');
      if (!(e instanceof Err) && (this.strict || e instanceof TooMuch)) throw e;
      if (!(e instanceof Err)) { f.fn = null; f.why = 'a combination it does not know'; this.issues.push({ s: f.s, r: f.r, c: f.c, why: f.why, formula: f.text }); return this.run(sh, f); }
      v = e; f.grid = null;
    }
    if (v === null || v === undefined) v = 0;
    sh.out.set(f.key, v);
    return v;
  }
  /** A1#: the whole result of the array formula in A1. */
  spill(ref) {
    this.get(ref.s, ref.r1, ref.c1);
    const f = this.sheets[ref.s].f.get(keyOf(ref.r1, ref.c1)), root = f?.from ?? f;
    if (!root?.box) throw E.REF;
    return root.grid ?? new Ref(this, ref.s, root.r, root.c, root.r, root.c);
  }

  /** Changes input cells, then forgets every calculated value. */
  set(changes) {
    for (const { s, r, c, v } of changes) {
      const sh = this.sheets[s], key = keyOf(r, c);
      if (v === null || v === undefined || v === '') sh.v.delete(key); else { if (!sh.v.has(key) && !sh.f.has(key)) { let i = sh.keys.length; while (i > 0 && sh.keys[i - 1] > key) i--; sh.keys.splice(i, 0, key); if (r > this.maxRow) this.maxRow = r; if (c > this.maxCol) this.maxCol = c; } sh.v.set(key, v); }
    }
    this.reset();
  }
  reset() { for (const sh of this.sheets) sh.out.clear(); this.lookups = null; this.work = 0; this.start = performance.now(); this.circular.clear(); this.now = null; }
  calculate() { use1904(this.date1904); for (const f of this.order) { const sh = this.sheets[f.s]; if (!sh.out.has(f.key)) this.run(sh, f); } }
  label(s, r, c) { return `${this.sheets[s].name}!${toA1(r, c)}`; }
}
