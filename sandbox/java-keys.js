import { crypt } from "./js-crypto.js";
import { digest } from "./phone-crypto.js";
import { blockCipher, chacha, chachaTag } from "./java-ciphers.js";
import { define, encode, KINDS, make, unsigned } from "./phone-java.js";
import { EMPTY, joined, numberOf, bytesOf, publicBytes, privateBytes, publicFrom, privateFrom, rsaPair, signedText, power, inverse } from "./rsa.js";

const J = (name) => `Ljava/${name};`;
const S = (name) => J(`security/${name}`);
const X = (name) => `Ljavax/crypto/${name};`;
const nothing = () => {};
const table = (kinds) => new Map(Object.entries(kinds).map(([name, methods]) => [name, new Map(Object.entries(methods))]));
const big = (n) => make(J("math/BigInteger"), "big", n);
const publicKey = (n) => make("Ljava/security/interfaces/RSAPublicKey;", "publickey", { n: n.n, e: n.e });
const privateKey = (n) => make("Ljava/security/interfaces/RSAPrivateCrtKey;", "privatekey", n);
const plainPair = (name) => { const seed = digest("SHA256", encode(`${name} key`)); return { open: make(`Ljava/security/interfaces/${/EC/.test(name) ? "EC" : /DSA/i.test(name) ? "DSA" : "XEC"}PublicKey;`, "rawkey", { name, format: "X.509", bytes: joined([Uint8Array.of(0x30, 0x59, 0x30, 0x13), seed, seed, Uint8Array.of(1, 2, 3)]) }), closed: make(`Ljava/security/interfaces/${/EC/.test(name) ? "EC" : /DSA/i.test(name) ? "DSA" : "XEC"}PrivateKey;`, "rawkey", { name, format: "PKCS#8", bytes: joined([Uint8Array.of(0x30, 0x41, 2, 1, 0), seed]) }) }; };

const badly = (vm, type, text) => vm.error(type, text);
function rsaRun(vm, key, encrypting, input, mode) {
  const { n, e, d } = key.n, size = bytesOf(n).length, open = key.kind === "publickey", exponent = open ? e : d;
  vm.charge(size * 4000);
  if (encrypting) {
    const blocks = [], room = /NoPadding/i.test(mode) ? size : /OAEP/i.test(mode) ? size - 42 : size - 11;
    if (input.length > room) throw badly(vm, X("IllegalBlockSizeException"), `Data must not be longer than ${room} bytes`);
    if (/NoPadding/i.test(mode)) blocks.push(input); else blocks.push(Uint8Array.of(0, open ? 2 : 1), new Uint8Array(size - 3 - input.length).fill(open ? 0x5a : 0xff), Uint8Array.of(0), input);
    return bytesOf(power(numberOf(joined(blocks)), exponent, n), size);
  }
  if (input.length > size) throw badly(vm, X("IllegalBlockSizeException"), `Data must not be longer than ${size} bytes`);
  const plain = bytesOf(power(numberOf(input), exponent, n), size);
  if (/NoPadding/i.test(mode)) return plain;
  const end = plain.indexOf(0, 2);
  if (plain[0] !== 0 || plain[1] !== 1 && plain[1] !== 2 || end < 10) throw badly(vm, X("BadPaddingException"), "Decryption error");
  return plain.slice(end + 1);
}

