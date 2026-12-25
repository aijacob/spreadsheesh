// Formula text to a syntax tree. Hand written, no eval: a workbook is always data, never code.
import { colName, parseBox, MAX_ROW, MAX_COL } from './a1.js';

export class BadFormula extends Error {}

const NAME = '[\\p{L}_\\\\][\\p{L}\\p{N}_.\\\\?]*';
const re = (s) => new RegExp(s, 'uy');
const RX = {
  space: re('[ \\n\\r\\t\\u00a0]+'),
  str: re('"((?:[^"]|"")*)"'),
  err: re('#(?:NULL!|DIV/0!|VALUE!|REF!|NAME\\?|NUM!|N/A|GETTING_DATA|SPILL!|CALC!)'),
  sheet: re("(?:'((?:[^']|'')+)'|((?:\\[\\d+\\])?[\\p{L}\\p{N}_.]+(?::[\\p{L}\\p{N}_.]+)?|\\[\\d+\\]))!"),
  box: re('\\$?[A-Za-z]{1,3}\\$?[1-9]\\d{0,6}(?::\\$?[A-Za-z]{1,3}\\$?[1-9]\\d{0,6})?(?![\\p{L}\\p{N}_.(\\[])'),
  cell: re('\\$?[A-Za-z]{1,3}\\$?[1-9]\\d{0,6}(?![\\p{L}\\p{N}_.(\\[])'),
  cols: re('\\$?[A-Za-z]{1,3}:\\$?[A-Za-z]{1,3}(?![\\p{L}\\p{N}_.(])'),
  rows: re('\\$?[1-9]\\d{0,6}:\\$?[1-9]\\d{0,6}(?![\\p{L}\\p{N}_.(])'),
  num: re('(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?'),
  fn: re(`(${NAME})\\(`),
  name: re(NAME),
  op: re('<=|>=|<>|[-+*/^&=<>%,;:(){}@#]'),
};

/** Splits a formula into tokens that remember where they were, so shared formulas can be moved. */
export const tokens = (src) => {
  if (src.length > 16384) throw new BadFormula('formula is too long');
  const out = [];
  let i = 0;
  const hit = (k) => { RX[k].lastIndex = i; return RX[k].exec(src); };
  const push = (k, m, more) => { out.push({ k, s: i, e: i + m[0].length, v: m[0], ...more }); i += m[0].length; };
  while (i < src.length) {
    let m;
    if ((m = hit('space'))) push('space', m);
    else if ((m = hit('str'))) push('str', m, { v: m[1].replace(/""/g, '"') });
    else if ((m = hit('err'))) push('err', m);
    else if (out[out.length - 1]?.k !== 'sheet' && (m = hit('sheet'))) push('sheet', m, { v: m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2] });
    else if ((m = hit('box')) || (m = hit('cell')) || (m = hit('cols')) || (m = hit('rows'))) push('box', m);
    else if ((m = hit('num'))) push('num', m);
    else if ((m = hit('fn'))) push('fn', m, { v: m[1].toUpperCase().replace(/^_XLFN\.|^_XLUDF\./, '').replace(/^_XLWS\.|^_XLPM\./, '') });
    else if ((m = hit('name'))) push('name', m);
    else if (src[i] === '[') {
      let d = 0, j = i;
      for (; j < src.length; j++) { if (src[j] === "'") j++; else if (src[j] === '[') d++; else if (src[j] === ']' && --d === 0) break; }
      if (d) throw new BadFormula('unbalanced [');
      push('tab', [src.slice(i, j + 1)]);
    } else if ((m = hit('op'))) push('op', m);
    else throw new BadFormula(`unexpected ${JSON.stringify(src[i])}`);
  }
  return out;
};

/** Moves the relative references of a shared formula by some rows and columns. */
export const shift = (src, dr, dc) => {
  let out = '', at = 0;
  for (const t of tokens(src)) {
    if (t.k !== 'box') continue;
    const moved = t.v.split(':').map((p) => {
      const m = /^(\$?)([A-Za-z]*)(\$?)(\d*)$/.exec(p);
      let [, a, col, b, row] = m;
      if (!col) { b = a || b; a = ''; } // a row range such as $2:5
      let bad = false;
      if (col && !a) { let c = 0; for (const ch of col) c = c * 26 + (ch.charCodeAt(0) & 31); c = (((c - 1 + dc) % (MAX_COL + 1)) + MAX_COL + 1) % (MAX_COL + 1); col = colName(c); }
      if (row && !b) row = String(((((+row - 1 + dr) % (MAX_ROW + 1)) + MAX_ROW + 1) % (MAX_ROW + 1)) + 1);
      return bad ? '#REF!' : a + col + b + row;
    }).join(':');
    out += src.slice(at, t.s) + moved; at = t.e;
  }
  return out + src.slice(at);
};

