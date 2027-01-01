import "./desktop.js";
import "./extras.js";
import { parsePeFile } from "../ai/pefile.js";
import { listResources } from "../core/details/resources.js";
import { APIS, add, joined } from "./api.js";
import { resources } from "./kernel.js";

const K = "kernel32.dll", X = "version.dll", VERSION = 16, NO_RESOURCES = 1812, NOT_THERE = 1813;
const WINDOWS = [10, 0, 26100, 7462], RUNTIME = [14, 44, 35211, 0];
const ABOUT = {
  "ntdll.dll": "NT Layer DLL", "kernel32.dll": "Windows NT BASE API Client DLL", "kernelbase.dll": "Windows NT BASE API Client DLL", "user32.dll": "Multi-User Windows USER API Client DLL", "gdi32.dll": "GDI Client DLL",
  "advapi32.dll": "Advanced Windows 32 Base API", "shell32.dll": "Windows Shell Common Dll", "comctl32.dll": "User Experience Controls Library", "ole32.dll": "Microsoft OLE for Windows", "shlwapi.dll": "Shell Light-weight Utility Library",
  "msvcrt.dll": "Windows NT CRT DLL", "ucrtbase.dll": "Microsoft C Runtime Library", "wininet.dll": "Internet Extensions for Win32", "explorer.exe": "Windows Explorer", "cmd.exe": "Windows Command Processor", "notepad.exe": "Notepad", "powershell.exe": "Windows PowerShell",
};
const aligned = (bytes) => (bytes.length % 4 ? joined(bytes, new Uint8Array(4 - (bytes.length % 4))) : bytes);
const wide = (text) => { const out = new Uint8Array(text.length * 2 + 2), view = new DataView(out.buffer); for (let i = 0; i < text.length; i++) view.setUint16(i * 2, text.charCodeAt(i), true); return out; };
const node = (key, value, isText, children = []) => {
  const head = new Uint8Array(6), view = new DataView(head.buffer), start = aligned(joined(head, wide(key))), parts = [children.length ? aligned(joined(start, value)) : joined(start, value)];
  children.forEach((child, i) => parts.push(i < children.length - 1 ? aligned(child) : child));
  const all = joined(...parts);
  view.setUint16(0, all.length, true); view.setUint16(2, isText ? value.length / 2 : value.length, true); view.setUint16(4, isText ? 1 : 0, true);
  all.set(head);
  return all;
};
const none = new Uint8Array();
const NUMBERS = (name, themed) => (name === "comctl32.dll" ? [themed ? 6 : 5, themed ? 10 : 82, ...WINDOWS.slice(2)] : name === "msvcrt.dll" ? [7, 0, ...WINDOWS.slice(2)] : /^(?:vcruntime|msvcp|concrt)1\d\d/.test(name) ? RUNTIME : WINDOWS);
const isThemed = (c) => (c.m.state.themed ??= /Microsoft\.Windows\.Common-Controls/.test(new TextDecoder("latin1").decode(c.m.bytes)));
function describe(c, name) {
  const numbers = NUMBERS(name, isThemed(c)), text = numbers.join("."), fixed = new Uint8Array(52), view = new DataView(fixed.buffer);
  [0xfeef04bd, 0x10000, (numbers[0] << 16) | numbers[1], (numbers[2] << 16) | numbers[3], (numbers[0] << 16) | numbers[1], (numbers[2] << 16) | numbers[3], 0x3f, 0, 0x40004, name.endsWith(".exe") ? 1 : 2, 0].forEach((value, i) => view.setUint32(i * 4, value >>> 0, true));
  const strings = { CompanyName: "Microsoft Corporation", FileDescription: ABOUT[name] ?? name, FileVersion: `${text} (WinBuild.160101.0800)`, InternalName: name, LegalCopyright: "\u00a9 Microsoft Corporation. All rights reserved.", OriginalFilename: name.toUpperCase(), ProductName: "Microsoft\u00ae Windows\u00ae Operating System", ProductVersion: text };
  return node("VS_VERSION_INFO", fixed, false, [
    node("StringFileInfo", none, true, [node("040904B0", none, true, Object.entries(strings).map(([key, value]) => node(key, wide(value), true)))]),
    node("VarFileInfo", none, true, [node("Translation", Uint8Array.of(9, 4, 0xb0, 4), false)]),
  ]);
}
const inFile = (data) => { try { return listResources(parsePeFile(data)).find(({ type }) => type === VERSION)?.bytes ?? null; } catch { return null; } };
function versionOf(c, given) {
  const cache = (c.m.state.versions ??= new Map()), short = !/[\\/]/.test(given), path = c.pc.normalize(short && c.m.isSystem(given) ? `C:\\Windows\\System32\\${given}` : given), key = path.toLowerCase();
  if (cache.has(key)) return cache.get(key);
  const file = key === c.m.program.toLowerCase() ? { data: c.m.bytes } : c.pc.lookup(path), name = key.split("\\").pop(), own = file?.data?.[0] === 0x4d ? inFile(file.data) : null;
  const found = own ?? (/^c:\\windows\\/.test(key) && (c.m.isSystem(name) && name.endsWith(".dll") || file) && /\.(?:dll|exe|sys|ocx|drv)$/.test(name) ? describe(c, name) : null);
  cache.set(key, found);
  return found;
}
const sizeOf = (c, path, zero) => { if (zero) c.m.put32(zero, 0); const found = versionOf(c, path); return found ? found.length : c.fail(c.pc.lookup(path) ? NO_RESOURCES : 2); };
const give = (c, path, room, to) => { const found = versionOf(c, path); if (!found) return c.fail(NO_RESOURCES); c.m.write(to, found.subarray(0, room)); return 1; };
add(X, "GetFileVersionInfoSize*", 2, (c) => sizeOf(c, c.s(0), c.n(1)));
add(X, "GetFileVersionInfoSizeEx*", 3, (c) => sizeOf(c, c.s(1), c.n(2)));
add(X, "GetFileVersionInfo*", 4, (c) => give(c, c.s(0), c.d(2), c.n(3)));
add(X, "GetFileVersionInfoEx*", 5, (c) => give(c, c.s(1), c.d(3), c.n(4)));

