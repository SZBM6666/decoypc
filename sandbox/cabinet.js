import { inflateNow } from "./downloads.js";

const FRAME = 32768, LONGEST_CODE = 16, damaged = () => new Error("damaged cabinet");
const EXTRA = Array.from({ length: 51 }, (_, i) => (i < 4 ? 0 : i >= 36 ? 17 : (i >> 1) - 1)), BASES = [];
EXTRA.reduce((at, bits, i) => { BASES[i] = at; return at + 2 ** bits; }, 0);
const SLOTS = { 15: 30, 16: 32, 17: 34, 18: 36, 19: 38, 20: 42, 21: 50 };

const codes = (sizes) => {
  const table = new Int32Array(1 << LONGEST_CODE).fill(-1);
  let at = 0;
  for (let n = 1; n <= LONGEST_CODE; n++) for (let symbol = 0; symbol < sizes.length; symbol++) if (sizes[symbol] === n) { const span = 1 << (LONGEST_CODE - n); if (at + span > table.length) throw damaged(); table.fill((symbol << 5) | n, at, at + span); at += span; }
  return table;
};
export class Lzx {
  constructor(windowBits) {
    if (!SLOTS[windowBits]) throw damaged();
    this.size = 2 ** windowBits; this.window = new Uint8Array(this.size); this.at = 0;
    this.mainSizes = new Uint8Array(256 + SLOTS[windowBits] * 8); this.lengthSizes = new Uint8Array(249);
    this.recent = [1, 1, 1]; this.left = 0; this.kind = 0; this.started = false; this.frames = 0; this.translate = 0; this.odd = false;
  }
  need(n) { while (this.count < n) { const { data } = this; if (this.place > data.length + 8) throw damaged(); this.held = (this.held * 65536 + ((data[this.place] ?? 0) | ((data[this.place + 1] ?? 0) << 8))) % 2 ** 48; this.place += 2; this.count += 16; } }
  bits(n) { if (!n) return 0; if (n > 16) { const high = this.bits(n - 16); return high * 65536 + this.bits(16); } this.need(n); this.count -= n; const value = Math.floor(this.held / 2 ** this.count); this.held -= value * 2 ** this.count; return value; }
  symbol(table) {
    this.need(16);
    const entry = table[Math.floor(this.held / 2 ** (this.count - 16)) & 65535], n = entry & 31;
    if (entry < 0) throw damaged();
    this.bits(n);
    return entry >> 5;
  }
  sizes(list, from, to) {
    const small = codes(Array.from({ length: 20 }, () => this.bits(4)));
    for (let i = from; i < to;) {
      const code = this.symbol(small);
      if (code === 17 || code === 18) { for (let n = code === 17 ? this.bits(4) + 4 : this.bits(5) + 20; n && i < to; n--) list[i++] = 0; }
      else if (code === 19) { const n = this.bits(1) + 4, value = (list[i] - this.symbol(small) + 17) % 17; for (let k = 0; k < n && i < to; k++) list[i++] = value; }
      else { list[i] = (list[i] - code + 17) % 17; i++; }
    }
  }
  begin() {
    this.kind = this.bits(3); this.left = this.whole = this.bits(8) * 65536 + this.bits(16);
    if (this.kind === 3) {
      this.place += (this.count % 16 ? 0 : 2) - (this.count >> 4) * 2; this.held = this.count = 0;
      const view = new DataView(this.data.buffer, this.data.byteOffset, this.data.length);
      if (this.place + 12 > this.data.length) throw damaged();
      this.recent = [0, 4, 8].map((n) => view.getUint32(this.place + n, true)); this.place += 12;
      return;
    }
    if (this.kind !== 1 && this.kind !== 2) throw damaged();
    if (this.kind === 2) this.aligned = codes(Array.from({ length: 8 }, () => this.bits(3)));
    this.sizes(this.mainSizes, 0, 256); this.sizes(this.mainSizes, 256, this.mainSizes.length); this.sizes(this.lengthSizes, 0, 249);
    this.main = codes(this.mainSizes); this.lengths = codes(this.lengthSizes);
  }
  put(value) { this.window[this.at] = value; this.at = (this.at + 1) % this.size; }
  distance(slot) {
    const { recent } = this;
    if (slot < 3) { const back = recent[slot]; if (slot) { recent[slot] = recent[0]; recent[0] = back; } return back; }
    const extra = EXTRA[slot], value = this.kind === 2 && extra >= 3 ? this.bits(extra - 3) * 8 + this.symbol(this.aligned) : this.bits(extra), back = BASES[slot] + value - 2;
    recent.unshift(back); recent.length = 3;
    return back;
  }
  frame(data, wanted) {
    Object.assign(this, { data, place: 0, held: 0, count: 0 });
    if (!this.started) { this.started = true; if (this.bits(1)) this.translate = this.bits(16) * 65536 + this.bits(16); }
    const from = this.at;
    for (let done = 0; done < wanted;) {
      if (!this.left) { if (this.odd) { this.place++; this.odd = false; } this.begin(); if (!this.left) throw damaged(); }
      if (this.kind === 3) {
        const n = Math.min(this.left, wanted - done);
        if (this.place + n > data.length) throw damaged();
        for (let i = 0; i < n; i++) this.put(data[this.place++]);
        done += n; this.left -= n;
        if (!this.left && this.whole & 1) this.odd = true;
        continue;
      }
      const code = this.symbol(this.main);
      if (code < 256) { this.put(code); done++; this.left--; continue; }
      const short = (code - 256) & 7, length = (short === 7 ? this.symbol(this.lengths) + 7 : short) + 2, back = this.distance((code - 256) >> 3);
      if (back > this.size || done + length > wanted || length > this.left) throw damaged();
      for (let i = 0, source = (this.at - back + this.size) % this.size; i < length; i++, source = (source + 1) % this.size) this.put(this.window[source]);
      done += length; this.left -= length;
    }
    const out = Uint8Array.from({ length: wanted }, (_, i) => this.window[(from + i) % this.size]), begin = this.frames++ * FRAME;
    if (this.translate && this.frames <= 32768 && wanted > 10) {
      const view = new DataView(out.buffer);
      for (let i = 0; i < wanted - 10; i++) if (out[i] === 0xe8) { const value = view.getInt32(i + 1, true), here = begin + i; if (value >= -here && value < this.translate) view.setInt32(i + 1, value >= 0 ? value - here : value + this.translate, true); i += 4; }
    }
    return out;
  }
}

