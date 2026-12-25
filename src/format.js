// Excel number formats: "#,##0.00", "0.0%", "dd mmm yyyy", "[Red](0)", "# ?/?" and the rest.
import { toYMD, toHMS, weekday, MONTHS, DAYS } from './dates.js';
import { numText } from './values.js';

const BUILTIN = {
  0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 5: '$#,##0_);($#,##0)', 6: '$#,##0_);[Red]($#,##0)', 7: '$#,##0.00_);($#,##0.00)', 8: '$#,##0.00_);[Red]($#,##0.00)',
  9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??', 14: 'm/d/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yyyy h:mm',
  37: '#,##0_);(#,##0)', 38: '#,##0_);[Red](#,##0)', 39: '#,##0.00_);(#,##0.00)', 40: '#,##0.00_);[Red](#,##0.00)', 41: '_(* #,##0_);_(* (#,##0);_(* "-"_);_(@_)', 42: '_($* #,##0_);_($* (#,##0);_($* "-"_);_(@_)', 43: '_(* #,##0.00_);_(* (#,##0.00);_(* "-"??_);_(@_)', 44: '_($* #,##0.00_);_($* (#,##0.00);_($* "-"??_);_(@_)',
  45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0', 48: '##0.0E+0', 49: '@',
};
export const builtinFormat = (id) => BUILTIN[id];

/** What a cell shows for a plain number: at most 11 characters, like a default column. */
export const general = (n) => {
  if (n === 0) return '0';
  const a = Math.abs(n), s = n < 0 ? '-' : '';
  if (a >= 1e11 || a < 1e-9) { const [m, e] = Number(a.toPrecision(6)).toExponential().split('e'); return `${s}${m}E${e[0]}${e.slice(1).padStart(2, '0')}`; }
  const intLen = Math.max(1, Math.floor(Math.log10(a)) + 1);
  const t = a.toFixed(Math.max(0, Math.min(10, 10 - intLen)));
  return s + (t.includes('.') ? t.replace(/\.?0+$/, '') : t);
};

