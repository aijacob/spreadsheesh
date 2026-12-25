import { open } from '../src/index.js';
import { fieldFor, clean } from '../src/detect.js';
import { buildHtml, isColor } from '../src/html.js';
import { formatValue } from '../src/format.js';
import { isErr } from '../src/values.js';
import { colName, toA1 } from '../src/a1.js';

/* global SAMPLES */
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (v === undefined || v === null || v === false) continue; if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v); } n.append(...kids.filter((x) => x !== null && x !== undefined && x !== false)); return n; };
// The colours a spreadsheet gives to references while a formula is being edited.
const TINTS = ['#1f5fe0', '#c8372d', '#7a3ff2', '#0b7a43', '#c2187a', '#a35a00', '#00727f', '#5d5f12'], INK = '#14181f';
let doc = null, file = 'calculator', tab = 0, spec = null, timer = 0;

const letters = document.querySelector('.letters'); for (let i = 0; i < 8; i++) letters.append(el('span', { text: colName(i) }));
const number = () => { const n = Math.ceil($('top').getBoundingClientRect().height / 44), box = $('numbers'); while (box.childElementCount < n) box.append(el('span', { text: box.childElementCount + 1 })); }; new ResizeObserver(number).observe($('top'));
SAMPLES.forEach((s, i) => { $('samples').append(...(i ? [i === SAMPLES.length - 1 ? ' or ' : ', '] : []), el('button', { type: 'button', text: s.title.toLowerCase(), onclick: () => { load(Uint8Array.from(atob(s.data), (c) => c.charCodeAt(0)), s.name); $('desk').scrollIntoView(); } })); });

const complain = (m) => { $('alert').textContent = m ?? ''; $('alert').hidden = !m; };
const load = (bytes, name) => {
  complain();
  try { doc = open(bytes, { limit: 1e8, time: 12000 }); } catch (e) { console.warn(e); complain(`${clean(name, 60)}: ${clean(e?.message || 'this file could not be read', 260)}`); return false; }
  file = clean(name, 80).replace(/\.xls[xm]$/i, ''); spec = doc.spec;
  tab = (spec.outputs[0] ?? spec.inputs[0])?.s ?? 0;
  $('title').value = spec.title || clean(file.replace(/[-_]+/g, ' '), 90); $('formula').replaceChildren(el('b', { text: '=SPREADSHEESH(' }), `"${clean(name, 60)}"`, el('b', { text: ')' })); $('said').textContent = '';
  drawAll(); return true;
};
const readFile = async (f) => { if (!f) return; if (f.size > 60e6) { complain('That file is larger than 60 MB.'); return; } document.body.classList.add('busy'); await new Promise((r) => setTimeout(r, 30)); if (load(new Uint8Array(await f.arrayBuffer()), f.name)) $('desk').scrollIntoView(); document.body.classList.remove('busy'); };
$('file').addEventListener('change', (e) => { readFile(e.target.files[0]); e.target.value = ''; });
let depth = 0;
addEventListener('dragenter', (e) => { e.preventDefault(); depth++; $('over').hidden = false; }); addEventListener('dragover', (e) => e.preventDefault());
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('over').hidden = true; } }); addEventListener('drop', (e) => { e.preventDefault(); depth = 0; $('over').hidden = true; readFile(e.dataTransfer?.files[0]); });

