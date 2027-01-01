import { Arr, Box, Fn, I4, N, O, Ref, VT, Val } from "./dotnet-types.js";

const BYTES = 0x1000;
const EXPORTS = {
  "ntdll.dll": "NtAllocateVirtualMemory NtClose NtCreateSection NtCreateThreadEx NtDelayExecution NtFreeVirtualMemory NtGetContextThread NtMapViewOfSection NtOpenProcess NtOpenThread NtProtectVirtualMemory NtQueryInformationProcess NtQuerySystemInformation NtQueueApcThread NtQueueApcThreadEx NtReadVirtualMemory NtResumeThread NtSetContextThread NtSetInformationProcess NtSetInformationThread NtSuspendThread NtTerminateProcess NtTraceEvent NtUnmapViewOfSection NtWriteVirtualMemory ZwUnmapViewOfSection EtwEventWrite EtwEventWriteFull LdrGetDllHandle LdrGetProcedureAddress LdrLoadDll RtlAdjustPrivilege RtlCreateUserThread RtlDecompressBuffer RtlGetVersion RtlInitUnicodeString RtlMoveMemory RtlSetProcessIsCritical RtlZeroMemory DbgBreakPoint DbgUiRemoteBreakin",
  "kernel32.dll": "CheckRemoteDebuggerPresent CloseHandle CopyFileA CopyFileW CreateFileA CreateFileW CreateMutexA CreateMutexW CreateProcessA CreateProcessW CreateRemoteThread CreateRemoteThreadEx CreateThread CreateToolhelp32Snapshot DeleteFileW ExitProcess ExitThread FreeConsole FreeLibrary GetConsoleWindow GetCurrentProcess GetCurrentProcessId GetCurrentThread GetExitCodeProcess GetLastError GetModuleFileNameW GetModuleHandleA GetModuleHandleW GetProcAddress GetProcessHeap GetSystemInfo GetThreadContext GetTickCount HeapAlloc IsDebuggerPresent IsWow64Process LoadLibraryA LoadLibraryExA LoadLibraryExW LoadLibraryW MoveFileExW OpenProcess OpenThread Process32FirstW Process32NextW QueueUserAPC ReadProcessMemory ResumeThread SetThreadContext Sleep SuspendThread TerminateProcess VirtualAlloc VirtualAllocEx VirtualFree VirtualProtect VirtualProtectEx VirtualQuery WaitForSingleObject WinExec Wow64GetThreadContext Wow64SetThreadContext WriteProcessMemory",
  "amsi.dll": "AmsiCloseSession AmsiInitialize AmsiOpenSession AmsiScanBuffer AmsiScanString AmsiUacInitialize AmsiUacScan AmsiUninitialize",
  "user32.dll": "BlockInput CallNextHookEx CallWindowProcA CallWindowProcW FindWindowA FindWindowW GetAsyncKeyState GetForegroundWindow GetKeyState GetWindowTextA GetWindowTextW MessageBoxA MessageBoxW SetWindowsHookExA SetWindowsHookExW ShowWindow UnhookWindowsHookEx",
  "advapi32.dll": "AdjustTokenPrivileges LookupPrivilegeValueA LookupPrivilegeValueW OpenProcessToken RegCloseKey RegCreateKeyExA RegCreateKeyExW RegOpenKeyExA RegOpenKeyExW RegQueryValueExA RegQueryValueExW RegSetValueExA RegSetValueExW",
};
EXPORTS["kernelbase.dll"] = EXPORTS["kernel32.dll"];
const dllName = (name) => { const plain = name.replace(/^.*[\\/]/, "").toLowerCase(); return /\.\w+$/.test(plain) ? plain : `${plain}.dll`; };
export class Memory {
  constructor(vm) { this.vm = vm; this.parts = []; this.top = 0x02000000; this.buffers = new WeakMap(); this.cells = new WeakMap(); this.names = new Map(); this.functions = new Map(); this.last = null; }