const split = (code) => {
  const out = [[]];
  for (let i = 0; i < code.length; i++) {
    const ch = code[i], cur = out[out.length - 1];
    if (ch === '"') { const j = code.indexOf('"', i + 1), end = j < 0 ? code.length : j; cur.push({ lit: code.slice(i + 1, end) }); i = end; }
    else if (ch === '\\') cur.push({ lit: code[++i] ?? '' });
    else if (ch === '_') { i++; cur.push({ lit: ' ' }); }
    else if (ch === '*') i++;
    else if (ch === '[') { const j = code.indexOf(']', i), end = j < 0 ? code.length : j; cur.push({ tag: code.slice(i + 1, end) }); i = end; }
    else if (ch === ';') out.push([]);
    else cur.push(ch);
  }
  return out;
};
const cache = new Map();
const parseFormat = (code) => {
  if (code.length > 255) code = 'General';
  let f = cache.get(code);
  if (f) return f;
  f = split(code).slice(0, 4).map((raw) => {
    const sec = { parts: [], cond: null, date: false, elapsed: false, text: false, color: null };
    for (const p of raw) {
      if (p.tag === undefined) { sec.parts.push(p); continue; }
      const m = /^(<=|>=|<>|=|<|>)\s*(-?[\d.]+)$/.exec(p.tag);
      if (m) sec.cond = [m[1], +m[2]];
      else if (/^(h+|m+|s+)$/i.test(p.tag)) { sec.parts.push({ el: p.tag[0].toLowerCase(), n: p.tag.length }); sec.date = sec.elapsed = true; }
      else if (p.tag[0] === '$') { const sym = p.tag.slice(1).split('-')[0]; if (sym) sec.parts.push({ lit: sym }); }
      else if (/^(black|blue|cyan|green|magenta|red|white|yellow|color\s*\d+)$/i.test(p.tag)) sec.color = p.tag.toLowerCase();
    }
    const bare = sec.parts.filter((p) => typeof p === 'string').join('');
    sec.text = bare.includes('@');
    if (/general/i.test(bare)) sec.general = true;
    else if (/[ymdhs]/i.test(bare.replace(/e[+-]/gi, '')) && !/[#?]/.test(bare)) sec.date = true;
    return sec;
  });
  if (cache.size > 500) cache.clear();
  cache.set(code, f);
  return f;
};

const pad = (n, w) => String(n).padStart(w, '0');
const asDate = (sec, v) => {
  // Runs of the same letter become one token. "m" next to hours or seconds means minutes.
  const toks = [], P = sec.parts;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (typeof p !== 'string') { toks.push(p); continue; }
    const low = p.toLowerCase();
    if (low === 'a') { const s = P.slice(i, i + 5).map((q) => (typeof q === 'string' ? q : '')).join('').toLowerCase(); if (s === 'am/pm') { toks.push({ ap: P.slice(i, i + 5).join('') }); i += 4; continue; } if (s.startsWith('a/p')) { toks.push({ ap: P.slice(i, i + 3).join('') }); i += 2; continue; } }
    if ('ymdhse'.includes(low)) { let n = 1; while (typeof P[i + 1] === 'string' && P[i + 1].toLowerCase() === low) { n++; i++; } toks.push({ k: low === 'e' ? 'y' : low, n: low === 'e' ? 4 : n }); continue; }
    if (p === '.' && P[i + 1] === '0') { let n = 0; while (P[i + 1] === '0') { n++; i++; } toks.push({ frac: n }); continue; }
    toks.push({ lit: p });
  }
  const letters = toks.filter((t) => t.k || t.el);
  letters.forEach((t, i) => { if (t.k === 'm' && t.n <= 2 && ((letters[i - 1]?.k ?? letters[i - 1]?.el) === 'h' || (letters[i + 1]?.k ?? letters[i + 1]?.el) === 's')) t.k = 'min'; });
  const half = toks.some((t) => t.ap), places = Math.min(3, Math.max(0, ...toks.map((t) => t.frac ?? 0)));
  const unit = 86400 * 10 ** places, total = Math.round(v * unit), secs = Math.floor(total / 10 ** places), rest = total % 10 ** places;
  const day = Math.floor(secs / 86400), t = secs - day * 86400;
  const hms = { h: Math.floor(t / 3600), m: Math.floor(t / 60) % 60, s: t % 60 }, d = toYMD(day), wd = weekday(day) - 1;
  if (!places && !toks.some((q) => q.k === 's' || q.el === 's')) { const e = toHMS(v); hms.h = e.h; hms.m = e.m; }
  return toks.map((q) => {
    if (q.lit !== undefined) return q.lit;
    if (q.ap) return q.ap.length === 5 ? (hms.h < 12 ? 'AM' : 'PM') : q.ap[hms.h < 12 ? 0 : 2];
    if (q.frac) return `.${pad(Math.floor(rest / 10 ** Math.max(0, places - q.frac)), Math.min(q.frac, places)).padEnd(q.frac, '0')}`;
    if (q.el) return pad(q.el === 'h' ? Math.floor(secs / 3600) : q.el === 'm' ? Math.floor(secs / 60) : secs, q.n);
    const w = q.n;
    if (q.k === 'y') return w <= 2 ? pad(d.y % 100, 2) : pad(d.y, 4);
    if (q.k === 'm') return w === 1 ? d.m : w === 2 ? pad(d.m, 2) : w === 3 ? MONTHS[d.m - 1].slice(0, 3) : w === 5 ? MONTHS[d.m - 1][0] : MONTHS[d.m - 1];
    if (q.k === 'd') return w === 1 ? d.d : w === 2 ? pad(d.d, 2) : w === 3 ? DAYS[wd].slice(0, 3) : DAYS[wd];
    if (q.k === 'h') { const h = half ? hms.h % 12 || 12 : hms.h; return pad(h, Math.min(w, 2)); }
    return pad(q.k === 'min' ? hms.m : hms.s, Math.min(w, 2));
  }).join('');
};

const DIGIT = (p) => p === '0' || p === '#' || p === '?';
const fillInt = (slots, s, comma) => {
  // Right to left: each 0, # or ? takes a digit, and the first slot takes all that are left.
  const out = [];
  let i = s.length, put = 0;
  const group = () => { if (comma && put && put % 3 === 0) out.push(','); };
  const at = slots.reduce((a, p, j) => (DIGIT(p) ? [...a, j] : a), []);
  for (let j = slots.length - 1; j >= 0; j--) {
    const p = slots[j];
    if (!DIGIT(p)) { if (p !== ',') out.push(p.lit ?? p); continue; }
    if (i > 0) { group(); out.push(s[--i]); put++; } else if (p === '0') { group(); out.push('0'); put++; } else if (p === '?') out.push(' ');
    if (j === at[0]) while (i > 0) { group(); out.push(s[--i]); put++; }
  }
  return out.reverse().join('');
};
const decimal = (n, places) => { // rounds the digits a person sees
  const v = n < 1e15 ? Number(n.toPrecision(15)) : n;
  if (places > 20) return `${v.toFixed(20)}${'0'.repeat(Math.min(places, 40) - 20)}`;
  const s = v.toFixed(places), up = Number(`${v}e${places}`);
  if (!Number.isFinite(up) || up > 1e15) return s;
  const r = String(Math.floor(up + 0.5)).padStart(places + 1, '0');
  return places ? `${r.slice(0, -places)}.${r.slice(-places)}` : r;
};
const asNumber = (sec, v) => {
  const P = sec.parts;
  let n = Math.abs(v);
  const pct = P.filter((p) => p === '%').length;
  n *= 100 ** pct;
  if (!P.some(DIGIT)) return P.map((p) => p.lit ?? p).join('');
  const slash = P.indexOf('/');
  if (slash > 0 && P.slice(0, slash).some(DIGIT)) return asFraction(P, n, slash);
  const e = P.findIndex((p, i) => (p === 'E' || p === 'e') && (P[i + 1] === '+' || P[i + 1] === '-'));
  const body = e < 0 ? P : P.slice(0, e);
  const dot = body.indexOf('.');
  let left = dot < 0 ? body : body.slice(0, dot), right = dot < 0 ? [] : body.slice(dot + 1);
  // A comma after the last digit divides by a thousand, one between digits groups them.
  const lastDigit = (a) => a.reduce((k, p, i) => (DIGIT(p) ? i : k), -1);
  const tail = right.length && lastDigit(right) >= 0 ? right : left, cut = lastDigit(tail);
  let scale = 0;
  while (tail[cut + 1 + scale] === ',') scale++;
  n /= 1000 ** scale;
  const strip = (a) => a.filter((p, i) => !(p === ',' && i > lastDigit(a)));
  if (tail === right) right = strip(right); else left = strip(left);
  const comma = left.some((p, i) => p === ',' && left.slice(0, i).some(DIGIT) && left.slice(i).some(DIGIT));
  const places = right.filter(DIGIT).length;
  let exp = 0;
  if (e >= 0) {
    const size = Math.max(1, left.filter(DIGIT).length);
    if (n) { exp = Math.floor(Math.log10(n)); exp = size > 1 ? Math.floor(exp / size) * size : exp; let m = n / 10 ** exp; if (Number(m.toFixed(places)) >= 10 ** size) { exp += size; m = n / 10 ** exp; } n = m; }
  }
  const [i, d = ''] = decimal(n, places).split('.');
  let out = fillInt(left, i === '0' ? '' : i, comma);
  if (dot >= 0) {
    const keep = right.filter(DIGIT);
    let last = d.length;
    while (last > 0 && d[last - 1] === '0' && keep[last - 1] !== '0') last--;
    let k = 0;
    out += '.' + right.map((p) => { if (!DIGIT(p)) return p.lit ?? p; const ch = k < last ? d[k] : p === '?' ? ' ' : ''; k++; return ch; }).join('');
  }
  if (e >= 0) {
    const w = P.slice(e + 2).filter(DIGIT).length;
    out += `E${exp < 0 ? '-' : P[e + 1] === '+' ? '+' : ''}${pad(Math.abs(exp), w)}${P.slice(e + 2).filter((p) => !DIGIT(p)).map((p) => p.lit ?? p).join('')}`;
  }
  return out;
};
const asFraction = (P, n, slash) => {
  let a = slash - 1; while (a >= 0 && !DIGIT(P[a])) a--;
  let top = a; while (top > 0 && DIGIT(P[top - 1])) top--;
  let b = slash + 1; while (b < P.length && P[b] === ' ') b++;
  let end = b; while (end < P.length && (DIGIT(P[end]) || /\d/.test(P[end]))) end++;
  const den = P.slice(b, end).join(''), head = P.slice(0, top), mixed = head.some(DIGIT);
  const int = mixed ? Math.floor(n + 1e-12) : 0, f = n - int;
  let p, q;
  if (/^[1-9]\d*$/.test(den)) { q = +den; p = Math.round(f * q); } else {
    const max = 10 ** Math.min(4, den.length) - 1; let best = Infinity; p = 0; q = 1;
    for (let k = 1; k <= max; k++) { const t = Math.round(f * k), er = Math.abs(f - t / k); if (er < best - 1e-15) { best = er; p = t; q = k; if (er < 1e-12) break; } }
  }
  let whole = int; if (mixed && p === q) { whole++; p = 0; }
  const w = Math.max(top === a ? 1 : a - top + 1), lead = mixed ? fillInt(head.filter((x) => x !== ' '), whole ? String(whole) : p ? '' : '0', false) : head.map((x) => x.lit ?? x).join('');
  const rest = P.slice(end).map((x) => x.lit ?? x).join('');
  if (!p && mixed) return `${lead}${' '.repeat(1 + w + 1 + den.length)}${rest}`;
  return `${lead}${mixed ? ' ' : ''}${String(p).padStart(w)}/${String(q).padEnd(den.length)}${rest}`;
};

const meets = ([op, k], v) => (op === '<' ? v < k : op === '>' ? v > k : op === '<=' ? v <= k : op === '>=' ? v >= k : op === '=' ? v === k : v !== k);
/** Formats one value. Text goes through the @ section, TRUE and FALSE are shown as they are. */
export const formatValue = (v, code = 'General') => {
  if (code.length > 255) code = 'General'; // Excel's own limit
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'object') return v.code ?? '';
  const secs = parseFormat(code || 'General');
  if (typeof v === 'string') { const s = secs.length > 3 ? secs[3] : secs.find((q) => q.text); return s ? s.parts.map((p) => (p === '@' ? v : p.lit ?? p)).join('') : v; }
  const nums = secs.length > 1 && secs[secs.length - 1].text && !secs[secs.length - 1].cond ? secs.slice(0, -1) : secs.slice(0, 3);
  let sec, minus = false;
  if (nums.some((s) => s.cond)) { sec = nums.find((s, i) => (s.cond ? meets(s.cond, v) : i > 0 || !nums[1])) ?? (nums[nums.length - 1].cond ? null : nums[nums.length - 1]); if (!sec) return (v < 0 ? '-' : '') + general(Math.abs(v)); minus = v < 0 && sec === nums[0]; }
  else if (v > 0 || nums.length < 2) { sec = nums[0]; minus = v < 0; }
  else if (v < 0) sec = nums[1];
  else sec = nums[2] ?? nums[0];
  if (!sec || !sec.parts.length) return minus ? '-' : '';
  if (sec.general) { const g = general(Math.abs(v)); let done = false; return (minus ? '-' : '') + sec.parts.map((p) => { if (typeof p !== 'string') return p.lit ?? ''; if (/[general]/i.test(p)) { if (done) return ''; done = true; return g; } return p; }).join(''); }
  if (sec.text && !sec.parts.some(DIGIT)) return sec.parts.map((p) => (p === '@' ? numText(v) : p.lit ?? p)).join('');
  if (sec.date) { if (v < 0 && !sec.elapsed) return '#######'; if (v >= 2958466) return '#######'; return (v < 0 ? '-' : '') + asDate(sec, Math.abs(v)); }
  const s = asNumber(sec, v);
  return (minus && /[1-9]/.test(s) ? '-' : '') + s;
};
/** A rough idea of what a format means, used to pick the right input box. */
export const formatKind = (code = 'General') => {
  const s = parseFormat(code || 'General')[0], bare = s.parts.filter((p) => typeof p === 'string').join('');
  if (s.date) return /[ymd]/i.test(bare.replace(/h[^a-z]*m+|m+[^a-z]*s/gi, '')) ? (/h/i.test(bare) ? 'datetime' : 'date') : 'time';
  if (bare.includes('%')) return 'percent';
  if (s.text) return 'text';
  const lit = s.parts.filter((p) => p.lit).map((p) => p.lit).join('');
  const cur = /[$\u00a3\u20ac\u00a5\u20b9\u20bd\u20ba]|\b(?:AED|USD|EUR|GBP|INR|SAR|QAR|KWD|OMR|BHD|EGP|CHF|CAD|AUD|JPY|CNY|SGD|ZAR|Rs)\b|\u062f\.\u0625/.exec(lit + bare);
  if (cur) return 'currency';
  return 'number';
};
/** Currency sign or unit that a format writes before or after the number. */
export const formatAffix = (code = 'General') => {
  const s = parseFormat(code || 'General')[0];
  if (s.date || s.general || s.text) return { before: '', after: '' };
  const i = s.parts.findIndex(DIGIT), j = s.parts.reduce((k, p, n) => (DIGIT(p) ? n : k), -1), t = (a) => a.map((p) => p.lit ?? (p === '$' ? '$' : '')).join('').trim();
  return i < 0 ? { before: '', after: '' } : { before: t(s.parts.slice(0, i)), after: t(s.parts.slice(j + 1)) };
};
export const formatPlaces = (code = 'General') => { const s = parseFormat(code || 'General')[0], b = s.parts, d = b.indexOf('.'); return s.general || s.date ? null : d < 0 ? 0 : b.slice(d).filter(DIGIT).length; };
