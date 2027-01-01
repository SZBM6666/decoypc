import { toLatin1, toUtf8 } from "../bytes.js";
import { inflatePartial } from "./inflate.js";

const MAX_RESOURCES = 400;
const PROTECTORS = [
  ["ConfuserEx", /\bConfusedByAttribute\b|\bConfuserEx\b|Confuser\.Core/], [".NET Reactor", /\bNETReactor|\.NET Reactor|\bNecroBit/],
  ["SmartAssembly", /\bSmartAssembly\.|\bPoweredByAttribute\b/], ["Dotfuscator", /\bDotfuscatorAttribute\b/], ["Eazfuscator", /Eazfuscator/i],
  ["Babel", /\bBabelObfuscatorAttribute\b|\bBabelAttribute\b/], ["Crypto Obfuscator", /\bCryptoObfuscator\b/], ["Agile.NET", /\bCliSecureAttribute\b|AgileDotNet/],
];

export function readDotNet(pe) {
  const header = pe.clr?.rva ? pe.read(pe.clr.rva, 72) : null;
  if (!header) return null;
  const headerView = new DataView(header.buffer, header.byteOffset, header.byteLength);
  const metadata = pe.read(headerView.getUint32(8, true), headerView.getUint32(12, true));
  if (!metadata || metadata.length < 32) return null;
  const view = new DataView(metadata.buffer, metadata.byteOffset, metadata.byteLength);
  if (view.getUint32(0, true) !== 0x424a5342) return null;
  const result = { strings: [], names: "", protector: null, files: [], damaged: false };
  try {
    let at = 16 + view.getUint32(12, true);
    const count = view.getUint16(at + 2, true);
    at += 4;
    for (let i = 0; i < Math.min(count, 32); i++) {
      const offset = view.getUint32(at, true);
      const size = view.getUint32(at + 4, true);
      let end = at + 8;
      while (end < at + 40 && metadata[end]) end++;
      const name = toLatin1(metadata.subarray(at + 8, end));
      at = at + 8 + ((end - at - 8 + 4) & ~3);
      const heap = metadata.subarray(offset, offset + size);
      if (name === "#US") result.strings.push(...readUserStrings(heap));
      if (name === "#Strings") result.names += toUtf8(heap.subarray(0, 32 * 1024 * 1024));
    }
  } catch {
    result.damaged = true;
  }
  result.protector = PROTECTORS.find(([, pattern]) => pattern.test(result.names))?.[0] ?? null;
  const resourcesRva = headerView.getUint32(24, true);
  const resources = resourcesRva ? pe.read(resourcesRva, headerView.getUint32(28, true)) : null;
  if (resources) result.files = readResources(resources);
  return result;
}

function readUserStrings(heap) {
  const out = [];
  const decoder = new TextDecoder("utf-16le");
  for (let at = 1; at < heap.length;) {
    const first = heap[at];
    let size = first;
    if ((first & 0x80) === 0) at += 1;
    else if ((first & 0xc0) === 0x80) { size = ((first & 0x3f) << 8) | heap[at + 1]; at += 2; }
    else { size = ((first & 0x1f) << 24) | (heap[at + 1] << 16) | (heap[at + 2] << 8) | heap[at + 3]; at += 4; }
    if (size > heap.length - at) break;
    if (size > 2) out.push(decoder.decode(heap.subarray(at, at + ((size - 1) & ~1))));
    at += size;
  }
  return out;
}

function readResources(bytes) {
  const files = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 0, n = 0; at + 4 <= bytes.length && n < MAX_RESOURCES; n++) {
    const size = view.getUint32(at, true);
    if (at + 4 + size > bytes.length) break;
    const data = bytes.subarray(at + 4, at + 4 + size);
    if (size > 512) {
      if (data[0] === 0x4d && data[1] === 0x5a) files.push({ name: `inner program ${files.length + 1}`, bytes: data });
      else if (!(data[0] === 0xce && data[1] === 0xca) && inflatePartial(data.subarray(0, 600), 1024).bytes.subarray(0, 2).join() === "77,90") {
        const unpacked = inflatePartial(data, 48 * 1024 * 1024);
        if (unpacked.complete) files.push({ name: `inner program ${files.length + 1}`, bytes: unpacked.bytes });
      }
    }
    at += 4 + size;
    at = (at + 7) & ~7;
  }
  return files;
}

