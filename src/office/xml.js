// A small XML reader that walks a file once from start to end. It never looks back, so a broken or hostile
// file cannot slow it down, and it knows no document types, so entity bombs have nothing to expand.
import { TooBig } from './inflate.js';

const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
export const unescapeXml = (s) => (s.includes('&') ? s.replace(/&(#x?[0-9a-f]{1,8}|[a-z]{2,4});/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e] ?? m;
  const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n < 0x110000 && !(n >= 0xd800 && n < 0xe000) ? String.fromCodePoint(n) : '';
}) : s);
// Newer features sit in extra namespaces and reuse old names, so those are marked with "ext:".
const EXT = /^(?:x1[0-9]|xr|xm|xne|mc|xlrd|xcalcf|x12ac)/;
const local = (n) => { const i = n.indexOf(':'); return i < 0 ? n : (EXT.test(n) ? 'ext:' : '') + n.slice(i + 1); };
const MAX_TAGS = 2.5e7;

/** Attributes by local name, on an object without a prototype. */
export const attrs = (s) => {
  const out = Object.create(null), n = s.length;
  let i = 0;
  while (i < n) { // name = "value", read by hand so that a missing quote costs nothing
    const eq = s.indexOf('=', i);
    if (eq < 0) break;
    let q = eq + 1; while (q < n && s.charCodeAt(q) <= 32) q++;
    const quote = s[q];
    if (quote !== '"' && quote !== "'") { i = eq + 1; continue; }
    const end = s.indexOf(quote, q + 1);
    if (end < 0) break;
    let e = eq; while (e > i && s.charCodeAt(e - 1) <= 32) e--;
    let b = e; while (b > i && s.charCodeAt(b - 1) > 32 && s[b - 1] !== '/' && e - b < 100) b--;
    const c = s.indexOf(':', b);
    out[c >= 0 && c < e ? s.slice(c + 1, e) : s.slice(b, e)] = unescapeXml(s.slice(q + 1, end));
    i = end + 1;
  }
  return out;
};
/** Calls open(name, attribute text, selfClosed), text(raw) and close(name) in document order. */
export const scan = (s, { open, close = () => {}, text = () => {} }) => {
  if (s.includes('\r')) s = s.replace(/\r\n?/g, '\n'); // XML says line ends are read as \n
  let i = 0, count = 0;
  const n = s.length;
  while (i < n) {
    const lt = s.indexOf('<', i);
    if (lt < 0) { text(unescapeXml(s.slice(i))); return; }
    if (lt > i) text(unescapeXml(s.slice(i, lt)));
    if (++count > MAX_TAGS) throw new TooBig('This file has too many parts');
    const c = s.charCodeAt(lt + 1);
    const past = (end, from) => { const j = s.indexOf(end, from); return j < 0 ? n : j + end.length; };
    if (c === 63) { i = past('?>', lt + 2); continue; }
    if (c === 33) {
      if (s.startsWith('<![CDATA[', lt)) { i = past(']]>', lt + 9); text(s.slice(lt + 9, i - 3)); } else if (s.startsWith('<!--', lt)) i = past('-->', lt + 4);
      else throw new Error('This file has a document type declaration, which Excel files never have');
      continue;
    }
    if (c === 47) { const e = past('>', lt + 2); close(local(s.slice(lt + 2, e - 1).trim())); i = e; continue; }
    let j = lt + 1;
    for (;;) {
      const q = s.charCodeAt(j);
      if (q === 62 || Number.isNaN(q)) break;
      if (q === 34 || q === 39) { const e = s.indexOf(s[j], j + 1); if (e < 0) { j = n; break; } j = e; }
      j++;
    }
    const self = s.charCodeAt(j - 1) === 47, body = s.slice(lt + 1, self ? j - 1 : j), sp = body.search(/[\s]/);
    const name = local(sp < 0 ? body : body.slice(0, sp));
    open(name, sp < 0 ? '' : body.slice(sp + 1), self);
    if (self) close(name);
    i = j + 1;
  }
};