const LEVEL = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 };
const MAX_DEPTH = 160; // Excel allows 64 nested functions

const parseTab = (raw) => {
  // [Col], [@Col], [#All], [[#This Row],[A]:[B]] and friends
  const clean = (s) => s.replace(/'(.)/gs, '$1');
  let body = raw.slice(1, -1).trim();
  const out = { rows: null, from: null, to: null };
  const row = (s) => { const k = s.toLowerCase(); out.rows = [...(out.rows ?? []), k === '#this row' ? 'this' : k === '#headers' ? 'headers' : k === '#totals' ? 'totals' : k === '#all' ? 'all' : 'data']; };
  if (body[0] === '@') { out.rows = ['this']; body = body.slice(1).trim(); if (!body) return out; }
  if (body[0] !== '[') { if (body[0] === '#') row(body); else if (body) out.from = out.to = clean(body); return out; }
  const parts = [];
  let i = 0;
  while (i < body.length) {
    if (body[i] !== '[') { parts.push(body[i++]); continue; }
    let j = i + 1;
    for (; j < body.length && body[j] !== ']'; j++) if (body[j] === "'") j++;
    parts.push({ s: body.slice(i + 1, j) }); i = j + 1;
  }
  let span = false;
  for (const p of parts) {
    if (p === ':') span = true;
    else if (typeof p === 'object') {
      if (p.s[0] === '#') row(p.s);
      else if (span) { out.to = clean(p.s); span = false; } else out.from = out.to = clean(p.s);
    }
  }
  return out;
};

/** Which edges of a reference move with the cell: 1 top, 2 left, 4 bottom, 8 right. Only defined names need to know. */
const relative = (v) => { const p = v.split(':').map((q) => /^(\$?)([A-Za-z]*)(\$?)(\d*)$/.exec(q)), one = (m) => { const col = !!m[2], row = !!m[4]; return (row && !(col ? m[3] : m[1]) ? 1 : 0) | (col && !m[1] ? 2 : 0); }, a = one(p[0]), b = p[1] ? one(p[1]) : a; return a | (b << 2); };

export const parse = (src, moves = false) => {
  const ts = tokens(src.replace(/^\s*=/, ''));
  let i = 0, depth = 0;
  const skip = () => { while (ts[i]?.k === 'space') i++; };
  const isOp = (v) => ts[i]?.k === 'op' && ts[i].v === v;
  const eat = (v) => { skip(); if (isOp(v)) { i++; return true; } return false; };
  const need = (v) => { if (!eat(v)) throw new BadFormula(`expected ${v}`); };

  const args = () => {
    const a = [];
    skip();
    if (eat(')')) return a;
    for (;;) {
      skip();
      a.push(isOp(',') || isOp(';') || isOp(')') ? { t: 'nil' } : expr(1));
      if (eat(')')) return a;
      if (!eat(',') && !eat(';')) throw new BadFormula('expected , or )');
      if (a.length > 255) throw new BadFormula('too many arguments');
    }
  };
  const constant = () => {
    skip();
    let sign = 1;
    while (isOp('-') || isOp('+')) { if (ts[i].v === '-') sign = -sign; i++; skip(); }
    const t = ts[i++];
    if (t?.k === 'num') return sign * +t.v;
    if (t?.k === 'str') return t.v;
    if (t?.k === 'err') return { e: t.v.toUpperCase() };
    if (t?.k === 'name' && /^(true|false)$/i.test(t.v)) return /^t/i.test(t.v);
    throw new BadFormula('bad constant in { }');
  };
  const primary = () => {
    skip();
    const t = ts[i++];
    if (!t) throw new BadFormula('formula ends too early');
    if (t.k === 'num') return { t: 'num', v: +t.v };
    if (t.k === 'str') return { t: 'str', v: t.v };
    if (t.k === 'err') return { t: 'err', v: t.v.toUpperCase() };
    if (t.k === 'sheet') {
      const n = ts[i++];
      if (n?.k === 'box') return { t: 'ref', sheet: t.v, box: boxOf(n.v) };
      if (n?.k === 'name') return { t: 'name', sheet: t.v, n: n.v };
      if (n?.k === 'err') return { t: 'err', v: '#REF!' };
      if (n?.k === 'fn') { args(); return { t: 'fn', n: `[EXTERNAL].${n.v}`, a: [] }; }
      throw new BadFormula('sheet name without a cell');
    }
    if (t.k === 'box') return { t: 'ref', box: boxOf(t.v) };
    if (t.k === 'fn') return { t: 'fn', n: t.v, a: args() };
    if (t.k === 'tab') return { t: 'tab', n: null, ...parseTab(t.v) };
    if (t.k === 'name') {
      if (ts[i]?.k === 'tab') return { t: 'tab', n: t.v, ...parseTab(ts[i++].v) };
      if (/^true$/i.test(t.v)) return { t: 'bool', v: true };
      if (/^false$/i.test(t.v)) return { t: 'bool', v: false };
      return { t: 'name', n: t.v.replace(/^_xlpm\./i, '') };
    }
    if (t.v === '(') {
      const list = [expr(1)];
      while (eat(',')) list.push(expr(1)); // (A1,B2) is a union of areas
      need(')');
      return list.length === 1 ? { t: 'par', x: list[0] } : { t: 'union', a: list };
    }
    if (t.v === '{') {
      const rows = [[]];
      for (;;) {
        rows[rows.length - 1].push(constant());
        if (eat(',')) continue;
        if (eat(';')) { rows.push([]); continue; }
        need('}');
        if (rows.some((r) => r.length !== rows[0].length)) throw new BadFormula('uneven { }');
        return { t: 'arr', rows };
      }
    }
    if (t.v === '@') return { t: 'at', x: refExpr() };
    throw new BadFormula(`unexpected ${t.v}`);
  };
  const boxOf = (v) => { const b = parseBox(v.replace(/\$/g, '')); if (!b) throw new BadFormula(`bad reference ${v}`); if (moves) b.rel = relative(v); return b; };
  const isRefLike = (n) => ['ref', 'name', 'tab', 'fn', 'par', 'range', 'union', 'cross'].includes(n.t);
  const startsRef = () => { const t = ts[i]; return t && (['box', 'sheet', 'name', 'fn', 'tab'].includes(t.k) || (t.k === 'op' && t.v === '(')); };
  const refExpr = () => {
    let l = primary();
    for (;;) {
      if (isOp('#')) { i++; l = { t: 'spill', x: l }; continue; }
      if (l.t === 'fn' && isOp('(')) { i++; l = { t: 'call', f: l, a: args() }; continue; }
      if (isOp(':')) { i++; l = { t: 'range', l, r: primary() }; continue; }
      if (ts[i]?.k === 'space' && isRefLike(l)) {
        const at = i; skip();
        if (isOp(':')) { i++; l = { t: 'range', l, r: primary() }; continue; }
        if (startsRef()) { l = { t: 'cross', l, r: primary() }; continue; }
        i = at;
      }
      return l;
    }
  };
  const unary = () => {
    skip();
    if (++depth > MAX_DEPTH) throw new BadFormula('nested too deeply');
    let x;
    if (eat('-')) x = { t: 'neg', x: unary() };
    else if (eat('+')) x = unary();
    else { x = refExpr(); while (eat('%')) x = { t: 'pct', x }; }
    depth--;
    return x;
  };
  const expr = (min) => {
    if (++depth > MAX_DEPTH) throw new BadFormula('nested too deeply');
    let l = unary();
    for (;;) {
      skip();
      const t = ts[i], p = t?.k === 'op' ? LEVEL[t.v] : 0;
      if (!p || p < min) break;
      i++;
      l = { t: 'op', o: t.v, l, r: expr(p + 1) };
    }
    depth--;
    return l;
  };
  const tree = expr(1);
  skip();
  if (i < ts.length) throw new BadFormula(`unexpected ${ts[i].v}`);
  return tree;
};

/** Visits every node of a tree. */
export const visit = (n, fn) => {
  const stack = [n];
  while (stack.length) {
    const x = stack.pop();
    if (!x || typeof x !== 'object') continue;
    fn(x);
    if (x.a) stack.push(...x.a);
    if (x.l) stack.push(x.l);
    if (x.r) stack.push(x.r);
    if (x.x) stack.push(x.x);
    if (x.f && typeof x.f === 'object') stack.push(x.f);
  }
};
