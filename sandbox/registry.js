import "./shell.js";
import { APIS, NOT_FOUND, add, handleOf } from "./api.js";
import { hiveOf, sameKey, spelledFor } from "./hive.js";
import { LISTS, counted, keyExists, keyPath, spelled } from "./system.js";

const A = "advapi32.dll", N = "ntdll.dll", L = "shlwapi.dll";
const NO_MORE = 259, MORE = 234, NATIVE_END = 0x8000001a, NATIVE_SMALL = 0xc0000023, NATIVE_MORE = 0x80000005, NATIVE_HANDLE = 0xc0000008, NATIVE_MISSING = 0xc0000034;
const WRITTEN = 133800000000000000n;
const keysOf = (c, path) => [...new Set([...(LISTS.find(([pattern]) => pattern.test(path))?.[1] ?? []), ...hiveOf(c.pc).keysOf(path)])];
const valuesOf = (c, path) => hiveOf(c.pc).valuesOf(path);
const longest = (sizes) => Math.max(0, ...sizes);

add(A, "RegEnumKeyEx*", 8, (c) => {
  const name = keysOf(c, keyPath(c, c.n(0)))[c.d(1)];
  if (name === undefined) return NO_MORE;
  if (c.m.u32(c.n(3)) <= name.length) return MORE;
  c.m.putString(c.n(2), name, c.wide);
  c.m.put32(c.n(3), name.length);
  if (c.n(5)) c.m.putString(c.n(5), "", c.wide);
  if (c.n(6)) c.m.put32(c.n(6), 0);
  if (c.n(7)) c.m.put64(c.n(7), WRITTEN);
  return 0;
});
add(A, "RegEnumKey*", 4, (c) => {
  const name = keysOf(c, keyPath(c, c.n(0)))[c.d(1)];
  if (name === undefined) return NO_MORE;
  if (c.d(3) <= name.length) return MORE;
  c.m.putString(c.n(2), name, c.wide);
  return 0;
});
add(A, "RegEnumValue*", 8, (c) => {
  const value = valuesOf(c, keyPath(c, c.n(0)))[c.d(1)];
  if (!value) return NO_MORE;
  const data = spelledFor(c, value), room = c.n(7) ? c.m.u32(c.n(7)) : 0;
  if (c.m.u32(c.n(3)) <= value.name.length) return MORE;
  c.m.putString(c.n(2), value.name, c.wide);
  c.m.put32(c.n(3), value.name.length);
  if (c.n(5)) c.m.put32(c.n(5), value.type);
  if (c.n(7)) c.m.put32(c.n(7), data.length);
  if (!c.n(6)) return 0;
  if (room < data.length) return MORE;
  c.m.write(c.n(6), data);
  return 0;
});
const figures = (c, path) => {
  const keys = keysOf(c, path), values = valuesOf(c, path);
  return { keys: keys.length, longestKey: longest(keys.map((name) => name.length)), values: values.length, longestName: longest(values.map(({ name }) => name.length)), longestData: longest(values.map((value) => spelledFor(c, value).length)) };
};
add(A, "RegQueryInfoKey*", 12, (c) => {
  const known = figures(c, keyPath(c, c.n(0)));
  if (c.n(1) && c.n(2) && c.m.u32(c.n(2))) c.m.putString(c.n(1), "", c.wide);
  [[2, 0], [4, known.keys], [5, known.longestKey], [6, 0], [7, known.values], [8, known.longestName], [9, known.longestData], [10, 164]].forEach(([i, value]) => c.n(i) && c.m.put32(c.n(i), value));
  if (c.n(11)) c.m.put64(c.n(11), WRITTEN);
  return 0;
});
export const copyKey = (c, from, to) => {
  const hive = hiveOf(c.pc);
  hive.add(to);
  for (const { name, ...value } of hive.valuesOf(from)) { hive.set(to, name, value); c.pc.setRegistry(to, name || "(default)", value.raw ? spelled(value.raw, value.type, value.wide) : ""); }
  for (const name of hive.keysOf(from)) if (!sameKey(`${to}\\`).startsWith(sameKey(`${from}\\${name}`))) copyKey(c, `${from}\\${name}`, `${to}\\${name}`);
};
const copy = (from, sub, to) => (c) => {
  const path = keyPath(c, c.n(from), c.n(sub) ? c.s(sub) : "");
  if (!keyExists(c, path)) return NOT_FOUND;
  copyKey(c, path, keyPath(c, c.n(to)));
  return 0;
};
add(A, "RegCopyTree*", 3, copy(0, 1, 2));
add(L, "SHCopyKey*", 4, copy(0, 1, 2));
add(A, "RegRenameKey", 3, (c) => {
  c.wide = true;
  const path = keyPath(c, c.n(0), c.n(1) ? c.s(1) : ""), to = path.replace(/[^\\]+$/, "") + c.s(2);
  if (!keyExists(c, path)) return NOT_FOUND;
  if (keyExists(c, to)) return 5;
  copyKey(c, path, to);
  hiveOf(c.pc).forgetKey(path);
  return 0;
});
add(L, "SHDeleteKey*", 2, (c) => APIS[`RegDeleteTree${c.wide ? "W" : "A"}`][1](c));
add(L, "SHDeleteEmptyKey*", 2, (c) => {
  const path = keyPath(c, c.n(0), c.n(1) ? c.s(1) : "");
  if (!keyExists(c, path)) return NOT_FOUND;
  if (keysOf(c, path).length || valuesOf(c, path).length) return 145;
  hiveOf(c.pc).forgetKey(path);
  return 0;
});

