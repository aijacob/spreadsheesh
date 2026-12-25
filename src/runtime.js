// The only script inside a finished calculator. It is the same for every workbook: the workbook itself is
// data in a <script type="application/json">, read with JSON.parse and shown with textContent.
import { Calculator, readInput, showInput, showResult, WORDS_EN } from './calculator.js';
import { formatValue } from './format.js';
import { isErr } from './values.js';

const AR = { number: '\u0623\u062f\u062e\u0644 \u0631\u0642\u0645\u0627\u064b', whole: '\u0627\u0633\u062a\u062e\u062f\u0645 \u0639\u062f\u062f\u0627\u064b \u0635\u062d\u064a\u062d\u0627\u064b', date: '\u0627\u062e\u062a\u0631 \u062a\u0627\u0631\u064a\u062e\u0627\u064b', pick: '\u0627\u062e\u062a\u0631 \u0623\u062d\u062f \u0627\u0644\u062e\u064a\u0627\u0631\u0627\u062a', between: (a, b) => `\u0628\u064a\u0646 ${a} \u0648${b}`, atLeast: (a) => `${a} \u0639\u0644\u0649 \u0627\u0644\u0623\u0642\u0644`, atMost: (a) => `${a} \u0639\u0644\u0649 \u0627\u0644\u0623\u0643\u062b\u0631`, none: '\u0647\u0630\u0647 \u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0644\u0627 \u062a\u0639\u0637\u064a \u0646\u062a\u064a\u062c\u0629', whatif: ['\u0645\u0627\u0630\u0627 \u0644\u0648 \u062a\u063a\u064a\u0651\u0631', '\u061f'], copy: '\u0646\u0633\u062e \u0631\u0627\u0628\u0637 \u0628\u0647\u0630\u0647 \u0627\u0644\u0623\u0631\u0642\u0627\u0645', copied: '\u062a\u0645 \u0627\u0644\u0646\u0633\u062e', reset: '\u0627\u0644\u0628\u062f\u0621 \u0645\u0646 \u062c\u062f\u064a\u062f', print: '\u0637\u0628\u0627\u0639\u0629', made: '\u0635\u0646\u0639 \u0628\u0640 spreadsheesh' };
const EN = { ...WORDS_EN, whatif: ['What if', 'changes?'], copy: 'Copy a link with these numbers', copied: 'Link copied', reset: 'Start over', print: 'Print', made: 'Made with spreadsheesh' };

const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (v === undefined || v === null || v === false) continue; if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v); } n.append(...kids.filter(Boolean)); return n; };
const svg = (tag, props, text) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(props)) n.setAttribute(k, v); if (text !== undefined) n.textContent = text; return n; };