export function readCabinet(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.length), text = (at) => { let end = at; while (data[end]) end++; return [data.subarray(at, end), end + 1]; };
  if (data.length < 36 || view.getUint32(0, true) !== 0x4643534d) return null;
  const flags = view.getUint16(30, true), folderCount = view.getUint16(26, true), fileCount = view.getUint16(28, true);
  let at = 36, folderRoom = 0, dataRoom = 0;
  if (flags & 4) { folderRoom = data[38]; dataRoom = data[39]; at = 40 + view.getUint16(36, true); }
  for (let n = (flags & 1 ? 2 : 0) + (flags & 2 ? 2 : 0); n; n--) at = text(at)[1];
  const folders = Array.from({ length: folderCount }, (_, i) => { const here = at + i * (8 + folderRoom); return { start: view.getUint32(here, true), blocks: view.getUint16(here + 4, true), kind: view.getUint16(here + 6, true) }; });
  at = view.getUint32(16, true);
  const files = Array.from({ length: fileCount }, () => { const [name, next] = text(at + 16), file = { name, size: view.getUint32(at, true), offset: view.getUint32(at + 4, true), folder: view.getUint16(at + 8, true), date: view.getUint16(at + 10, true), time: view.getUint16(at + 12, true), attributes: view.getUint16(at + 14, true) }; at = next; return file; });
  return { size: view.getUint32(8, true), set: view.getUint16(32, true), number: view.getUint16(34, true), flags, folders, files, dataRoom, data, view };
}
export function* unfold(cabinet, folder) {
  const { data, view, dataRoom } = cabinet, method = folder.kind & 15, lzx = method === 3 ? new Lzx((folder.kind >> 8) & 31) : null;
  let past = new Uint8Array();
  for (let i = 0, at = folder.start; i < folder.blocks; i++) {
    const packed = view.getUint16(at + 4, true), size = view.getUint16(at + 6, true), block = data.subarray(at + 8 + dataRoom, at + 8 + dataRoom + packed);
    at += 8 + dataRoom + packed;
    if (method === 0) yield block;
    else if (method === 1) { if (block[0] !== 0x43 || block[1] !== 0x4b) throw damaged(); past = inflateNow(block.subarray(2), size, past).slice(); yield past; }
    else if (lzx) yield lzx.frame(block, size);
    else throw damaged();
  }
}
