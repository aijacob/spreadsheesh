import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sheetOf, xlsx } from './make.js';

const BIN = fileURLToPath(new URL('../bin/spreadsheesh.js', import.meta.url)), SAMPLES = fileURLToPath(new URL('../samples/', import.meta.url));
const windows = process.platform === 'win32';
const run = (args, cwd = SAMPLES, more = {}) => { const r = spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8', timeout: 60000, ...more }); return { code: r.status, out: r.stdout, err: r.stderr, all: r.stdout + r.stderr }; };
const dir = (files = {}) => { const d = mkdtempSync(join(tmpdir(), 'sheesh-')); for (const [k, v] of Object.entries(files)) writeFileSync(join(d, k), v); return d; };
const loan = readFileSync(join(SAMPLES, 'home-loan.xlsx'));

test('help, version and mistakes', () => {
  assert.match(run([]).out, /turns a spreadsheet into a web calculator/); assert.equal(run(['-v']).out.trim(), JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version);
  for (const [args, say] of [[['nope.xlsx'], /no file called nope\.xlsx/], [['--wat'], /Unknown option/], [['check'], /Which workbook/], [['home-loan.xlsx', 'day-rate.xlsx'], /One workbook/], [['home-loan.xlsx', '--color', 'red;}'], /colour like/], [['home-loan.xlsx', '--theme', 'x'], /light, dark or auto/], [['home-loan.xlsx', '--set', 'Nope=1'], /no input called Nope\. There is: Property price/], [['home-loan.xlsx', '--set', 'Loan length=abc'], /Loan length/], [['home-loan.xlsx', '--in', 'C9'], /formula, so it cannot be an input/], [['.'], /not a file/]]) { const r = run(args); assert.equal(r.code, 2, args.join(' ')); assert.match(r.err, say); assert.ok(!/\n\s+at /.test(r.err), 'no stack trace'); }
});
test('it calculates on the command line', () => {
  assert.equal(run(['home-loan.xlsx', '--get', 'Monthly payment']).out.trim(), 'AED 6,501');
  const r = JSON.parse(run(['website-quote.xlsx', '--set', 'Pages=20', '--set', 'design=premium', '--json']).out); assert.equal(r.total_price, 35100);
  assert.match(run(['solve', 'website-quote.xlsx', '--goal', 'Total price=21600', '--by', 'Pages']).out, /Pages\s+20/);
  assert.equal(run(['solve', 'website-quote.xlsx', '--goal', 'Total price=99999999', '--by', 'Pages']).code, 1);
});
test('check and fields', () => {
  for (const f of ['home-loan', 'website-quote', 'day-rate']) { const r = run(['check', `${f}.xlsx`]); assert.equal(r.code, 0); assert.match(r.out, /All \d+ compared formulas give the answer that LibreOffice saved/); }
  const d = dir({ 'bad.xlsx': sheetOf({ A1: 'Price', B1: 5, A2: 'Total', B2: { f: 'B1*2', v: 11 } }) }), r = run(['check', 'bad.xlsx'], d); assert.equal(r.code, 1); assert.match(r.out, /here 10, your spreadsheet program saved 11/);
  const b = run(['bad.xlsx'], d); assert.equal(b.code, 2); assert.match(b.err, /does not match the file/); assert.ok(!existsSync(join(d, 'bad.html'))); assert.equal(run(['bad.xlsx', '--anyway'], d).code, 0);
  assert.equal(JSON.parse(run(['fields', 'website-quote.xlsx', '--json']).out).inputs.length, 7);
});
test('it writes a page, and only over its own files', () => {
  const d = dir({ 'loan.xlsx': loan, 'mine.html': '<p>my own page</p>' });
  assert.equal(run(['loan.xlsx'], d).code, 0); assert.match(readFileSync(join(d, 'loan.html'), 'utf8'), /content="spreadsheesh"/); assert.equal(run(['loan.xlsx'], d).code, 0, 'its own page may be replaced');
  const r = run(['loan.xlsx', '-o', 'mine.html'], d); assert.equal(r.code, 2); assert.match(r.err, /--force/); assert.equal(readFileSync(join(d, 'mine.html'), 'utf8'), '<p>my own page</p>');
  assert.match(run(['loan.xlsx', '-o', 'loan.xlsx', '--force'], d).err, /replace the workbook itself/); assert.deepEqual(readFileSync(join(d, 'loan.xlsx')), loan);
  mkdirSync(join(d, 'sub')); assert.equal(run(['loan.xlsx', '-o', 'sub', '--force'], d).code, 2); const n = run(['loan.xlsx', '-o', 'no/such/x.html'], d); assert.equal(n.code, 2); assert.match(n.err, /ENOENT/); assert.ok(!/report it/.test(n.err));
});
test('it does not write through links or over the workbook by another name', { skip: windows }, () => {
  const d = dir({ 'loan.xlsx': loan, 'secret.txt': 'content="spreadsheesh" keep me' });
  symlinkSync(join(d, 'secret.txt'), join(d, 'link.html')); assert.equal(run(['loan.xlsx', '-o', 'link.html', '--force'], d).code, 2); assert.match(readFileSync(join(d, 'secret.txt'), 'utf8'), /keep me/);
  symlinkSync(join(d, 'nowhere'), join(d, 'dangling.html')); assert.equal(run(['loan.xlsx', '-o', 'dangling.html', '--force'], d).code, 2); assert.ok(!existsSync(join(d, 'nowhere')));
  symlinkSync(join(d, 'loan.xlsx'), join(d, 'alias.html')); assert.equal(run(['loan.xlsx', '-o', 'alias.html', '--force'], d).code, 2);
  linkSync(join(d, 'loan.xlsx'), join(d, 'hard.html')); assert.equal(run(['loan.xlsx', '-o', 'hard.html', '--force'], d).code, 2, 'a second name of the same file'); assert.deepEqual(readFileSync(join(d, 'loan.xlsx')), loan);
  if (process.getuid?.() !== 0) { writeFileSync(join(d, 'locked.xlsx'), loan); chmodSync(join(d, 'locked.xlsx'), 0); const r = run(['locked.xlsx'], d); assert.equal(r.code, 2); assert.ok(!/report it/.test(r.err)); }
});
test('a workbook cannot send commands to the terminal', () => {
  const E = '\u001b[2J\u001b]0;pwned\u0007\u009b31m\u202egnp.exe';
  const f = xlsx([{ name: `S${E.slice(0, 8)}`, cells: { A1: `${E}Title`, A3: `${E}Price`, B3: 5, C3: E, A4: `${E}Total`, B4: { f: `B3*2&"${E}"`, v: 'zzz' }, A5: 'Sum', B5: { f: `B3*2&"${E}"` } } }]), d = dir({ 'x.xlsx': f });
  for (const a of [['fields', 'x.xlsx'], ['check', 'x.xlsx'], ['x.xlsx'], ['x.xlsx', '--anyway'], ['x.xlsx', '--anyway', '--set', 'zz=1'], ['x.xlsx', '--anyway', '--get', 'Sum'], ['x.xlsx', '--set', `${E}=1`], [`${E}.xlsx`], ['x.xlsx', '-o', `${E}`]]) { if (windows && a.some((q) => /[\u0007\u001b]/.test(q))) continue; const r = run(a, d, { env: { ...process.env, NO_COLOR: '1' } }); assert.ok(!/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(r.all), `${JSON.stringify(a)} ${JSON.stringify(r.all.slice(0, 300))}`); }
});
test('the exported function works on its own', async () => {
  const d = dir({ 'loan.xlsx': loan }); assert.equal(run(['js', 'loan.xlsx'], d).code, 0); const m = await import(pathToFileURL(join(d, 'loan.mjs')));
  assert.equal(Math.round(m.calculate().monthly_payment), 6501); assert.equal(Math.round(m.calculate({ interest_rate: 5 }).monthly_payment), 7015); assert.equal(m.calculate({ interest_rate: 'x' }).ok, false); assert.ok(existsSync(join(d, 'loan.d.mts')));
});
test('the MCP server answers over stdin and picks up an edited workbook', async () => {
  const d = dir({ 'quote.xlsx': sheetOf({ A1: 'Price', B1: 5, A2: 'Total', B2: { f: 'B1*2', v: 10 } }) }), p = spawn(process.execPath, [BIN, 'mcp', 'quote.xlsx'], { cwd: d }); let buf = ''; const wait = []; p.stdout.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { wait.shift()?.(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
  const ask = (method, params, id = 1) => new Promise((r) => { wait.push(r); p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
  try {
    assert.equal((await ask('initialize', { protocolVersion: '2025-06-18' })).result.serverInfo.name, 'spreadsheesh'); assert.deepEqual((await ask('tools/list')).result.tools.map((t) => t.name), ['calculate_quote', 'solve_quote']);
    assert.equal((await ask('tools/call', { name: 'calculate_quote', arguments: { price: 7 } })).result.structuredContent.total.value, 14);
    assert.equal((await ask('tools/call', { name: 'solve_quote', arguments: { result: 'total', target: 50, change: 'price' } })).result.structuredContent.price, 25);
    await new Promise((r) => setTimeout(r, 30)); writeFileSync(join(d, 'quote.xlsx'), sheetOf({ A1: 'Price', B1: 5, A2: 'Total', B2: { f: 'B1*3', v: 15 } })); assert.equal((await ask('tools/call', { name: 'calculate_quote', arguments: { price: 7 } })).result.structuredContent.total.value, 21);
    writeFileSync(join(d, 'quote.xlsx'), 'broken'); const r = await ask('tools/call', { name: 'calculate_quote', arguments: {} }); assert.equal(r.result.isError, true); assert.match(r.result.content[0].text, /not an Excel workbook/);
  } finally { p.kill(); }
});
test('output into a closed pipe is not an error', { skip: windows }, () => { const r = spawnSync('sh', ['-c', `"${process.execPath}" "${BIN}" functions | head -1`], { encoding: 'utf8' }); assert.equal(r.stderr, ''); assert.equal(r.stdout.trim().split('\n').length, 1); });
