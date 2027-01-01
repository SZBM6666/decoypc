import { add, bytesOf, joined } from "./api.js";
import { MARK, TRAILER, record } from "./records.js";
import { certificateFor, rootCertificate } from "./tls.js";
import { certificateContext } from "./system.js";

const S = "secur32.dll", MORE = 0x90312, CLOSED = 0x90317, PARTIAL = 0x80090318, NO_PACKAGE = 0x80090305, NO_HANDLE = 0x80090301, UNSUPPORTED = 0x80090302, SMALL = 0x80090321;
const DATA = 1, TOKEN = 2, MISSING = 4, EXTRA = 5, END = 6, HEAD = 7, ALLOCATE = 0x100, HANDSHAKE = 22, ALERT = 21, APPLICATION = 23, HEAD_SIZE = 5;

const buffersOf = (c, at) => {
  const { m } = c;
  if (!at) return [];
  const list = m.ptr(at + 8), step = 8 + m.word;
  return Array.from({ length: Math.min(m.u32(at + 4), 16) }, (_, i) => {
    const place = list + i * step;
    return {
      get size() { return m.u32(place); }, get kind() { return m.u32(place + 4) & 0xfffffff; }, get at() { return m.ptr(place + 8); },
      set(kind, size, to) { m.put32(place, size); m.put32(place + 4, kind); if (to !== undefined) m.putPtr(place + 8, to); },
    };
  });
};
const contextOf = (c, at) => (at ? c.m.state.secure?.get(c.m.ptr(at)) : undefined);
const give = (c, output, data, flags) => {
  const slot = buffersOf(c, output).find((b) => b.kind === TOKEN || b.kind === 0);
  if (!slot) return true;
  if (!data.length) { slot.set(TOKEN, 0); return true; }
  if (flags & ALLOCATE) { const place = c.m.alloc(data.length); c.m.write(place, data); slot.set(TOKEN, data.length, place); return true; }
  if (slot.size < data.length || !slot.at) return false;
  c.m.write(slot.at, data);
  slot.set(TOKEN, data.length);
  return true;
};

