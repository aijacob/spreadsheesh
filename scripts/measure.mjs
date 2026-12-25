// Recalculates every formula in a folder of workbooks and compares it with the answer Excel saved in the file.
// node scripts/measure.mjs <folder...> [--show 30] [--fn] [--slow]
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { readXlsx } from '../src/xlsx.js';
import { Book } from '../src/engine.js';
import { checkBook } from '../src/check.js';
import '../src/functions.js';

const args = process.argv.slice(2), opt = (n) => { const i = args.indexOf(n); return i < 0 ? null : args[i + 1]; };
const show = +(opt('--show') ?? 20), dirs = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--show' && args[i - 1] !== '--only');
const only = opt('--only');
// LibreOffice writes TRUE as 1 and mixes up error kinds when it converts an old .xls, so --converted ignores those two.
const converted = args.includes('--converted'), soft = (d) => converted && ((typeof d.got === 'boolean' && +d.got === d.want) || (/^#/.test(d.got) && /^#/.test(d.want)));
const files = [];
const walk = (p) => { if (statSync(p).isDirectory()) for (const f of readdirSync(p)) walk(join(p, f)); else if (['.xlsx', '.xlsm'].includes(extname(p).toLowerCase())) files.push(p); };
dirs.forEach(walk);
let compared = 0, same = 0, unsupported = 0, volatile = 0, failed = 0, withF = 0, slow = [];
const why = new Map(), errs = new Map(), missing = new Map();
for (const f of files) {
  const t0 = performance.now();
  try {
    const wb = readXlsx(new Uint8Array(readFileSync(f)));
    if (!wb.sheets.some((s) => [...s.cells.values()].some((v) => v?.f !== undefined))) continue;
    withF++;
    const book = new Book(wb); book.calculate();
    const r = checkBook(book);
    r.different = r.different.filter((d) => { if (!soft(d)) return true; r.same++; return false; });
    compared += r.compared; same += r.same; unsupported += r.skipped.unsupported; volatile += r.skipped.volatile;
    for (const i of book.issues) missing.set(i.why, (missing.get(i.why) ?? 0) + 1);
    for (const d of r.different) { const k = /[A-Z][A-Z0-9.]+(?=\()/.exec(d.formula.toUpperCase().replace(/_XLFN\.|_XLWS\./g, ''))?.[0] ?? 'plain'; if (!why.has(k)) why.set(k, []); why.get(k).push({ f, ...d }); }
  } catch (e) { failed++; const k = `${e.constructor.name}: ${e.message}`.slice(0, 110); if (!errs.has(k)) errs.set(k, []); errs.get(k).push(f); }
  const ms = performance.now() - t0; if (ms > 1500) slow.push([Math.round(ms), f]);
}
console.log(`${files.length} files, ${withF} with formulas, ${failed} unreadable\n${compared} formulas compared, ${same} match (${((same / compared) * 100).toFixed(3)}%), ${compared - same} differ, ${unsupported} frozen, ${volatile} skipped because they change by themselves`);
for (const [k, l] of [...errs].sort((a, b) => b[1].length - a[1].length)) console.log(`  ! ${l.length}x ${k}  e.g. ${l[0]}`);
console.log('not supported:', [...missing].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, n]) => `${k} ${n}`).join(', '));
console.log('slow:', slow.sort((a, b) => b[0] - a[0]).slice(0, 8).map(([m, f]) => `${m}ms ${f.split('/').pop()}`).join(', '));
const list = [...why].sort((a, b) => b[1].length - a[1].length).filter(([k]) => !only || k === only);
for (const [k, l] of list.slice(0, show)) { console.log(`\n${k} (${l.length})`); for (const d of l.slice(0, only ? 40 : 3)) console.log(`   ${d.f.split('/').pop()} ${d.at}  =${d.formula.slice(0, 120)}  got ${JSON.stringify(d.got)} want ${JSON.stringify(d.want)}`); }
