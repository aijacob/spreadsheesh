// Writes small .xlsx files for the tests, including broken and hostile ones.
import { deflateRawSync, crc32 } from 'node:zlib';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, (c) => `_x${c.charCodeAt(0).toString(16).padStart(4, '0')}_`);
export const zip = (files) => {
  const parts = [], dir = []; let at = 0;
  for (const [name, body, lie = {}] of files) {
    const raw = Buffer.isBuffer(body) ? body : Buffer.from(body), data = lie.store ? raw : deflateRawSync(raw), n = Buffer.from(name), h = Buffer.alloc(30), d = Buffer.alloc(46), size = lie.size ?? raw.length, method = lie.store ? 0 : 8, crc = crc32(raw);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(method, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(size, 22); h.writeUInt16LE(n.length, 26);
    d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(20, 4); d.writeUInt16LE(20, 6); d.writeUInt16LE(method, 10); d.writeUInt32LE(crc, 16); d.writeUInt32LE(data.length, 20); d.writeUInt32LE(size, 24); d.writeUInt16LE(n.length, 28); d.writeUInt32LE(at, 42);
    parts.push(h, n, data); dir.push(d, n); at += 30 + n.length + data.length;
  }
  const size = dir.reduce((s, b) => s + b.length, 0), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, ...dir, end]));
};
const cellXml = (a1, v, style) => {
  const s = style ? ` s="${style}"` : '';
  if (v && typeof v === 'object') { const t = typeof v.v === 'string' ? ' t="str"' : typeof v.v === 'boolean' ? ' t="b"' : v.v?.e ? ' t="e"' : ''; const val = v.v === undefined ? '' : `<v>${esc(v.v?.e ?? (typeof v.v === 'boolean' ? +v.v : v.v))}</v>`; return `<c r="${a1}"${s}${t}><f${v.a ? ` t="array" ref="${v.a}"` : ''}>${esc(v.f)}</f>${val}</c>`; }
  if (typeof v === 'string') return `<c r="${a1}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  if (typeof v === 'boolean') return `<c r="${a1}"${s} t="b"><v>${+v}</v></c>`;
  return `<c r="${a1}"${s}>${v === null ? '' : `<v>${v}</v>`}</c>`;
};
/** `sheets`: [{ name, cells: { B2: 5, B3: { f: 'B2*2', v: 10 } }, state, extra, styles: { B2: 1 } }] */
export const xlsx = (sheets, { names = [], formats = [], extraFiles = [], workbook = '', replace = {} } = {}) => {
  const rows = (s) => { const by = new Map(); for (const [k, v] of Object.entries(s.cells)) { const r = +/\d+$/.exec(k)[0]; if (!by.has(r)) by.set(r, []); by.get(r).push(cellXml(k, v, s.styles?.[k])); } return [...by].sort((a, b) => a[0] - b[0]).map(([r, c]) => `<row r="${r}">${c.join('')}</row>`).join(''); };
  const files = [
    ['[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'],
    ['_rels/.rels', '<Relationships><Relationship Id="r1" Type="x/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<workbook xmlns:r="r">${workbook}<sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}"${s.state ? ` state="${s.state}"` : ''} r:id="s${i}"/>`).join('')}</sheets><definedNames>${names.map((n) => `<definedName name="${esc(n.name)}"${n.sheet !== undefined ? ` localSheetId="${n.sheet}"` : ''}>${esc(n.f)}</definedName>`).join('')}</definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<Relationships>${sheets.map((_, i) => `<Relationship Id="s${i}" Type="x/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="st" Type="x/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `<styleSheet><numFmts>${formats.map((f, i) => `<numFmt numFmtId="${200 + i}" formatCode="${esc(f)}"/>`).join('')}</numFmts><fonts><font/></fonts><fills><fill/></fills><cellXfs><xf numFmtId="0"/>${formats.map((_, i) => `<xf numFmtId="${200 + i}"/>`).join('')}</cellXfs></styleSheet>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, `<worksheet><sheetData>${rows(s)}</sheetData>${s.extra ?? ''}</worksheet>`]), ...extraFiles,
  ];
  return zip(files.map(([n, b, l]) => (Object.hasOwn(replace, n) ? [n, replace[n], l] : [n, b, l])));
};
/** One sheet with the given formulas in column B from row 1, labels in A. */
export const sheetOf = (cells, more) => xlsx([{ name: 'Sheet1', cells }], more);
