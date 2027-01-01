import { certificateTable, CertificateTableEnd, children, contents, is, OID, readAttributes, readNode, readOid, readText, readTime, sequence } from "../../ai/authenticode.js";
import { authentihash, sha } from "./hashes.js";

const NAME_PARTS = {
  "2.5.4.3": "CN", "2.5.4.4": "SN", "2.5.4.5": "SERIALNUMBER", "2.5.4.6": "C", "2.5.4.7": "L", "2.5.4.8": "ST", "2.5.4.9": "STREET", "2.5.4.10": "O",
  "2.5.4.11": "OU", "2.5.4.12": "T", "2.5.4.15": "BUSINESSCATEGORY", "2.5.4.17": "POSTALCODE", "2.5.4.42": "GN", "1.2.840.113549.1.9.1": "E",
  "0.9.2342.19200300.100.1.25": "DC", "0.9.2342.19200300.100.1.1": "UID",
};
const DIGESTS = {
  "1.2.840.113549.2.5": "MD5", "1.3.14.3.2.26": "SHA1", "2.16.840.1.101.3.4.2.1": "SHA256", "2.16.840.1.101.3.4.2.2": "SHA384", "2.16.840.1.101.3.4.2.3": "SHA512",
};
const ALGORITHMS = {
  "1.2.840.113549.1.1.1": "RSA", "1.2.840.113549.1.1.4": "md5RSA", "1.2.840.113549.1.1.5": "sha1RSA", "1.2.840.113549.1.1.10": "RSASSA-PSS",
  "1.2.840.113549.1.1.11": "sha256RSA", "1.2.840.113549.1.1.12": "sha384RSA", "1.2.840.113549.1.1.13": "sha512RSA", "1.3.14.3.2.29": "sha1RSA",
  "1.2.840.10045.4.3.2": "sha256ECDSA", "1.2.840.10045.4.3.3": "sha384ECDSA", "1.2.840.10045.4.3.4": "sha512ECDSA",
};
const USAGES = {
  "1.3.6.1.5.5.7.3.1": "Server Auth", "1.3.6.1.5.5.7.3.2": "Client Auth", "1.3.6.1.5.5.7.3.3": "Code Signing", "1.3.6.1.5.5.7.3.4": "Email Protection",
  "1.3.6.1.5.5.7.3.8": "Timestamp Signing", "1.3.6.1.4.1.311.61.1.1": "Kernel Mode Code Signing", "1.3.6.1.4.1.311.10.3.5": "Windows Hardware Driver Verification",
  "1.3.6.1.4.1.311.10.3.6": "Windows System Component Verification", "2.5.29.37.0": "All",
};
const KEY_USAGE = "2.5.29.37";
const MAX_CERTIFICATES = 60;
const MAX_SIGNATURES = 20;

const hex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
const iso = (seconds) => (Number.isFinite(seconds) ? new Date(seconds * 1000).toISOString() : null);
const raw = (node) => node.bytes.subarray(node.start, node.end);
const digestName = (node) => DIGESTS[readOid(sequence(node)[0])] ?? readOid(sequence(node)[0]);
const safely = (task, otherwise = null) => {
  try {
    return task();
  } catch {
    return otherwise;
  }
};

function nameOf(node) {
  const parts = sequence(node).flatMap((group) => children(group)).map((pair) => {
    const [type, value] = sequence(pair);
    const oid = readOid(type);
    return { key: NAME_PARTS[oid] ?? oid, value: readText(value) };
  });
  const pick = (key) => parts.find((part) => part.key === key)?.value ?? null;
  return { name: pick("CN") ?? pick("O") ?? pick("OU") ?? "", organization: pick("O"), country: pick("C"), text: parts.map(({ key, value }) => `${key}=${value}`).join(", "), key: hex(raw(node)) };
}

function usagesOf(fields) {
  const box = fields.find((field) => is(field, 2, 3));
  if (!box) return [];
  for (const extension of sequence(children(box)[0])) {
    const parts = sequence(extension);
    if (readOid(parts[0]) !== KEY_USAGE) continue;
    const inner = contents(parts.at(-1));
    return sequence(readNode(inner, 0, inner.length)).map((node) => USAGES[readOid(node)] ?? readOid(node));
  }
  return [];
}

function readCertificate(node) {
  const [body, algorithm] = sequence(node);
  const fields = sequence(body);
  const shift = is(fields[0], 2, 0) ? 1 : 0;
  const [serial, , issuer, validity, subject] = fields.slice(shift);
  const [from, to] = sequence(validity).map((time) => safely(() => readTime(time), NaN));
  const oid = readOid(sequence(algorithm)[0]);
  return {
    node, serialKey: hex(contents(serial)), subject: nameOf(subject), issuer: nameOf(issuer),
    validFrom: iso(from), validTo: iso(to), algorithm: ALGORITHMS[oid] ?? oid, usages: safely(() => usagesOf(fields), []),
  };
}

const describeCertificate = async (certificate) => ({
  name: certificate.subject.name,
  subject: certificate.subject.text,
  issuer: certificate.issuer.text,
  issuerName: certificate.issuer.name,
  serial: certificate.serialKey.replace(/^00(?=.)/, ""),
  validFrom: certificate.validFrom,
  validTo: certificate.validTo,
  algorithm: certificate.algorithm,
  usages: certificate.usages,
  selfSigned: certificate.subject.key === certificate.issuer.key,
  sha1: await sha(raw(certificate.node), "SHA-1"),
  sha256: await sha(raw(certificate.node)),
});

