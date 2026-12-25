// Compares what this engine calculates with the answers Excel saved inside the file.
import { isErr, errOf, TooMuch } from './values.js';

export const agrees = (got, want, loose = false) => {
  if (want && typeof want === 'object') return isErr(got) && (got.code === errOf(want.e).code || (want.e === '#VALUE!' && /CALC|SPILL/.test(got.code))); // files store the new error kinds as #VALUE!
  if (isErr(got)) return false;
  if (want === null || want === undefined) want = '';
  if (got === null) got = '';
  if (typeof got === 'number' && typeof want === 'number') return got === want || Math.abs(got - want) <= Math.max((loose ? 2e-7 : 1e-9) * Math.max(Math.abs(got), Math.abs(want)), loose ? 1e-6 : 1e-11);
  return got === want;
};
/** Follows volatile and unsupported cells forward, since anything built on them cannot be compared. */
export const tainted = (book, seed) => {
  const bad = new Set(), users = new Map();
  for (const rec of book.formulas) if (rec.fn) for (const p of book.before(rec)) { if (!users.has(p)) users.set(p, []); users.get(p).push(rec); }
  const queue = book.formulas.filter(seed);
  for (const q of queue) bad.add(q);
  while (queue.length) for (const u of users.get(queue.pop()) ?? []) if (!bad.has(u)) { bad.add(u); queue.push(u); }
  return bad;
};
/** `only` limits the comparison to the formulas one calculator uses. */
export const checkBook = (book, only = null) => {
  const out = { compared: 0, same: 0, different: [], skipped: { unsupported: 0, volatile: 0, unsaved: 0, circular: book.circular.size } };
  if (book.formulas.length > 2e5) throw new TooMuch('This workbook has too many formulas to check');
  const moving = tainted(book, (r) => r.volatile), wrong = new Set();
  // Excel stops these after a few rounds of guessing, so only about 7 digits of its answer are exact.
  const guessed = tainted(book, (r) => /\b(?:X?IRR|RATE|YIELD|[A-Z.]+\.?INV(?:\.2T|\.RT)?)\(/i.test(r.text));
  for (const rec of only ?? book.formulas) {
    if (!rec.fn) { out.skipped.unsupported++; continue; }
    if (moving.has(rec)) { out.skipped.volatile++; continue; }
    if (rec.saved === null || rec.saved === undefined) { out.skipped.unsaved++; continue; }
    const got = book.get(rec.s, rec.r, rec.c);
    out.compared++;
    if (agrees(got, rec.saved, guessed.has(rec))) out.same++;
    else { wrong.add(rec); out.different.push({ rec, at: book.label(rec.s, rec.r, rec.c), formula: rec.text, got: isErr(got) ? got.code : got, want: rec.saved && typeof rec.saved === 'object' ? rec.saved.e : rec.saved }); }
  }
  return out;
};
