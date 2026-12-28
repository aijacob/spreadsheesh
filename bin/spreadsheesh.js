#!/usr/bin/env node
import { closeSync, constants, existsSync, readFileSync, statSync, writeFileSync, lstatSync, openSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { open, embedCode, isColor, clean, functionNames } from '../src/index.js';
import { buildModule, buildTypes } from '../src/module.js';
import { createServer } from '../src/mcp.js';
import { showInput } from '../src/calculator.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const HELP = `spreadsheesh ${version}  turns a spreadsheet into a web calculator

  spreadsheesh quote.xlsx                     make quote.html
  spreadsheesh quote.xlsx --set "Pages=20"    calculate here and print the results
  spreadsheesh fields quote.xlsx              show the inputs and results it found
  spreadsheesh check quote.xlsx               compare every formula with Excel's own answers
  spreadsheesh solve quote.xlsx --goal "Total price=9000" --by Pages
  spreadsheesh js quote.xlsx                  make quote.mjs and quote.d.mts, a plain function
  spreadsheesh mcp quote.xlsx                 run an MCP server, so AI agents can use the workbook

Choosing cells
  --in C5,C6          the cells people type into (found for you if left out)
  --out C21,C22       the cells with the answers; the first one is shown big
  --main C21          which answer is shown big

The page
  -o, --output FILE   where to save it
  --title TEXT        heading of the calculator
  --color "#1238d6"   accent colour
  --theme THEME       light, dark or auto
  --no-chart          leave out the what-if chart
  --no-credit         leave out the "Made with spreadsheesh" line
  --embed             also print the code for another website

Results
  --set "NAME=VALUE"  set an input by label, id or cell; can be repeated
  --get NAME          print only this result; can be repeated
  --json              print JSON

  --force             replace a file that spreadsheesh did not make
  --anyway            build even if a result cannot be trusted
  -h, --help          this text        -v, --version`;

const out = process.stdout, color = out.isTTY && !process.env.NO_COLOR, paint = (c) => (s) => (color ? `\u001b[${c}m${s}\u001b[0m` : s), bold = paint('1'), dim = paint('2'), green = paint('32'), red = paint('31'), yellow = paint('33');
const say = (s = '') => out.write(`${s}\n`);
class Usage extends Error {}
const COMMANDS = ['build', 'fields', 'check', 'solve', 'js', 'mcp', 'functions'];
const some = (a, n = 4) => (a.length > n ? [...a.slice(0, n), `${a.length - n} more`] : a).join(', ');

const readBook = (file) => { try { return readFileSync(file); } catch (e) { throw new Usage(`${clean(file, 300)} could not be read (${e.code}).${['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? ' If it is open in Excel, close it and try again.' : ''}`); } };
const main = () => {
  let args;
  try { args = parseArgs({ allowPositionals: true, options: { in: { type: 'string' }, out: { type: 'string' }, main: { type: 'string' }, output: { type: 'string', short: 'o' }, title: { type: 'string' }, color: { type: 'string' }, theme: { type: 'string' }, 'no-chart': { type: 'boolean' }, 'no-credit': { type: 'boolean' }, embed: { type: 'boolean' }, set: { type: 'string', multiple: true }, get: { type: 'string', multiple: true }, goal: { type: 'string' }, by: { type: 'string' }, json: { type: 'boolean' }, force: { type: 'boolean' }, anyway: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' } } }); } catch (e) { throw new Usage(e.message); }
  const { values: o, positionals: p } = args;
  if (o.version) return say(version);
  if (o.help || !p.length) return say(HELP);
  const cmd = COMMANDS.includes(p[0]) && !(p.length === 1 && existsSync(p[0])) ? p.shift() : 'build';
  if (cmd === 'functions') return say(functionNames().join('\n'));
  if (!p.length) throw new Usage(`Which workbook? For example: spreadsheesh ${cmd} quote.xlsx`);
  if (p.length > 1 && cmd !== 'mcp') throw new Usage('One workbook at a time, please.');
  if (o.color && !isColor(o.color)) throw new Usage('--color needs a colour like "#1238d6".');
  if (o.theme && !['light', 'dark', 'auto'].includes(o.theme)) throw new Usage('--theme is light, dark or auto.');
  const cells = (s) => s?.split(',').map((c) => c.trim()).filter(Boolean);
  const load = (file) => {
    const st = existsSync(file) ? statSync(file) : null;
    if (!st) throw new Usage(`There is no file called ${clean(file, 200)}.`);
    if (!st.isFile()) throw new Usage(`${clean(file, 200)} is not a file.`);
    if (st.size > 100e6) throw new Usage(`${clean(file, 200)} is larger than 100 MB.`);
    return open(readBook(file), { inputs: cells(o.in), outputs: cells(o.out), main: o.main, title: o.title && clean(o.title, 90) });
  };
  const pretty = (file) => clean(basename(file).replace(/\.xls[xm]$/i, '').replace(/[-_]+/g, ' '), 90);

  if (cmd === 'mcp') {
    const books = p.map((file) => { let seen = null, kept = null; return { name: basename(file).replace(/\.[^.]+$/, ''), load: () => { const at = statSync(file).mtimeMs; if (at !== seen) { const w = load(file); trust(w, o); if (!w.data.title) w.data.title = pretty(file); kept = { data: w.data, calculator: w.calculator() }; seen = at; } return kept; } }; });
    for (const b of books) b.load();
    const handle = createServer(books, { version }); let rest = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (d) => { rest += d; let i; while ((i = rest.indexOf('\n')) >= 0) { const l = rest.slice(0, i).trim(); rest = rest.slice(i + 1); if (l) { const r = handle(l); if (r) out.write(`${JSON.stringify(r)}\n`); } } if (rest.length > 4 << 20) { process.stderr.write('A message without an end arrived. Closing.\n'); process.exit(1); } });
    process.stdin.on('end', () => process.exit(0));
    process.stderr.write(`spreadsheesh is serving ${books.length === 1 ? 'one workbook' : `${books.length} workbooks`} over MCP.\n`);
    return undefined;
  }

  const file = p[0], w = load(file);
  if (cmd === 'check') {
    const r = w.check();
    if (o.json) say(JSON.stringify(r, null, 2));
    else {
      say(`${bold(clean(basename(file)))}  ${r.formulas} formulas`);
      if (!r.compared) say(yellow('  This file has no saved answers to compare with. Open it in Excel, save it, and try again.'));
      else say(r.same === r.compared ? green(`  All ${r.compared} compared formulas give the answer that ${r.savedBy} saved.`) : red(`  ${r.compared - r.same} of ${r.compared} give a different answer.`));
      for (const d of r.different.slice(0, 20)) say(`  ${clean(d.at)}  ${dim(`=${clean(d.formula, 90)}`)}\n    here ${clean(String(d.got), 60)}, ${r.savedBy} saved ${clean(String(d.want), 60)}`);
      if (r.different.length > 20) say(dim(`  and ${r.different.length - 20} more`));
      const why = new Map(); for (const u of r.unsupported) why.set(u.why, (why.get(u.why) ?? 0) + 1);
      for (const [k, n] of why) say(yellow(`  ${n} ${n === 1 ? 'formula uses' : 'formulas use'} ${clean(k, 60)}, which is not supported. The saved value is used.`));
      if (r.skipped.volatile) say(dim(`  ${r.skipped.volatile} change by themselves (TODAY, RAND) and were not compared.`));
      if (r.skipped.circular) say(yellow(`  ${r.skipped.circular} go round in a circle.`));
    }
    process.exitCode = r.different.length ? 1 : 0;
    return undefined;
  }
  if (!w.spec.outputs.length) throw new Usage('No result was found in this workbook. Say which cells hold the answers, for example --out C21.');
  const c = w.calculator(), name = (f) => `${clean(w.wb.sheets[f.s].name, 40)}!${f.cell}`;
  if (cmd === 'fields') {
    if (o.json) return say(JSON.stringify({ title: w.data.title, inputs: w.data.inputs, outputs: w.data.outputs, report: w.report }, null, 2));
    const line = (f, v) => `  ${name(f).padEnd(18)} ${f.label.padEnd(34)} ${v}`;
    say(bold('Inputs')); for (const f of c.inputs) say(line(f, `${showInput(f, f.value)}${f.type === 'percent' ? '%' : f.after ? ` ${f.after}` : ''}${f.options ? dim(`  ${some(f.options.map((q) => clean(String(q), 24)), 5)}`) : ''}`)); if (!c.inputs.length) say(dim('  none found, use --in'));
    say(bold('Results')); for (const r of c.run().results) say(line(c.outputs.find((f) => f.id === r.id), `${clean(r.text ?? r.error, 60)}${r.main ? dim('  shown big') : ''}`));
    return undefined;
  }
  const split = (s, what) => { const i = s.indexOf('='); if (i < 1) throw new Usage(`Write ${what} like "Name=value".`); return [s.slice(0, i).trim(), s.slice(i + 1).trim()]; };
  const answers = {}; for (const s of o.set ?? []) { const [k, v] = split(s, '--set'), f = c.find(c.inputs, k); if (!f) throw new Usage(`There is no input called ${clean(k)}. There is: ${some(c.inputs.map((q) => q.label), 12)}.`); answers[f.id] = v; }
  if (cmd === 'solve') {
    if (!o.goal || !o.by) throw new Usage('Say what to reach and what may change: --goal "Total price=9000" --by Pages');
    const [k, v] = split(o.goal, '--goal'), res = c.find(c.outputs, k), inp = c.find(c.inputs, o.by), target = Number(v.replace(/[, ]/g, ''));
    if (!res) throw new Usage(`There is no result called ${clean(k)}.`); if (!inp) throw new Usage(`There is no input called ${clean(o.by)}.`); if (!Number.isFinite(target)) throw new Usage('The goal needs a number.');
    const base = c.run(answers); if (!base.ok) throw new Usage(Object.entries(base.errors).map(([q, e]) => `${clean(q)}: ${e}`).join('\n')); trust(w, o);
    const x = c.solve(res.id, target, inp.id, base.values);
    if (o.json) say(JSON.stringify({ found: x !== null, input: inp.id, value: x }));
    else say(x === null ? `No value of ${inp.label} gives ${res.label} = ${target}.` : `${bold(inp.label)}  ${showInput(inp, x)}${inp.type === 'percent' ? '%' : ''}`);
    process.exitCode = x === null ? 1 : 0;
    return undefined;
  }
  if (o.set || o.get || (o.json && cmd === 'build')) {
    trust(w, o);
    const r = c.run(answers); if (!r.ok) throw new Usage(Object.entries(r.errors).map(([k, e]) => `${c.inputs.find((f) => f.id === k)?.label ?? clean(k)}: ${e}`).join('\n'));
    const want = (o.get ?? []).map((g) => { const f = c.find(c.outputs, g); if (!f) throw new Usage(`There is no result called ${clean(g)}. There is: ${some(c.outputs.map((q) => q.label), 12)}.`); return f.id; }), list = want.length ? r.results.filter((q) => want.includes(q.id)) : r.results;
    if (o.json) say(JSON.stringify(Object.fromEntries(list.map((q) => [q.id, q.value])), null, 2));
    else if (want.length === 1) say(clean(list[0].text ?? list[0].error, 300));
    else for (const q of list) say(`${q.label.padEnd(34)} ${q.main ? bold(clean(q.text ?? q.error, 200)) : clean(q.text ?? q.error, 200)}`);
    return undefined;
  }

  trust(w, o);
  if (!w.data.title) w.data.title = pretty(file);
  const ext = cmd === 'js' ? '.mjs' : '.html', to = resolve(o.output ?? join(dirname(file), `${basename(file).replace(/\.[^.]+$/, '')}${ext}`));
  const write = (path, text, mark) => {
    if (existsSync(path) || isLink(path)) { if (isLink(path) || !statSync(path).isFile()) throw new Usage(`${clean(path, 300)} is not an ordinary file.`); if (!o.force && !readFileSync(path, 'utf8').slice(0, 3000).includes(mark)) throw new Usage(`${clean(path, 300)} is already there and spreadsheesh did not make it. Add --force to replace it.`); }
    // A link that appears between the check and the write is not followed either.
    let fd; try { fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | (constants.O_NOFOLLOW ?? 0), 0o644); writeFileSync(fd, text); } catch (e) { throw new Usage(`${clean(path, 300)} could not be written (${e.code}).`); } finally { if (fd !== undefined) closeSync(fd); }
    say(`${green('Saved')} ${bold(clean(path, 300))}  ${dim(`${Math.ceil(Buffer.byteLength(text) / 1024)} KB`)}`);
  };
  // Two names can mean one file: hard links, and capitals on Mac and Windows.
  const same = (q) => { try { const x = statSync(file, { bigint: true }), y = statSync(q, { bigint: true }); return x.ino === y.ino && x.dev === y.dev; } catch { return false; } };
  if (resolve(file) === to || same(to)) throw new Usage('That would replace the workbook itself.');
  if (cmd === 'js') { write(to, buildModule(w.data), 'spreadsheesh'); write(to.replace(/\.m?js$/, '') + '.d.mts', buildTypes(w.data), 'Types for the calculator'); } else write(to, w.html({ accent: o.color, theme: o.theme, chart: !o['no-chart'], credit: !o['no-credit'] }), 'content="spreadsheesh"');
  const r = w.report;
  say(`  ${c.inputs.length} inputs, ${c.outputs.length} results${r.compared ? `, ${r.same} of ${r.compared} formulas match what ${r.savedBy} saved` : ''}`);
  for (const s of r.sheets.filter((q) => q.hidden)) say(yellow(`  The hidden sheet ${clean(s.name, 40)} is needed: ${s.cells} of its cells can be read by anyone who opens the file.`));
  for (const n of r.notes.slice(0, 2)) say(yellow(`  ${clean(n.at)} uses ${n.why}, so ${n.why === 'INDIRECT' ? 'the whole workbook is' : 'the whole sheet it points at is'} included.`));
  if (r.leftSheets.length) say(dim(`  Left out: ${some(r.leftSheets.map((n) => clean(n, 40)))}`));
  if (!r.compared && r.formulas) say(yellow('  The file has no saved answers, so nothing could be compared.'));
  if (o.embed) say(`\n${embedCode('https://example.com/' + encodeURIComponent(basename(to)), w.data.title)}`);
  return undefined;
};
const isLink = (p) => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };
/** A wrong number is worse than no calculator, so results that cannot be trusted stop everything. */
const trust = (w, o) => {
  const bad = w.report.problems.filter((q) => q.why !== 'not-formula');
  if (!bad.length || o.anyway) return;
  const why = (q) => (q.why === 'unsupported' ? `depends on ${some(q.detail.map((d) => clean(d, 40)))}, which cannot be calculated` : q.why === 'different' ? `does not match the file: ${q.detail.map((d) => `${clean(d.at)} gives ${clean(String(d.got), 30)}, ${w.report.savedBy} saved ${clean(String(d.want), 30)}`).join('; ')}` : 'goes round in a circle');
  throw new Usage(`${bad.map((q) => `${q.label} ${why(q)}.`).join('\n')}\nChoose other results with --out, or add --anyway if you know better.`);
};

process.stdout.on('error', (e) => { if (e.code === 'EPIPE') process.exit(0); throw e; });
try { main(); } catch (e) {
  if (e instanceof Usage || ['NotReadable', 'TooMuch', 'TooBig'].includes(e?.constructor?.name)) process.stderr.write(`${red('spreadsheesh:')} ${e.message}\n`);
  else process.stderr.write(`${red('spreadsheesh:')} something went wrong: ${clean(String(e?.message ?? e), 300)}\nPlease report it: https://github.com/aijacob/spreadsheesh/issues\n${process.env.DEBUG ? e.stack : ''}`);
  process.exitCode = 2;
}
