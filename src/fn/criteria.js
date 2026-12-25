// COUNTIF style conditions: ">=5", "<>", "ab*", "?" and "~*".
import { fold, compare, isErr, sameNum, errOf, Err, str, E } from '../values.js';
import { parseNumberText } from '../dates.js';

const hasWild = (s) => /[*?~]/.test(s);
/** Matches * and ? without a regular expression, so no pattern can make it hang. */
export const wild = (pattern, s) => {
  const p = [];
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '~') { if (i + 1 < pattern.length) p.push(pattern[++i]); }
    else p.push(ch === '*' ? 1 : ch === '?' ? 2 : ch);
  }
  let i = 0, j = 0, star = -1, mark = 0;
  while (i < s.length) {
    if (j < p.length && p[j] === 1) { star = j++; mark = i; } else if (j < p.length && (p[j] === 2 || p[j] === s[i])) { i++; j++; } else if (star >= 0) { j = star + 1; i = ++mark; } else return false;
  }
  while (p[j] === 1) j++;
  return j === p.length;
};
/** An equality test for MATCH, VLOOKUP and friends: same type, ignoring case, wildcards only in text. */
export const equals = (key, wildcards = true) => {
  if (typeof key === 'string') {
    const k = fold(key);
    if (wildcards && hasWild(k)) return (v) => typeof v === 'string' && wild(k, fold(v));
    return (v) => typeof v === 'string' && fold(v) === k;
  }
  if (typeof key === 'number') return (v) => typeof v === 'number' && sameNum(v, key);
  if (key === null) return (v) => v === 0;
  return (v) => v === key;
};

const typed = (s) => {
  const n = parseNumberText(s);
  if (n !== null) return n;
  if (/^true$/i.test(s)) return true;
  if (/^false$/i.test(s)) return false;
  if (/^#(NULL!|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A)$/i.test(s)) return errOf(s);
  return s;
};
export const criterion = (c) => {
  if (c === null || c === undefined) return (v) => v === 0;
  if (c instanceof Err) return (v) => v === c;
  if (typeof c === 'boolean') return (v) => v === c;
  if (typeof c === 'number') return (v) => (typeof v === 'number' ? sameNum(v, c) : typeof v === 'string' && v !== '' && parseNumberText(v) === c);
  if (typeof c !== 'string') throw E.VALUE;
  const [, op, rest] = /^(<=|>=|<>|=|<|>)?([\s\S]*)$/.exec(c);
  if (op === undefined || op === '=' || op === '<>') {
    const not = op === '<>';
    if (rest === '') { if (op === '=') return (v) => v === null; if (not) return (v) => v !== null; return (v) => v === null || v === ''; }
    const k = typed(rest);
    let same;
    if (typeof k === 'number') same = (v) => (typeof v === 'number' ? sameNum(v, k) : typeof v === 'string' && v !== '' && parseNumberText(v) === k);
    else if (typeof k === 'string') { const f = equals(k); same = (v) => f(v); } else same = (v) => v === k;
    if (not) return typeof k === 'number' ? (v) => !(typeof v === 'number' && sameNum(v, k)) : (v) => !same(v);
    return same;
  }
  const k = typed(rest), t = typeof k;
  if (rest === '') return () => false;
  return (v) => {
    if (typeof v !== t || isErr(v)) return false;
    const d = compare(v, k);
    return op === '<' ? d < 0 : op === '>' ? d > 0 : op === '<=' ? d <= 0 : d >= 0;
  };
};
export { hasWild, str };
