// Takes only the cells an answer needs. Other sheets, comments and spare columns stay behind.
import { parseA1, toA1, quoteSheet } from './a1.js';
import { keyOf } from './engine.js';
import { visit } from './formula.js';
import { isErr } from './values.js';
import { tainted, checkBook } from './check.js';

const COLS = 16384;
const plain = (v) => (isErr(v) ? { e: v.code } : v);

export const pack = (wb, book, spec) => {
  const need = new Map(wb.sheets.map((_, s) => [s, new Map()])), recs = new Set(), names = new Set(), tables = new Set(), queue = [], all = new Set(), notes = [];
  const put = (s, key) => {
    const sh = book.sheets[s];
    let f = sh.f.get(key);
    if (f) { f = f.from ?? f; if (!recs.has(f)) { recs.add(f); queue.push(f); need.get(f.s).set(f.key, f.fn ? (f.box ? { f: f.text, a: `${toA1(f.box.r1, f.box.c1)}:${toA1(f.box.r2, f.box.c2)}` } : { f: f.text }) : { f: f.text, v: f.saved ?? null }); } } else { const v = sh.v.get(key); if (v !== undefined) need.get(s).set(key, plain(v)); }
  };
  const whole = (s) => { if (all.has(s)) return; all.add(s); for (const k of book.sheets[s].keys) put(s, k); };
  const at = (f) => { const p = parseA1(f.cell); return [f.s, keyOf(p.r, p.c)]; };
  for (const f of [...spec.outputs, ...spec.inputs]) put(...at(f));
  while (queue.length) {
    const rec = queue.pop();
    if (!rec.fn) continue;
    for (const b of rec.deps) {
      const sh = book.sheets[b.s], area = (b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1);
      if (area <= sh.keys.length) for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) put(b.s, keyOf(r, c));
      else for (const k of sh.keys) { const r = Math.floor(k / COLS), c = k % COLS; if (r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2) put(b.s, k); }
    }
    const seen = new Set(), look = (tree, own) => visit(tree, (n) => {
      if (n.t === 'tab') { const t = book.tables.find((q) => (n.n ? q.name.toLowerCase() === n.n.toLowerCase() : q.sheet === own)); if (t) tables.add(t); }
      if (n.t === 'name' || n.t === 'fn') { const d = book.trees.get(`${n.sheet ? book.byName.get(n.sheet.toLowerCase()) : own}|${n.n.toLowerCase()}`); if (d && !seen.has(d)) { seen.add(d); names.add(n.n.toLowerCase()); look(d.tree, d.sheet); } }
      if (n.t === 'fn' && n.n === 'OFFSET') { visit(n.a[0], (m) => { if (m.t === 'ref') for (const s of book.sheetIds(m.sheet, own) ?? []) whole(s); }); notes.push({ at: book.label(rec.s, rec.r, rec.c), why: 'OFFSET', sheet: wb.sheets[rec.s].name }); }
      if (n.t === 'fn' && n.n === 'INDIRECT') { wb.sheets.forEach((_, s) => whole(s)); for (const d of book.names) names.add(d.name.toLowerCase()); for (const t of book.tables) tables.add(t); notes.push({ at: book.label(rec.s, rec.r, rec.c), why: 'INDIRECT' }); }
    });
    look(rec.tree, rec.s);
  }
  const used = (s) => need.get(s).size > 0 || spec.inputs.some((f) => f.s === s);
  const data = {
    v: 1, title: spec.title ?? '',
    sheets: wb.sheets.map((sh, s) => ({ name: used(s) ? sh.name : `(${s + 1})`, cells: Object.fromEntries([...need.get(s)].sort((a, b) => a[0] - b[0]).map(([k, v]) => [toA1(Math.floor(k / COLS), k % COLS), v])), ...(sh.hiddenRows.length && [...recs].some((r) => r.sub) ? { hiddenRows: sh.hiddenRows, filters: sh.filters } : {}) })),
    names: book.names.filter((n) => names.has(n.name.toLowerCase())).map(({ name, f, sheet }) => ({ name, f, sheet })),
    tables: [...tables].map(({ name, ref, headers, totals, columns, sheet }) => ({ name, ref, headers, totals, columns, sheet })),
    ...(wb.date1904 ? { date1904: true } : {}),
    inputs: spec.inputs, outputs: spec.outputs,
  };
  return { data, recs, report: report(wb, book, spec, need, recs, notes) };
};