const CIPHERS = /^(?:AES|AES_\d+|DES|DESede|TripleDES|Blowfish|RC2|RC4|ARCFOUR|ChaCha20|ChaCha20-Poly1305|RSA|PBE\w+|AESWrap|AESWrapPad|DESedeWrap|ECIES)(?:\/|$)/i, HASHES = /^(?:MD2|MD4|MD5|SHA|SHA-?1|SHA-?(?:224|256|384|512)(?:\/(?:224|256))?|SHA3-\d+|RIPEMD\d*|Whirlpool|BLAKE\S+)$/i;
const isGcm = (s) => /^AES(?:_\d+)?\/GCM/i.test(s.n.name);
const older = (kind, name) => (s, a, vm, ref) => KINDS.get(kind).get(name)(s, a, vm, ref);
const FLOWING = /^(?:RC4|ARCFOUR|ChaCha20)$|^[^/]+\/CTR/i, OWN = /^(?:ChaCha20|Blowfish|RC2)/i;
const others = (vm, s, input) => {
  const { name, encrypting, key, iv } = s.n, extra = joined(s.n.extra ?? []);
  s.n.extra = [];
  if (!/^ChaCha20/i.test(name)) { const out = blockCipher(name, encrypting, key, iv, input); if (!out) throw vm.error(X("BadPaddingException"), "Given final block not properly padded"); return out; }
  const nonce = (iv ?? new Uint8Array()).length >= 12 ? iv.slice(0, 12) : new Uint8Array(12), wide = joined([key, new Uint8Array(32)]).slice(0, 32);
  if (!/Poly1305/i.test(name)) return chacha(wide, nonce, input, s.n.count ?? 0);
  if (encrypting) { const out = chacha(wide, nonce, input, 1); return joined([out, chachaTag(wide, nonce, extra, out)]); }
  if (input.length < 16) throw vm.error(X("AEADBadTagException"), "Input too short - need tag");
  const body = input.subarray(0, -16), tag = chachaTag(wide, nonce, extra, body);
  if (tag.some((one, i) => one !== input[body.length + i])) throw vm.error(X("AEADBadTagException"), "Tag mismatch");
  return chacha(wide, nonce, body, 1);
};
const CIPHER = {
  update: (s, a, vm, ref) => {
    if (!FLOWING.test(s.n.name) || !a[0]?.data) return older("cipher", "update")(s, a, vm, ref);
    const part = unsigned(a[0]).slice(a[1] ?? 0, a.length > 2 ? a[1] + a[2] : undefined), past = s.n.past ??= [];
    past.push(part);
    const sent = s.n.sent ?? 0, all = joined(past);
    vm.charge(all.length);
    Object.assign(s.n, { parts: [all], past: null });
    const saved = s.n.extra, out = unsigned(CIPHER.doFinal(s, [], vm, ref)).slice(sent);
    Object.assign(s.n, { past, sent: sent + out.length, extra: saved });
    if (a[3]?.data) { a[3].data.set(out, a[4] ?? 0); return out.length; }
    return vm.bytes(out);
  },
  init: (s, a, vm, ref) => { const key = a[1]; if (!key) throw vm.error(S("InvalidKeyException"), "No installed provider supports this key: (null)"); s.key = key; older("cipher", "init")(s, a, vm, ref); Object.assign(s.n, { extra: [], past: null, sent: 0 }); const count = a.find((one) => one?.kind === "chachaspec"); if (count) Object.assign(s.n, { iv: count.n.nonce, count: count.n.count }); if (s.n.encrypting && s.n.iv && !a.slice(2).some((one) => one?.kind === "iv") && !count) s.n.iv = s.n.iv.slice(0, /^(?:DES|Triple|Blowfish|RC2)/i.test(s.n.name) ? 8 : /^ChaCha/i.test(s.n.name) ? 12 : 16); },
  updateAAD: (s, a) => { (s.n.extra ??= []).push(typeof a[0]?.data === "object" ? unsigned(a[0]).slice(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined) : EMPTY); },
  doFinal: (s, a, vm, ref) => {
    if (a.length > 1 && a[0]?.data && a[2]?.data === undefined && a.length === 2) { const out = CIPHER.doFinal(s, [], vm, ref); a[0].data.set(out.data, a[1]); return out.data.length; }
    if (a.length > 3) { const out = CIPHER.doFinal(s, a.slice(0, 3), vm, ref), at = a[4] ?? 0; if (at + out.data.length > a[3].data.length) throw vm.error(X("ShortBufferException"), "Output buffer too small"); a[3].data.set(out.data, at); return out.data.length; }
    const isKey = s.key?.kind === "publickey" || s.key?.kind === "privatekey";
    if (a[0]) s.n.parts.push(unsigned(a[0]).slice(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined));
    if (s.n.past?.length) { const { past, sent } = s.n, rest = s.n.parts; Object.assign(s.n, { past: null, sent: 0, parts: [...past, ...rest] }); return vm.bytes(unsigned(CIPHER.doFinal(s, [], vm, ref)).slice(sent)); }
    const isOwn = OWN.test(s.n.name);
    if (!isGcm(s) && !isKey && !isOwn) return older("cipher", "doFinal")(s, [], vm, ref);
    const input = joined(s.n.parts);
    s.n.parts = [];
    vm.charge(input.length * 20);
    let output;
    if (isKey) output = rsaRun(vm, s.key, s.n.encrypting, input, s.n.name.includes("/") ? s.n.name : "PKCS1Padding");
    else if (isOwn) output = others(vm, s, input);
    else {
      const extra = joined(s.n.extra ?? []), iv = s.n.iv ?? new Uint8Array(12);
      s.n.extra = [];
      if (s.n.encrypting) output = crypt("gcm", true, s.n.key, iv, input, { extra });
      else {
        if (input.length < 16) throw vm.error(X("AEADBadTagException"), "Input data too short to contain an expected tag length of 16bytes");
        const both = crypt("gcm", false, s.n.key, iv, input.subarray(0, -16), { extra });
        if (both.subarray(-16).some((one, i) => one !== input[input.length - 16 + i])) throw vm.error(X("AEADBadTagException"), "Tag mismatch");
        output = both.subarray(0, -16);
      }
    }
    vm.world.transformed(input, output, s.n.encrypting);
    return vm.bytes(output);
  },
  wrap: (s, a, vm, ref) => CIPHER.doFinal(s, [vm.bytes(encodedKey(a[0]))], vm, ref), unwrap: (s, a, vm, ref) => make(X("spec/SecretKeySpec"), "key", { key: unsigned(CIPHER.doFinal(s, [a[0]], vm, ref)).slice(), name: a[1] }),
  getOutputSize: (s, a) => { const size = a[0] + s.n.parts.reduce((sum, one) => sum + one.length, 0); return s.key?.kind === "publickey" || s.key?.kind === "privatekey" ? bytesOf(s.key.n.n).length : isGcm(s) ? (s.n.encrypting ? size + 16 : Math.max(0, size - 16)) : /NoPadding|CTR|RC4|ARCFOUR/i.test(s.n.name) ? size : (Math.floor(size / 16) + (s.n.encrypting ? 1 : 0)) * 16; }, getBlockSize: (s) => (/^(?:DES|Blowfish|RC2|TripleDES)/i.test(s.n.name) ? 8 : /^(?:RSA|RC4|ARCFOUR)/i.test(s.n.name) ? 0 : 16), getProvider: () => make(S("Provider"), "provider", "SunJCE"),
};
const encodedKey = (key) => (key.kind === "publickey" ? publicBytes(key.n) : key.kind === "privatekey" ? privateBytes(key.n) : key.kind === "rawkey" ? key.n.bytes : key.n.key ?? EMPTY);
const KEY = { getAlgorithm: () => "RSA", getEncoded: (s, a, vm) => vm.bytes(encodedKey(s)), getModulus: (s) => big(s.n.n), equals: (s, a) => a[0]?.kind === s.kind && a[0].n.n === s.n.n, hashCode: (s) => Number(BigInt.asIntN(32, s.n.n)), destroy: nothing, isDestroyed: () => false, getParams: () => null };
const ready = (vm, s) => joined(s.n.parts.splice(0));

