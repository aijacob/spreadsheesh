// Reads an .xlsx or .xlsm file into plain data: values, formulas, Excel's saved answers and just enough styling.
import { Zip } from './office/zip.js';
import { scan, attrs, unescapeXml } from './office/xml.js';
import { decodeXml } from './office/bytes.js';
import { TooBig } from './office/inflate.js';
import { parseA1, parseBox, toA1 } from './a1.js';
import { shift } from './formula.js';
import { parseDateText } from './dates.js';
import { builtinFormat } from './format.js';

export class NotReadable extends Error {}
const MAX_CELLS = 1.5e6;
const xstr = (s) => (s?.includes('_x') ? s.replace(/_x([0-9A-F]{4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) : s);

export const readXlsx = (bytes) => {
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new NotReadable('This is either an old .xls file or a workbook with a password. Open it in Excel and save it as .xlsx without a password.');
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) throw new NotReadable('This is not an Excel workbook. Save it as .xlsx first. In Google Sheets: File, Download, Microsoft Excel.');
  let zip;
  try { zip = Zip.read(bytes); } catch (e) { throw e instanceof TooBig ? e : new NotReadable(e.message); }
  const part = (name) => { const b = zip.get(name); return b ? decodeXml(b) : null; };
  const rels = (of) => {
    const i = of.lastIndexOf('/'), dir = of.slice(0, i + 1), src = part(`${dir}_rels/${of.slice(i + 1)}.rels`), out = new Map();
    if (src) scan(src, { open(n, a) { if (n !== 'Relationship') return; const t = attrs(a); if (t.TargetMode === 'External') return; const p = []; for (const s of (t.Target?.[0] === '/' ? t.Target.slice(1) : dir + (t.Target ?? '')).split('/')) { if (s === '..') p.pop(); else if (s && s !== '.') p.push(s); } out.set(t.Id, { target: p.join('/'), type: (t.Type ?? '').split('/').pop() }); } });
    return out;
  };
  let main = 'xl/workbook.xml';
  for (const r of rels('').values()) if (r.type === 'officeDocument') main = r.target;
  const book = part(main);
  if (!book) throw new NotReadable(zip.has('content.xml') ? 'This is an OpenDocument file. Save it as .xlsx first.' : zip.has('word/document.xml') || zip.has('ppt/presentation.xml') ? 'This is a Word or PowerPoint file, not a spreadsheet.' : /\.bin$/.test(main) ? 'This is an .xlsb workbook. Save it as .xlsx first.' : 'This zip file has no workbook in it.');
  const links = rels(main), wb = { sheets: [], names: [], tables: [], date1904: false, iterate: false, styles: [], external: zip.names().some((n) => /externalLinks\//i.test(n)) };

  let name = null, body = '';
  scan(book, {
    open(n, a) {
      const t = attrs(a);
      if (n === 'sheet') wb.sheets.push({ name: t.name ?? `Sheet${wb.sheets.length + 1}`, state: t.state ?? 'visible', part: links.get(t.id)?.target, kind: links.get(t.id)?.type, cells: new Map(), style: new Map(), merges: [], lists: [], hiddenRows: [], filters: [], hiddenCols: [], locked: false });
      else if (n === 'workbookPr') { if (t.date1904) wb.date1904 = t.date1904 === '1' || t.date1904 === 'true'; }
      else if (n === 'calcPr') { wb.iterate = t.iterate === '1' || t.iterate === 'true'; wb.asShown = t.fullPrecision === '0' || t.fullPrecision === 'false'; }
      else if (n === 'definedName') { name = t; body = ''; }
    },
    text(s) { if (name) body += s; },
    close(n) { if (n === 'definedName' && name) { if (name.name && body.trim() && wb.names.length < 200000) wb.names.push({ name: name.name.replace(/^_xlnm\./, ''), f: body.trim(), sheet: name.localSheetId === undefined ? null : +name.localSheetId, hidden: name.hidden === '1' }); name = null; } },
  });
  if (!wb.sheets.length) throw new NotReadable('This workbook has no sheets.');

  const strings = [], sst = part([...links.values()].find((r) => r.type === 'sharedStrings')?.target ?? 'xl/sharedStrings.xml');
  if (sst) { let cur = null, on = false, ph = 0; scan(sst, { open(n) { if (n === 'si') cur = ''; else if (n === 't') on = !ph; else if (n === 'rPh') ph++; }, text(s) { if (on && cur !== null) cur += s; }, close(n) { if (n === 't') on = false; else if (n === 'rPh') ph--; else if (n === 'si') { strings.push(xstr(cur) ?? ''); cur = null; } } }); }
  const st = part([...links.values()].find((r) => r.type === 'styles')?.target ?? 'xl/styles.xml');
  if (st) wb.styles = readStyles(st);

  const total = { cells: 0 };
  wb.sheets.forEach((sh, i) => { if (sh.part && sh.kind === 'worksheet') readSheet(part(sh.part) ?? '', sh, strings, total); if (sh.part) for (const r of rels(sh.part).values()) if (r.type === 'table') { const t = readTable(part(r.target) ?? ''); if (t) { wb.tables.push({ ...t, sheet: i }); if (t.filtered) sh.filters.push(parseBox(t.ref)); } } delete sh.part; });
  // Which program calculated the saved answers. Google Sheets does not say.
  const app = /<(?:\w+:)?Application>([^<]{0,80})/.exec(part('docProps/app.xml') ?? '')?.[1] ?? '';
  wb.savedBy = /Microsoft|Excel/i.test(app) ? 'Excel' : /LibreOffice/i.test(app) ? 'LibreOffice' : 'your spreadsheet program';
  const core = part('docProps/core.xml');
  if (core) { let on = false; scan(core, { open(n) { on = n === 'title'; }, text(s) { if (on) wb.title = (wb.title ?? '') + s; }, close() { on = false; } }); }
  return wb;
};

const readStyles = (src) => {
  const fmts = new Map(), fonts = [], fills = [], xfs = [];
  const path = [];
  let font = null, fill = null, xf = null;
  scan(src, {
    open(n, a) {
      const t = attrs(a), up = path[path.length - 1];
      if (n === 'numFmt' && up === 'numFmts') fmts.set(+t.numFmtId, t.formatCode ?? 'General');
      else if (n === 'font' && up === 'fonts') font = {};
      else if (font && n === 'b') font.bold = t.val !== '0' && t.val !== 'false';
      else if (font && n === 'sz') font.size = +t.val;
      else if (font && n === 'color') font.color = t.rgb ? t.rgb.slice(-6).toUpperCase() : t.theme !== undefined ? `theme${t.theme}` : t.indexed ? `i${t.indexed}` : null;
      else if (n === 'fill' && up === 'fills') fill = { color: null };
      else if (fill && n === 'patternFill') fill.on = t.patternType && t.patternType !== 'none';
      else if (fill && n === 'fgColor' && fill.on) fill.color = t.rgb ? t.rgb.slice(-6).toUpperCase() : t.theme !== undefined ? `theme${t.theme}${t.tint ? `:${(+t.tint).toFixed(2)}` : ''}` : t.indexed ? `i${t.indexed}` : null;
      else if (n === 'xf' && up === 'cellXfs') xf = { fmt: +(t.numFmtId ?? 0), font: +(t.fontId ?? 0), fill: +(t.fillId ?? 0), locked: true };
      else if (xf && n === 'protection' && (t.locked === '0' || t.locked === 'false')) xf.locked = false;
      path.push(n);
    },
    close(n) { path.pop(); if (n === 'font' && font && path[path.length - 1] === 'fonts') { fonts.push(font); font = null; } else if (n === 'fill' && fill && path[path.length - 1] === 'fills') { fills.push(fill); fill = null; } else if (n === 'xf' && xf && path[path.length - 1] === 'cellXfs') { xfs.push(xf); xf = null; } },
  });
  return xfs.map((x) => ({ fmt: fmts.get(x.fmt) ?? builtinFormat(x.fmt) ?? 'General', bold: !!fonts[x.font]?.bold, size: fonts[x.font]?.size ?? 11, color: fonts[x.font]?.color ?? null, fill: fills[x.fill]?.color ?? null, locked: x.locked }));
};

/** A filter arrow alone hides nothing. One of these inside it means rows are filtered out. */
const FILTERS = new Set(['filters', 'customFilters', 'dynamicFilter', 'top10', 'colorFilter']);
const readSheet = (src, sh, strings, total) => {
  const shared = new Map();
  let row = -1, col = -1, cell = null, val = '', fx = null, inF = false, inV = false, inT = false, ph = 0, list = null, listPart = null, filter = null;
  const flush = () => {
    const { r, c, t } = cell, a1 = toA1(r, c);
    let v = null;
    if (val !== '' || cell.has) {
      if (t === 's') v = strings[+val] ?? '';
      else if (t === 'str' || t === 'inlineStr') v = xstr(val);
      else if (t === 'b') v = val.trim() === '1' || /^true$/i.test(val.trim());
      else if (t === 'e') v = { e: val.trim() || '#VALUE!' };
      else if (t === 'd') v = parseDateText(val.replace('T', ' ').replace(/Z$|\.\d+Z?$/, '')) ?? val;
      else { const n = Number(val); v = val.trim() === '' ? null : Number.isFinite(n) ? n : val; }
    }
    let f = null, arr = null, table = false;
    if (fx) {
      const text = xstr(fx.text);
      if (fx.t === 'shared' && fx.si !== undefined) {
        if (text) { shared.set(fx.si, { text, r, c }); f = text; } else { const m = shared.get(fx.si); if (m) { try { f = shift(m.text, r - m.r, c - m.c); } catch { f = m.text; } } }
      } else if (fx.t === 'dataTable') table = true;
      else if (text) { f = text; if (fx.t === 'array') arr = fx.ref ?? a1; }
    }
    if (f !== null) sh.cells.set(a1, arr ? { f, v, a: arr } : { f, v });
    else if (table) sh.cells.set(a1, { f: 'TABLE()', v });
    else if (v !== null) sh.cells.set(a1, v); // "" is text, which is not the same as an empty cell
    if (cell.s) sh.style.set(a1, cell.s);
    if (++total.cells > MAX_CELLS) throw new TooBig('This workbook has more than 1.5 million cells');
  };
  scan(src, {
    open(n, a, self) {
      if (n === 'c') {
        const t = attrs(a), p = t.r ? parseA1(t.r) : null;
        col = p ? p.c : col + 1; if (p) row = p.r;
        cell = { r: Math.max(row, 0), c: col, t: t.t ?? 'n', s: +(t.s ?? 0) || 0, has: false }; val = ''; fx = null;
      } else if (n === 'v') { inV = true; if (cell) cell.has = true; }
      else if (n === 'f') { const t = attrs(a); fx = { t: t.t, si: t.si, ref: t.ref, text: '' }; inF = true; }
      else if (n === 'is') { if (cell) cell.has = true; }
      else if (n === 'rPh') ph++;
      else if (n === 't') inT = !!cell && !ph;
      else if (n === 'row') { const t = attrs(a); row = t.r ? +t.r - 1 : row + 1; col = -1; if (t.hidden === '1' || t.hidden === 'true') sh.hiddenRows.push(row); }
      else if (n === 'col') { const t = attrs(a); if ((t.hidden === '1' || t.hidden === 'true') && sh.hiddenCols.length < 500) sh.hiddenCols.push([+t.min - 1, +t.max - 1]); }
      else if (n === 'mergeCell') { const b = parseBox(attrs(a).ref ?? ''); if (b && sh.merges.length < 20000) sh.merges.push(b); }
      else if (n === 'autoFilter') filter = parseBox(attrs(a).ref ?? '');
      else if (filter && FILTERS.has(n)) { sh.filters.push(filter); filter = null; }
      else if (n === 'sheetProtection') { const t = attrs(a); sh.locked = t.sheet === '1' || t.sheet === 'true'; }
      else if (n === 'dataValidation' || n === 'ext:dataValidation') { const t = attrs(a); list = { at: (t.sqref ?? '').split(/\s+/).map(parseBox).filter(Boolean).slice(0, 500), type: t.type ?? 'none', op: t.operator ?? 'between', hint: t.prompt ?? '', title: t.promptTitle ?? '', f1: '', f2: '' }; if (self) list = null; }
      else if (list && /^(?:ext:)?formula1$/.test(n)) listPart = 'f1'; else if (list && /^(?:ext:)?formula2$/.test(n)) listPart = 'f2'; else if (list && n === 'ext:sqref') listPart = 'sq';
    },
    text(s) { if (inF && fx) fx.text += s; else if (inV || inT) val += s; else if (listPart === 'sq') list.at = s.trim().split(/\s+/).map(parseBox).filter(Boolean).slice(0, 500); else if (list && listPart) list[listPart] += s; },
    close(n) {
      if (n === 'c') { if (cell) flush(); cell = null; } else if (n === 'v') inV = false; else if (n === 'f') inF = false; else if (n === 't') inT = false; else if (n === 'rPh') ph--;
      else if (/^(?:ext:)?(?:formula[12]|sqref)$/.test(n)) listPart = null;
      else if (n === 'dataValidation' || n === 'ext:dataValidation') { if (list && list.type !== 'none' && sh.lists.length < 3000) sh.lists.push(list); list = null; }
    },
  });
};

const readTable = (src) => {
  let t = null; const columns = [];
  scan(src, { open(n, a) { const q = attrs(a); if (n === 'table') t = { name: q.displayName ?? q.name, ref: q.ref, headers: +(q.headerRowCount ?? 1), totals: +(q.totalsRowCount ?? 0) }; else if (t && FILTERS.has(n)) t.filtered = true; else if (n === 'tableColumn') columns.push(xstr(q.name ?? '')); } });
  return t?.name && t.ref ? { ...t, columns } : null;
};
export { unescapeXml };
