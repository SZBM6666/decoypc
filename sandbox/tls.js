import { sha256, aesDecrypt } from "./crypto.js";

const text = (value) => new TextEncoder().encode(value);
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const u8 = (n) => Uint8Array.of(n);
const u16 = (n) => Uint8Array.of(n >> 8, n & 255);
const u24 = (n) => Uint8Array.of(n >> 16, (n >> 8) & 255, n & 255);
const sized8 = (part) => join(u8(part.length), part);
const sized16 = (part) => join(u16(part.length), part);
const sized24 = (part) => join(u24(part.length), part);
const toNumber = (bytes) => bytes.reduce((n, b) => (n << 8n) | BigInt(b), 0n);
const toBytes = (value, size) => { const out = new Uint8Array(size); for (let i = size - 1; i >= 0; i--) { out[i] = Number(value & 255n); value >>= 8n; } return out; };
const modulo = (a, m) => ((a % m) + m) % m;
const power = (base, exponent, m) => { let out = 1n, b = modulo(base, m); for (let e = exponent; e; e >>= 1n, b = (b * b) % m) if (e & 1n) out = (out * b) % m; return out; };

function hmac(key, data) {
  const block = new Uint8Array(64);
  block.set(key.length > 64 ? sha256(key) : key);
  return sha256(join(block.map((b) => b ^ 0x5c), sha256(join(block.map((b) => b ^ 0x36), data))));
}
const EMPTY = new Uint8Array(), ZERO = new Uint8Array(32);
function expand(secret, info, size) {
  let last = EMPTY, out = EMPTY;
  for (let i = 1; out.length < size; i++) { last = hmac(secret, join(last, info, u8(i))); out = join(out, last); }
  return out.subarray(0, size);
}
const label = (secret, name, context, size) => expand(secret, join(u16(size), sized8(text(`tls13 ${name}`)), sized8(context)), size);
const stretch = (secret, name, seed, size) => {
  const full = join(text(name), seed);
  let a = full, out = EMPTY;
  while (out.length < size) { a = hmac(secret, a); out = join(out, hmac(secret, join(a, full))); }
  return out.subarray(0, size);
};

const P25519 = (1n << 255n) - 19n;
function x25519(scalar, point) {
  const k = scalar.slice(), u = point.slice(), p = P25519;
  k[0] &= 248; k[31] = (k[31] & 127) | 64; u[31] &= 127;
  const x1 = toNumber(u.reverse()), bits = toNumber(k.reverse());
  let x2 = 1n, z2 = 0n, x3 = x1, z3 = 1n, swap = 0n;
  for (let t = 254n; t >= 0n; t--) {
    const bit = (bits >> t) & 1n;
    if (swap ^ bit) { [x2, x3] = [x3, x2]; [z2, z3] = [z3, z2]; }
    swap = bit;
    const a = x2 + z2, b = x2 - z2 + p, aa = (a * a) % p, bb = (b * b) % p, e = aa - bb + p, da = ((x3 - z3 + p) * a) % p, cb = ((x3 + z3) * b) % p;
    x3 = ((da + cb) * (da + cb)) % p;
    z3 = (((da - cb) * (da - cb)) % p) * x1 % p;
    x2 = (aa * bb) % p;
    z2 = (e * (aa + 121665n * e)) % p;
  }
  if (swap) { [x2, x3] = [x3, x2]; [z2, z3] = [z3, z2]; }
  return toBytes((x2 * power(z2, p - 2n, p)) % p, 32).reverse();
}

