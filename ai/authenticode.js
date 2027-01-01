class SignatureParseError extends Error {}
export class CertificateTableEnd extends Error {}

export const OID = {
  signedData: "1.2.840.113549.1.7.2",
  indirectData: "1.3.6.1.4.1.311.2.1.4",
  peImageData: "1.3.6.1.4.1.311.2.1.15",
  statementType: "1.3.6.1.4.1.311.2.1.11",
  programInfo: "1.3.6.1.4.1.311.2.1.12",
  nestedSignature: "1.3.6.1.4.1.311.2.4.1",
  timeStampToken: "1.3.6.1.4.1.311.3.3.1",
  timeStampInfo: "1.2.840.113549.1.9.16.1.4",
  contentType: "1.2.840.113549.1.9.3",
  messageDigest: "1.2.840.113549.1.9.4",
  signingTime: "1.2.840.113549.1.9.5",
  counterSignature: "1.2.840.113549.1.9.6",
};

const DIGESTS = new Set([
  "1.2.840.113549.2.5",
  "1.3.14.3.2.26",
  "2.16.840.1.101.3.4.2.1",
  "2.16.840.1.101.3.4.2.2",
  "2.16.840.1.101.3.4.2.3",
]);

const UNIVERSAL = 0;
const CONTEXT = 2;
const TAG = { integer: 2, octets: 4, nothing: 5, oid: 6, sequence: 16, set: 17, utcTime: 23, generalizedTime: 24 };

const require = (condition, message) => {
  if (!condition) throw new SignatureParseError(message);
};

export function readNode(bytes, start, limit, depth = 0) {
  let at = start;
  const next = () => {
    require(at < limit, "Cut-off ASN.1 value");
    return bytes[at++];
  };
  require(depth < 64, "ASN.1 nested too deeply");
  const first = next();
  let tag = first & 31;
  if (tag === 31) {
    tag = 0;
    let byte;
    do {
      byte = next();
      tag = tag * 128 + (byte & 127);
    } while (byte & 128);
  }
  const node = { bytes, kind: first >> 6, constructed: (first & 32) !== 0, tag, depth, start };
  let length = next();
  if (length === 128) {
    node.from = at;
    while (true) {
      require(at + 2 <= limit, "Cut-off ASN.1 value");
      if (!bytes[at] && !bytes[at + 1]) break;
      at = readNode(bytes, at, limit, depth + 1).end;
    }
    node.to = at;
    node.end = at + 2;
    return node;
  }
  if (length & 128) {
    let size = length & 127;
    length = 0;
    while (size--) length = length * 256 + next();
  }
  require(at + length <= limit, "Cut-off ASN.1 value");
  node.from = at;
  node.to = node.end = at + length;
  return node;
}

export function children(node) {
  const list = [];
  for (let at = node.from; at < node.to;) {
    const child = readNode(node.bytes, at, node.to, node.depth + 1);
    list.push(child);
    at = child.end;
  }
  return list;
}

export const is = (node, kind, tag) => node !== undefined && node.kind === kind && node.tag === tag;
const expect = (node, kind, tag) => {
  require(is(node, kind, tag), "Unexpected ASN.1 value");
  return node;
};
export const sequence = (node) => children(expect(node, UNIVERSAL, TAG.sequence));
export const contents = (node) => node.bytes.subarray(node.from, node.to);

export function readOid(node) {
  expect(node, UNIVERSAL, TAG.oid);
  const parts = [];
  let value = 0;
  for (const byte of contents(node)) {
    value = value * 128 + (byte & 127);
    if (byte & 128) continue;
    if (parts.length) parts.push(value);
    else {
      const root = Math.min(Math.floor(value / 40), 2);
      parts.push(root, value - root * 40);
    }
    value = 0;
  }
  return parts.join(".");
}

const decoders = { 12: "utf-8", 30: "utf-16be" };
export function readText(node) {
  if (node.tag === 28) {
    const units = contents(node);
    let value = "";
    for (let i = 0; i + 3 < units.length; i += 4) value += String.fromCodePoint(((units[i + 1] & 31) << 16) | (units[i + 2] << 8) | units[i + 3]);
    return value;
  }
  return new TextDecoder(decoders[node.tag] ?? "latin1").decode(contents(node));
}

function readName(node) {
  return sequence(node)
    .map((group) => {
      const [type, value] = sequence(children(expect(group, UNIVERSAL, TAG.set))[0]);
      require(value, "Name without a value");
      return `${readOid(type)}=${readText(value)}`;
    })
    .join("\n");
}