const encoded = (text) => { const out = new Uint8Array(text.length * 2); for (let i = 0; i < text.length; i++) { out[i * 2] = text.charCodeAt(i) & 255; out[i * 2 + 1] = text.charCodeAt(i) >> 8; } return out; };
const record = (numbers, ...rest) => {
  const size = numbers.length * 4 + rest.reduce((n, part) => n + part.length, 0), out = new Uint8Array(size);
  out.set(new Uint8Array(Uint32Array.from(numbers).buffer));
  let at = numbers.length * 4;
  for (const part of rest) { out.set(part, at); at += part.length; }
  return out;
};
const TIME = [Number(WRITTEN & 0xffffffffn), Number(WRITTEN >> 32n)];
const giveRecord = (c, to, room, sizeAt, data, least) => {
  if (sizeAt) c.m.put32(sizeAt, data.length);
  if (room < least) return NATIVE_SMALL;
  c.m.write(to, data.subarray(0, room));
  return room < data.length ? NATIVE_MORE : 0;
};
const nativeName = (path) => path.replace(/^HKLM/i, "\\REGISTRY\\MACHINE").replace(/^HKCU/i, "\\REGISTRY\\USER\\S-1-5-21-1000000000-2000000000-3000000000-1001").replace(/^HKCR/i, "\\REGISTRY\\MACHINE\\SOFTWARE\\Classes").replace(/^HKU/i, "\\REGISTRY\\USER");
const keyRecord = (c, path, kind) => {
  const name = encoded(path.split("\\").pop());
  if (kind === 0) return [record([...TIME, 0, name.length], name), 16];
  if (kind === 1) return [record([...TIME, 0, 0xffffffff, 0, name.length], name), 24];
  if (kind === 3) { const full = encoded(nativeName(path)); return [record([full.length], full), 4]; }
  const known = figures(c, path);
  if (kind === 2) return [record([...TIME, 0, 0xffffffff, 0, known.keys, known.longestKey * 2, 0, known.values, known.longestName * 2, known.longestData]), 44];
  if (kind === 4) return [record([...TIME, 0, known.keys, known.longestKey * 2, known.values, known.longestName * 2, known.longestData, name.length]), 36];
  return null;
};
const valueRecord = (name, type, data, kind) => {
  const shown = encoded(name);
  if (kind === 0) return [record([0, type, shown.length], shown), 12];
  if (kind === 1 || kind === 3) { const start = (20 + shown.length + 7) & ~7; return [record([0, type, start, data.length, shown.length], shown, new Uint8Array(start - 20 - shown.length), data), 20]; }
  if (kind === 2) return [record([0, type, data.length], data), 12];
  if (kind === 4) return [record([type, data.length], data), 8];
  return null;
};
add(N, "NtEnumerateKey", 6, (c) => {
  const key = handleOf(c);
  if (key?.kind !== "key") return NATIVE_HANDLE;
  const name = keysOf(c, key.path)[c.d(1)];
  if (name === undefined) return NATIVE_END;
  const made = keyRecord(c, `${key.path}\\${name}`, c.d(2));
  return made ? giveRecord(c, c.n(3), c.d(4), c.n(5), ...made) : 0xc000000d;
});
add(N, "NtQueryKey", 5, (c) => {
  const key = handleOf(c);
  if (key?.kind !== "key") return NATIVE_HANDLE;
  const made = keyRecord(c, key.path, c.d(1));
  return made ? giveRecord(c, c.n(2), c.d(3), c.n(4), ...made) : 0xc000000d;
});
add(N, "NtEnumerateValueKey", 6, (c) => {
  const key = handleOf(c);
  if (key?.kind !== "key") return NATIVE_HANDLE;
  const value = valuesOf(c, key.path)[c.d(1)];
  if (!value) return NATIVE_END;
  const made = valueRecord(value.name, value.type, spelledFor(c, value, true), c.d(2));
  return made ? giveRecord(c, c.n(3), c.d(4), c.n(5), ...made) : 0xc000000d;
});
add(N, "NtQueryValueKey", 6, (c) => {
  const key = handleOf(c), name = counted(c, c.n(1));
  c.wide = true;
  const size = c.m.alloc(8), type = c.m.alloc(8), path = key?.path ?? "HKCU", ask = (at) => APIS.RegQueryValueExW[1](Object.assign(Object.create(c), { kept: [c.n(0), named, 0, type, at, size], name: "RegQueryValueExW", wide: true }));
  const named = c.m.newString(name, true);
  c.pc.note(`${path}\\${name}`);
  c.m.put32(size, 0);
  if (ask(0)) return NATIVE_MISSING;
  const at = c.m.alloc(c.m.u32(size) + 8);
  ask(at);
  const made = valueRecord(name, c.m.u32(type), c.data(at, c.m.u32(size)), c.d(2));
  return made ? giveRecord(c, c.n(3), c.d(4), c.n(5), ...made) : 0xc000000d;
});
add(N, "NtDeleteKey", 1, (c) => {
  const path = handleOf(c)?.path;
  if (!path) return NATIVE_HANDLE;
  if (keysOf(c, path).length) return 0xc0000121;
  hiveOf(c.pc).forgetKey(path);
  return 0;
});
add(N, "NtDeleteValueKey", 2, (c) => { const path = handleOf(c)?.path; return !path ? NATIVE_HANDLE : hiveOf(c.pc).forgetValue(path, counted(c, c.n(1))) ? 0 : NATIVE_MISSING; });