const tint = (i) => TINTS[i % TINTS.length];
const where = (list, s, cell) => list.findIndex((f) => f.s === s && f.cell === cell);
const drawSheet = () => {
  const sh = doc.wb.sheets[tab], rt = doc.book.sheets[tab], rows = Math.min(200, Math.floor((rt.keys[rt.keys.length - 1] ?? 0) / 16384) + 3); let cols = 0; for (const k of rt.keys) cols = Math.max(cols, k % 16384); cols = Math.min(26, Math.max(8, cols + 2));
  const head = el('tr', {}, el('td')); for (let c = 0; c < cols; c++) head.append(el('th', { text: colName(c) }));
  const body = el('tbody');
  for (let r = 0; r < rows; r++) {
    const tr = el('tr', {}, el('th', { text: r + 1 }));
    for (let c = 0; c < cols; c++) {
      const a1 = toA1(r, c), f = rt.f.get(r * 16384 + c), v = doc.book.get(tab, r, c), st = doc.wb.styles[sh.style.get(a1) ?? 0], text = isErr(v) ? v.code : clean(formatValue(v, st?.fmt), 120), td = el('td', { class: `${typeof v === 'number' ? 'n' : ''}${st?.bold ? ' b' : ''}` });
      const i = where(spec.inputs, tab, a1), o = where(spec.outputs, tab, a1);
      if (v === null && i < 0) { tr.append(td); continue; }
      if (typeof v === 'string' && !f && i < 0 && !listed(sh, r, c)) td.append(el('span', { text, title: text.length > 26 ? text : null }));
      else { const b = el('button', { type: 'button', text: text || '\u00a0', title: f ? `=${clean((f.from ?? f).text, 200)}` : null, 'aria-pressed': i >= 0 || o >= 0 ? 'true' : 'false', 'aria-label': `${a1}, ${text || 'empty'}, ${i >= 0 ? 'input' : o >= 0 ? 'result' : f ? 'formula' : 'value'}`, 'data-as': i >= 0 ? 'input' : o >= 0 ? 'result' : null, 'data-cell': a1, onclick: () => toggle(a1, !!f) }); if (i >= 0 || o >= 0) b.style.setProperty('--c', i >= 0 ? tint(i) : INK); td.append(b); }
      tr.append(td);
    }
    body.append(tr);
  }
  const top = $('sheet').scrollTop, left = $('sheet').scrollLeft; $('sheet').replaceChildren(el('table', {}, el('thead', {}, head), body)); $('sheet').scrollTop = top; $('sheet').scrollLeft = left;
  $('tabs').replaceChildren(...doc.wb.sheets.map((s, i) => el('button', { type: 'button', 'aria-pressed': i === tab ? 'true' : 'false', onclick: () => { tab = i; $('sheet').scrollTop = 0; drawSheet(); } }, clean(s.name, 40), s.state !== 'visible' && el('i', { text: ' (hidden)' }))));
};
const listed = (sh, r, c) => sh.lists.slice(0, 200).some((l) => l.at.some((b) => r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2));
const taken = () => new Set([...spec.inputs, ...spec.outputs].map((f) => f.id));
const toggle = (a1, formula) => {
  const list = formula ? spec.outputs : spec.inputs, i = where(list, tab, a1);
  if (i >= 0) { const [gone] = list.splice(i, 1); if (gone.main && list[0]) list[0].main = true; } else {
    const f = fieldFor(doc.wb, doc.book, `${doc.wb.sheets[tab].name}!${a1}`, taken()); if (!f) return;
    if (formula) { for (const k of ['options', 'min', 'max', 'whole', 'hint']) delete f[k]; if (f.type === 'choice' || f.type === 'toggle') f.type = 'text'; if (!list.length) f.main = true; }
    list.push(f); if (!formula) list.sort((a, b) => a.s - b.s || rowOf(a) - rowOf(b) || a.cell.localeCompare(b.cell));
  }
  drawAll(a1);
};
const rowOf = (f) => +/\d+$/.exec(f.cell)[0];
const drawFields = () => {
  const row = (f, list, i, result) => { const d = el('div', {}, el('b', { text: f.cell, title: doc.wb.sheets[f.s].name }), el('input', { type: 'text', value: f.label, maxlength: 80, 'aria-label': `Label for ${f.cell}`, oninput: (e) => { f.label = clean(e.target.value) || f.cell; later(); } }), result ? el('label', {}, el('input', { type: 'radio', name: 'main', checked: !!f.main, onchange: () => { for (const o of list) delete o.main; f.main = true; later(); } }), 'big') : el('span'), el('button', { type: 'button', 'aria-label': `Remove ${f.label}`, text: '\u00d7', onclick: () => { list.splice(i, 1); if (f.main && list[0]) list[0].main = true; drawAll(); } })); d.style.setProperty('--c', result ? INK : tint(i)); return d; };
  $('fields').replaceChildren(el('h2', { text: 'Inputs' }), ...(spec.inputs.length ? spec.inputs.map((f, i) => row(f, spec.inputs, i, false)) : [el('p', { text: 'None yet. Click a number in the sheet that people should be able to change.' })]), el('h2', { text: 'Results' }), ...(spec.outputs.length ? spec.outputs.map((f, i) => row(f, spec.outputs, i, true)) : [el('p', { text: 'None yet. Click a formula in the sheet whose answer people want.' })]));
};
const look = () => ({ accent: isColor($('accent').value) ? $('accent').value : '#1238d6', chart: $('chart').checked, credit: $('credit').checked });
const build = (preview) => { doc.packed = null; const data = doc.data; data.title = clean($('title').value, 90); return buildHtml(preview ? { ...data, inputs: data.inputs.map((f, i) => ({ ...f, tint: tint(i) })) } : data, look()); };
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`), some = (a, n = 4) => list(a.length > n ? [...a.slice(0, n), `${a.length - n} more`] : a);
const say = (r) => {
  const out = [], p = (kind, text) => out.push(el('p', { class: kind, text }));
  if (r.compared) p(r.same === r.compared ? '' : 'warn', r.same === r.compared ? `Same answers as ${r.savedBy === 'Excel' ? 'Excel' : 'your file'}: ${r.same === 1 ? 'the 1 formula' : `all ${r.same} formulas`} behind these results match what ${r.savedBy} saved.` : `${r.compared - r.same} of ${r.compared} formulas differ from what ${r.savedBy} saved.`);
  else if (r.formulas) p('warn', 'This file has no saved answers, so there is nothing to compare with. Open it in Excel, save it, and try again.');
  for (const q of r.problems) {
    if (q.why === 'unsupported') p('stop', `${q.label} depends on ${some(q.detail)}, which cannot be calculated here. It would show an old number, so remove it from the results.`);
    else if (q.why === 'different') p('stop', `${q.label} does not match your file. ${q.detail.map((d) => `${clean(d.at)} gives ${clean(String(d.got), 30)}, ${r.savedBy} saved ${clean(String(d.want), 30)}`).join('. ')}.`);
    else if (q.why === 'circular') p('stop', `${q.label} goes round in a circle: one of its formulas depends on itself.`);
    else p('warn', `${q.label} is not a formula, so it will never change.`);
  }
  for (const n of r.notes.slice(0, 2)) p('warn', n.why === 'INDIRECT' ? `${clean(n.at)} uses INDIRECT, which can point at any cell. The whole workbook had to be included.` : `${clean(n.at)} uses OFFSET, so all of the sheet it points at had to be included.`);
  for (const s of r.sheets.filter((q) => q.hidden)) p('warn', `The hidden sheet ${clean(s.name, 40)} is needed for the answer. ${s.cells} of its cells travel with the calculator, and anyone who looks inside the file can read them${s.sample.length ? `, for example ${s.sample.slice(0, 3).map((q) => clean(String(q.value), 24)).join(', ')}` : ''}.`);
  if (r.leftSheets.length) p('', `Left out: ${some(r.leftSheets.map((n) => clean(n, 40)))}.`);
  p('', `${r.cells} cells are in the file, ${r.left} stay behind.`);
  return out;
};
const drawView = () => {
  const ready = spec.outputs.length > 0; $('save').disabled = $('code').disabled = !ready; $('view').hidden = !ready;
  if (!ready) { $('report').replaceChildren(el('p', { class: 'warn', text: 'Pick at least one result to get a calculator.' })); return; }
  try { $('view').srcdoc = build(true); $('report').replaceChildren(...say(doc.report)); } catch (e) { $('report').replaceChildren(el('p', { class: 'stop', text: clean(e.message, 200) })); }
};
const later = () => { clearTimeout(timer); timer = setTimeout(drawView, 250); };
const drawAll = (focus) => { drawSheet(); drawFields(); drawView(); if (focus) document.querySelector(`[data-cell="${focus}"]`)?.focus({ preventScroll: true }); };
for (const id of ['title', 'accent']) $(id).addEventListener('input', later); for (const id of ['chart', 'credit']) $(id).addEventListener('change', drawView);
addEventListener('message', (e) => { if (e.source === $('view').contentWindow && e.data?.type === 'spreadsheesh:height') $('view').style.height = `${Math.min(1600, Math.max(320, +e.data.height || 620))}px`; });

const told = (t) => { $('said').textContent = t; };
$('save').addEventListener('click', () => { const a = el('a', { href: URL.createObjectURL(new Blob([build(false)], { type: 'text/html' })), download: `${file.replace(/[^\p{L}\p{N}._ -]+/gu, '').trim() || 'calculator'}.html` }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); told(`Saved ${a.download}. Double-click it to try it, or upload it to your website.`); });
$('code').addEventListener('click', async () => {
  const page = build(false).replace(/&/g, '&amp;').replace(/"/g, '&quot;'), code = `<iframe title="${clean($('title').value).replace(/[&<>"]/g, '')}" style="width:100%;border:0;height:760px" sandbox="allow-scripts allow-modals allow-popups" srcdoc="${page}"></iframe>`;
  try { await navigator.clipboard.writeText(code); } catch { const t = el('textarea', { text: code }); document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); }
  told('Copied. In WordPress or Elementor add an HTML block, in Webflow or Wix an embed, and paste it there.');
});
load(Uint8Array.from(atob(SAMPLES[0].data), (c) => c.charCodeAt(0)), SAMPLES[0].name);