const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const G = [0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n, 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n];
const double = ([x, y, z]) => {
  if (!z) return [0n, 1n, 0n];
  const zz = (z * z) % P, m = (3n * (x - zz) * (x + zz)) % P, yy = (y * y) % P, s = (4n * x * yy) % P, nx = modulo(m * m - 2n * s, P);
  return [nx, modulo(m * (s - nx) - 8n * yy * yy, P), modulo(2n * y * z, P)];
};
const plus = (a, [bx, by]) => {
  const [x, y, z] = a;
  if (!z) return [bx, by, 1n];
  const zz = (z * z) % P, u = (bx * zz) % P, s = (by * zz * z) % P, h = modulo(u - x, P), r = modulo(s - y, P);
  if (!h) return r ? [0n, 1n, 0n] : double(a);
  const hh = (h * h) % P, hhh = (hh * h) % P, v = (x * hh) % P, nx = modulo(r * r - hhh - 2n * v, P);
  return [nx, modulo(r * (v - nx) - y * hhh, P), (z * h) % P];
};
function multiply(scalar, point) {
  let out = [0n, 1n, 0n];
  for (let bit = 255n; bit >= 0n; bit--) { out = double(out); if ((scalar >> bit) & 1n) out = plus(out, point); }
  const inverse = power(out[2], P - 2n, P), square = (inverse * inverse) % P;
  return [(out[0] * square) % P, (out[1] * square * inverse) % P];
}
const pointBytes = ([x, y]) => join(u8(4), toBytes(x, 32), toBytes(y, 32));

const der = (tag, ...parts) => { const body = join(...parts), n = body.length; return join(u8(tag), n < 128 ? u8(n) : n < 256 ? Uint8Array.of(0x81, n) : join(u8(0x82), u16(n)), body); };
const integer = (value) => { let hex = value.toString(16); if (hex.length % 2) hex = "0" + hex; const b = Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16)); return der(2, b[0] & 128 ? join(u8(0), b) : b); };
const object = (...bytes) => der(6, Uint8Array.from(bytes));
const sequence = (...parts) => der(0x30, ...parts);
const SIGNED_WITH = sequence(object(0x2a, 0x86, 0x48, 0xce, 0x3d, 4, 3, 2));
const ROOT_NAME = "Fake PC Root One";
const part = (kind, value) => der(0x31, sequence(object(0x55, 4, kind), der(0x13, text(value))));
export const rootSubject = () => join(part(6, "US"), part(10, "FakePC"), part(3, ROOT_NAME));
const nameOf = (value) => value === ROOT_NAME ? sequence(rootSubject()) : sequence(der(0x31, sequence(object(0x55, 4, 3), der(0x0c, text(value)))));
function sign(key, data) {
  const hash = toNumber(sha256(data)), k = modulo(toNumber(sha256(join(toBytes(key, 32), sha256(data), text("k")))), N - 1n) + 1n;
  const r = multiply(k, G)[0] % N;
  return sequence(integer(r), integer((power(k, N - 2n, N) * (hash + r * key)) % N));
}
function certificate(subject, issuer, serial, publicKey, signer, extensions) {
  const key = sequence(sequence(object(0x2a, 0x86, 0x48, 0xce, 0x3d, 2, 1), object(0x2a, 0x86, 0x48, 0xce, 0x3d, 3, 1, 7)), der(3, u8(0), pointBytes(publicKey)));
  const body = sequence(der(0xa0, integer(2n)), integer(serial), SIGNED_WITH, nameOf(issuer), sequence(der(0x17, text("240101000000Z")), der(0x17, text("440101000000Z"))), nameOf(subject), key, der(0xa3, sequence(...extensions)));
  return sequence(body, SIGNED_WITH, der(3, u8(0), sign(signer, body)));
}
const TRUE = Uint8Array.of(1, 1, 255);
const secretOf = (value) => modulo(toNumber(sha256(text(value))), N - 1n) + 1n;
let identity = null;
const keys = () => (identity ??= (() => {
  const root = secretOf("fake pc root"), leaf = secretOf("fake pc server"), rootPoint = multiply(root, G), leafPoint = multiply(leaf, G);
  const rootBytes = certificate(ROOT_NAME, ROOT_NAME, 1n, rootPoint, root, [sequence(object(0x55, 0x1d, 0x13), TRUE, der(4, sequence(TRUE))), sequence(object(0x55, 0x1d, 0x0f), TRUE, der(4, Uint8Array.of(3, 2, 1, 6)))]);
  return { root, rootPoint, leaf, leafPoint, rootBytes, issued: new Map() };
})());
export const rootCertificate = () => keys().rootBytes;
export const rootKey = () => pointBytes(keys().rootPoint);
export function certificateFor(host) {
  const { issued, leafPoint, root } = keys();
  if (!issued.has(host)) {
    const ip = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/), name = ip ? der(0x87, Uint8Array.from(ip.slice(1), Number)) : der(0x82, text(host));
    issued.set(host, certificate(host.slice(0, 60), ROOT_NAME, BigInt(issued.size + 2), leafPoint, root, [sequence(object(0x55, 0x1d, 0x11), der(4, sequence(name))), sequence(object(0x55, 0x1d, 0x25), der(4, sequence(object(0x2b, 6, 1, 5, 5, 7, 3, 1)))), sequence(object(0x55, 0x1d, 0x0f), TRUE, der(4, Uint8Array.of(3, 2, 7, 0x80)))]));
  }
  return issued.get(host);
}
export const rootAsText = () => `-----BEGIN CERTIFICATE-----\n${btoa(String.fromCharCode(...rootCertificate())).replace(/.{64}/g, "$&\n")}\n-----END CERTIFICATE-----\n`;