const start = () => {
  const data = JSON.parse(document.getElementById('data').textContent), calc = new Calculator(data, { limit: 6e7, time: 6000 }), look = data.look ?? {};
  const all = [data.title, ...data.inputs.map((f) => f.label), ...data.outputs.map((f) => f.label)].join(' ');
  const rtl = (all.match(/[\u0590-\u08ff]/g)?.length ?? 0) > (all.match(/[a-z]/gi)?.length ?? 0), W = rtl ? AR : EN;
  if (rtl) { document.documentElement.dir = 'rtl'; document.documentElement.lang = 'ar'; }
  const app = document.getElementById('app'), boxes = new Map(), notes = new Map(); let values = { ...calc.defaults }, broken = new Set();

  const form = el('form', { onsubmit: (e) => e.preventDefault(), autocomplete: 'off' });
  const groups = []; for (const f of calc.inputs) { const g = groups.find((q) => q.name === (f.group ?? '')); if (g) g.list.push(f); else groups.push({ name: f.group ?? '', list: [f] }); }
  for (const g of groups) {
    const set = el('fieldset', {}, g.name && el('legend', { text: g.name }));
    for (const f of g.list) {
      const id = `f-${f.id}`; let input;
      if (f.type === 'choice') input = el('select', { id }, ...f.options.map((o) => el('option', { value: String(o), text: typeof o === 'number' ? formatValue(o, f.fmt) : String(o) })));
      else input = el('input', { id, type: f.type === 'toggle' ? 'checkbox' : f.type === 'date' || f.type === 'time' ? f.type : 'text', inputmode: f.type === 'number' || f.type === 'percent' ? 'decimal' : null, 'aria-describedby': `n-${f.id}` });
      const box = el('div', { class: `box${f.type === 'toggle' ? ' check' : ''}` }, f.before && el('span', { text: f.before }), input, (f.type === 'percent' || f.after) && el('span', { class: 'after', text: f.type === 'percent' ? '%' : f.after }));
      const note = el('p', { class: 'note', id: `n-${f.id}`, text: f.hint ?? '' }); if (!f.hint) note.hidden = true;
      const change = () => { const r = readInput(f, f.type === 'toggle' ? input.checked : input.value, W); if (r.error) broken.add(f.id); else { broken.delete(f.id); values[f.id] = r.v; } tell(f, r.error); update(); };
      input.addEventListener('input', change);
      input.addEventListener('change', () => { change(); if (!broken.has(f.id)) put(f); });
      box.addEventListener('click', (e) => { if (e.target !== input) input.focus(); });
      if (/^#[0-9a-f]{6}$/i.test(f.tint ?? '')) box.style.boxShadow = `inset 4px 0 0 ${f.tint}`;
      boxes.set(f.id, { input, box }); notes.set(f.id, note);
      set.append(el('div', { class: 'row' }, el('label', { for: id, text: f.label }), box, note));
    }
    form.append(set);
  }
  const put = (f) => { const { input } = boxes.get(f.id), v = values[f.id]; if (f.type === 'toggle') input.checked = v === true; else input.value = showInput(f, v); };
  const tell = (f, error) => { const n = notes.get(f.id), { box, input } = boxes.get(f.id); box.classList.toggle('bad', !!error); if (error) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); n.className = error ? 'note err' : 'note'; n.textContent = error ?? f.hint ?? ''; n.hidden = !n.textContent; };

  const main = calc.outputs.find((f) => f.main) ?? calc.outputs[0], rest = calc.outputs.filter((f) => f !== main), shown = new Map();
  const big = el('output', { 'aria-live': 'polite' }), why = el('p', { class: 'why' }), dl = el('dl'); why.hidden = true; shown.set(main.id, big);
  for (const f of rest) { const dd = el('dd'); shown.set(f.id, dd); dl.append(el('dt', { text: f.label }), dd); }
  const out = el('section', { class: 'out' }, el('div', { class: 'hero' }, el('h2', { text: main.label }), big, why), rest.length > 0 && dl);

  // What if
  const movable = calc.inputs.filter((f) => f.type === 'number' || f.type === 'percent'), canPlot = look.chart !== false && movable.length > 0 && typeof calc.raw(values)[calc.outputs.indexOf(main)] === 'number';
  let plot = null, pick = null;
  if (canPlot) {
    pick = el('select', { 'aria-label': W.whatif[0], onchange: () => draw() }, ...movable.map((f) => el('option', { value: f.id, text: f.label })));
    // Start with the input whose line bends the most: that is the one people cannot guess.
    const bend = (f) => { const p = calc.sweep(f.id, main.id, values, 12).filter((q) => q.y !== null); if (p.length < 3) return -1; const a = p[0], b = p[p.length - 1], lo = Math.min(...p.map((q) => q.y)), hi = Math.max(...p.map((q) => q.y)); return hi === lo ? -1 : Math.max(...p.map((q) => Math.abs(q.y - (a.y + ((b.y - a.y) * (q.x - a.x)) / (b.x - a.x || 1))))) / (hi - lo); };
    const t0 = performance.now(); let best = [movable[0], 0]; for (const f of movable.slice(0, 12)) { const n = bend(f); if (n > best[1] + 0.03) best = [f, n]; if (performance.now() - t0 > 60) break; } pick.value = best[0].id;
    plot = svg('svg', { class: 'plot', viewBox: '0 0 440 190', 'aria-hidden': 'true' });
    out.append(el('div', { class: 'whatif' }, el('p', {}, `${W.whatif[0]} `, pick, ` ${W.whatif[1]}`), plot));
    let held = false;
    const move = (e) => { const f = calc.inputs.find((q) => q.id === pick.value), b = plot.getBoundingClientRect(), p = plot.points; if (!p?.length || !b.width) return; const t = Math.min(1, Math.max(0, (((e.clientX - b.left) / b.width) * 440 - 8) / 424)), x = p[Math.round(t * (p.length - 1))].x; if (values[f.id] === x) return; values[f.id] = x; broken.delete(f.id); tell(f); put(f); update(true); };
    plot.addEventListener('pointerdown', (e) => { held = true; plot.setPointerCapture(e.pointerId); move(e); });
    plot.addEventListener('pointermove', (e) => { if (held) move(e); });
    for (const n of ['pointerup', 'pointercancel']) plot.addEventListener(n, () => { held = false; draw(); });
  }
  const draw = (keep) => {
    if (!plot) return;
    const f = calc.inputs.find((q) => q.id === pick.value);
    if (!keep || plot.of !== f.id) { const p = calc.sweep(f.id, main.id, values).filter((q) => q.y !== null); plot.points = p; plot.of = f.id; }
    const p = plot.points, now = calc.raw(values)[calc.outputs.indexOf(main)]; plot.replaceChildren();
    if (p.length < 2 || typeof now !== 'number') { plot.parentNode.hidden = p.length < 2; return; }
    plot.parentNode.hidden = false;
    const ys = p.map((q) => q.y).concat(now); let lo = Math.min(...ys), hi = Math.max(...ys); if (hi === lo) { hi += Math.abs(hi) || 1; lo -= Math.abs(lo) || 1; }
    const x0 = p[0].x, x1 = p[p.length - 1].x, X = (x) => 8 + ((x - x0) / (x1 - x0 || 1)) * 424, Y = (y) => 148 - ((y - lo) / (hi - lo)) * 112, stair = p.length < 30 && f.whole;
    plot.append(svg('line', { x1: 0, x2: 440, y1: 160, y2: 160, stroke: 'var(--line)' }));
    plot.append(svg('path', { d: p.map((q, i) => (i === 0 ? `M${X(q.x)} ${Y(q.y)}` : `L${X(q.x)} ${Y(q.y)}`)).join(''), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    if (stair) for (const q of p) plot.append(svg('circle', { cx: X(q.x), cy: Y(q.y), r: 2.6, fill: 'var(--accent)' }));
    const cx = Math.min(432, Math.max(8, X(values[f.id] ?? 0))), cy = Y(now), full = showResult(main, now) ?? '', text = full.length > 26 ? `${full.slice(0, 25)}\u2026` : full, left = cx > 220, span = text.length * 8 + 14;
    // The number sits above the highest part of the line it covers.
    const near = p.filter((q) => (left ? X(q.x) <= cx && X(q.x) >= cx - span : X(q.x) >= cx && X(q.x) <= cx + span)).map((q) => Y(q.y)), ty = Math.max(13, Math.min(cy, ...near) - 11);
    plot.append(svg('line', { x1: cx, x2: cx, y1: cy, y2: 160, stroke: 'var(--ink)', 'stroke-dasharray': '2 3' }), svg('rect', { x: cx - 6, y: cy - 6, width: 12, height: 12, fill: 'var(--accent)', stroke: 'var(--paper)', 'stroke-width': 2 }));
    plot.append(svg('text', { class: 'now', x: left ? cx - 12 : cx + 12, y: ty, 'text-anchor': left ? 'end' : 'start' }, text));
    const lab = (x) => { const s = showInput(f, x); return f.type === 'percent' ? `${s}%` : s; };
    plot.append(svg('text', { x: 0, y: 180 }, lab(x0)), svg('text', { x: 440, y: 180, 'text-anchor': 'end' }, lab(x1)));
    if (cx > 60 && cx < 380) plot.append(svg('text', { class: 'now', x: cx, y: 180, 'text-anchor': 'middle' }, lab(values[f.id] ?? 0)));
  };

  const update = (dragging) => {
    out.classList.toggle('stale', broken.size > 0);
    if (broken.size) return;
    const got = calc.raw(values); let failed = false;
    calc.outputs.forEach((f, i) => { const text = showResult(f, got[i]), n = shown.get(f.id); if (isErr(got[i]) && f === main) failed = true; n.textContent = text === null || text === '' ? '\u2013' : text; if (f === main) n.classList.toggle('long', (text ?? '').length > 22); });
    why.hidden = !failed; why.textContent = failed ? W.none : '';
    draw(dragging); size();
  };

  const link = () => { const q = new URLSearchParams(); for (const f of calc.inputs) if (values[f.id] !== calc.defaults[f.id]) q.set(f.id, showInput(f, values[f.id])); const u = new URL(location.href); u.hash = q.toString(); return u.href; };
  const copy = el('button', { type: 'button', text: W.copy, onclick: async () => { const u = link(); try { history.replaceState(null, '', u); } catch { /* a preview frame has no address */ } try { await navigator.clipboard.writeText(u); } catch { const t = el('textarea', { text: u }); app.append(t); t.select(); document.execCommand('copy'); t.remove(); } copy.textContent = W.copied; setTimeout(() => { copy.textContent = W.copy; }, 1800); } });
  const reset = el('button', { type: 'button', text: W.reset, onclick: () => { values = { ...calc.defaults }; broken.clear(); for (const f of calc.inputs) { put(f); tell(f); } update(); } });
  const foot = el('footer', {}, look.share !== false && location.protocol !== 'about:' && copy, reset, el('button', { type: 'button', text: W.print, onclick: () => print() }), look.credit !== false && el('a', { href: 'https://github.com/aijacob/spreadsheesh', target: '_blank', rel: 'noopener', text: W.made }));

  // Numbers from a shared link are read like typed ones. Unknown names are ignored.
  try { for (const [k, v] of new URLSearchParams(location.hash.slice(1))) { const f = calc.inputs.find((q) => q.id === k); if (!f || v.length > 2000) continue; const r = readInput(f, v, W); if (!r.error) values[f.id] = r.v; } } catch { /* a broken link just means the normal numbers */ }
  let last = 0; const size = () => { if (parent === window) return; const h = Math.ceil(document.documentElement.getBoundingClientRect().height); if (h !== last) { last = h; parent.postMessage({ type: 'spreadsheesh:height', height: h }, '*'); } };
  app.replaceChildren(el('h1', { text: data.title || main.label }), el('div', { class: 'cols' }, form, out), foot);
  for (const f of calc.inputs) put(f);
  update(); new ResizeObserver(size).observe(document.documentElement); size();
};
try { start(); } catch (e) { const p = document.createElement('p'); p.textContent = `This calculator could not start. ${e?.message ?? ''}`; document.getElementById('app').replaceChildren(p); }