export const KEY_KINDS = table({
  cipher: CIPHER, publickey: { ...KEY, getFormat: () => "X.509", getPublicExponent: (s) => big(s.n.e), toString: (s) => `Sun RSA public key, ${s.n.n.toString(2).length} bits` }, privatekey: { ...KEY, getFormat: () => "PKCS#8", getPrivateExponent: (s) => big(s.n.d), getPublicExponent: (s) => big(s.n.e), getPrimeP: (s) => big(s.n.p), getPrimeQ: (s) => big(s.n.q), getPrimeExponentP: (s) => big(s.n.d % (s.n.p - 1n)), getPrimeExponentQ: (s) => big(s.n.d % (s.n.q - 1n)), getCrtCoefficient: (s) => big(inverse(s.n.q, s.n.p)) },
  rawkey: { getAlgorithm: (s) => s.n.name, getEncoded: (s, a, vm) => vm.bytes(s.n.bytes), getFormat: (s) => s.n.format, equals: (s, a) => a[0]?.kind === "rawkey" && a[0].n.bytes.join() === s.n.bytes.join(), getParams: () => null, destroy: nothing },
  keymaker: { initialize: (s, a) => { if (typeof a[0] === "number") s.n.size = a[0]; else if (a[0]?.kind === "size") s.n.size = a[0].n; }, generateKeyPair: (s, a, vm) => { vm.charge(2e5); if (!/^RSA/i.test(s.n.name)) { const { open, closed } = plainPair(s.n.name); return make(S("KeyPair"), "keypair", [open, closed]); } const pair = rsaPair(s.n.size); return make(S("KeyPair"), "keypair", [publicKey(pair), privateKey(pair)]); }, genKeyPair: (s, a, vm) => vm.invoke(s, "generateKeyPair", []), getAlgorithm: (s) => s.n.name, getProvider: () => make(S("Provider"), "provider", "SunRsaSign") },
  keypair: { getPublic: (s) => s.n[0], getPrivate: (s) => s.n[1] },
  keyspec: { getEncoded: (s, a, vm) => vm.bytes(s.n.bytes ?? EMPTY), getFormat: (s) => (/X509/.test(s.type) ? "X.509" : "PKCS#8"), getAlgorithm: () => "RSA", getModulus: (s) => big(s.n.n ?? 0n), getPublicExponent: (s) => big(s.n.e ?? 0n), getPrivateExponent: (s) => big(s.n.d ?? 0n) },
  keyfactory: {
    generatePublic: (s, a, vm) => { if (!a[0]) throw vm.error("Ljava/security/spec/InvalidKeySpecException;", "Inappropriate key specification"); const { n } = a[0]; if (n?.n !== undefined && n.e !== undefined) return publicKey(n); let read = null; try { read = publicFrom(n.bytes); } catch (error) { if (!(error instanceof RangeError || error instanceof TypeError)) throw error; } if (read) return publicKey(read); if (/^RSA/i.test(s.n)) throw vm.error("Ljava/security/spec/InvalidKeySpecException;", "java.security.InvalidKeyException: invalid key format"); return make("Ljava/security/interfaces/ECPublicKey;", "rawkey", { name: s.n, format: "X.509", bytes: n.bytes ?? EMPTY }); },
    generatePrivate: (s, a, vm) => { if (!a[0]) throw vm.error("Ljava/security/spec/InvalidKeySpecException;", "Inappropriate key specification"); const { n } = a[0]; if (n?.d !== undefined) return privateKey(n); let read = null; try { read = privateFrom(n.bytes); } catch (error) { if (!(error instanceof RangeError || error instanceof TypeError)) throw error; } if (read) return privateKey(read); if (/^RSA/i.test(s.n)) throw vm.error("Ljava/security/spec/InvalidKeySpecException;", "java.security.InvalidKeyException: invalid key format"); return make("Ljava/security/interfaces/ECPrivateKey;", "rawkey", { name: s.n, format: "PKCS#8", bytes: n.bytes ?? EMPTY }); },
    getKeySpec: (s, a) => make(a[1]?.n ?? J("security/spec/X509EncodedKeySpec"), "keyspec", { ...(a[0].kind === "publickey" || a[0].kind === "privatekey" ? a[0].n : {}), bytes: encodedKey(a[0]) }), translateKey: (s, a) => a[0], getAlgorithm: (s) => s.n,
  },
  signature: {
    initSign: (s, a) => { s.n.key = a[0]; s.n.parts = []; }, initVerify: (s, a) => { s.n.key = a[0]?.kind === "certificate" ? null : a[0]; s.n.parts = []; }, setParameter: nothing, getAlgorithm: (s) => s.n.name, update: (s, a) => { s.n.parts.push(typeof a[0] === "number" ? Uint8Array.of(a[0] & 255) : unsigned(a[0]).slice(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined)); },
    sign: (s, a, vm) => { if (!s.n.key) throw vm.error(S("SignatureException"), "object not initialized for signing"); const data = ready(vm, s), { key } = s.n; vm.charge(1e6); if (key.kind !== "privatekey") return vm.bytes(joined([Uint8Array.of(0x30, 0x40), digest("SHA256", data), digest("SHA256", joined([encodedKey(key), data]))])); const size = bytesOf(key.n.n).length; return vm.bytes(bytesOf(power(numberOf(signedText(s.n.name, data, size)), key.n.d, key.n.n), size)); },
    verify: (s, a, vm) => { const data = ready(vm, s), { key } = s.n; if (key?.kind !== "publickey") return true; const size = bytesOf(key.n.n).length, wanted = signedText(s.n.name, data, size), shown = bytesOf(power(numberOf(unsigned(a[0])), key.n.e, key.n.n), size); vm.charge(1e5); return wanted.every((one, i) => one === shown[i]); },
  },
  agreement: { init: nothing, doPhase: () => null, generateSecret: (s, a, vm) => (typeof a[0] === "string" ? make(X("spec/SecretKeySpec"), "key", { key: digest("SHA256", encode("shared")), name: a[0] }) : vm.bytes(digest("SHA256", encode("shared")))), getAlgorithm: (s) => s.n },
  keystore: {
    load: (s) => { s.n.loaded = true; }, store: nothing, size: (s) => s.n.items.size, aliases: (s, a, vm) => vm.invoke(make(J("util/Vector"), "list", [...s.n.items.keys()]), "elements", []), containsAlias: (s, a) => s.n.items.has(a[0]), getKey: (s, a) => s.n.items.get(a[0])?.key ?? null, getCertificate: (s, a) => s.n.items.get(a[0])?.certificate ?? null, getCertificateChain: () => null, setCertificateEntry: (s, a) => { s.n.items.set(a[0], { certificate: a[1] }); }, setKeyEntry: (s, a) => { s.n.items.set(a[0], { key: a[1] }); }, setEntry: (s, a) => { s.n.items.set(a[0], { key: a[1] }); }, getEntry: (s, a) => s.n.items.get(a[0])?.key ?? null, deleteEntry: (s, a) => { s.n.items.delete(a[0]); }, isKeyEntry: (s, a) => Boolean(s.n.items.get(a[0])?.key), isCertificateEntry: (s, a) => Boolean(s.n.items.get(a[0])?.certificate), getType: (s) => s.n.type, getProvider: () => make(S("Provider"), "provider", "SUN"),
  },
  mac: { getAlgorithm: (s) => s.n.name, reset: (s) => { s.n.parts = []; }, update: (s, a) => { s.n.parts.push(typeof a[0] === "number" ? Uint8Array.of(a[0] & 255) : unsigned(a[0]).slice(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined)); }, getProvider: () => make(S("Provider"), "provider", "SunJCE") },
  pbe: { getPassword: (s, a, vm) => { const out = vm.newArray("[C", s.n.password.length); out.data.set(s.n.password); return out; }, getSalt: (s, a, vm) => (s.n.salt ? vm.bytes(s.n.salt) : null), getIterationCount: (s) => s.n.rounds, getKeyLength: (s) => s.n.bits, clearPassword: nothing },
  provider: { getName: (s) => s.n, toString: (s) => `${s.n} version 21`, getInfo: (s) => s.n, getVersionStr: () => "21", getVersion: () => 21 },
});