add(S, "AcquireCredentialsHandle*", 9, (c) => {
  if (!/schannel|unified security protocol/i.test(c.s(1))) return NO_PACKAGE;
  c.m.putPtr(c.n(7), 0x5c); c.m.putPtr(c.n(7) + c.m.word, 0x5c);
  if (c.n(8)) c.m.put64(c.n(8), 0x7fffffffffffffffn);
  return 0;
});
add(S, "InitializeSecurityContext*", 12, (c) => {
  const { m } = c, table = (m.state.secure ??= new Map()), flags = c.d(3), output = c.n(9);
  let context = contextOf(c, c.n(1));
  if (c.n(1) && !context) return NO_HANDLE;
  if (c.n(10)) m.put32(c.n(10), flags);
  if (c.n(11)) m.put64(c.n(11), 0x7fffffffffffffffn);
  if (!context) {
    const id = 0x5c00 + table.size + 1;
    context = { host: c.n(2) ? c.s(2) : "", open: false };
    if (!give(c, output, record(HANDSHAKE, joined(MARK, bytesOf(context.host))), flags)) return SMALL;
    table.set(id, context);
    m.putPtr(c.n(8), id); m.putPtr(c.n(8) + m.word, id);
    return MORE;
  }
  if (c.n(8) && c.n(8) !== c.n(1)) { m.putPtr(c.n(8), m.ptr(c.n(1))); m.putPtr(c.n(8) + m.word, m.ptr(c.n(1))); }
  if (context.ending) { give(c, output, record(ALERT, Uint8Array.of(1, 0)), flags); return context.open ? 0 : CLOSED; }
  const list = buffersOf(c, c.n(6)), given = list.find((b) => b.kind === TOKEN), rest = list.find((b) => b !== given);
  if (!given) return UNSUPPORTED;
  const head = given.size >= HEAD_SIZE ? c.data(given.at, HEAD_SIZE) : null, need = head ? HEAD_SIZE + (head[3] << 8 | head[4]) : HEAD_SIZE;
  if (given.size < need) { rest?.set(MISSING, need - given.size); return PARTIAL; }
  if (head[0] !== HANDSHAKE) return 0x80090326;
  context.open = true;
  if (rest) { if (given.size > need) rest.set(EXTRA, given.size - need, given.at + need); else rest.set(0, 0); }
  give(c, output, new Uint8Array(), flags);
  return 0;
});
add(S, "EncryptMessage", 4, (c) => {
  if (!contextOf(c, c.n(0))) return NO_HANDLE;
  const list = buffersOf(c, c.n(2)), [head, data, end] = [HEAD, DATA, END].map((kind) => list.find((b) => b.kind === kind));
  if (!head || !data || !end) return 0x80090308;
  c.m.write(head.at, record(APPLICATION, new Uint8Array(data.size + TRAILER)).subarray(0, HEAD_SIZE));
  c.m.write(end.at, new Uint8Array(TRAILER));
  head.set(HEAD, HEAD_SIZE); end.set(END, TRAILER);
  return 0;
});
add(S, "DecryptMessage", 4, (c) => {
  if (!contextOf(c, c.n(0))) return NO_HANDLE;
  const list = buffersOf(c, c.n(1)), given = list.find((b) => b.kind === DATA);
  if (!given || list.length < 4) return 0x80090308;
  const { at, size } = given, head = size >= HEAD_SIZE ? c.data(at, HEAD_SIZE) : null, need = head ? HEAD_SIZE + (head[3] << 8 | head[4]) : HEAD_SIZE;
  if (size < need) { given.set(MISSING, need - size); return PARTIAL; }
  if (head[0] === ALERT) return CLOSED;
  list[0].set(HEAD, HEAD_SIZE, at);
  list[1].set(DATA, need - HEAD_SIZE - TRAILER, at + HEAD_SIZE);
  list[2].set(END, TRAILER, at + need - TRAILER);
  if (size > need) list[3].set(EXTRA, size - need, at + need); else list[3].set(0, 0, 0);
  return 0;
});
add(S, "ApplyControlToken", 2, (c) => { const context = contextOf(c, c.n(0)); if (!context) return NO_HANDLE; context.ending = true; return 0; });
add(S, "QueryContextAttributes*", 3, (c) => {
  const context = contextOf(c, c.n(0)), at = c.n(2), words = (...values) => { values.forEach((v, i) => c.m.put32(at + i * 4, v)); return 0; };
  if (!context) return NO_HANDLE;
  switch (c.d(1)) {
    case 0: return words(0, 16, 0, TRAILER);
    case 4: return words(HEAD_SIZE, TRAILER, 16384, 4, 16);
    case 0x23: c.m.write(at, new Uint8Array(12)); return 0;
    case 0x53: case 0x54: c.m.putPtr(at, certificateContext(c, certificateFor(context.host || "localhost"), c.m.open({ kind: "certificates", memory: true, list: [certificateContext(c, rootCertificate())] }))); return 0;
    case 0x5a: return words(0x800, 0x6610, 256, 0x800d, 256, 0xae06, 256);
    default: return UNSUPPORTED;
  }
});
add(S, "QueryContextAttributesEx*", 4, (c) => UNSUPPORTED);
add(S, "SetContextAttributes*", 4, () => 0);
add(S, "CompleteAuthToken", 2, () => 0);
add(S, "DeleteSecurityContext", 1, (c) => { c.m.state.secure?.delete(c.m.ptr(c.n(0))); return 0; });
add(S, "FreeCredentialsHandle FreeContextBuffer", 1, () => 0);
add(S, "EnumerateSecurityPackages* QuerySecurityPackageInfo*", 2, (c) => {
  const { m, wide } = c, query = c.name.startsWith("Query");
  if (query && !/schannel|unified security protocol/i.test(c.s(0))) return NO_PACKAGE;
  const info = m.alloc(16 + m.word * 2);
  m.put32(info, 0x107b3); m.put32(info + 4, 14 << 16 | 1); m.put32(info + 8, 0x6000);
  m.putPtr(info + (m.is64 ? 16 : 12), m.newString("Microsoft Unified Security Protocol Provider", wide)); m.putPtr(info + (m.is64 ? 24 : 16), m.newString("Schannel Security Package", wide));
  if (!query) m.put32(c.n(0), 1);
  m.putPtr(c.n(1), info);
  return 0;
});
const TABLE = "EnumerateSecurityPackages* - AcquireCredentialsHandle* FreeCredentialsHandle - InitializeSecurityContext* - CompleteAuthToken DeleteSecurityContext ApplyControlToken QueryContextAttributes* - - - - FreeContextBuffer QuerySecurityPackageInfo* - - - - - - - EncryptMessage DecryptMessage SetContextAttributes*".split(" ");
add(S, "InitSecurityInterface*", 0, (c) => {
  const { m } = c, letter = c.name.at(-1), key = `securityTable${letter}`;
  if (m.state[key]) return m.state[key];
  const at = m.alloc((TABLE.length + 1) * m.word);
  m.put32(at, 4);
  TABLE.forEach((name, i) => m.putPtr(at + (i + 1) * m.word, m.address(name === "-" ? "CompleteAuthToken" : name.replace("*", letter))));
  return (m.state[key] = at);
});