export function readTime(node) {
  const isUtc = is(node, UNIVERSAL, TAG.utcTime);
  require(isUtc || is(node, UNIVERSAL, TAG.generalizedTime), "Signing time is not a time");
  const pattern = isUtc
    ? /^(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?()(Z|[+-]\d{4})?$/
    : /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)?(\d\d)?([.,]\d+)?(Z|[+-]\d{4})?$/;
  const parts = pattern.exec(readText(node).trim());
  require(parts, "Unreadable signing time");
  const [, yearText, month, day, hour, minute = "0", second = "0", fraction, zone] = parts;
  const year = isUtc ? Number(yearText) + (Number(yearText) < 50 ? 2000 : 1900) : Number(yearText);
  let time = Date.UTC(year, month - 1, day, hour, minute, second) / 1000;
  if (fraction) time += Number(`0.${fraction.slice(1)}`);
  if (zone && zone !== "Z") {
    const shift = (Number(zone.slice(1, 3)) * 60 + Number(zone.slice(3))) * 60;
    time += zone[0] === "+" ? -shift : shift;
  }
  return time;
}

function checkDigest(node) {
  const [algorithm, parameters] = sequence(node);
  require(DIGESTS.has(readOid(algorithm)), "Unknown digest algorithm");
  require(!parameters || is(parameters, UNIVERSAL, TAG.nothing), "Unexpected digest parameters");
}

export function readAttributes(node) {
  const attributes = new Map();
  if (!node) return attributes;
  for (const attribute of children(node)) {
    const [type, values] = sequence(attribute);
    attributes.set(readOid(type), children(expect(values, UNIVERSAL, TAG.set)));
  }
  return attributes;
}

const single = (attributes, oid) => {
  const values = attributes.get(oid);
  if (!values) return null;
  require(values.length === 1, "Attribute must have exactly one value");
  return values[0];
};

function readSigner(node, { contentType = null, needsTime = false, allowCounter = true } = {}) {
  const parts = sequence(node);
  const [, signerId, digest] = parts;
  require(!is(signerId, CONTEXT, 0), "Signer named by key identifier");
  readName(sequence(signerId)[0]);
  checkDigest(digest);
  const hasSigned = is(parts[3], CONTEXT, 0);
  const signed = readAttributes(hasSigned ? parts[3] : null);
  const rest = parts.slice(hasSigned ? 4 : 3);
  const unsigned = readAttributes(rest.slice(2).find((part) => is(part, CONTEXT, 1)));

  const type = single(signed, OID.contentType);
  const message = single(signed, OID.messageDigest);
  const time = single(signed, OID.signingTime);
  require(type && message && (time || !needsTime), "Required attribute missing");
  require(!contentType || readOid(type) === contentType, "Unexpected content type");
  const counter = single(unsigned, OID.counterSignature);
  require(!counter || allowCounter, "Unexpected countersigner");
  return {
    signed,
    unsigned,
    signingTime: time ? readTime(time) : null,
    counterTime: counter ? readSigner(counter, { needsTime: true }).signingTime : null,
    hasCounter: counter !== null,
  };
}

function openContentInfo(node) {
  const [type, wrapper] = sequence(node);
  require(readOid(type) === OID.signedData, "Not signed data");
  return children(expect(wrapper, CONTEXT, 0))[0];
}

function readSignedData(node, contentType) {
  const [, digests, content, ...rest] = sequence(node);
  const digestList = children(expect(digests, UNIVERSAL, TAG.set));
  require(digestList.length === 1, "Expected one digest algorithm");
  checkDigest(digestList[0]);
  const [type, wrapper] = sequence(content);
  require(readOid(type) === contentType, "Unexpected signed content");
  const certificates = is(rest[0], CONTEXT, 0) ? children(rest.shift()) : [];
  const revocations = is(rest[0], CONTEXT, 1) ? children(rest.shift()) : [];
  const signers = children(expect(rest[0], UNIVERSAL, TAG.set));
  return {
    content: wrapper ? children(expect(wrapper, CONTEXT, 0))[0] : null,
    certificates: certificates.filter((certificate) => is(certificate, UNIVERSAL, TAG.sequence)).map((certificate) => {
      const fields = sequence(sequence(certificate)[0]);
      const shift = is(fields[0], CONTEXT, 0) ? 1 : 0;
      return { issuer: readName(fields[2 + shift]), subject: readName(fields[4 + shift]) };
    }),
    revocations,
    signers,
  };
}