  place(size) { const base = this.top; this.top += Math.ceil((Math.max(1, size) + 64) / BYTES) * BYTES; return base; }
  add(part) { this.parts.push(part); if (this.parts.length > 60000) this.parts.splice(0, 20000); return part.base; }
  reserve(size, label = "") {
    if (size < 0 || size > 0x20000000) throw this.vm.fault("System.OutOfMemoryException", "Insufficient memory to continue the execution of the program.");
    this.vm.spend(size + 64);
    const small = size <= 256, base = small ? this.small(size) : this.place(size);
    return this.add({ base, size: Math.max(size, 1), bytes: new Uint8Array(Math.max(size, 1)), label });
  }
  small(size) { const need = (Math.max(1, size) + 31) & ~15; if (!this.page || this.page.left < need) this.page = { at: this.place(65536), left: 65536 }; const base = this.page.at; this.page.at += need; this.page.left -= need; return base; }
  named(name, size = 256) { const key = name.toLowerCase(); let base = this.names.get(key); if (!base) { base = this.reserve(size, name); this.names.set(key, base); } return base; }
  module(name) {
    const key = dllName(name), known = (this.dlls ??= new Map()).get(key);
    if (known) return known;
    const names = (EXPORTS[key] ?? "DllMain").split(" ").sort((a, b) => (a < b ? -1 : 1)), bytes = new Uint8Array(65536), v = new DataView(bytes.buffer), base = this.place(bytes.length);
    this.dlls.set(key, base);
    this.add({ base, size: bytes.length, bytes, label: key });
    const wide = this.vm.types.pointer === 8, optional = 0x98, text = (at, s) => { for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i); return at + s.length + 1; };
    v.setUint16(0, 0x5a4d, true); v.setUint32(60, 0x80, true); v.setUint32(0x80, 0x4550, true); v.setUint16(0x84, wide ? 0x8664 : 0x14c, true); v.setUint16(0x86, 1, true); v.setUint16(0x94, wide ? 240 : 224, true); v.setUint16(0x96, 0x2022, true);
    v.setUint16(optional, wide ? 0x20b : 0x10b, true); v.setUint32(optional + 16, 0x1000, true); v.setUint32(optional + 32, 0x1000, true); v.setUint32(optional + 36, 0x200, true); v.setUint32(optional + 56, bytes.length, true); v.setUint32(optional + 60, 0x400, true); v.setUint32(optional + (wide ? 108 : 92), 16, true);
    const directory = optional + (wide ? 112 : 96), table = 0x2000, functions = table + 40, list = functions + names.length * 4, ordinals = list + names.length * 4, section = optional + (wide ? 240 : 224);
    text(section, ".text"); v.setUint32(section + 8, 0xe000, true); v.setUint32(section + 12, 0x1000, true); v.setUint32(section + 16, 0xe000, true); v.setUint32(section + 20, 0x1000, true); v.setUint32(section + 36, 0x60000020, true);
    let at = ordinals + names.length * 2;
    v.setUint32(table + 12, at, true); at = text(at, key); v.setUint32(table + 16, 1, true); v.setUint32(table + 20, names.length, true); v.setUint32(table + 24, names.length, true); v.setUint32(table + 28, functions, true); v.setUint32(table + 32, list, true); v.setUint32(table + 36, ordinals, true);
    names.forEach((n, i) => { v.setUint32(functions + i * 4, this.stub(n) - base, true); v.setUint32(list + i * 4, at, true); v.setUint16(ordinals + i * 2, i, true); at = text(at, n); });
    v.setUint32(directory, table, true); v.setUint32(directory + 4, at - table, true);
    return base;
  }
  stub(name) { const known = this.names.get(name.toLowerCase()); if (known) return known; const at = this.named(name, 64), { bytes } = this.find(at); bytes.set([0x4c, 0x8b, 0xd1, 0xb8, 24 + (this.names.size & 127), 0, 0, 0, 0xf6, 4, 0x25, 8, 3, 0xfe, 0x7f, 1, 0x75, 3, 0x0f, 5, 0xc3]); return at; }
  flat(md) { const base = this.map(md.plain, "a loaded program"); this.find(base).md = md; return base; }
  free(at) { const part = this.find(at); if (part && part.base === at) part.freed = true; }
  map(bytes, label = "") {
    let base = this.buffers.get(bytes.buffer);
    if (base === undefined) { const whole = new Uint8Array(bytes.buffer); base = this.place(whole.length); this.buffers.set(bytes.buffer, base); this.add({ base, size: whole.length, bytes: whole, label }); }
    return base + bytes.byteOffset;
  }
  cell(ref) {
    const t = ref.t ?? this.vm.types.basic(28), size = Math.max(1, this.vm.types.size(t));
    let known = this.cells.get(ref.a);
    if (!known) this.cells.set(ref.a, (known = new Map()));
    const packed = Array.isArray(ref.a) && typeof ref.i === "number" && ref.a.packed;
    const key = packed ? "all" : ref.i;
    let base = known.get(key);
    if (base === undefined) { base = this.place(size); known.set(key, base); this.add({ base, size, a: ref.a, i: ref.i, t }); }
    return base;
  }
  spread(ref) {
    const t = ref.t, size = this.vm.types.size(t);
    let known = this.cells.get(ref.a);
    if (!known) this.cells.set(ref.a, (known = new Map()));
    let base = known.get("all");
    if (base === undefined) { base = this.place(size * ref.a.length); known.set("all", base); this.add({ base, size: size * ref.a.length, list: ref.a, t, step: size }); }
    return base + ref.i * size;
  }
  find(at) {
    const { last, parts } = this;
    if (last && at >= last.base && at < last.base + last.size) return last;
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; if (at >= p.base && at < p.base + p.size) return (this.last = p); }
    return null;
  }

  address(v) {
    if (typeof v === "number") return v;
    if (typeof v === "bigint") return Number(v);
    if (v === null || v === undefined) return 0;
    if (v instanceof Ref) {
      if (v.rva?.rva) return this.map(v.rva.t.mod.md.image) + v.rva.rva;
      if (v.a.BYTES_PER_ELEMENT) return this.map(v.a) + v.i * v.a.BYTES_PER_ELEMENT;
      if (v.t?.k === VT && Array.isArray(v.a) && typeof v.i === "number" && v.a.length > 1 && v.a.every((x) => x instanceof Val && x.t === v.t)) return this.spread(v);
      return this.cell(v);
    }
    if (v instanceof Fn) { let base = this.functions.get(v.m); if (!base) { base = this.reserve(16, v.m.called); this.functions.set(v.m, base); this.find(base).m = v.m; } return base; }
    if (v instanceof Arr) return v.a.BYTES_PER_ELEMENT ? this.map(v.a) : v.a.length ? this.address(new Ref(v.a, 0, v.t.elem)) : 0;
    if (typeof v === "string") { const units = new Uint16Array(v.length + 1); for (let i = 0; i < v.length; i++) units[i] = v.charCodeAt(i); return this.map(new Uint8Array(units.buffer)); }
    if (v instanceof Box) return this.cell(new Ref(v.a, 0, v.t));
    if (v instanceof Val && v.f.length === 1) return this.address(v.f[0]);
    if (v.n && ("handle" in v.n || "h" in v.n)) return this.address(v.n.handle ?? v.n.h);
    throw this.vm.stop("the address of an object");
  }
  bad() { return this.vm.fault("System.AccessViolationException", "Attempted to read or write protected memory. This is often an indication that other memory is corrupt."); }

  take(at, size) {
    if (size === 0) return new Uint8Array();
    const part = this.find(at);
    if (!part) throw this.bad();
    const from = at - part.base;
    if (part.bytes) { if (from + size <= part.bytes.length) return part.bytes.slice(from, from + size); const out = new Uint8Array(this.vm.spend(size)); out.set(part.bytes.subarray(from)); const rest = this.find(part.base + part.size); if (rest) out.set(this.take(part.base + part.size, size - (part.bytes.length - from)), part.bytes.length - from); else throw this.bad(); return out; }
    if (part.list) { const out = new Uint8Array(size), first = Math.floor(from / part.step); for (let i = first; i < part.list.length && i * part.step < from + size; i++) { const own = this.encode(part.list[i], part.t); for (let k = 0; k < own.length; k++) { const to = i * part.step + k - from; if (to >= 0 && to < size) out[to] = own[k]; } } return out; }
    const own = this.encode(part.a[part.i], part.t);
    if (from + size > own.length) { const out = new Uint8Array(size); out.set(own.subarray(from)); return out; }
    return own.slice(from, from + size);
  }
  put(at, data) {
    if (!data.length) return;
    const part = this.find(at);
    if (!part) throw this.bad();
    const from = at - part.base;
    if (part.label) this.vm.fallback.touched?.(this.vm, part, data, from);
    if (part.md) part.md.stale = true;
    part.filled = true;
    if (part.bytes) { if (from + data.length > part.bytes.length) { const room = part.bytes.length - from; part.bytes.set(data.subarray(0, room), from); this.put(part.base + part.size, data.subarray(room)); } else part.bytes.set(data, from); return; }
    if (part.list) { for (let i = Math.floor(from / part.step); i < part.list.length && i * part.step < from + data.length; i++) { const own = this.encode(part.list[i], part.t); for (let k = 0; k < own.length; k++) { const n = i * part.step + k - from; if (n >= 0 && n < data.length) own[k] = data[n]; } part.list[i] = this.decode(own, part.t); } return; }
    const own = this.encode(part.a[part.i], part.t);
    own.set(data.subarray(0, own.length - from), from);
    part.a[part.i] = this.decode(own, part.t);
  }
  read(at, t) {
    const part = this.find(at), size = this.vm.types.size(t);
    if (!part) throw at > 0 && at < 65536 ? this.vm.nothing() : this.bad();
    if (part.bytes) { const from = at - part.base; if (size === 1 && t.k === I4) { const b = part.bytes[from]; return t.code === 4 ? (b << 24) >> 24 : b; } if (from + size <= part.bytes.length) return this.decode(part.bytes.subarray(from, from + size), t); }
    if (part.a && at === part.base && (part.t === t || (t.k === O && part.t.k === O))) return part.a[part.i];
    return this.decode(this.take(at, size), t);
  }
  write(at, t, v) {
    const part = this.find(at);
    if (!part) throw at > 0 && at < 65536 ? this.vm.nothing() : this.bad();
    if (part.bytes && t.k === I4 && (!part.label || part.md)) { if (part.md) part.md.stale = true; const from = at - part.base, size = this.vm.types.size(t); if (from + size <= part.bytes.length) { part.filled = true; for (let i = 0; i < size; i++) part.bytes[from + i] = v >> (i * 8); return; } }
    if (part.a && at === part.base && (part.t === t || (t.k === O && part.t.k === O))) { part.a[part.i] = v; return; }
    this.put(at, this.encode(v, t));
  }

  cast(v, t) { switch (t.enum ? t.under.code : t.code) { case 2: case 5: return v & 255; case 4: return (v << 24) >> 24; case 3: case 7: return v & 65535; case 6: return (v << 16) >> 16; default: return v | 0; } }
  decode(bytes, t) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), code = t.enum ? t.under.code : t.code, { types } = this.vm;
    switch (code) {
      case 2: case 5: return bytes[0]; case 4: return v.getInt8(0); case 3: case 7: return v.getUint16(0, true); case 6: return v.getInt16(0, true); case 8: case 9: return v.getInt32(0, true); case 10: case 11: return v.getBigInt64(0, true); case 12: return v.getFloat32(0, true); case 13: return v.getFloat64(0, true);
      default:
    }
    if (t.k === N || t.shape === "ptr") return types.pointer === 8 ? Number(v.getBigInt64(0, true)) : v.getInt32(0, true);
    if (t.k !== VT) return t.value && t.lib?.decode ? t.lib.decode(bytes) : null;
    const made = types.fresh(t);
    for (const field of t.layout) {
      if (field.at >= bytes.length) continue;
      const type = field.type;
      if (field.text) { const wide = types.wideText(t); let text = ""; for (let i = 0; i < field.text; i++) { const c = wide ? v.getUint16(field.at + i * 2, true) : bytes[field.at + i]; if (!c) break; text += String.fromCharCode(c); } made.f[field.slot] = text; } else if (field.count) { const step = types.size(type.elem), list = types.makeArray(type.elem, field.count, type); for (let i = 0; i < field.count; i++) list.a[i] = this.decode(bytes.subarray(field.at + i * step, field.at + (i + 1) * step), type.elem); made.f[field.slot] = list; } else if (type.code === 14) { const at = types.pointer === 8 ? Number(v.getBigInt64(field.at, true)) : v.getInt32(field.at, true); made.f[field.slot] = at ? this.text(at, types.wideText(t)) : null; } else made.f[field.slot] = this.decode(bytes.subarray(field.at, field.at + types.size(type)), type);
    }
    return made;
  }
  encode(value, t) {
    const { types } = this.vm, out = new Uint8Array(types.size(t)), v = new DataView(out.buffer), code = t.enum ? t.under.code : t.code;
    switch (code) {
      case 2: case 4: case 5: out[0] = value; return out; case 3: case 6: case 7: v.setUint16(0, value, true); return out; case 8: case 9: v.setInt32(0, value, true); return out; case 10: case 11: v.setBigInt64(0, BigInt(value ?? 0), true); return out; case 12: v.setFloat32(0, value, true); return out; case 13: v.setFloat64(0, value, true); return out;
      default:
    }
    if (t.k === N || t.shape === "ptr") { const at = this.address(value); if (types.pointer === 8) v.setBigInt64(0, BigInt(Math.trunc(at)), true); else v.setInt32(0, at, true); return out; }
    if (t.k !== VT) { if (t.value && t.lib?.encode) return t.lib.encode(value); return out; }
    for (const field of t.layout) {
      const type = field.type, held = value.f[field.slot];
      if (field.text) { const wide = types.wideText(t), text = held ?? ""; for (let i = 0; i < Math.min(text.length, field.text - 1); i++) if (wide) v.setUint16(field.at + i * 2, text.charCodeAt(i), true); else out[field.at + i] = text.charCodeAt(i); } else if (field.count) { const step = types.size(type.elem); if (held) for (let i = 0; i < Math.min(field.count, held.a.length); i++) out.set(this.encode(held.a[i], type.elem), field.at + i * step); } else if (type.code === 14) { const at = held === null ? 0 : this.writeText(held, types.wideText(t)); if (types.pointer === 8) v.setBigInt64(field.at, BigInt(at), true); else v.setInt32(field.at, at, true); } else { const own = this.encode(held, type); out.set(own.subarray(0, Math.max(0, out.length - field.at)), field.at); }
    }
    return out;
  }
  text(at, wide, size = -1) {
    let out = "";
    for (let i = 0; size < 0 ? i < 1000000 : i < size; i++) { const b = this.take(at + i * (wide ? 2 : 1), wide ? 2 : 1), c = wide ? b[0] | (b[1] << 8) : b[0]; if (!c && size < 0) break; out += String.fromCharCode(c); }
    return out;
  }
  writeText(text, wide) { const bytes = new Uint8Array((text.length + 1) * (wide ? 2 : 1)), view = new DataView(bytes.buffer); for (let i = 0; i < text.length; i++) if (wide) view.setUint16(i * 2, text.charCodeAt(i), true); else bytes[i] = text.charCodeAt(i); return this.map(bytes); }
}
