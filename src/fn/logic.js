import { def, Ref, Union, Lambda } from '../engine.js';
import { E, Err, Arr, bool, isErr, fold, str } from '../values.js';
import { toA1, colName, quoteSheet } from '../a1.js';
import { flat, areas } from './util.js';
import { formatKind } from '../format.js';

const truths = (a) => {
  const out = [];
  for (const g of a) {
    if (g instanceof Ref || g instanceof Arr || g instanceof Union) { for (const v of flat(g)) { if (isErr(v)) throw v; if (typeof v === 'boolean' || typeof v === 'number') out.push(!!v); } } else { try { out.push(bool(g)); } catch (e) { if (typeof g !== 'string') throw e; } } // typed-in words are ignored, not refused
  }
  if (!out.length) throw E.VALUE;
  return out;
};
def('AND', '+x', (...a) => truths(a).every(Boolean)); def('OR', '+x', (...a) => truths(a).some(Boolean)); def('XOR', '+x', (...a) => truths(a).filter(Boolean).length % 2 === 1);
def('NOT', 'b', (b) => !b); def('TRUE', '', () => true); def('FALSE', '', () => false);
def('NA', '', () => { throw E.NA; });

def('ISERROR', 'e', isErr); def('ISERR', 'e', (v) => isErr(v) && v !== E.NA); def('ISNA', 'e', (v) => v === E.NA);
def('ISBLANK', 'e', (v) => v === null); def('ISNUMBER', 'e', (v) => typeof v === 'number'); def('ISTEXT', 'e', (v) => typeof v === 'string'); def('ISNONTEXT', 'e', (v) => typeof v !== 'string'); def('ISLOGICAL', 'e', (v) => typeof v === 'boolean');
def('ISEVEN', 'v', (v) => { if (typeof v === 'boolean') throw E.VALUE; const n = Math.trunc(Number(v ?? 0)); if (Number.isNaN(n)) throw E.VALUE; return n % 2 === 0; }); def('ISODD', 'v', (v) => { if (typeof v === 'boolean') throw E.VALUE; const n = Math.trunc(Number(v ?? 0)); if (Number.isNaN(n)) throw E.VALUE; return Math.abs(n % 2) === 1; });
def('ISREF', 'x', (v) => v instanceof Ref || v instanceof Union);
def('ISFORMULA', 'x', (v) => { if (!(v instanceof Ref)) throw E.VALUE; return v.book.sheets[v.s].f.has(v.r1 * 16384 + v.c1); });
def('FORMULATEXT', 'x', (v) => { const f = v instanceof Ref && v.book.sheets[v.s].f.get(v.r1 * 16384 + v.c1); if (!f) throw E.NA; return `=${(f.from ?? f).text.replace(/_xlfn\.|_xlws\.|_xlpm\.|_xludf\./gi, '')}`; });
def('ERROR.TYPE', 'e', (v) => { const i = [E.NULL, E.DIV0, E.VALUE, E.REF, E.NAME, E.NUM, E.NA, E.DATA, E.SPILL].indexOf(v); if (i < 0) { if (v === E.CALC) return 14; throw E.NA; } return i + 1; });
def('N', 'x', (v) => { v = v instanceof Ref ? v.at(0, 0) : v instanceof Arr ? v.d[0] : v; if (isErr(v)) throw v; return typeof v === 'number' ? v : v === true ? 1 : 0; });
def('TYPE', 'x', (v) => { if (v instanceof Ref) v = v.one ? v.at(0, 0) : new Arr(2, 1, [0, 0]); if (v instanceof Lambda) return 128; return v instanceof Arr ? 64 : v instanceof Err ? 16 : typeof v === 'string' ? 2 : typeof v === 'boolean' ? 4 : 1; });
def('SHEET', '?x', function (v) { if (v === undefined) return this.s + 1; if (v instanceof Ref) return v.s + 1; const i = this.book.byName.get(fold(str(v))); if (i === undefined) throw E.NA; return i + 1; });
def('SHEETS', '?x', function (v) { return v === undefined ? this.book.sheets.length : areas(v)?.length ?? 1; });
def('CELL', 's?x', function (what, v) {
  const ref = v === undefined ? new Ref(this.book, this.s, this.r, this.c, this.r, this.c) : v;
  if (!(ref instanceof Ref)) throw E.VALUE;
  const at = ref.at(0, 0);
  switch (fold(what)) {
    case 'address': return (ref.s === this.s ? '' : `${quoteSheet(this.book.sheets[ref.s].name)}!`) + `$${colName(ref.c1)}$${ref.r1 + 1}`;
    case 'row': return ref.r1 + 1; case 'col': return ref.c1 + 1;
    case 'filename': return `[workbook.xlsx]${this.book.sheets[ref.s].name}`; // people cut the sheet name out of this
    case 'contents': return at; case 'type': return at === null ? 'b' : typeof at === 'string' ? 'l' : 'v';
    default: throw E.VALUE; // widths, colours and formats are not carried along
  }
});
export { toA1, formatKind };