const moduleAt = (c, base) => (base ? c.m.loadOrder.find(([, at]) => at === base)?.[0] : null);
const made = (c) => (c.m.state.madeResources ??= new Map());
const findVersion = (c, type, name, old) => {
  const path = type === VERSION && name === 1 && moduleAt(c, c.n(0));
  if (!path) return old(c);
  const bytes = versionOf(c, path), at = c.m.alloc(16 + bytes.length);
  c.m.put32(at + 4, bytes.length); c.m.write(at + 16, bytes); made(c).set(at, at + 16);
  return at;
};
for (const end of ["A", "W"]) {
  const plain = APIS[`FindResource${end}`][1], extended = APIS[`FindResourceEx${end}`][1];
  add(K, `FindResource${end}`, 3, (c) => findVersion(c, c.n(2), c.n(1), plain));
  add(K, `FindResourceEx${end}`, 4, (c) => findVersion(c, c.n(1), c.n(2), extended));
}
const load = APIS.LoadResource[1];
add(K, "LoadResource", 2, (c) => made(c).get(c.n(1)) ?? load(c));
add("shell32.dll", "DllGetVersion", 1, (c) => { const size = c.m.u32(c.n(0)); if (size < 20) return 0x80070057; NUMBERS("comctl32.dll", isThemed(c)).slice(0, 3).concat(2).forEach((value, i) => c.m.put32(c.n(0) + 4 + i * 4, value)); return 0; });