const keySpec = (read) => (s, a) => { s.kind = "keyspec"; s.n = read(a); };
export function keyCalls(calls) {
  const H = new Map(), unknown = (vm, name) => vm.error(S("NoSuchAlgorithmException"), name);
  const checked = (type, pattern, text) => { const make_ = calls.get(`${type}.getInstance`); define(H, type, { getInstance: (s, a, vm, ref) => { if (typeof a[0] !== "string" || !pattern.test(a[0])) throw unknown(vm, text(a[0])); return make_(s, a, vm, ref); } }); };
  checked(X("Cipher"), CIPHERS, (name) => `Cannot find any provider supporting ${name}`);
  checked(S("MessageDigest"), HASHES, (name) => `${name} MessageDigest not available`);
  checked(X("Mac"), /^(?:Hmac|PBE|SslMac|AES)/i, (name) => `Algorithm ${name} not available`);
  define(H, S("KeyPairGenerator"), { getInstance: (s, a, vm) => { if (!/^(?:RSA|RSASSA-PSS|EC|DSA|DH|DiffieHellman|X25519|X448|XDH|Ed25519|Ed448|EdDSA)$/i.test(a[0])) throw unknown(vm, `${a[0]} KeyPairGenerator not available`); return make(S("KeyPairGenerator"), "keymaker", { name: a[0], size: 2048 }); } });
  define(H, S("KeyPair"), { "<init>": (s, a) => { s.kind = "keypair"; s.n = [a[0], a[1]]; } });
  define(H, S("KeyFactory"), { getInstance: (s, a) => make(S("KeyFactory"), "keyfactory", a[0]) });
  define(H, S("Signature"), { getInstance: (s, a, vm) => { if (!/with|^Ed|^RSASSA|^NONE/i.test(a[0])) throw unknown(vm, `${a[0]} Signature not available`); return make(S("Signature"), "signature", { name: a[0], parts: [], key: null }); } });
  define(H, X("KeyAgreement"), { getInstance: (s, a) => make(X("KeyAgreement"), "agreement", a[0]) });
  define(H, S("KeyStore"), { getInstance: (s, a, vm) => make(S("KeyStore"), "keystore", { type: a[0]?.kind === "file" ? "pkcs12" : a[0], items: new Map(), loaded: false }), getDefaultType: () => "pkcs12" });
  define(H, S("Security"), { getProvider: (s, a) => (/^(?:SUN|SunJCE|SunRsaSign|SunEC|SunJSSE)$/i.test(a[0]) ? make(S("Provider"), "provider", a[0]) : null) });
  define(H, ["X509EncodedKeySpec", "PKCS8EncodedKeySpec"].map((name) => S(`spec/${name}`)), { "<init>": keySpec((a) => ({ bytes: unsigned(a[0]).slice() })) });
  define(H, S("spec/RSAPublicKeySpec"), { "<init>": keySpec((a) => ({ n: a[0].n, e: a[1].n })) });
  define(H, S("spec/RSAPrivateKeySpec"), { "<init>": keySpec((a) => ({ n: a[0].n, d: a[1].n })) });
  define(H, S("spec/RSAPrivateCrtKeySpec"), { "<init>": keySpec((a) => ({ n: a[0].n, e: a[1].n, d: a[2].n, p: a[3].n, q: a[4].n })) });
  define(H, S("spec/RSAKeyGenParameterSpec"), { "<init>": (s, a) => { s.kind = "size"; s.n = a[0]; } });
  define(H, X("spec/IvParameterSpec"), { "<init>": (s, a) => { s.kind = "iv"; s.n = unsigned(a[0]).slice(a[1] ?? 0, a.length > 1 ? a[1] + a[2] : undefined); } });
  define(H, X("spec/GCMParameterSpec"), { "<init>": (s, a) => { s.kind = "iv"; s.bits = a[0]; s.n = unsigned(a[1]).slice(a[2] ?? 0, a.length > 2 ? a[2] + a[3] : undefined); }, getTLen: (s) => s.bits ?? 128 });
  return H;
}
