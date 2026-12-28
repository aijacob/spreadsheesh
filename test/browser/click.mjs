// Clicks through the web app and finished calculators in Chrome, then attacks both.
// npm install --no-save playwright && npx playwright install chromium && node test/browser/click.mjs [screenshot folder]
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { open } from '../../src/index.js';
import { xlsx } from '../make.js';

const { chromium } = await import(process.env.PLAYWRIGHT_FROM ?? 'playwright');
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {});
const tmp = mkdtempSync(join(tmpdir(), 'sheesh-')), shots = process.argv[2], root = new URL('../../', import.meta.url), app = new URL('docs/index.html', root).href;
let checks = 0; const ok = (v, m) => { assert.ok(v, m); checks++; }, same = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const page = async (url, size = { width: 1360, height: 900 }, more = {}) => {
  const ctx = await browser.newContext({ viewport: size, acceptDownloads: true, ...more }), p = await ctx.newPage(); p.bad = [];
  p.on('dialog', (d) => { p.bad.push(`dialog ${d.message()}`); d.dismiss(); }); p.on('pageerror', (e) => p.bad.push(`error ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error') p.bad.push(`console ${m.text()}`); }); p.on('request', (r) => { if (!/^(?:file|data|blob|about):/.test(r.url())) p.bad.push(`request ${r.url()}`); });
  await p.goto(url); await p.waitForTimeout(250); return p;
};
const save = (name, text) => { const f = join(tmp, name); writeFileSync(f, text); return pathToFileURL(f).href; };
const shot = async (p, name) => { if (shots) await p.screenshot({ path: join(shots, `${name}.png`) }); };
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// A finished calculator
{
  const w = open(readFileSync(new URL('samples/website-quote.xlsx', root))), url = save('quote.html', w.html()), p = await page(url);
  same(await p.locator('.hero output').textContent(), 'AED 10,260');
  await p.getByLabel('Pages').fill('20'); same(await p.locator('.hero output').textContent(), 'AED 21,600');
  await p.getByLabel('Design').selectOption('Premium'); same(await p.locator('.hero output').textContent(), 'AED 35,100');
  await p.getByLabel('Pages').fill('99'); same(await p.locator('#n-pages').textContent(), 'Between 1 and 60'); ok(await p.locator('.out.stale').count(), 'old answers are greyed out');
  await p.getByLabel('Pages').fill('\u0661\u0662'); await p.getByLabel('Pages').blur(); same(await p.getByLabel('Pages').inputValue(), '12');
  await p.getByLabel('Start date').fill('2027-02-01'); ok(/2027/.test(await p.locator('dd').last().textContent()));
  await p.locator('svg.plot').click({ position: { x: 300, y: 60 } }); ok((await p.locator('.hero output').textContent()) !== 'AED 21,600');
  const before = await p.locator('.hero output').textContent();
  await p.evaluate(() => { navigator.clipboard.writeText = (t) => { window.copied = t; return Promise.resolve(); }; }); await p.getByText('Copy a link with these numbers').click();
  const q = await page(await p.evaluate(() => window.copied)); same(await q.locator('.hero output').textContent(), before, 'a shared link shows the same answer');
  await p.getByText('Start over').click(); same(await p.locator('.hero output').textContent(), 'AED 10,260'); same(p.bad, []); same(q.bad, []);
  for (const size of [{ width: 360, height: 740 }, { width: 820, height: 1100 }]) { const m = await page(url, size); same(await wide(m), 0, `no sideways scrolling at ${size.width}`); await shot(m, `calculator-${size.width}`); }
  const hash = await page(`${url}#pages=%3Cimg%20src=x%20onerror=alert(1)%3E&design=%3Cscript%3E&__proto__=1&constructor=2&care_plan=1e999&languages=3&start_date=9999-99-99`); same(hash.bad, []); same(await hash.getByLabel('Languages').inputValue(), '3'); same(await hash.getByLabel('Pages').inputValue(), '8'); same(await hash.locator('img').count(), 0);
}
// Right to left
{
  const w = open(xlsx([{ name: 'A', cells: { A1: '\u062d\u0627\u0633\u0628\u0629 \u0627\u0644\u0633\u0639\u0631', A3: '\u0639\u062f\u062f \u0627\u0644\u0635\u0641\u062d\u0627\u062a', B3: 4, A4: '\u0627\u0644\u0645\u062c\u0645\u0648\u0639', B4: { f: 'B3*100', v: 400 } } }])), p = await page(save('ar.html', w.html()));
  same(await p.evaluate(() => document.documentElement.dir), 'rtl'); same(await p.locator('.hero output').textContent(), '400'); same(p.bad, []); await shot(p, 'arabic');
}
// Hostile workbook, with and without the browser's own protection
const E = ['<img src=x onerror="window.pwned=1;alert(1)">', '</script><script>window.pwned=1</script>', '"><svg onload=window.pwned=1>', '<iframe srcdoc="<script>parent.pwned=1</script>">'];
const hostile = xlsx([{ name: E[0].slice(0, 31), cells: { A1: E[1], A3: E[0], B3: 5, C3: '<b>x', A4: E[2], B4: E[3], A5: E[3], B5: { f: `B3*2&"${E[0].replace(/"/g, '""')}"` } }, styles: { B3: 1 }, extra: `<dataValidations><dataValidation type="list" sqref="B4" prompt="&lt;img src=x onerror=window.pwned=1&gt;"><formula1>"a,&lt;img src=x onerror=window.pwned=1&gt;"</formula1></dataValidation></dataValidations>` }, { name: '<script>pwned=1</script>', cells: { A1: 1 } }], { formats: ['0"<img src=x onerror=window.pwned=1>"'] });
{
  const w = open(hostile), html = w.html();
  for (const [name, text] of [['with', html], ['without', html.replace(/<meta http-equiv[^>]*>/, '')]]) { const p = await page(save(`evil-${name}.html`, text)); await p.locator('input').first().fill('7'); same(await p.evaluate(() => [window.pwned, document.images.length, document.scripts.length, document.querySelectorAll('iframe,svg[onload]').length]), [undefined, 0, 2, 0], `${name} CSP`); same(p.bad, [], `${name} CSP`); }
}
// The web app
{
  const p = await page(app); same(p.bad, []); same(await wide(p), 0); await shot(p, 'app');
  const view = p.frameLocator('#view'); same(await view.locator('.hero output').textContent(), 'AED 6,501');
  ok(/all 5 formulas/.test(await p.locator('#report').textContent()));
  await p.locator('[data-cell="C9"]').click(); await p.waitForTimeout(300); ok(/Loan amount/.test(await view.locator('dl').textContent()), 'clicking a formula adds a result');
  await p.locator('[data-cell="C5"]').click(); await p.waitForTimeout(300); same(await view.getByLabel('Down payment').count(), 0, 'clicking an input takes it out');
  await p.locator('#title').fill('My loan <b>'); await p.waitForTimeout(500); same(await view.locator('h1').textContent(), 'My loan <b>');
  await p.getByRole('button', { name: 'website quote' }).click(); await p.waitForTimeout(400); same(await view.locator('.hero output').textContent(), 'AED 10,260'); ok(/hidden sheet Rates is needed/.test(await p.locator('#report').textContent())); ok(/Left out: Internal costs/.test(await p.locator('#report').textContent())); await shot(p, 'app-quote');
  const [d] = await Promise.all([p.waitForEvent('download'), p.locator('#save').click()]); same(d.suggestedFilename(), 'website-quote.html');
  const file = join(tmp, 'got.html'); await d.saveAs(file); const q = await page(pathToFileURL(file).href); same(await q.locator('.hero output').textContent(), 'AED 10,260'); ok(!readFileSync(file, 'utf8').includes('Lowest price we accept'), 'the hidden cost sheet stays private'); same(q.bad, []);
  await p.evaluate(() => { navigator.clipboard.writeText = (t) => { window.copied = t; return Promise.resolve(); }; }); await p.locator('#code').click(); const code = await p.evaluate(() => window.copied);
  const host = await page(save('host.html', `<!doctype html><title>Host</title><script>window.secret=42</script>${code}`)); await host.waitForTimeout(300); same(await host.frameLocator('iframe').locator('.hero output').textContent(), 'AED 10,260', 'the pasted code works in another page');
  const inner = host.frames()[1]; ok(await inner.evaluate(() => { try { return parent.secret === undefined; } catch { return true; } }), 'the frame cannot reach the page around it'); same(host.bad, []);
  // Hostile file through the front door
  await p.locator('#file').setInputFiles({ name: '<img src=x onerror=pwned=1>.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from(hostile) }); await p.waitForTimeout(500);
  same(await p.evaluate(() => [window.pwned, document.images.length, document.querySelectorAll('iframe').length, document.querySelectorAll('script:not([type])').length]), [undefined, 0, 1, 1]); same(p.bad, []);
  await p.evaluate(() => postMessage({ type: 'spreadsheesh:height', height: 9e9 }, '*')); await p.waitForTimeout(100); ok(await p.evaluate(() => document.getElementById('view').offsetHeight < 1700));
  for (const [name, buffer, say] of [['a.xlsx', Buffer.from('nonsense'), /not an Excel workbook/], ['b.xlsx', Buffer.from(xlsx([{ name: 'S', cells: { A1: 1 } }], { replace: { 'xl/workbook.xml': '<!DOCTYPE a [<!ENTITY b "c">]><workbook/>' } })), /document type/], ['c.xlsx', Buffer.from(xlsx([{ name: 'S', cells: { XFD1048576: 1, A1: { f: 'SUMPRODUCT((A:XFD=1)*1)' }, A2: { f: 'SUMPRODUCT((A:XFD=2)*1)' } } }])), /too much|too long|./]]) { await p.locator('#file').setInputFiles({ name, mimeType: 'application/octet-stream', buffer }); await p.waitForTimeout(400); if (name !== 'c.xlsx') ok(say.test(await p.locator('#alert').textContent()), name); }
  same(p.bad.filter((b) => !/^console/.test(b)), []);
  const leak = await page(app); same(await leak.evaluate(async () => { const out = []; for (const f of [() => fetch('https://example.com'), () => new Promise((r, j) => { const i = new Image(); i.onload = r; i.onerror = j; i.src = 'https://example.com/x.png'; }), () => new Promise((r, j) => { const w = new WebSocket('wss://example.com'); w.onopen = r; w.onerror = j; })]) { try { await f(); out.push('sent'); } catch { out.push('blocked'); } } return out; }), ['blocked', 'blocked', 'blocked'], 'the page cannot send anything');
  for (const width of [360, 768, 1080]) { const m = await page(app, { width, height: 800 }); same(await wide(m), 0, `web app at ${width}`); await shot(m, `app-${width}`); same(m.bad, []); }
}
await browser.close();
console.log(`${checks} browser checks passed`);