const N = "ntdll.dll", MANIFEST = 24, TOO_SMALL = 122, OLDER = 1150, DIFFERENT = 0xc0000059, NEWEST = [10, 0, 26200, 0];
const realOf = (c) => { c.m.asked?.add("version"); return c.m.world?.windows ?? NEWEST; };
const PROMISES = [["8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a", NEWEST], ["1f676c76-80e1-4239-95bb-83d0f6d0da78", [6, 3, 9600, 0]]], WITHOUT_PROMISE = [6, 2, 9200, 0];
const manifestOf = (m) => { try { return m.image ? readManifest(m) : ""; } catch { return ""; } };
const readManifest = (m) => {
  for (const name of [1, 2, 3]) {
    const at = resources(m, MANIFEST, name);
    if (at) return new TextDecoder("latin1").decode(m.tryRead(m.image.base + m.u32(at), Math.min(m.u32(at + 4), 0x20000))).toLowerCase();
  }
  return "";
};
export const needsAdmin = (m) => (/level\s*=\s*["'](?:requireadministrator|highestavailable)["']/.test(manifestOf(m)));
const claimed = (c) => (realOf(c) !== NEWEST ? realOf(c) : c.m.state.claimed ??= (() => { const text = manifestOf(c.m); return PROMISES.find(([mark]) => text.includes(mark))?.[1] ?? WITHOUT_PROMISE; })());
const giveVersion = (c, [major, minor, build, pack]) => {
  const at = c.n(0), size = c.m.u32(at), plain = c.wide ? 276 : 148;
  if (size !== plain && size !== plain + 8) return false;
  c.m.write(at + 4, new Uint8Array(size - 4));
  [major, minor, build, 2].forEach((value, i) => c.m.put32(at + 4 + i * 4, value));
  if (pack) c.m.putString(at + 20, `Service Pack ${pack}`, c.wide);
  if (size > plain) { c.m.put16(at + plain, pack); c.m.put16(at + plain + 4, 0x100); c.m.write(at + plain + 6, Uint8Array.of(1)); }
  return true;
};
add(K, "GetVersion", 0, (c) => { const [major, minor, build] = claimed(c); return ((build << 16) | (minor << 8) | major) >>> 0; });
add(K, "GetVersionEx*", 1, (c) => (giveVersion(c, claimed(c)) ? 1 : c.fail(TOO_SMALL)));
add(N, "RtlGetVersion", 1, (c) => { c.wide = true; giveVersion(c, realOf(c)); return 0; });
const ORDERED = [2, 1, 0x20, 0x10], SEPARATE = [4, 8, 0x80], SUITES = 0x40, LAST_FIELD = 0x10;
const holds = (order, condition) => [false, order === 0, order > 0, order >= 0, order < 0, order <= 0][condition] ?? false;
const fits = (c, version, wide, mask) => {
  const at = c.n(0), wanted = c.d(1), after = at + (wide ? 276 : 148), condition = (type) => Number((mask >> BigInt(3 * Math.log2(type))) & 7n);
  const pairs = { 2: [version[0], c.m.u32(at + 4)], 1: [version[1], c.m.u32(at + 8)], 4: [version[2], c.m.u32(at + 12)], 8: [2, c.m.u32(at + 16)], 32: [version[3], c.m.u16(after)], 16: [0, c.m.u16(after + 2)], 128: [1, c.m.u8(after + 6)] };
  const inOrder = ORDERED.filter((type) => wanted & type);
  const differs = inOrder.findIndex((type) => pairs[type][0] !== pairs[type][1]);
  if (differs >= 0) { const [ours, theirs] = pairs[inOrder[differs]], rule = inOrder.slice(0, differs + 1).map(condition).find((one) => one !== 1) ?? 1; if (!holds(Math.sign(ours - theirs), rule)) return false; } else if (wanted & LAST_FIELD && !holds(0, inOrder.map(condition).find((one) => one !== 1) ?? 1)) return false;
  if (wanted & SUITES) { const asked = c.m.u16(after + 4), has = asked & 0x100; if (condition(SUITES) === 6 ? has !== asked : asked && !has) return false; }
  return SEPARATE.every((type) => !(wanted & type) || holds(Math.sign(pairs[type][0] - pairs[type][1]), condition(type)));
};
add(K, "VerSetConditionMask", 4, (c) => {
  const at = c.m.is64 ? 1 : 2, type = c.d(at), condition = c.d(at + 1) & 7, bit = 31 - Math.clz32(type & 255);
  return c.long(BigInt.asUintN(64, c.big(0)) | (bit < 0 || !condition ? 0n : (BigInt(condition) << BigInt(bit * 3)) | (1n << 63n)));
});
add(K, "VerifyVersionInfo*", 4, (c) => (!c.d(1) ? c.fail(87) : fits(c, claimed(c), c.wide, BigInt.asUintN(64, c.big(2))) ? 1 : c.fail(OLDER)));
add(N, "RtlVerifyVersionInfo", 4, (c) => (fits(c, realOf(c), true, BigInt.asUintN(64, c.big(2))) ? 0 : DIFFERENT));
