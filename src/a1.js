// Cell addresses. Rows and columns are counted from 0 inside the engine.
export const MAX_ROW = 1048575, MAX_COL = 16383;

export const colName = (c) => {
  let s = '';
  for (c++; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s;
  return s;
};
export const colIndex = (s) => {
  let n = 0;
  for (let i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) & 31);
  return n - 1;
};
export const toA1 = (r, c) => colName(c) + (r + 1);

export const parseA1 = (s) => {
  const m = /^\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6})$/.exec(s);
  if (!m) return null;
  const c = colIndex(m[1]), r = +m[2] - 1;
  return c > MAX_COL || r > MAX_ROW ? null : { r, c };
};
/** "A1:B4", "C:C" or "2:9" to a box. */
export const parseBox = (s) => {
  const [a, b = a] = s.split(':');
  const p = parseA1(a), q = parseA1(b);
  if (p && q) return { r1: Math.min(p.r, q.r), c1: Math.min(p.c, q.c), r2: Math.max(p.r, q.r), c2: Math.max(p.c, q.c) };
  const col = /^\$?([A-Za-z]{1,3})$/, row = /^\$?([1-9]\d{0,6})$/;
  let x = col.exec(a), y = col.exec(b);
  if (x && y) { const i = colIndex(x[1]), j = colIndex(y[1]); return i > MAX_COL || j > MAX_COL ? null : { r1: 0, r2: MAX_ROW, c1: Math.min(i, j), c2: Math.max(i, j) }; }
  x = row.exec(a); y = row.exec(b);
  if (x && y) { const i = +x[1] - 1, j = +y[1] - 1; return i > MAX_ROW || j > MAX_ROW ? null : { r1: Math.min(i, j), r2: Math.max(i, j), c1: 0, c2: MAX_COL }; }
  return null;
};
/** How a sheet name has to be written inside a formula. */
export const quoteSheet = (n) => (/^[A-Za-z_][\w.]*$/.test(n) && !parseBox(n) && !/^r\d*c?\d*$|^c\d*$/i.test(n) ? n : `'${n.replace(/'/g, "''")}'`);
