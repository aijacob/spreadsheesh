// Guesses which cells people type into and which cells are the answer. No AI: only the formulas, labels and
// styling of the workbook, so the same file always gives the same guess. Everything it picks can be changed.
import { keyOf } from './engine.js';
import { isErr } from './values.js';
import { parseA1, parseBox, toA1 } from './a1.js';
import { formatKind, formatAffix, formatPlaces } from './format.js';

const COLS = 16384;
// Text from a workbook ends up on web pages, in terminals and in AI prompts, so control and
// direction-changing characters never leave this function.
export const clean = (s, max = 80) => { const t = String(s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\u{e0000}-\u{e007f}]/gu, ' ').replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max - 1).trimEnd()}\u2026` : t; };
const label = (s) => clean(s).replace(/\s*[:=]\s*$/, '');
export const slug = (s) => clean(s, 60).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 40);
const words = (s) => clean(s.replace(/_/g, ' ').replace(/([a-z\d])([A-Z])/g, '$1 $2'));

/** One sheet with quick questions about its cells. */
class View {
  constructor(wb, book, s) {
    this.sh = wb.sheets[s]; this.s = s; this.book = book; this.styles = wb.styles; this.rt = book.sheets[s];
    this.hiddenRows = new Set(this.sh.hiddenRows); this.byRow = new Map();
    for (const k of this.rt.keys) { const r = Math.floor(k / COLS); if (!this.byRow.has(r)) this.byRow.set(r, []); this.byRow.get(r).push(k % COLS); }
  }
  raw(r, c) { const k = this.rt.v.get(keyOf(r, c)); return k === undefined ? null : k; }
  formula(r, c) { return this.rt.f.get(keyOf(r, c)); }
  value(r, c) { return this.book.get(this.s, r, c); }
  style(r, c) { return this.styles[this.sh.style.get(toA1(r, c)) ?? 0] ?? { fmt: 'General', locked: true, size: 11 }; }
  hidden(r, c) { return this.hiddenRows.has(r) || this.sh.hiddenCols.some(([a, b]) => c >= a && c <= b); }
  isText(r, c) { if (r < 0 || c < 0) return null; const v = this.formula(r, c) ? this.value(r, c) : this.raw(r, c); return typeof v === 'string' && /\p{L}/u.test(v) ? v : null; }
  /** Nearest words to the left, then above. Numbers in between mean the words belong to something else. */
  label(r, c) {
    for (let i = c - 1, gap = 0; i >= 0 && gap < 6; i--, gap++) { const t = this.isText(r, i); if (t) return { text: t, r, c: i, side: 'left' }; const v = this.value(r, i); if (v !== null && v !== '') break; }
    for (let i = r - 1, gap = 0; i >= 0 && gap < 3; i--, gap++) { const t = this.isText(i, c); if (t) return { text: t, r: i, c, side: 'above' }; if (this.value(i, c) !== null) break; }
    return null;
  }
  /** A row with a single piece of text in it is a heading. */
  heading(r) { const cs = (this.byRow.get(r) ?? []).filter((c) => { const v = this.value(r, c); return v !== null && v !== ''; }); if (cs.length !== 1) return null; const t = this.isText(r, cs[0]); return t && t.length < 90 ? { text: t, r, c: cs[0], size: this.style(r, cs[0]).size, bold: this.style(r, cs[0]).bold } : null; }
  section(r) { for (let i = r - 1; i >= 0 && i > r - 30; i--) { const h = this.heading(i); if (h && (h.bold || h.size > 11)) return h; } return null; }
  list(r, c) {
    if (!this.lists) { // small areas by cell, the few big ones one by one
      this.lists = new Map(); this.wide = []; let room = 2e5;
      for (const l of this.sh.lists) for (const b of l.at) { const n = (b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1); if (n <= 2000 && (room -= n) > 0) { for (let i = b.r1; i <= b.r2; i++) for (let j = b.c1; j <= b.c2; j++) if (!this.lists.has(keyOf(i, j))) this.lists.set(keyOf(i, j), l); } else if (this.wide.length < 50) this.wide.push([b, l]); }
    }
    return this.lists.get(keyOf(r, c)) ?? this.wide.find(([b]) => r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2)?.[1];
  }
  run(r, c, dr, dc, test) { let n = 0; for (let i = 1; i < 40; i++) { if (r + dr * i < 0 || c + dc * i < 0 || !test(r + dr * i, c + dc * i)) break; n++; } return n; }
}

const BLUE = new Set(['0000FF', '0070C0', '3333FF', '0563C1', '1F4FFF', 'i12', 'i4', 'i39']);
const WORDS = /\b(?:grand total|total|payment|payable|price|cost|quote|result|profit|savings?|balance|amount due|you (?:pay|save|get)|per month|monthly|score|margin|roi|value|estimate)\b/i;

export const choices = (view, l) => { // the options of a drop-down list
  let src = l.f1.trim();
  if (src[0] === '"') return [...new Set(src.replace(/^"|"$/g, '').replace(/""/g, '"').split(',').map((s) => s.trim()).filter(Boolean))].slice(0, 200).map((s) => (/^-?\d+(?:\.\d+)?$/.test(s) ? Number(s) : s));
  let s = view.s, box = null;
  const name = view.book.names.find((n) => n.name.toLowerCase() === src.toLowerCase());
  if (name) src = name.f;
  const m = /^(?:(?:'((?:[^']|'')+)'|([^'!]+))!)?(\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?)$/i.exec(src);
  if (m) { box = parseBox(m[3]); const n = (m[1] ?? m[2])?.replace(/''/g, "'"); if (n !== undefined) s = view.book.byName.get(n.toLowerCase()) ?? -1; }
  if (!box || s < 0 || (box.r2 - box.r1 + 1) * (box.c2 - box.c1 + 1) > 2000) return null;
  const out = [];
  for (let r = box.r1; r <= box.r2; r++) for (let c = box.c1; c <= box.c2; c++) { const v = view.book.get(s, r, c); if (v !== null && v !== '' && !isErr(v) && !out.includes(v)) out.push(v); }
  return out.slice(0, 200);
};

const limits = (view, l) => {
  const one = (f) => { const n = Number(f); return f.trim() !== '' && Number.isFinite(n) ? n : null; }, a = one(l.f1), b = one(l.f2), out = {};
  if (!['whole', 'decimal', 'date'].includes(l.type)) return out;
  if (l.op === 'between') { if (a !== null) out.min = a; if (b !== null) out.max = b; } else if (l.op === 'greaterThan' || l.op === 'greaterThanOrEqual') { if (a !== null) out.min = l.op === 'greaterThan' && l.type === 'whole' ? a + 1 : a; } else if (l.op === 'lessThan' || l.op === 'lessThanOrEqual') { if (a !== null) out.max = l.op === 'lessThan' && l.type === 'whole' ? a - 1 : a; }
  if (l.type === 'whole') out.whole = true;
  return out;
};

/** Describes one cell as a form field. */
export const describe = (view, r, c, book) => {
  const st = view.style(r, c), v = view.formula(r, c) ? view.value(r, c) : view.raw(r, c), kind = formatKind(st.fmt), l = view.list(r, c), found = view.label(r, c);
  const named = book.names.slice(0, 5000).find((n) => { if (n.f.length > 200) return false; const m = /^(?:'?([^'!]+)'?!)?\$?([A-Z]{1,3})\$?(\d+)$/i.exec(n.f); return m && (m[1] === undefined || m[1].replace(/''/g, "'").toLowerCase() === view.sh.name.toLowerCase()) && toA1(r, c) === `${m[2].toUpperCase()}${m[3]}`; });
  let text = found ? label(found.text) : named ? words(named.name) : '';
  if (found?.side === 'left') { // a table with several columns needs its heading too
    const alone = view.run(r, c, 0, 1, (i, j) => typeof view.value(i, j) === 'number') + view.run(r, c, 0, -1, (i, j) => typeof view.value(i, j) === 'number');
    if (alone) { for (let i = r - 1; i >= 0 && i > r - 40; i--) { const t = view.isText(i, c); if (t) { text = `${text} (${label(t)})`; break; } } }
  }
  const f = { s: view.s, cell: toA1(r, c), label: clean(text || `Cell ${toA1(r, c)}`), fmt: st.fmt, value: isErr(v) ? null : v };
  const opts = l?.type === 'list' ? choices(view, l) : null;
  if (opts?.length) { f.type = 'choice'; f.options = opts; } else if (typeof v === 'boolean') f.type = 'toggle';
  else if (kind === 'date' || kind === 'datetime') f.type = 'date'; else if (kind === 'time') f.type = 'time';
  else if (typeof v === 'string' && v !== '') f.type = 'text'; else f.type = kind === 'percent' ? 'percent' : 'number';
  if (l) Object.assign(f, limits(view, l));
  const hint = l && clean(l.hint || '', 160); if (hint) f.hint = hint;
  const af = formatAffix(st.fmt); if (af.before) f.before = clean(af.before, 12); if (af.after && f.type !== 'percent') f.after = clean(af.after, 12);
  if (!f.before && !f.after && f.type === 'number') { const u = view.isText(r, c + 1); if (u && u.length <= 14 && typeof view.value(r, c + 2) !== 'number') f.after = clean(u, 14); }
  const p = formatPlaces(st.fmt); if (p !== null) f.places = p;
  return f;
};

export const detect = (wb, book, { max = 40, results = 12 } = {}) => {
  const views = wb.sheets.map((_, s) => new View(wb, book, s)), single = new Map(), inRange = new Set(), users = new Map();
  for (const rec of book.formulas) {
    if (!rec.fn) continue;
    for (const b of rec.deps) {
      const n = (b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1);
      if (n === 1) { const k = `${b.s}|${keyOf(b.r1, b.c1)}`; single.set(k, (single.get(k) ?? 0) + 1); } else if (n <= 5000) { book.tick(n); for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) inRange.add(`${b.s}|${keyOf(r, c)}`); }
    }
    for (const p of book.before(rec)) { if (!users.has(p)) users.set(p, []); users.get(p).push(rec); }
  }
  const shown = (s) => wb.sheets[s].state === 'visible' && wb.sheets[s].cells.size;

  // Inputs
  const inputs = [];
  const consider = (s, r, c) => {
    const view = views[s], v = view.raw(r, c), k = `${s}|${keyOf(r, c)}`, st = view.style(r, c), uses = single.get(k) ?? 0, list = view.list(r, c);
    if (view.formula(r, c) || view.hidden(r, c) || isErr(v)) return;
    const open = view.sh.locked && !st.locked, used = uses > 0 || inRange.has(k);
    if (!used) return;
    let score = Math.min(3, uses ? 2 + (uses > 2 ? 1 : 0) : 0);
    const l = view.label(r, c);
    score += l?.side === 'left' ? 2 : l ? 1 : 0;
    if (open) score += 6; else if (view.sh.locked) score -= 3;
    if (list && list.type !== 'none') score += 3;
    if (BLUE.has(st.color)) score += 2;
    if (st.fill && st.fill !== 'FFFFFF' && !st.fill.startsWith('theme0')) score += 1;
    if (typeof v === 'string' && !list) score -= open ? 1 : 4;
    if (v === null) score -= open ? 0 : 1.5;
    const num = (i, j) => typeof view.raw(i, j) === 'number' && !view.formula(i, j), down = view.run(r, c, 1, 0, num) + view.run(r, c, -1, 0, num), across = view.run(r, c, 0, 1, num) + view.run(r, c, 0, -1, num);
    if (across >= 2 || (down >= 6 && !open)) score -= 3; // looks like a table of data
    if (l?.side === 'left' && down > 0 && across === 0 && uses) score += 1;
    if (score >= 4) inputs.push({ score, s, r, c });
  };
  for (const k of new Set([...single.keys(), ...inRange])) { const i = k.indexOf('|'), s = +k.slice(0, i), key = +k.slice(i + 1); if (shown(s)) consider(s, Math.floor(key / COLS), key % COLS); }
  inputs.sort((a, b) => b.score - a.score);
  const fields = inputs.slice(0, max).sort((a, b) => a.s - b.s || a.r - b.r || a.c - b.c);

  // Results: formulas nobody else uses, fed by at least one input
  const reach = new Set(), queue = [];
  const picked = new Set(fields.map((f) => `${f.s}|${keyOf(f.r, f.c)}`));
  for (const rec of book.formulas) if (rec.fn && rec.deps.some((b) => { for (const f of fields) if (f.s === b.s && f.r >= b.r1 && f.r <= b.r2 && f.c >= b.c1 && f.c <= b.c2) return true; return false; })) { reach.add(rec); queue.push(rec); }
  while (queue.length) for (const u of users.get(queue.pop()) ?? []) if (!reach.has(u)) { reach.add(u); queue.push(u); }
  const outs = [];
  for (const rec of reach) {
    const view = views[rec.s], st = view.style(rec.r, rec.c), v = view.value(rec.r, rec.c);
    if (!shown(rec.s) || view.hidden(rec.r, rec.c) || v === '' || (typeof v === 'string' && v.length > 200)) continue;
    const l = view.label(rec.r, rec.c), after = (users.get(rec) ?? []).length;
    let score = after ? 0 : 3;
    score += l?.side === 'left' ? 2 : l ? 0.5 : -1;
    if (st.bold) score += 1.5; if (st.size >= 14) score += 2; if (st.fill && !st.fill.startsWith('theme0')) score += 0.5;
    if (l && WORDS.test(l.text)) score += 1.5;
    if (typeof v === 'string') score -= 1;
    if (isErr(v)) score -= 3;
    const f = (i, j) => !!view.formula(i, j);
    if (view.run(rec.r, rec.c, 0, 1, f) + view.run(rec.r, rec.c, 0, -1, f) >= 2) score -= 2;
    if (view.run(rec.r, rec.c, 1, 0, f) + view.run(rec.r, rec.c, -1, 0, f) >= 12) score -= 3;
    outs.push({ score, s: rec.s, r: rec.r, c: rec.c, size: st.size ?? 11, last: !after });
  }
  outs.sort((a, b) => b.score - a.score || a.s - b.s || a.r - b.r);
  const best = outs[0]?.score ?? 0, kept = outs.filter((o) => o.score >= Math.max(3, best - 4)).slice(0, results);
  if (!kept.length) kept.push(...outs.slice(0, 1));
  // The headline: the biggest type, then the strongest label, then the one furthest down.
  const hero = [...kept].sort((a, b) => b.size - a.size || b.score - a.score || b.s - a.s || b.r - a.r)[0];
  kept.sort((a, b) => a.s - b.s || a.r - b.r || a.c - b.c);

  const ids = new Set(), name = (f) => { let id = slug(f.label) || f.cell.toLowerCase(), n = 2; const base = id; while (ids.has(id)) id = `${base}_${n++}`; ids.add(id); return { id, ...f }; };
  const top = title(wb, views, fields[0]?.s ?? kept[0]?.s ?? 0, Math.min(6, fields[0]?.r ?? kept[0]?.r ?? 6));
  const group = (f) => { const h = views[f.s].section(f.r), t = h && label(h.text); return t && t !== top ? { group: t } : {}; };
  const out = {
    title: top,
    inputs: fields.map((f) => name({ ...describe(views[f.s], f.r, f.c, book), ...group(f) })),
    outputs: kept.map((o) => name({ ...describe(views[o.s], o.r, o.c, book), ...(o === hero ? { main: true } : {}) })),
  };
  for (const o of out.outputs) { delete o.options; delete o.min; delete o.max; delete o.whole; delete o.hint; if (o.type === 'choice' || o.type === 'toggle') o.type = 'text'; }
  const tabs = new Set(out.inputs.map((f) => f.group ?? '')); if (tabs.size === 1) for (const f of out.inputs) delete f.group;
  return out;
};
const title = (wb, views, s, end) => {
  let best = null;
  for (let r = 0; r < end; r++) { const h = views[s]?.heading(r); if (h && (!best || h.size > best.size)) best = h; }
  const t = best ? label(best.text) : wb.title ? clean(wb.title) : '';
  return t || (/^(?:sheet|tabelle|feuil|hoja|foglio|\u0644?\u0648\u0631\u0642\u0629)\s*\d*$/i.test(wb.sheets[s].name) ? '' : clean(wb.sheets[s].name));
};
/** A field for a cell the user picked by hand: "B4" or "Rates!C2". */
export const fieldFor = (wb, book, where, taken = new Set()) => {
  const i = where.lastIndexOf('!'), named = where.slice(0, i), quoted = /^'([\s\S]*)'$/.exec(named), sheet = i < 0 ? null : quoted && !book.byName.has(named.toLowerCase()) ? quoted[1].replace(/''/g, "'") : named, p = parseA1(where.slice(i + 1));
  const s = sheet === null ? 0 : book.byName.get(sheet.toLowerCase());
  if (!p || s === undefined) return null;
  const f = describe(new View(wb, book, s), p.r, p.c, book); let id = slug(f.label) || f.cell.toLowerCase(), n = 2; const base = id;
  while (taken.has(id)) id = `${base}_${n++}`;
  taken.add(id);
  return { id, ...f };
};
