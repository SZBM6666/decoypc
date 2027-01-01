import { inflate, sha256, toUtf8 } from "../bytes.js";
import { inflatePartial } from "./inflate.js";

const MAX_ENTRIES = 200000;
const ENTRY_LIMIT = 128 * 1024 * 1024;

const viewOf = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function findEnd(bytes, view) {
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) return i;
  }
  return -1;
}

export function openPackage(bytes) {
  const view = viewOf(bytes);
  const end = bytes.length >= 22 ? findEnd(bytes, view) : -1;
  if (end < 0) return null;
  const directory = view.getUint32(end + 16, true);
  const count = view.getUint16(end + 10, true);
  const entries = new Map();
  let damaged = false;
  for (let at = directory, i = 0; i < Math.min(count, MAX_ENTRIES); i++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) { damaged = true; break; }
    const nameLength = view.getUint16(at + 28, true);
    const name = toUtf8(bytes.subarray(at + 46, at + 46 + nameLength));
    const entry = { name, flags: view.getUint16(at + 8, true), method: view.getUint16(at + 10, true), packed: view.getUint32(at + 20, true), size: view.getUint32(at + 24, true), local: view.getUint32(at + 42, true) };
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (!entries.has(name)) entries.set(name, entry);
  }
  return new Package(bytes, view, entries, directory, damaged);
}

class Package {
  constructor(bytes, view, entries, directory, damaged) {
    Object.assign(this, { bytes, view, entries, directory, damaged, unpacked: 0, unread: 0 });
  }

  names() { return [...this.entries.keys()]; }

  has(name) { return this.entries.has(name); }

  raw(entry) {
    const { bytes, view } = this;
    if (entry.local + 30 > bytes.length) return null;
    const start = entry.local + 30 + view.getUint16(entry.local + 26, true) + view.getUint16(entry.local + 28, true);
    const length = entry.method === 8 ? entry.packed : entry.size;
    return start < bytes.length ? bytes.subarray(start, Math.min(bytes.length, start + length)) : null;
  }

  async read(name, limit = ENTRY_LIMIT) {
    const entry = this.entries.get(name);
    const data = entry && this.raw(entry);
    if (!data) { if (entry) this.unread++; return null; }
    if (entry.method !== 8) return data;
    if (entry.size > limit) { this.unread++; return null; }
    try {
      const content = await inflate(data, "deflate-raw", limit);
      this.unpacked += content.length;
      return content;
    } catch {
      const partial = inflatePartial(data, Math.min(limit, 32 * 1024 * 1024)).bytes;
      if (!partial.length) { this.unread++; return null; }
      this.unpacked += partial.length;
      return partial;
    }
  }

  readNow(name, limit = 32 * 1024 * 1024) {
    const entry = this.entries.get(name);
    const data = entry && this.raw(entry);
    return !data ? null : entry.method === 8 ? inflatePartial(data, limit).bytes : data.subarray(0, limit);
  }

  async start(name, length) {
    const entry = this.entries.get(name);
    const data = entry && this.raw(entry);
    if (!data) return new Uint8Array();
    if (entry.method !== 8) return data.subarray(0, length);
    return inflatePartial(data.subarray(0, Math.max(4096, length * 4)), length).bytes;
  }

  tricks() {
    const found = [];
    const names = this.names();
    const core = names.filter((name) => /^(?:AndroidManifest\.xml|resources\.arsc|classes\d*\.dex)$/.test(name));
    const locked = names.filter((name) => this.entries.get(name).flags & 1);
    if (locked.length) found.push(`${locked[0]} is marked as password protected`);
    const odd = names.filter((name) => ![0, 8].includes(this.entries.get(name).method));
    if (odd.length) found.push(`${odd[0]} uses a compression type that does not exist`);
    const sizes = core.filter((name) => { const e = this.entries.get(name); return e.method === 0 && e.packed !== e.size; });
    if (sizes.length) found.push(`${sizes[0]} has a wrong size`);
    const shadow = names.find((name) => /^(?:AndroidManifest\.xml|resources\.arsc|classes\d*\.dex)[/\\]/.test(name));
    if (shadow) found.push(`${shadow.slice(0, 80)} hides a real file behind a folder with the same name`);
    return found;
  }
}