function hashTable(key) {
  let v = toNumber(key);
  const table = new BigUint64Array(32), R = 0xe1n << 120n, mask = (1n << 64n) - 1n;
  for (let i = 8; i; i >>= 1) { table[i * 2] = v >> 64n; table[i * 2 + 1] = v & mask; v = v & 1n ? (v >> 1n) ^ R : v >> 1n; }
  for (let i = 2; i < 16; i <<= 1) for (let j = 1; j < i; j++) { table[(i + j) * 2] = table[i * 2] ^ table[j * 2]; table[(i + j) * 2 + 1] = table[i * 2 + 1] ^ table[j * 2 + 1]; }
  return table;
}
const REDUCE = Array.from({ length: 16 }, (_, i) => { let v = BigInt(i); for (let n = 0; n < 4; n++) v = v & 1n ? (v >> 1n) ^ (0xe1n << 120n) : v >> 1n; return v >> 64n; });
function digest(table, extra, data) {
  let high = 0n, low = 0n;
  const absorb = (bytes) => {
    for (let at = 0; at < bytes.length; at += 16) {
      const block = new Uint8Array(16);
      block.set(bytes.subarray(at, at + 16));
      const view = new DataView(block.buffer);
      high ^= view.getBigUint64(0); low ^= view.getBigUint64(8);
      let zh = 0n, zl = 0n;
      for (let i = 0; i < 32; i++) {
        const nibble = Number((i < 16 ? low >> BigInt(i * 4) : high >> BigInt((i - 16) * 4)) & 15n);
        if (i) { const out = Number(zl & 15n); zl = (zl >> 4n) | ((zh & 15n) << 60n); zh = (zh >> 4n) ^ REDUCE[out]; }
        zh ^= table[nibble * 2]; zl ^= table[nibble * 2 + 1];
      }
      high = zh; low = zl;
    }
  };
  absorb(extra); absorb(data);
  const sizes = new Uint8Array(16), view = new DataView(sizes.buffer);
  view.setBigUint64(0, BigInt(extra.length * 8)); view.setBigUint64(8, BigInt(data.length * 8));
  absorb(sizes);
  view.setBigUint64(0, high); view.setBigUint64(8, low);
  return sizes;
}
export function aesSeal(key, nonce, data, extra) {
  const mask = aesDecrypt(key, new Uint8Array(16), "gcm-first", nonce);
  const sealed = aesDecrypt(key, data, "gcm", nonce), tag = digest(hashTable(aesDecrypt(key, new Uint8Array(16), "block")), extra, sealed);
  return join(sealed, tag.map((b, i) => b ^ mask[i]));
}

