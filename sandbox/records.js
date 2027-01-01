const HEAD_SIZE = 5, HANDSHAKE = 22, APPLICATION = 23, ALERT = 21, MOST = 16000;
export const TRAILER = 16;
export const MARK = new TextEncoder().encode("fake pc, not encrypted:");
export function record(kind, data) {
  const out = new Uint8Array(HEAD_SIZE + data.length);
  out.set([kind, 3, 3, data.length >> 8, data.length & 255]);
  out.set(data, HEAD_SIZE);
  return out;
}
export const isOpenHello = (data) => MARK.every((byte, i) => data[HEAD_SIZE + i] === byte);
const together = (list) => { const out = new Uint8Array(list.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of list) { out.set(p, at); at += p.length; } return out; };

export class OpenRecords {
  constructor(host) { this.host = host; this.name = ""; this.buffer = new Uint8Array(); this.out = []; this.plain = []; this.stage = "hello"; this.closed = false; }
  feed(data) {
    this.buffer = together([this.buffer, data]);
    for (;;) {
      const size = this.buffer.length < HEAD_SIZE ? Infinity : HEAD_SIZE + (this.buffer[3] << 8 | this.buffer[4]);
      if (this.buffer.length < size) return;
      const [kind] = this.buffer, body = this.buffer.slice(HEAD_SIZE, size);
      this.buffer = this.buffer.slice(size);
      if (kind === HANDSHAKE) { this.name = new TextDecoder("latin1").decode(body.subarray(MARK.length)); this.out.push(record(HANDSHAKE, MARK)); this.stage = "open"; }
      if (kind === APPLICATION) this.plain.push(body.subarray(0, -TRAILER));
      if (kind === ALERT) this.closed = true;
    }
  }
  takeOutput() { const out = together(this.out); this.out = []; return out; }
  takePlain() { const out = together(this.plain); this.plain = []; return out; }
  write(data) { for (let at = 0; at < data.length; at += MOST) this.out.push(record(APPLICATION, together([data.subarray(at, at + MOST), new Uint8Array(TRAILER)]))); }
}