function chainOf(signer, certificates) {
  const chain = [];
  let next = certificates.find((certificate) => certificate.serialKey === signer.serial && certificate.issuer.key === signer.issuer) ?? certificates.find((certificate) => certificate.serialKey === signer.serial);
  while (next && !chain.includes(next)) {
    chain.push(next);
    const { issuer, subject } = next;
    if (issuer.key === subject.key) break;
    next = certificates.find((certificate) => certificate.subject.key === issuer.key && !chain.includes(certificate));
  }
  return chain;
}

function readSigner(node) {
  const parts = sequence(node);
  const [issuer, serial] = is(parts[1], 0, 16) ? sequence(parts[1]) : [];
  const hasSigned = is(parts[3], 2, 0);
  const rest = parts.slice(hasSigned ? 4 : 3);
  return {
    issuer: issuer ? hex(raw(issuer)) : null, serial: serial ? hex(contents(serial)) : null, digest: digestName(parts[2]),
    signed: readAttributes(hasSigned ? parts[3] : null), unsigned: readAttributes(rest.slice(2).find((part) => is(part, 2, 1))),
  };
}

function openSignedData(node) {
  const [type, wrapper] = sequence(node);
  if (readOid(type) !== OID.signedData) throw new Error("Not a signature");
  const parts = sequence(children(wrapper)[0]);
  const box = parts.find((part, i) => i > 2 && is(part, 2, 0));
  const certificates = (box ? children(box) : []).filter((part) => is(part, 0, 16)).slice(0, MAX_CERTIFICATES).map((part) => safely(() => readCertificate(part))).filter(Boolean);
  const signers = children(parts.at(-1)).map(readSigner);
  const [, contentBox] = sequence(parts[2]);
  return { certificates, signer: signers[0], content: contentBox ? children(contentBox)[0] : null };
}

function readTimestamp(signer, certificates) {
  const token = signer.unsigned.get(OID.timeStampToken)?.[0];
  if (token) {
    const stamp = openSignedData(token);
    const inner = contents(stamp.content);
    const time = readTime(sequence(readNode(inner, 0, inner.length))[4]);
    return { time, chain: chainOf(stamp.signer, [...stamp.certificates, ...certificates]) };
  }
  const counter = signer.unsigned.get(OID.counterSignature)?.[0];
  if (!counter) return null;
  const stamp = readSigner(counter);
  const time = stamp.signed.get(OID.signingTime)?.[0];
  return { time: time ? readTime(time) : NaN, chain: chainOf(stamp, certificates) };
}

function programInfo(signer) {
  const info = signer.signed.get(OID.programInfo)?.[0];
  if (!info) return {};
  const found = {};
  for (const part of children(info)) {
    const inner = safely(() => children(part)[0]);
    if (!inner) continue;
    if (part.tag === 0) found.programName = new TextDecoder(inner.tag === 0 ? "utf-16be" : "latin1").decode(contents(inner)) || null;
    if (part.tag === 1 && inner.tag === 0) found.programUrl = new TextDecoder("latin1").decode(contents(inner)) || null;
  }
  return found;
}

async function describe(node, digestOf, list) {
  const { certificates, signer, content } = openSignedData(node);
  const [, digestInfo] = sequence(content);
  const [algorithm, value] = sequence(digestInfo);
  const digest = hex(contents(value));
  const digestAlgorithm = digestName(algorithm);
  const computed = await digestOf(digestAlgorithm);
  const stamp = safely(() => readTimestamp(signer, certificates));
  const chain = chainOf(signer, certificates);
  list.push({
    signer: chain[0]?.subject.name ?? null,
    digestAlgorithm,
    digest,
    matchesFile: computed === null ? null : computed === digest,
    programName: null,
    programUrl: null,
    ...safely(() => programInfo(signer), {}),
    signedAt: stamp ? iso(stamp.time) : null,
    chain: await Promise.all(chain.map(describeCertificate)),
    timestampChain: await Promise.all((stamp?.chain ?? []).map(describeCertificate)),
    otherCertificates: await Promise.all(certificates.filter((certificate) => !chain.includes(certificate) && !stamp?.chain.includes(certificate)).map(describeCertificate)),
  });
  for (const nested of signer.unsigned.get(OID.nestedSignature) ?? []) if (list.length < MAX_SIGNATURES) await describe(nested, digestOf, list);
}

export async function readSignatures(bytes) {
  const signatures = [];
  const digests = new Map();
  const digestOf = (algorithm) => {
    if (!digests.has(algorithm)) digests.set(algorithm, authentihash(bytes, algorithm));
    return digests.get(algorithm);
  };
  let damaged = false;
  let present = false;
  try {
    for (const envelope of certificateTable(bytes)) {
      present = true;
      await describe(readNode(envelope, 0, envelope.length), digestOf, signatures);
      if (signatures.length >= MAX_SIGNATURES) break;
    }
  } catch (error) {
    damaged = present && !(error instanceof CertificateTableEnd);
  }
  return present ? { status: "not verified", damaged, signatures } : null;
}