const mixed = (nonce, count) => { const out = nonce.slice(); let n = count; for (let i = 11; n; i--) { out[i] ^= n & 255; n = Math.floor(n / 256); } return out; };
const HANDSHAKE = 22, DATA = 23, CHANGE = 20, ALERT = 21;

export class TlsServer {
  constructor(host) {
    this.host = host; this.buffer = EMPTY; this.messages = EMPTY; this.transcript = []; this.out = []; this.plain = []; this.stage = "hello"; this.readCount = 0; this.writeCount = 0; this.name = "";
  }
  feed(data) {
    this.buffer = join(this.buffer, data);
    while (this.buffer.length >= 5 && this.stage !== "failed") {
      const size = (this.buffer[3] << 8) | this.buffer[4];
      if (this.buffer.length < size + 5) break;
      const head = this.buffer.slice(0, 5), body = this.buffer.slice(5, size + 5);
      this.buffer = this.buffer.slice(size + 5);
      this.record(head, body);
    }
  }
  takeOutput() { const out = join(...this.out); this.out = []; return out; }
  takePlain() { const out = join(...this.plain); this.plain = []; return out; }
  record(head, body) {
    let kind = head[0], data = body;
    if (kind === CHANGE) { if (this.version === 12) { this.reading = this.pending; this.readCount = 0; } return; }
    if (this.reading) {
      if (this.version === 13) {
        const open = aesDecrypt(this.reading.key, body.subarray(0, -16), "gcm", mixed(this.reading.iv, this.readCount++));
        let end = open.length - 1;
        while (end > 0 && !open[end]) end--;
        kind = open[end]; data = open.subarray(0, end);
      } else { this.readCount++; data = aesDecrypt(this.reading.key, body.subarray(8, -16), "gcm", join(this.reading.iv, body.subarray(0, 8))); }
    }
    if (kind === ALERT) { if (data[1] !== 0) { this.alert = data[1]; this.stage = "failed"; } else this.closed = true; return; }
    if (kind === DATA) { this.plain.push(data.slice()); return; }
    if (kind !== HANDSHAKE) { this.stage = "failed"; return; }
    this.messages = join(this.messages, data);
    while (this.messages.length >= 4) {
      const size = (this.messages[1] << 16) | (this.messages[2] << 8) | this.messages[3];
      if (this.messages.length < size + 4) break;
      const message = this.messages.slice(0, size + 4);
      this.messages = this.messages.slice(size + 4);
      this.handshake(message);
    }
  }
  handshake(message) {
    const [kind] = message;
    if (kind === 1) { this.hello(message); return; }
    if (kind === 24 && this.version === 13) { this.clientSecret = label(this.clientSecret, "traffic upd", EMPTY, 32); this.reading = this.keysOf(this.clientSecret); this.readCount = 0; return; }
    if (kind === 16) { this.clientKey(message); return; }
    if (kind === 20) {
      if (this.version === 13) { this.reading = this.keysOf(this.clientSecret); this.readCount = 0; } else {
        this.transcript.push(message);
        this.send(CHANGE, u8(1));
        this.writing = this.nextWriting; this.writeCount = 0;
        this.send(HANDSHAKE, join(u8(20), u24(12), stretch(this.master, "server finished", this.hash(), 12)));
      }
      this.stage = "open";
    }
  }
  hash() { return sha256(join(...this.transcript)); }
  keysOf(secret) { return { key: label(secret, "key", EMPTY, 16), iv: label(secret, "iv", EMPTY, 12) }; }
  random(name) { return sha256(join(this.clientRandom, text(name))); }
  hello(message) {
    const at = (i) => (message[i] << 8) | message[i + 1];
    this.clientRandom = message.slice(6, 38);
    let place = 38;
    const session = message.slice(place + 1, place + 1 + message[place]);
    place += 1 + message[place];
    const ciphers = [];
    for (let i = place + 2; i < place + 2 + at(place); i += 2) ciphers.push(at(i));
    place += 2 + at(place);
    place += 1 + message[place] + 2;
    const extensions = new Map();
    while (place + 4 <= message.length) { extensions.set(at(place), message.slice(place + 4, place + 4 + at(place + 2))); place += 4 + at(place + 2); }
    const named = extensions.get(0);
    if (named) this.name = new TextDecoder("latin1").decode(named.subarray(5, 5 + ((named[3] << 8) | named[4])));
    this.host = this.name || this.host;
    const versions = [...(extensions.get(0x2b) ?? EMPTY).subarray(1)], modern = versions.some((v, i) => i % 2 === 0 && v === 3 && versions[i + 1] === 4) && ciphers.includes(0x1301), protocols = new TextDecoder("latin1").decode(extensions.get(16) ?? EMPTY);
    const application = protocols.includes("http/1.1") ? join(u16(16), sized16(sized16(sized8(text("http/1.1"))))) : EMPTY;
    this.transcript.push(message);
    if (modern) this.modern(session, extensions, application);
    else if (ciphers.includes(0xc02b)) this.classic(session, extensions, application);
    else { this.stage = "failed"; this.alert = 40; this.send(ALERT, Uint8Array.of(2, 40)); }
  }
  shared(group, theirs) {
    const secret = sha256(join(this.clientRandom, text("server key")));
    if (group === 0x1d) { const base = new Uint8Array(32); base[0] = 9; return { ours: x25519(secret, base), common: x25519(secret, theirs) }; }
    const key = modulo(toNumber(secret), N - 1n) + 1n;
    return { ours: pointBytes(multiply(key, G)), common: theirs.length === 65 ? toBytes(multiply(key, [toNumber(theirs.slice(1, 33)), toNumber(theirs.slice(33))])[0], 32) : ZERO };
  }
  modern(session, extensions, application) {
    const list = extensions.get(0x33) ?? EMPTY, shares = new Map();
    for (let i = 2; i + 4 <= list.length;) { const size = (list[i + 2] << 8) | list[i + 3]; shares.set((list[i] << 8) | list[i + 1], list.slice(i + 4, i + 4 + size)); i += 4 + size; }
    const group = [0x1d, 0x17].find((g) => shares.has(g));
    const reply = (random, share) => { const body = join(u16(0x303), random, sized8(session), u16(0x1301), u8(0), sized16(join(u16(0x2b), u16(2), u16(0x304), u16(0x33), sized16(share)))); return join(u8(2), sized24(body)); };
    this.version = 13;
    if (!group) {
      if (this.retried) { this.stage = "failed"; return; }
      this.retried = true;
      const first = this.hash(), again = reply(Uint8Array.from("cf21ad74e59a6111be1d8c021e65b891c2a211167abb8c5e079e09e2c8a8339c".match(/../g), (h) => parseInt(h, 16)), u16(this.offers(extensions)));
      this.transcript = [join(u8(254), u24(32), first), again];
      this.send(HANDSHAKE, again);
      return;
    }
    const { ours, common } = this.shared(group, shares.get(group)), hello = reply(this.random("server"), join(u16(group), sized16(ours)));
    this.transcript.push(hello);
    this.send(HANDSHAKE, hello);
    if (session.length) this.send(CHANGE, u8(1));
    const nothing = sha256(EMPTY), early = hmac(ZERO, ZERO), middle = hmac(label(early, "derived", nothing, 32), common), last = hmac(label(middle, "derived", nothing, 32), ZERO), now = this.hash();
    const client = label(middle, "c hs traffic", now, 32), server = label(middle, "s hs traffic", now, 32);
    this.reading = this.keysOf(client); this.writing = this.keysOf(server);
    const add = (kind, body) => { const message = join(u8(kind), sized24(body)); this.transcript.push(message); return message; };
    const flight = [add(8, sized16(application)), add(11, join(u8(0), sized24(join(sized24(certificateFor(this.host || "localhost")), u16(0), sized24(rootCertificate()), u16(0)))))];
    flight.push(add(15, join(u16(0x403), sized16(sign(keys().leaf, join(new Uint8Array(64).fill(32), text("TLS 1.3, server CertificateVerify"), u8(0), this.hash()))))));
    flight.push(add(20, hmac(label(server, "finished", EMPTY, 32), this.hash())));
    this.send(HANDSHAKE, join(...flight));
    this.clientSecret = label(last, "c ap traffic", this.hash(), 32);
    this.writing = this.keysOf(label(last, "s ap traffic", this.hash(), 32));
    this.writeCount = 0;
    this.stage = "finishing";
  }
  offers(extensions) { const list = extensions.get(10) ?? EMPTY, groups = []; for (let i = 2; i < list.length; i += 2) groups.push((list[i] << 8) | list[i + 1]); return [0x1d, 0x17].find((g) => groups.includes(g)) ?? 0x17; }
  classic(session, extensions, application) {
    this.version = 12;
    this.group = this.offers(extensions);
    this.serverRandom = this.random("server");
    this.extended = extensions.has(23);
    const add = (kind, body) => { const message = join(u8(kind), sized24(body)); this.transcript.push(message); this.send(HANDSHAKE, message); };
    const options = join(this.extended ? join(u16(23), u16(0)) : EMPTY, join(u16(0xff01), sized16(u8(0))), application);
    add(2, join(u16(0x303), this.serverRandom, sized8(EMPTY), u16(0xc02b), u8(0), sized16(options)));
    add(11, sized24(join(sized24(certificateFor(this.host || "localhost")), sized24(rootCertificate()))));
    const generator = new Uint8Array(32);
    generator[0] = 9;
    const { ours } = this.shared(this.group, this.group === 0x1d ? generator : EMPTY), parameters = join(u8(3), u16(this.group), sized8(ours));
    add(12, join(parameters, u16(0x403), sized16(sign(keys().leaf, join(this.clientRandom, this.serverRandom, parameters)))));
    add(14, EMPTY);
    this.stage = "key";
  }
  clientKey(message) {
    this.transcript.push(message);
    const { common } = this.shared(this.group, message.slice(5));
    this.master = this.extended ? stretch(common, "extended master secret", this.hash(), 48) : stretch(common, "master secret", join(this.clientRandom, this.serverRandom), 48);
    const block = stretch(this.master, "key expansion", join(this.serverRandom, this.clientRandom), 40);
    this.pending = { key: block.slice(0, 16), iv: block.slice(32, 36) };
    this.nextWriting = { key: block.slice(16, 32), iv: block.slice(36, 40) };
  }
  send(kind, data) {
    if (!this.writing || (this.version === 13 && kind === CHANGE)) { this.out.push(join(u8(kind), u16(0x303), sized16(data))); return; }
    if (this.version === 13) {
      const inside = join(data, u8(kind)), head = join(u8(DATA), u16(0x303), u16(inside.length + 16));
      this.out.push(join(head, aesSeal(this.writing.key, mixed(this.writing.iv, this.writeCount++), inside, head)));
      return;
    }
    const count = toBytes(BigInt(this.writeCount++), 8), sealed = aesSeal(this.writing.key, join(this.writing.iv, count), data, join(count, u8(kind), u16(0x303), u16(data.length)));
    this.out.push(join(u8(kind), u16(0x303), sized16(join(count, sealed))));
  }
  write(data) { for (let at = 0; at < data.length; at += 16000) this.send(DATA, data.subarray(at, at + 16000)); }
}
