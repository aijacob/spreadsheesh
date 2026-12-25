// The library: read a workbook, choose its inputs and results, get a calculator.
import { readXlsx, NotReadable } from './xlsx.js';
import { Book } from './engine.js';
import './functions.js';
import { detect, fieldFor, clean, slug } from './detect.js';
import { pack } from './pack.js';
import { checkBook } from './check.js';
import { Calculator } from './calculator.js';
import { buildHtml, embedCode, isColor } from './html.js';
import { TooMuch } from './values.js';

export { Calculator, buildHtml, embedCode, isColor, NotReadable, TooMuch, clean, slug };
export { functionNames } from './functions.js';

/**
 * Opens an .xlsx or .xlsm file (as a Uint8Array).
 * `inputs` and `outputs` are cell addresses such as "Quote!C5". Leave them out and they are detected.
 */
export const open = (bytes, { inputs, outputs, title, main, limit, time } = {}) => {
  const wb = readXlsx(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)), book = new Book(wb, { limit, time });
  book.calculate();
  const found = detect(wb, book), taken = new Set(), miss = (kind, c) => { throw new NotReadable(`There is no cell ${c} for ${kind}. Write it like B4 or Sheet1!B4.`); };
  const pick = (kind, list) => list.map((c) => { const same = (f) => (`${wb.sheets[f.s].name}!${f.cell}`.toLowerCase() === c.toLowerCase() || (f.cell.toLowerCase() === c.toLowerCase() && f.s === 0)), f = fieldFor(wb, book, c, taken) ?? miss(kind, c), known = found.inputs.find(same); return { ...f, ...(kind === 'an input' && known?.group ? { group: known.group } : {}) }; });
  const spec = { title: title ?? found.title, inputs: inputs ? pick('an input', inputs) : found.inputs, outputs: outputs ? pick('a result', outputs).map(({ options, min, max, whole, hint, ...f }) => ({ ...f, type: ['choice', 'toggle'].includes(f.type) ? 'text' : f.type })) : found.outputs };
  if (outputs || main) { for (const o of spec.outputs) delete o.main; const m = main ? spec.outputs.find((o) => o.id === main || o.label.toLowerCase() === main.toLowerCase() || o.cell.toLowerCase() === main.toLowerCase()) : spec.outputs[0]; if (m) m.main = true; }
  for (const f of spec.inputs) if (book.sheets[f.s].f.has(cellKey(f.cell))) throw new NotReadable(`${wb.sheets[f.s].name}!${f.cell} holds a formula, so it cannot be an input.`);
  return new Workbook(wb, book, spec);
};
const cellKey = (a1) => { const m = /^([A-Z]+)(\d+)$/.exec(a1); let c = 0; for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64; return (+m[2] - 1) * 16384 + c - 1; };

export class Workbook {
  constructor(wb, book, spec) { this.wb = wb; this.book = book; this.spec = spec; }
  get sheets() { return this.wb.sheets.map((s) => ({ name: s.name, hidden: s.state !== 'visible', cells: s.cells.size })); }
  /** Every formula in the file against the answer that Excel, or the program named in savedBy, stored in it. */
  check() { const r = checkBook(this.book); return { savedBy: this.wb.savedBy, formulas: this.book.formulas.length, compared: r.compared, same: r.same, different: r.different.map(({ at, formula, got, want }) => ({ at, formula, got, want })), skipped: r.skipped, unsupported: this.book.issues.map((i) => ({ at: this.book.label(i.s, i.r, i.c), why: i.why, formula: i.formula })) }; }
  pack() { if (!this.spec.outputs.length) throw new NotReadable('No result was found in this workbook. Say which cells hold the answers.'); return (this.packed ??= pack(this.wb, this.book, this.spec)); }
  get data() { return this.pack().data; }
  get report() { return this.pack().report; }
  calculator(options) { return new Calculator(this.data, options); }
  html(look) { return buildHtml(this.data, look); }
}
