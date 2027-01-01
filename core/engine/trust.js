import { certificateTable, children, contents, is, OID, readAttributes, readNode, readOid, sequence } from "../../ai/authenticode.js";
import { ROOTS } from "./data/roots.js";
import { toHex } from "./hash.js";
import { fromBase64 } from "./packed.js";

const { subtle } = globalThis.crypto;
const DIGEST_NAMES = { "1.3.14.3.2.26": "SHA-1", "2.16.840.1.101.3.4.2.1": "SHA-256", "2.16.840.1.101.3.4.2.2": "SHA-384", "2.16.840.1.101.3.4.2.3": "SHA-512" };
const SIGNING = {
  "1.2.840.113549.1.1.5": ["RSA", "SHA-1"], "1.3.14.3.2.29": ["RSA", "SHA-1"], "1.2.840.113549.1.1.11": ["RSA", "SHA-256"], "1.2.840.113549.1.1.12": ["RSA", "SHA-384"], "1.2.840.113549.1.1.13": ["RSA", "SHA-512"],
  "1.2.840.10045.4.1": ["EC", "SHA-1"], "1.2.840.10045.4.3.2": ["EC", "SHA-256"], "1.2.840.10045.4.3.3": ["EC", "SHA-384"], "1.2.840.10045.4.3.4": ["EC", "SHA-512"],
};
const RSA_KEY = "1.2.840.113549.1.1.1";
const CURVES = { "1.2.840.10045.3.1.7": ["P-256", 32], "1.3.132.0.34": ["P-384", 48], "1.3.132.0.35": ["P-521", 66] };
const CODE_SIGNING = "06082b06010505070303";
const rootKeys = ROOTS.map(([name, key]) => ({ name, key: fromBase64(key) }));
const raw = (node) => node.bytes.subarray(node.start, node.end);

async function checkSignature(key, hash, signature, message) {
  const [algorithm] = sequence(readNode(key, 0, key.length));
  const [kind, curve] = sequence(algorithm).map((node) => (is(node, 0, 6) ? readOid(node) : null));
  if (kind === RSA_KEY) {
    const imported = await subtle.importKey("spki", key, { name: "RSASSA-PKCS1-v1_5", hash }, false, ["verify"]);
    return subtle.verify("RSASSA-PKCS1-v1_5", imported, signature, message);
  }
  const [namedCurve, size] = CURVES[curve];
  const imported = await subtle.importKey("spki", key, { name: "ECDSA", namedCurve }, false, ["verify"]);
  const joined = new Uint8Array(size * 2);
  sequence(readNode(signature, 0, signature.length)).forEach((part, i) => {
    const value = contents(part);
    const trimmed = value.subarray(Math.max(0, value.length - size));
    joined.set(trimmed, size * (i + 1) - trimmed.length);
  });
  return subtle.verify({ name: "ECDSA", hash }, imported, joined, message);
}

function openCertificate(node) {
  const [body, algorithm, signature] = sequence(node);
  const fields = sequence(body);
  const shift = is(fields[0], 2, 0) ? 1 : 0;
  const text = toHex(raw(node));
  return {
    body: raw(body), hash: SIGNING[readOid(sequence(algorithm)[0])]?.[1], signature: contents(signature).subarray(1),
    serial: toHex(contents(fields[shift])), issuer: toHex(raw(fields[shift + 2])), subject: toHex(raw(fields[shift + 4])), key: raw(fields[shift + 5]),
    signsCode: text.includes(CODE_SIGNING), print: text,
  };
}

async function reachesRoot(certificate, others, depth = 0) {
  if (!certificate.hash || depth > 6) return null;
  for (const root of rootKeys) if (toHex(root.key) === toHex(certificate.key)) return root.name;
  for (const other of others) {
    if (other === certificate || other.subject !== certificate.issuer) continue;
    if (await checkSignature(other.key, certificate.hash, certificate.signature, certificate.body).catch(() => false)) {
      const root = await reachesRoot(other, others.filter((o) => o !== certificate), depth + 1);
      if (root) return root;
    }
  }
  for (const root of rootKeys) if (await checkSignature(root.key, certificate.hash, certificate.signature, certificate.body).catch(() => false)) return root.name;
  return null;
}

export async function verifySigner(bytes) {
  try {
    for (const envelope of certificateTable(bytes)) {
      const parts = sequence(children(sequence(readNode(envelope, 0, envelope.length))[1])[0]);
      const certificates = children(parts.find((part, i) => i > 2 && is(part, 2, 0))).filter((part) => is(part, 0, 16)).slice(0, 30).map(openCertificate);
      const content = children(sequence(parts[2])[1])[0];
      const signer = sequence(children(parts.at(-1))[0]);
      const serial = toHex(contents(sequence(signer[1])[1]));
      const issuer = toHex(raw(sequence(signer[1])[0]));
      const leaf = certificates.find((c) => c.serial === serial && c.issuer === issuer);
      const hash = DIGEST_NAMES[readOid(sequence(signer[2])[0])];
      if (!leaf || !hash || !is(signer[3], 2, 0)) return { genuine: false, root: null };
      const attributes = readAttributes(signer[3]);
      const stated = toHex(contents(attributes.get(OID.messageDigest)[0]));
      const actual = toHex(new Uint8Array(await subtle.digest(hash, contents(content))));
      const signed = Uint8Array.from(raw(signer[3]));
      signed[0] = 0x31;
      const intact = stated === actual && await checkSignature(leaf.key, hash, contents(signer[5]), signed);
      const root = intact && leaf.signsCode ? await reachesRoot(leaf, certificates) : null;
      return { genuine: root !== null, root };
    }
  } catch { return { genuine: false, root: null }; }
  return null;
}