/** What a visitor could read by opening the file, and which answers were proven against Excel. */
const report = (wb, book, spec, need, recs, notes) => {
  const field = new Set([...spec.inputs, ...spec.outputs].map((f) => `${f.s}|${f.cell}`)), sheets = [];
  need.forEach((cells, s) => {
    if (!cells.size) return;
    const fixed = [...cells].filter(([k, v]) => !(v && typeof v === 'object' && 'f' in v) && !field.has(`${s}|${toA1(Math.floor(k / COLS), k % COLS)}`));
    sheets.push({ name: wb.sheets[s].name, hidden: wb.sheets[s].state !== 'visible', cells: cells.size, formulas: cells.size - [...cells].filter(([, v]) => !(v && typeof v === 'object' && 'f' in v)).length, fixed: fixed.length, sample: fixed.slice(0, 6).map(([k, v]) => ({ cell: `${quoteSheet(wb.sheets[s].name)}!${toA1(Math.floor(k / COLS), k % COLS)}`, value: v && typeof v === 'object' ? v.e : v })) });
  });
  const check = checkBook(book, recs), frozen = tainted(book, (r) => !r.fn), problems = [];
  const bad = new Set(check.different.map((d) => d.rec)), after = tainted(book, (r) => bad.has(r));
  /** Everything one result is built on. */
  const above = (rec) => { const seen = new Set([rec]), queue = [rec]; while (queue.length) { const r = queue.pop(); if (r.fn) for (const p of book.before(r)) if (!seen.has(p)) { seen.add(p); queue.push(p); } } return seen; };
  const recAt = (f) => { const p = parseA1(f.cell); const r = book.sheets[f.s].f.get(keyOf(p.r, p.c)); return r?.from ?? r; };
  for (const f of spec.outputs) {
    const rec = recAt(f); if (!rec) { problems.push({ id: f.id, label: f.label, why: 'not-formula' }); continue; }
    if (!frozen.has(rec) && !after.has(rec) && !book.circular.size) continue;
    const up = above(rec), loop = [...book.circular].some((k) => { const [n, key] = k.split('|').map(Number); return up.has(book.sheets[n].f.get(key)); });
    if (loop) problems.push({ id: f.id, label: f.label, why: 'circular' });
    else if (frozen.has(rec)) problems.push({ id: f.id, label: f.label, why: 'unsupported', detail: [...new Set(book.issues.filter((i) => up.has(book.sheets[i.s].f.get(keyOf(i.r, i.c)))).map((i) => i.why))].slice(0, 6) });
    else if (after.has(rec)) problems.push({ id: f.id, label: f.label, why: 'different', detail: check.different.filter((d) => up.has(d.rec)).slice(0, 3).map(({ at, got, want, formula }) => ({ at, got, want, formula })) });
  }
  const total = book.sheets.reduce((n, s) => n + s.keys.length, 0), taken = sheets.reduce((n, s) => n + s.cells, 0);
  return { sheets, cells: taken, left: total - taken, leftSheets: wb.sheets.filter((_, s) => !need.get(s).size && book.sheets[s].keys.length).map((s) => s.name), notes: notes.slice(0, 10), savedBy: wb.savedBy, formulas: recs.size, compared: check.compared, same: check.same, unsaved: check.skipped.unsaved, volatile: check.skipped.volatile, problems };
};