const BUNDLE = Uint8Array.of(0x8b, 0x12, 0x02, 0xb9, 0x6a, 0x61, 0x20, 0x38, 0x72, 0x7b, 0x93, 0x02, 0x14, 0xd7, 0xa0, 0x32, 0x13, 0xf5, 0xb9, 0xe6, 0xef, 0xae, 0x33, 0x18, 0xee, 0x3b, 0x2d, 0xce, 0x24, 0xb3, 0x6a, 0xae);
const KINDS = ["other", "assembly", "native", "deps", "config", "symbols"], LARGEST_PART = 128 * 1024 * 1024;
const FRAMEWORK = /^(?:System(?:\..+)?|Microsoft\.(?:CSharp|VisualBasic(?:\..+)?|Win32\..+|NETCore\..+|Bcl\..+|Extensions\..+|AspNetCore\..+|Windows\.SDK\.NET|DiaSymReader.*)|mscorlib|netstandard|WindowsBase|WinRT\.Runtime|Presentation\w+|ReachFramework|UIAutomation\w*|DirectWriteForwarder|Accessibility)\.dll$/i;

function markerAt(bytes) {
  for (let at = bytes.indexOf(BUNDLE[0], 8); at >= 0 && at + BUNDLE.length <= bytes.length; at = bytes.indexOf(BUNDLE[0], at + 1)) {
    let same = 1;
    while (same < BUNDLE.length && bytes[at + same] === BUNDLE[same]) same++;
    if (same === BUNDLE.length) return at;
  }
  return -1;
}

export function readBundle(bytes) {
  if (bytes[0] !== 0x4d || bytes[1] !== 0x5a) return null;
  const marker = markerAt(bytes);
  if (marker < 8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = Number(view.getBigInt64(marker - 8, true));
  if (at <= 0 || at + 12 > bytes.length) return null;
  const long = () => { const value = Number(view.getBigInt64(at, true)); at += 8; return value; };
  const text = () => { let size = 0, shift = 0, byte; do { byte = bytes[at++]; size |= (byte & 127) << shift; shift += 7; } while (byte & 128 && shift < 35); const value = toUtf8(bytes.subarray(at, at + size)); at += size; return value; };
  try {
    const major = view.getUint32(at, true), count = view.getInt32(at + 8, true), files = [];
    if (major < 1 || major > 20 || count < 1 || count > 5000) return null;
    at += 12;
    text();
    if (major >= 2) at += 40;
    for (let i = 0; i < count; i++) {
      const start = long(), size = long(), packed = major >= 6 ? long() : 0, kind = KINDS[bytes[at++]] ?? "other", name = text().replace(/\//g, "\\"), stored = packed || size;
      if (start < 0 || size < 0 || stored < 0 || start + stored > bytes.length || size > LARGEST_PART) continue;
      let data = null;
      files.push({ name, kind, size, framework: FRAMEWORK.test(name), get bytes() { return (data ??= packed ? inflatePartial(bytes.subarray(start, start + packed), size).bytes : bytes.subarray(start, start + size)); } });
    }
    const settings = files.find((file) => file.kind === "config"), named = settings?.name.replace(/\.runtimeconfig\.json$/i, ".dll").toLowerCase();
    const assemblies = files.filter((file) => file.kind === "assembly");
    const main = assemblies.find((file) => file.name.toLowerCase() === named) ?? assemblies.find((file) => !file.framework) ?? null;
    return main ? { main, files, selfContained: files.some((file) => /^System\.Private\.CoreLib\.dll$/i.test(file.name)) } : null;
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}
