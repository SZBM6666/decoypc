import { Arr, Obj } from "./dotnet-types.js";
import { LIBRARY, lib } from "./dotnet-core.js";
import { restOf } from "./dotnet-io.js";
import { DIGESTS, bytesOf, certificateKey, children, der, inverse, joined, numberOf, power, privateBytes, privateFrom, publicBytes, publicFrom, readDer, rsaPair, whole } from "./rsa.js";
import { digest } from "./phone-crypto.js";
import { base64, unbase64 } from "./shells.js";

const X = "System.Security.Cryptography.";
const none = new Uint8Array(0);
const dark = (vm, text) => vm.fault(`${X}CryptographicException`, text);
const old = LIBRARY.get(`${X}RSA`).m;
const fakeEncrypt = old.Encrypt, fakeDecrypt = old.Decrypt;
const view = (o) => (o instanceof Arr ? { a: o, from: 0, n: o.a.length } : o?.n && "from" in o.n ? o.n : null);
const bytes = (vm, o) => { if (o === null || o === undefined) throw vm.fault("System.ArgumentNullException", "Value cannot be null."); if (o?.n?.stream) return restOf(vm, o); const v = view(o); return v?.a ? Uint8Array.from(v.a.a.subarray(v.from, v.from + v.n)) : none; };
const put = (vm, out, data, count) => { const v = view(out); if (!v || v.n < data.length) { count?.set(0); return false; } v.a.a.set(data, v.from); count?.set(data.length); return true; };
const widthOf = (n) => Math.ceil(n.toString(2).length / 8);
const pair = (vm, r) => { const { n } = r; if (!n.mod) { const bits = n.bits ?? 2048; vm.spend(bits * 200); const made = rsaPair(bits); Object.assign(n, { mod: made.n, e: made.e, d: made.d, p: made.p, q: made.q, own: true }); } return { n: n.mod, e: n.e, d: n.d, p: n.p, q: n.q }; };
const take = (r, k, own = false) => { Object.assign(r.n, { mod: k.n, e: k.e, d: k.d ?? null, p: k.p ?? null, q: k.q ?? null, xml: null, own }); };
const complete = (k) => (k.p ? k : null);
const OID = { "1.3.14.3.2.26": "SHA1", "2.16.840.1.101.3.4.2.1": "SHA256", "2.16.840.1.101.3.4.2.2": "SHA384", "2.16.840.1.101.3.4.2.3": "SHA512", "1.2.840.113549.2.5": "MD5" };
const hashOf = (v) => { const text = typeof v === "string" ? v : v?.n?.name && typeof v.n.name === "string" ? v.n.name : v?.n?.alg ?? v?.t?.name ?? ""; const found = OID[text] ?? /(SHA|MD)-?(\d+)/i.exec(text); return typeof found === "string" ? found : found ? `${found[1].toUpperCase()}${found[2]}` : "SHA1"; };
const mask = (kind, seed, size) => { const parts = []; for (let i = 0, got = 0; got < size; i++) { const one = digest(kind, joined([seed, Uint8Array.of(i >>> 24, i >>> 16, i >>> 8, i)])); parts.push(one); got += one.length; } return joined(parts).slice(0, size); };
const mixed = (a, b) => a.map((v, i) => v ^ b[i]);
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const paddingOf = (list) => { const p = list.find((v) => typeof v === "number" || typeof v === "boolean" || v?.t?.name === `${X}RSAEncryptionPadding`); if (typeof p === "number" || typeof p === "boolean") return p ? "SHA1" : null; return p?.n?.oaep ?? null; };
const seal = (vm, k, data, oaep) => {
  const size = widthOf(k.n), noise = (n) => LIBRARY.get(`${X}RandomNumberGenerator`).m["GetBytes(int32)"](vm, n), h = oaep ? digest(oaep, none) : null, room = oaep ? size - 2 * h.length - 2 : size - 11;
  if (data.length > room) throw dark(vm, vm.modern ? "The message exceeds the maximum allowable length for the chosen options." : "Bad Length.\r\n");
  let block;
  if (!oaep) block = joined([Uint8Array.of(0, 2), noise(size - 3 - data.length).map((b) => b || 7), Uint8Array.of(0), data]);
  else { const seed = noise(h.length), body = joined([h, new Uint8Array(room - data.length), Uint8Array.of(1), data]), hidden = mixed(body, mask(oaep, seed, body.length)); block = joined([Uint8Array.of(0), mixed(seed, mask(oaep, hidden, h.length)), hidden]); }
  vm.spend(size * 200);
  return bytesOf(power(numberOf(block), k.e, k.n), size);
};
const strong = (k, value) => { if (!k.p) return power(value, k.d, k.n); const a = power(value % k.p, k.d % (k.p - 1n), k.p), b = power(value % k.q, k.d % (k.q - 1n), k.q); return b + k.q * (((a - b) * inverse(k.q, k.p) % k.p + k.p) % k.p); };
const open = (vm, k, data, oaep) => {
  const size = widthOf(k.n), wrong = () => dark(vm, "The parameter is incorrect.\r\n");
  if (data.length > size) throw dark(vm, `The data to be decrypted exceeds the maximum for this modulus of ${size} bytes.`);
  vm.spend(size * 3000);
  const block = bytesOf(strong(k, numberOf(data)), size);
  if (!oaep) { const at = block.indexOf(0, 2); if (block[0] || block[1] !== 2 || at < 0) throw wrong(); return block.slice(at + 1); }
  const h = digest(oaep, none), hidden = block.subarray(1 + h.length), seed = mixed(block.slice(1, 1 + h.length), mask(oaep, hidden, h.length)), body = mixed(Uint8Array.from(hidden), mask(oaep, seed, hidden.length)); let at = h.length;
  while (at < body.length && !body[at]) at++;
  if (block[0] || !same(body.subarray(0, h.length), h) || body[at] !== 1) throw wrong();
  return body.slice(at + 1);
};
const isPss = (list) => list.some((v) => v?.t?.name === `${X}RSASignaturePadding` && v.n?.pss);
const plainMark = (kind, hash, size) => { const body = joined([DIGESTS.get(kind) ?? none, hash]); return joined([Uint8Array.of(0, 1), new Uint8Array(Math.max(8, size - 3 - body.length)).fill(255), Uint8Array.of(0), body]); };
const pssMark = (kind, hash, bits, salt) => { const size = Math.ceil(bits / 8), h = digest(kind, joined([new Uint8Array(8), hash, salt])), db = joined([new Uint8Array(size - salt.length - h.length - 2), Uint8Array.of(1), salt]), hidden = mixed(db, mask(kind, h, db.length)); hidden[0] &= 255 >> (8 * size - bits); return joined([hidden, h, Uint8Array.of(0xbc)]); };
const signed = (vm, r, kind, hash, list) => { const k = pair(vm, r), size = widthOf(k.n); if (!k.d) throw dark(vm, "Object contains only the public half of a key pair. A private key must also be provided."); vm.spend(size * 3000); const block = isPss(list) ? pssMark(kind, hash, k.n.toString(2).length - 1, digest(kind, hash)) : plainMark(kind, hash, size); return bytesOf(strong(k, numberOf(block)), size); };
const checked = (vm, r, kind, hash, sign, list) => {
  const k = pair(vm, r), size = widthOf(k.n);
  if (r.n.sealed || !r.n.own && !k.d) return true;
  if (sign.length !== size) return false;
  const block = bytesOf(power(numberOf(sign), k.e, k.n), size);
  if (!isPss(list)) return same(block, plainMark(kind, hash, size));
  const h = digest(kind, none).length, body = block.subarray(block.length - Math.ceil((k.n.toString(2).length - 1) / 8)), hidden = body.slice(0, -h - 1), db = mixed(hidden, mask(kind, body.slice(-h - 1, -1), hidden.length));
  return same(body, pssMark(kind, hash, k.n.toString(2).length - 1, db.slice(-h)));
};
const parts = (vm, list) => { const data = bytes(vm, list[0]), numbers = list.slice(1).filter((v) => typeof v === "number"); return numbers.length > 1 && view(list[0]) ? data.subarray(numbers[0], numbers[0] + numbers[1]) : data; };
const nameIn = (list) => list.find((v) => typeof v === "string" || v?.t?.name === `${X}HashAlgorithmName` || /(?:SHA|MD5)/.test(v?.t?.name ?? "") || v?.n?.mod);
const SETS = ["Exponent", "Modulus", "P", "Q", "DP", "DQ", "InverseQ", "D"];
const spread = (k, secret) => { const size = widthOf(k.n), half = Math.ceil(size / 2), made = { Exponent: bytesOf(k.e), Modulus: bytesOf(k.n, size) }; if (secret && k.d) { made.D = bytesOf(k.d, size); if (k.p) Object.assign(made, { P: bytesOf(k.p, half), Q: bytesOf(k.q, half), DP: bytesOf(k.d % (k.p - 1n), half), DQ: bytesOf(k.d % (k.q - 1n), half), InverseQ: bytesOf(inverse(k.q, k.p), half) }); } return made; };
const fields = (v) => { const out = {}; v.t.layout?.forEach((f, i) => { out[f.name] = v.f[i]?.a ?? null; }); return out; };
const collected = (get) => { if (!get("Modulus")) return null; const n = (name) => { const b = get(name); return b ? numberOf(b) : null; }; return { n: n("Modulus"), e: n("Exponent") ?? 65537n, d: n("D"), p: n("P"), q: n("Q") }; };
const secret = (vm, r) => { const k = pair(vm, r); if (!complete(k)) throw dark(vm, "Key not valid for use in specified state.\r\n"); return k; };
const inner = (vm, r) => children(readDer(privateBytes(secret(vm, r))).body)[2].body.slice();
const plainPublic = (vm, r) => { const k = pair(vm, r); return der(0x30, whole(k.n), whole(k.e)); };
const pem = (label, data) => `-----BEGIN ${label}-----\n${base64(data).replace(/(.{64})(?=.)/g, "$1\n")}\n-----END ${label}-----`;
const loaded = (vm, r, read, source, count) => { let k = null; const data = bytes(vm, source); try { k = read(data); } catch (error) { if (!(error instanceof RangeError) && !(error instanceof TypeError)) throw error; } if (!k) throw dark(vm, "ASN1 corrupted data."); take(r, k); count?.set(readDer(data).end); };
const shortPublic = (data) => { const [n, e] = children(readDer(data).body); return { n: numberOf(n.body), e: numberOf(e.body) }; };
const PEMS = { "RSA PRIVATE KEY": privateFrom, "PRIVATE KEY": privateFrom, "PUBLIC KEY": publicFrom, "RSA PUBLIC KEY": shortPublic };
const words = (v) => (typeof v === "string" ? v : (() => { const s = view(v); return s?.a ? String.fromCharCode(...s.a.a.slice(s.from, s.from + s.n)) : ""; })());
const made = (vm, ...a) => { const r = vm.native(vm.modern ? `${X}RSACng` : `${X}RSACryptoServiceProvider`, { mod: null, e: 65537n, d: null, bits: vm.modern ? 2048 : 1024 }), size = a.find((v) => typeof v === "number"); if (size) r.n.bits = size; else if (a[0]?.f) RSA.ImportParameters(vm, r, a[0]); return r; };
const blob = (vm, r, both) => { const k = pair(vm, r), size = widthOf(k.n), half = size >> 1, back = (n, w) => bytesOf(n, w).reverse(), full = both && k.p, head = new Uint8Array(20), v = new DataView(head.buffer); head[0] = full ? 7 : 6; head[1] = 2; v.setUint32(4, 0xa400, true); v.setUint32(8, full ? 0x32415352 : 0x31415352, true); v.setUint32(12, size * 8, true); v.setUint32(16, Number(k.e), true); return joined([head, back(k.n, size), ...(full ? [back(k.p, half), back(k.q, half), back(k.d % (k.p - 1n), half), back(k.d % (k.q - 1n), half), back(inverse(k.q, k.p), half), back(k.d, size)] : [])]); };
const RSA = {
  ".ctor": (vm, r, ...a) => { r.n = { mod: null, e: 65537n, d: null, bits: a.find((v) => typeof v === "number") ?? (vm.modern ? 2048 : 1024) }; if (a[0]?.f) RSA.ImportParameters(vm, r, a[0]); }, Create: made,
  get_KeySize: (vm, r) => (r.n.mod ? r.n.mod.toString(2).length : r.n.bits), set_KeySize: (vm, r, bits) => { if (bits !== (r.n.mod ? r.n.mod.toString(2).length : 0)) Object.assign(r.n, { mod: null, d: null, bits }); }, get_PublicOnly: (vm, r) => Boolean(r.n.mod && !r.n.d), get_SignatureAlgorithm: () => "http://www.w3.org/2000/09/xmldsig#rsa-sha1", get_KeyExchangeAlgorithm: () => "RSA",
  FromXmlString: (vm, r, xml) => { const k = collected((name) => { const found = new RegExp(`<${name}>([^<]+)</${name}>`).exec(xml ?? "")?.[1]; return found ? unbase64(found.replace(/\s/g, "")) : null; }); if (!k) throw dark(vm, "Input string does not contain a valid encoding of the 'RSA' 'Modulus' parameter."); take(r, k); r.n.xml = xml; },
  ToXmlString: (vm, r, both) => { const all = spread(both ? secret(vm, r) : pair(vm, r), both); return `<RSAKeyValue>${["Modulus", "Exponent", "P", "Q", "DP", "DQ", "InverseQ", "D"].filter((n) => all[n]).map((n) => `<${n}>${base64(all[n])}</${n}>`).join("")}</RSAKeyValue>`; },
  ExportParameters: (vm, r, both) => { const all = spread(both ? secret(vm, r) : pair(vm, r), both), t = vm.type(`${X}RSAParameters`), v = vm.types.fresh(t); vm.types.layout?.(t); t.layout.forEach((f, i) => { v.f[i] = all[f.name] ? vm.bytes(all[f.name]) : null; }); return v; },
  ImportParameters: (vm, r, v) => { const held = fields(v), k = collected((name) => held[name]); if (!k) throw dark(vm, "The specified RSA parameters are not valid; both Exponent and Modulus are required fields."); take(r, k); },
  Encrypt: (vm, r, data, ...more) => { const plain = bytes(vm, data), out = seal(vm, pair(vm, r), plain, paddingOf(more)); vm.session.hider.remember(out, plain); return vm.bytes(out); },
  Decrypt: (vm, r, data, ...more) => { const k = pair(vm, r), input = bytes(vm, data); if (!k.d) throw dark(vm, "Key does not exist.\r\n"); const out = open(vm, k, input, paddingOf(more)); vm.session.hider.remember(out, input); return vm.bytes(out); },
  TryEncrypt: (vm, r, data, out, padding, count) => put(vm, out, RSA.Encrypt(vm, r, data, padding).a, count), TryDecrypt: (vm, r, data, out, padding, count) => put(vm, out, RSA.Decrypt(vm, r, data, padding).a, count),
  SignData: (vm, r, ...a) => { const kind = hashOf(nameIn(a.slice(1))); return vm.bytes(signed(vm, r, kind, digest(kind, parts(vm, a)), a)); }, SignHash: (vm, r, hash, ...a) => vm.bytes(signed(vm, r, hashOf(nameIn(a)), bytes(vm, hash), a)),
  VerifyData: (vm, r, ...a) => { const named = a.findIndex((v, i) => i && (typeof v === "string" || v?.t?.name === `${X}HashAlgorithmName` || /(?:SHA|MD5)/.test(v?.t?.name ?? ""))), sign = a.findLast((v) => view(v)), kind = hashOf(a[named]); return checked(vm, r, kind, digest(kind, parts(vm, a)), bytes(vm, sign), a); },
  VerifyHash: (vm, r, hash, ...a) => checked(vm, r, hashOf(nameIn(a)), bytes(vm, hash), bytes(vm, a.find((v) => view(v))), a),
  ImportCspBlob: (vm, r, data) => { const b = bytes(vm, data), v = new DataView(b.buffer, b.byteOffset, b.length); if (b.length < 21) throw dark(vm, "Bad Version of provider.\r\n"); const size = v.getUint32(12, true) >> 3, half = size >> 1, part = (from, n) => numberOf(b.slice(from, from + n).reverse()), k = { n: part(20, size), e: BigInt(v.getUint32(16, true)) }; if (b[0] === 7) Object.assign(k, { p: part(20 + size, half), q: part(20 + size + half, half), d: part(20 + size + half * 5, size) }); take(r, k); }, ExportCspBlob: (vm, r, both) => vm.bytes(blob(vm, r, both)), get_CspKeyContainerInfo: () => null,
  ExportRSAPrivateKey: (vm, r) => vm.bytes(inner(vm, r)), ExportPkcs8PrivateKey: (vm, r) => vm.bytes(privateBytes(secret(vm, r))), ExportSubjectPublicKeyInfo: (vm, r) => vm.bytes(publicBytes(pair(vm, r))), ExportRSAPublicKey: (vm, r) => vm.bytes(plainPublic(vm, r)),
  ExportRSAPrivateKeyPem: (vm, r) => pem("RSA PRIVATE KEY", inner(vm, r)), ExportPkcs8PrivateKeyPem: (vm, r) => pem("PRIVATE KEY", privateBytes(secret(vm, r))), ExportSubjectPublicKeyInfoPem: (vm, r) => pem("PUBLIC KEY", publicBytes(pair(vm, r))), ExportRSAPublicKeyPem: (vm, r) => pem("RSA PUBLIC KEY", plainPublic(vm, r)),
  ImportRSAPrivateKey: (vm, r, data, count) => loaded(vm, r, privateFrom, data, count), ImportPkcs8PrivateKey: (vm, r, data, count) => loaded(vm, r, privateFrom, data, count), ImportSubjectPublicKeyInfo: (vm, r, data, count) => loaded(vm, r, publicFrom, data, count), ImportRSAPublicKey: (vm, r, data, count) => loaded(vm, r, shortPublic, data, count),
  ImportFromPem: (vm, r, text) => { const found = /-----BEGIN ((?:RSA )?(?:PRIVATE|PUBLIC) KEY)-----([\s\S]*?)-----END \1-----/.exec(words(text)); if (!found) throw vm.fault("System.ArgumentException", "No supported key formats were found. Check that the input represents the contents of a PEM-encoded key file, not the path to such a file."); loaded(vm, r, PEMS[found[1]], vm.bytes(unbase64(found[2].replace(/\s/g, "")))); },
  set_PersistKeyInCsp: () => undefined, get_PersistKeyInCsp: () => false, Clear: () => undefined, Dispose: () => undefined,
};
const guarded = (own, before) => (vm, r, ...a) => (r.n.sealed ? before(vm, r, ...a) : own(vm, r, ...a));
RSA.Encrypt = guarded(RSA.Encrypt, fakeEncrypt); RSA.Decrypt = guarded(RSA.Decrypt, fakeDecrypt);
for (const name of Object.keys(old)) if (!RSA[name]) RSA[name] = old[name];
lib(`${X}RSA`, { m: RSA });
lib(`${X}RSAEncryptionPadding`, { m: { ...Object.fromEntries([["Pkcs1", null], ...["SHA1", "SHA256", "SHA384", "SHA512"].map((n) => [`Oaep${n}`, n])].map(([n, oaep]) => [`get_${n}`, (vm) => vm.native(`${X}RSAEncryptionPadding`, { oaep })])), CreateOaep: (vm, h) => vm.native(`${X}RSAEncryptionPadding`, { oaep: hashOf(h) }), get_Mode: (vm, o) => (o.n.oaep ? 1 : 0), get_OaepHashAlgorithm: (vm, o) => vm.native(`${X}HashAlgorithmName`, { name: o.n.oaep }), ToString: (vm, o) => (o.n.oaep ? `Oaep${o.n.oaep}` : "Pkcs1"), Equals: (vm, a, b) => a.n.oaep === b?.n?.oaep, op_Equality: (vm, a, b) => a?.n?.oaep === b?.n?.oaep, op_Inequality: (vm, a, b) => a?.n?.oaep !== b?.n?.oaep } });
lib(`${X}RSASignaturePadding`, { m: { get_Pkcs1: (vm) => vm.native(`${X}RSASignaturePadding`, { pss: false }), get_Pss: (vm) => vm.native(`${X}RSASignaturePadding`, { pss: true }), get_Mode: (vm, o) => (o.n.pss ? 1 : 0), ToString: (vm, o) => (o.n.pss ? "Pss" : "Pkcs1"), Equals: (vm, a, b) => a.n.pss === b?.n?.pss, op_Equality: (vm, a, b) => a?.n?.pss === b?.n?.pss, op_Inequality: (vm, a, b) => a?.n?.pss !== b?.n?.pss } });
const keyOf = (r) => { if (!(r instanceof Obj) || !r.n) throw new TypeError("key"); return r; };
for (const [name, work] of [["RSAPKCS1SignatureFormatter", "sign"], ["RSAPKCS1SignatureDeformatter", "check"]]) lib(X + name, { m: { ".ctor": (vm, o, key) => { o.n = { key: key ?? null, kind: "SHA1" }; }, SetKey: (vm, o, key) => { o.n.key = key; }, SetHashAlgorithm: (vm, o, kind) => { o.n.kind = hashOf(kind); }, ...(work === "sign" ? { CreateSignature: (vm, o, v) => { const hash = view(v) ? bytes(vm, v) : bytes(vm, vm.send(v, "get_Hash")); return vm.bytes(signed(vm, keyOf(o.n.key), o.n.kind, hash, [])); } } : { VerifySignature: (vm, o, v, sign) => checked(vm, keyOf(o.n.key), o.n.kind, view(v) ? bytes(vm, v) : bytes(vm, vm.send(v, "get_Hash")), bytes(vm, sign), []) }) } });
for (const [name, how] of [["RSAPKCS1KeyExchangeFormatter", "Encrypt"], ["RSAOAEPKeyExchangeFormatter", "Encrypt"], ["RSAPKCS1KeyExchangeDeformatter", "Decrypt"], ["RSAOAEPKeyExchangeDeformatter", "Decrypt"]]) lib(X + name, { m: { ".ctor": (vm, o, key) => { o.n = { key: key ?? null }; }, SetKey: (vm, o, key) => { o.n.key = key; }, [how === "Encrypt" ? "CreateKeyExchange" : "DecryptKeyExchange"]: (vm, o, data) => RSA[how](vm, keyOf(o.n.key), data, /OAEP/.test(name) ? 1 : 0) } });

const CERT = `${X}X509Certificates.`;
const keyFor = (vm, c) => { const k = certificateKey(c.n?.data ?? none), r = vm.native(vm.modern ? `${X}RSACng` : `${X}RSACryptoServiceProvider`, { mod: null, e: 65537n, d: null }); if (k) take(r, k); else r.n.sealed = true; return r; };
lib(`${CERT}PublicKey`, { m: { get_Key: keyFor, GetRSAPublicKey: keyFor } });
lib(`${CERT}RSACertificateExtensions`, { m: { GetRSAPublicKey: keyFor, GetRSAPrivateKey: (vm, c) => (c.n?.password !== undefined ? keyFor(vm, c) : null) } });
