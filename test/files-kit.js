import { deflateRawSync } from "node:zlib";

export const join = (...parts) => new Uint8Array(Buffer.concat(parts.map((part) => Buffer.from(part))));

export function zip(files) {
  const locals = [], central = [];
  let offset = 0;
  for (const [name, content] of files) {
    const raw = Buffer.from(content), packed = deflateRawSync(raw), label = Buffer.from(name), sum = checksum(raw);
    const local = Buffer.alloc(30), entry = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8); local.writeUInt32LE(sum, 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(label.length, 26);
    entry.writeUInt32LE(0x02014b50); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(sum, 16); entry.writeUInt32LE(packed.length, 20); entry.writeUInt32LE(raw.length, 24); entry.writeUInt16LE(label.length, 28); entry.writeUInt32LE(offset, 42);
    locals.push(local, label, packed); central.push(entry, label);
    offset += 30 + label.length + packed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(central.reduce((sum, part) => sum + part.length, 0), 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, ...central, end]));
}

function checksum(bytes) {
  let value = ~0;
  for (const byte of bytes) { value ^= byte; for (let i = 0; i < 8; i++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0); }
  return ~value >>> 0;
}

export function asar(files) {
  const tree = {}, bodies = [];
  let offset = 0;
  for (const [path, text] of Object.entries(files)) {
    const parts = path.split("/"), last = parts.pop(), body = Buffer.from(text);
    let folder = tree;
    for (const part of parts) folder = (folder[part] ??= { files: {} }).files;
    folder[last] = { size: body.length, offset: String(offset) };
    offset += body.length;
    bodies.push(body);
  }
  const header = Buffer.from(JSON.stringify({ files: tree })), padded = Math.ceil(header.length / 4) * 4, start = Buffer.alloc(16 + padded);
  start.writeUInt32LE(4, 0); start.writeUInt32LE(padded + 8, 4); start.writeUInt32LE(padded + 4, 8); start.writeUInt32LE(header.length, 12);
  header.copy(start, 16);
  return new Uint8Array(Buffer.concat([start, ...bodies]));
}

export function fakeProgram({ library = false } = {}) {
  const bytes = Buffer.alloc(1024);
  bytes.write("MZ"); bytes.writeUInt32LE(0x80, 0x3c); bytes.write("PE\0\0", 0x80, "latin1");
  bytes.writeUInt16LE(0x14c, 0x84); bytes.writeUInt16LE(1, 0x86); bytes.writeUInt16LE(224, 0x94); bytes.writeUInt16LE(library ? 0x2102 : 0x102, 0x96); bytes.writeUInt16LE(0x10b, 0x98);
  bytes.writeUInt32LE(0x1000, 0xa8); bytes.writeUInt32LE(0x400000, 0xb4); bytes.writeUInt32LE(0x1000, 0xb8); bytes.writeUInt32LE(0x200, 0xbc); bytes.writeUInt32LE(0x2000, 0xd0); bytes.writeUInt32LE(0x200, 0xd4); bytes.writeUInt16LE(3, 0xdc); bytes.writeUInt32LE(16, 0xf4);
  const section = 0x98 + 224;
  bytes.write(".text", section); bytes.writeUInt32LE(0x200, section + 8); bytes.writeUInt32LE(0x1000, section + 12); bytes.writeUInt32LE(0x200, section + 16); bytes.writeUInt32LE(0x200, section + 20); bytes.writeUInt32LE(0x60000020, section + 36);
  bytes[0x200] = 0xc3;
  return new Uint8Array(bytes);
}
