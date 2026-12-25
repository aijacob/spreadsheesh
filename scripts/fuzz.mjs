// Throws damaged workbooks and random formulas at the engine. Only polite refusals are allowed.
// node scripts/fuzz.mjs [rounds] [seed] [extra folders with .xlsx files]
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { open } from '../src/index.js';
import { functionNames } from '../src/functions.js';
import { FN } from '../src/engine.js';
import { Book } from '../src/engine.js';
import { zip, sheetOf } from '../test/make.js';

const rounds = +(process.argv[2] ?? 3000), seed = +(process.argv[3] ?? 1);
let s = seed >>> 0; const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, int = (n) => Math.floor(rnd() * n), pick = (a) => a[int(a.length)];
const polite = new Set(['NotReadable', 'TooMuch', 'TooBig']), bugs = new Map(); let slow = 0, slowest = 0;
const attempt = (what, fn) => { const t = performance.now(); try { fn(); } catch (e) { const ok = polite.has(e.constructor.name) || (e.constructor === Error && /zip|archive|declaration|password/i.test(e.message)); if (!ok) { const k = `${e.constructor.name}: ${e.message}`.slice(0, 90) + (e.stack?.split('\n')[1] ?? ''); if (!bugs.has(k)) bugs.set(k, what()); } } const ms = performance.now() - t; slowest = Math.max(slowest, ms); if (ms > 6000) { slow++; bugs.set(`SLOW ${Math.round(ms)} ms`, what()); } };