function readTimeStamp(node) {
  const { content, signers } = readSignedData(openContentInfo(node), OID.timeStampInfo);
  require(signers.length === 1, "Expected one timestamp signer");
  readSigner(signers[0], { contentType: OID.timeStampInfo, allowCounter: false });
  const inner = is(content, UNIVERSAL, TAG.octets) ? contents(content) : null;
  require(inner && !content.constructed, "Unreadable timestamp");
  const fields = sequence(readNode(inner, 0, inner.length));
  require(is(fields[0], UNIVERSAL, TAG.integer) && contents(fields[0])[0] === 1, "Unknown timestamp version");
  checkDigest(sequence(fields[2])[0]);
  return readTime(fields[4]);
}

function readSignature(node) {
  const { content, certificates, revocations, signers } = readSignedData(node, OID.indirectData);
  require(content, "Signature without content");
  const [data, digestInfo] = sequence(content);
  require(readOid(sequence(data)[0]) === OID.peImageData, "Signature is not for a program");
  checkDigest(sequence(digestInfo)[0]);
  require(signers.length === 1, "Expected one signer");
  require(!revocations.length, "Unexpected revocation list");

  const signer = readSigner(signers[0], { contentType: OID.indirectData });
  single(signer.signed, OID.statementType);
  const info = single(signer.signed, OID.programInfo);
  const nested = (signer.unsigned.get(OID.nestedSignature) ?? []).map((value) => readSignature(openContentInfo(value)));
  const token = single(signer.unsigned, OID.timeStampToken);
  require(!token || !signer.hasCounter, "Two kinds of timestamp");
  return {
    certificates,
    nested,
    hasProgramName: info !== null && sequence(info).some((part) => is(part, CONTEXT, 0)),
    signingTime: token ? readTimeStamp(token) : signer.counterTime,
  };
}

export function* certificateTable(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const stopUnless = (condition) => {
    if (!condition) throw new CertificateTableEnd();
  };
  stopUnless(bytes.length >= 64 && bytes[0] === 0x4d && bytes[1] === 0x5a);
  const header = view.getUint32(60, true);
  stopUnless(header + 24 <= bytes.length && view.getUint32(header, true) === 0x4550);
  const optionalSize = view.getUint16(header + 20, true);
  const optional = header + 24;
  const optionalEnd = optional + optionalSize;
  stopUnless(optionalEnd <= bytes.length && optionalSize >= 68);
  const magic = view.getUint16(optional, true);
  stopUnless(magic === 0x10b || magic === 0x20b);
  const countAt = optional + (magic === 0x10b ? 92 : 108);
  const entryAt = countAt + 36;
  stopUnless(optionalEnd >= countAt + 4 && view.getUint32(countAt, true) >= 5 && optionalEnd >= entryAt + 8);
  const start = view.getUint32(entryAt, true);
  const size = view.getUint32(entryAt + 4, true);
  stopUnless(size && start >= optionalEnd && start + size <= bytes.length);
  for (let at = start; at < start + size;) {
    stopUnless(at + 8 <= bytes.length);
    const length = view.getUint32(at, true);
    stopUnless(length > 8 && at + length <= start + size && view.getUint16(at + 4, true) === 0x200);
    if (view.getUint16(at + 6, true) === 2) yield bytes.subarray(at + 8, at + length);
    at += length + ((8 - (length % 8)) % 8);
  }
}

export function readAuthenticode(bytes, timestamp) {
  const summary = {
    signatures: 0,
    selfSigned: 0,
    emptyProgramName: 0,
    noCountersigner: 0,
    parseError: 0,
    longestChain: 0,
    latestSigningTime: 0,
    signingTimeDifference: 0,
  };
  const add = (signature) => {
    summary.signatures++;
    if (!signature.hasProgramName) summary.emptyProgramName = 1;
    if (signature.signingTime === null) summary.noCountersigner = 1;
    else {
      summary.latestSigningTime = Math.max(summary.latestSigningTime, signature.signingTime);
      summary.signingTimeDifference = signature.signingTime - timestamp;
    }
    summary.longestChain = Math.max(summary.longestChain, signature.certificates.length);
    if (signature.certificates.slice(0, -1).some(({ issuer, subject }) => issuer === subject)) summary.selfSigned = 1;
    signature.nested.forEach(add);
  };
  try {
    for (const envelope of certificateTable(bytes)) add(readSignature(openContentInfo(readNode(envelope, 0, envelope.length))));
  } catch (error) {
    if (!(error instanceof CertificateTableEnd)) summary.parseError = 1;
  }
  return summary;
}
