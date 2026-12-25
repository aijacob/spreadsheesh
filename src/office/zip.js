import { view, latin1, utf8, lastIndexOf } from './bytes.js';
import { inflateRaw, TooBig } from './inflate.js';

const MAX_TOTAL = 160 << 20; // 160 MB unpacked. Past that it is a zip bomb or not a calculator.

export class Zip {
  constructor() { this.entries = new Map(); this.index = null; }

  /** Part names inside Office files are not case sensitive. */
  key(name) {
    if (this.entries.has(name)) return name;
    if (!this.index) { this.index = new Map(); for (const n of this.entries.keys()) this.index.set(n.toLowerCase(), n); }
    return this.index.get(name.toLowerCase());
  }

  static read(bytes) {
    const v = view(bytes), zip = new Zip();
    const end = lastIndexOf(bytes, 'PK\x05\x06');
    if (end < 0 || end + 22 > bytes.length) throw new Error('This zip file is damaged: its index is missing');
    let count = v.getUint16(end + 10, true), at = v.getUint32(end + 16, true);
    const size = v.getUint32(end + 12, true);
    if (at === 0xffffffff || count === 0xffff) throw new Error('Zip64 archives are not supported yet');
    // Some files have junk in front of the archive, which shifts every offset.
    const shift = end - size - at;
    if (at + 4 > bytes.length) throw new Error('This zip file is damaged: its index is missing');
    const base = shift > 0 && v.getUint32(at, true) !== 0x02014b50 ? shift : 0;
    at += base;
    let total = 0;
    while (count-- > 0 && at + 46 <= bytes.length && v.getUint32(at, true) === 0x02014b50) {
      const flags = v.getUint16(at + 8, true), nlen = v.getUint16(at + 28, true);
      const raw = bytes.subarray(at + 46, at + 46 + nlen);
      const name = (flags & 0x800 ? utf8(raw) : /[^\x00-\x7f]/.test(latin1(raw)) ? utf8(raw) : latin1(raw)).replace(/\\/g, '/');
      const e = {
        name, method: v.getUint16(at + 10, true), locked: !!(flags & 1),
        csize: v.getUint32(at + 20, true), size: v.getUint32(at + 24, true),
        offset: v.getUint32(at + 42, true) + base, src: bytes, data: null,
      };
      total += e.size;
      if (total > MAX_TOTAL) throw new TooBig('This archive unpacks to more than 160 MB');
      zip.entries.set(name, e);
      at += 46 + nlen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
    return zip;
  }

  names() { return [...this.entries.keys()]; }
  has(name) { return this.key(name) !== undefined; }

  get(name) {
    const e = this.entries.get(this.key(name));
    if (!e) return null;
    if (!e.data) {
      if (e.locked) throw new Error('This archive is password protected');
      const v = view(e.src);
      if (e.offset + 30 > e.src.length || v.getUint32(e.offset, true) !== 0x04034b50) throw new Error(`Damaged zip entry: ${name}`);
      const s = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true);
      const raw = e.src.subarray(s, s + e.csize);
      if (e.method === 0) e.data = raw;
      else if (e.method === 8) e.data = inflateRaw(raw, e.size, Math.max(e.size, 1024));
      else throw new Error(`Unsupported zip compression in ${name}`);
    }
    return e.data;
  }
}