// 1. Damaged files: raw bytes, and XML parts changed inside a healthy archive
const files = []; const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.xls[xm]$/i.test(p) && statSync(p).size < 60000) files.push(p); } }; [new URL('../samples', import.meta.url).pathname, ...process.argv.slice(4)].forEach(walk);
const unzip = (b) => { const out = []; let e = b.length - 22; while (e > 0 && b.readUInt32LE(e) !== 0x06054b50) e--; let at = b.readUInt32LE(e + 16), n = b.readUInt16LE(e + 10); while (n-- > 0 && b.readUInt32LE(at) === 0x02014b50) { const nl = b.readUInt16LE(at + 28), name = b.toString('utf8', at + 46, at + 46 + nl), o = b.readUInt32LE(at + 42), cs = b.readUInt32LE(at + 20), m = b.readUInt16LE(at + 10), st = o + 30 + b.readUInt16LE(o + 26) + b.readUInt16LE(o + 28), raw = b.subarray(st, st + cs); out.push([name, m ? inflateRawSync(raw) : raw]); at += 46 + nl + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32); } return out; };
const bad = ['<', '>', '"', "'", '&', '/>', '</c>', '<c r="A1">', '<f>', '</f>', '<v>', '1e999', '-1', '99999999999', '\0', '\uffff', 'A1048577', 'XFE1', '$', '!', '=', '(', ')', ',', '{', '}', 't="s"', 's="99999"', '#REF!', '<![CDATA[', '<!--', 'SUM(A:A)', 'r="ZZZ9999999"', 'ref="A1:XFD1048576"', 't="array"', 't="shared" si="0"', 'NaN', '1E+308', '&#0;', '&#x110000;'];
const mangle = (text) => { let t = text; for (let k = 1 + int(4); k--;) { const i = int(t.length + 1), r = int(5); if (r === 0) t = t.slice(0, i) + pick(bad) + t.slice(i); else if (r === 1) t = t.slice(0, i) + t.slice(i + 1 + int(30)); else if (r === 2) { const j = int(t.length); t = t.slice(0, i) + t.slice(j, j + int(200)) + t.slice(i); } else if (r === 3) t = t.slice(0, i) + String.fromCharCode(int(0x3000)) + t.slice(i + 1); else t = t.replace(/\d+/g, (d) => (rnd() < 0.02 ? pick(['0', '-5', '1048576', '1e300', '999999', '.', '']) : d)); } return t; };
const parts = new Map();
for (let i = 0; i < rounds; i++) {
  const f = pick(files), b = readFileSync(f);
  if (rnd() < 0.3) { const c = Buffer.from(b); for (let k = 1 + int(12); k--;) c[int(c.length)] = int(256); const cut = rnd() < 0.2 ? c.subarray(0, int(c.length)) : c; attempt(() => `bytes of ${f} round ${i}`, () => { const w = open(cut, { time: 4000, limit: 3e7 }); w.check(); if (w.spec.outputs.length) { w.html(); w.calculator().run(); } }); continue; }
  if (!parts.has(f)) { try { parts.set(f, unzip(b)); } catch { parts.set(f, null); } }
  const p = parts.get(f); if (!p) continue;
  const xml = p.filter(([n]) => /\.(xml|rels)$/.test(n) && !/theme|docProps/.test(n)); if (!xml.length) continue; const hit = pick(xml)[0];
  attempt(() => `xml ${hit} of ${f} round ${i}`, () => { const w = open(zip(p.map(([n, d]) => [n, n === hit ? mangle(d.toString('utf8')) : d])), { time: 4000, limit: 3e7 }); w.check(); if (w.spec.outputs.length) { w.html(); const c = w.calculator(); c.run(); for (const q of c.inputs) c.run({ [q.id]: pick(['', '1', -1, '1e9', 'x', true, null, '2020-02-30']) }); } });
}
// 2. Random formulas with the right shape and the wrong contents
const names = functionNames(), leaf = () => pick([() => String(pick([0, 1, -1, 2, 0.5, 1e10, -3.7, 45000, 1e-9, 255, 1e308])), () => `"${pick(['', 'a', '5', '*', '?', '~', 'TRUE', '1/2/2020', '0.00', 'yyyy', 'x'.repeat(40), '>1', '<>', '#N/A', 'A1', 'Sheet1!B2:C3', 'R1C1'])}"`, () => pick(['TRUE', 'FALSE', '#N/A', '#DIV/0!', '']), () => pick(['A1', 'A1:A5', 'A1:C3', 'B:B', '2:3', 'Z99', '(A1,B2:B3)', 'A1:B2 B1:C3', 'nm', 'lam', 'nope', '#REF!']), () => pick(['{1,2,3}', '{1;2}', '{"a",TRUE;1,#N/A}', '-A1:A3', 'A1:A3*2', '_xlfn.LAMBDA(_xlpm.x,_xlpm.x)', '_xlfn.SEQUENCE(3,2)'])])();
const expr = (d) => { if (d <= 0 || rnd() < 0.25) return leaf(); if (rnd() < 0.2) return `(${expr(d - 1)})${pick(['+', '-', '*', '/', '^', '&', '=', '<', '>=', '<>'])}${expr(d - 1)}`; const n = pick(names), f = FN.get(n), lo = f?.min ?? 1, hi = f ? (f.cycle ? lo + 4 : f.kinds.length) : 4, k = rnd() < 0.05 ? int(9) : lo + int(hi - lo + 1); return `${n}(${Array.from({ length: k }, () => expr(d - 1)).join(',')})`; };
const seenFns = new Set();
for (let i = 0; i < rounds * 6; i++) {
  const f = expr(1 + int(3)); for (const m of f.matchAll(/([A-Z][A-Z0-9.]+)\(/g)) seenFns.add(m[1]);
  attempt(() => f, () => { const cells = { A1: 1, A2: 2.5, A3: 'x', A4: true, A5: -7, B1: 45000, B2: 'abc', B3: { e: '#N/A' }, C1: 0, C2: '', C3: 1e15, E1: { f, a: rnd() < 0.4 ? pick(['E1', 'E1:F3']) : undefined }, E9: { f: 'E1&""' } }; const b = new Book({ sheets: [{ name: 'Sheet1', cells }], names: [{ name: 'nm', f: 'Sheet1!$A$1:$A$3' }, { name: 'lam', f: 'LAMBDA(q,q+1)' }], tables: [] }, { time: 3000, limit: 2e7, strict: true }); b.calculate(); const v = b.get(0, 0, 4); const t = typeof v; if (!(v === null || t === 'string' || t === 'boolean' || (t === 'number' && Number.isFinite(v)) || v.code)) throw new TypeError(`strange value ${String(v)} (${v?.constructor?.name})`); if (t === 'string' && v.length > 32767) throw new TypeError('text too long'); });
}
void sheetOf;
console.log(`${rounds} damaged files from ${files.length} originals, ${rounds * 6} random formulas using ${seenFns.size} of ${names.length} functions, seed ${seed}. Slowest ${Math.round(slowest)} ms.`);
for (const [k, w] of bugs) console.log(`\nBUG ${k}\n    ${String(w).slice(0, 300)}`);
console.log(bugs.size ? `\n${bugs.size} different problems` : 'No crash, no hang, no strange value.');
process.exitCode = bugs.size ? 1 : 0;