const NAME_OIDS = new Map([["550403", "name"], ["55040a", "organization"]]);
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

function der(bytes, at = 0) {
  const tag = bytes[at];
  let length = bytes[at + 1];
  let start = at + 2;
  if (length & 0x80) {
    const size = length & 0x7f;
    if (size > 4) throw new Error("The certificate is damaged");
    length = 0;
    for (let i = 0; i < size; i++) length = length * 256 + bytes[start++];
  }
  if (!(start + length <= bytes.length)) throw new Error("The certificate is damaged");
  return { tag, start, end: start + length, from: at };
}
function children(bytes, node) {
  const list = [];
  for (let at = node.start; at < node.end && list.length < 1000;) { const child = der(bytes, at); list.push(child); at = child.end; }
  return list;
}

function readCertificate(bytes) {
  const parts = children(bytes, children(bytes, der(bytes))[0]);
  const at = parts[0].tag === 0xa0 ? 1 : 0;
  const subject = Object.create(null);
  for (const set of children(bytes, parts[at + 4])) {
    for (const pair of children(bytes, set)) {
      const [oid, value] = children(bytes, pair);
      const key = NAME_OIDS.get(hex(bytes.subarray(oid.start, oid.end)));
      if (key) subject[key] ??= toUtf8(bytes.subarray(value.start, value.end)).slice(0, 120);
    }
  }
  return { serial: hex(bytes.subarray(parts[at].start, parts[at].end)), name: subject.name ?? "", organization: subject.organization ?? "" };
}

function fromBlock(signers) {
  const view = viewOf(signers);
  const digests = 12;
  const certificates = digests + 4 + view.getUint32(digests, true);
  const length = view.getUint32(certificates + 4, true);
  const start = certificates + 8;
  return length && start + length <= signers.length ? signers.subarray(start, start + length) : null;
}

function signingBlock(bytes, view, directory) {
  if (directory < 32 || directory > bytes.length || toUtf8(bytes.subarray(directory - 16, directory)) !== "APK Sig Block 42") return null;
  const size = Number(view.getBigUint64(directory - 24, true));
  let at = directory - size;
  const end = directory - 24;
  const blocks = new Map();
  while (at >= 0 && at + 12 <= end) {
    const length = Number(view.getBigUint64(at, true));
    if (length < 4 || at + 8 + length > end) break;
    blocks.set(view.getUint32(at + 8, true), bytes.subarray(at + 12, at + 8 + length));
    at += 8 + length;
  }
  return blocks;
}

function fromPkcs7(bytes) {
  const content = children(bytes, der(bytes))[1];
  const signed = children(bytes, children(bytes, content)[0]);
  const box = signed.find((node) => node.tag === 0xa0);
  if (!box) return null;
  const certificates = children(bytes, box).map((node) => bytes.subarray(node.from, node.end));
  const signer = children(bytes, signed.at(-1))[0];
  const serial = signer && children(bytes, children(bytes, signer)[1])[1];
  const wanted = serial && hex(bytes.subarray(serial.start, serial.end));
  return certificates.find((c) => readCertificate(c).serial === wanted) ?? certificates[0];
}

export async function readSigner(archive) {
  const { bytes, view, directory } = archive;
  let certificate = null;
  let scheme = "";
  let blocks = null;
  try { blocks = signingBlock(bytes, view, directory); } catch {}
  for (const [id, name] of [[0xf05368c0, "v3"], [0x1b93ad61, "v3"], [0x7109871a, "v2"]]) {
    if (certificate || !blocks?.has(id)) continue;
    try { certificate = fromBlock(blocks.get(id)); scheme = name; } catch {}
  }
  if (!certificate) {
    const name = archive.names().find((n) => /^META-INF\/[^/]+\.(?:RSA|DSA|EC)$/i.test(n));
    const file = name ? await archive.read(name, 1024 * 1024) : null;
    try { certificate = file && fromPkcs7(file); scheme = "v1"; } catch {}
  }
  if (!certificate) return null;
  let subject = { name: "", organization: "" };
  try { subject = readCertificate(certificate); } catch {}
  return { scheme, sha256: await sha256(certificate), name: subject.name, organization: subject.organization };
}
