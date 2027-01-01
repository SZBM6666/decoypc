import { ordinalName } from "./ordinals.js";
import { exportOf, findLibrary, mapLibrary, startLibraries } from "./libraries.js";
import { childOf, firstContext, release, setFirstContext, variablesFrom } from "./processes.js";
import { APIS, INVALID, INVALID_FILE, NOT_FOUND, NO_MORE, SECURITY_PROGRAM, add, bytesOf, compare, giveString, handleOf, isSelf, joined, latin, returns, signed, wideOf } from "./api.js";
import { Context, callerContext, capture, lookupFunction, raiseFromCaller, raiseRecord, resume, unwind32, unwindTo, virtualUnwind } from "./exceptions.js";

const K = "kernel32.dll", N = "ntdll.dll";
returns(K, 1, [["TlsFree FlsFree", 1], ["HeapSetInformation", 4], ["SetConsoleMode", 2], ["SetConsoleCtrlHandler", 2], ["SetConsoleTitle*", 1], ["SetConsoleOutputCP SetConsoleCP", 1], ["FlushFileBuffers", 1], ["VirtualUnlock VirtualLock", 2], ["SetThreadPriority", 2], ["SetThreadPriorityBoost", 2], ["SetPriorityClass", 2], ["SetFileTime", 4], ["FreeEnvironmentStringsW FreeEnvironmentStringsA", 1], ["UnlockFileEx", 5], ["LockFileEx", 6], ["LockFile UnlockFile", 5], ["SetHandleInformation", 3], ["SetThreadStackGuarantee", 1], ["DisableThreadLibraryCalls", 1], ["SetFileInformationByHandle", 4], ["SetInformationJobObject", 4], ["AssignProcessToJobObject", 2], ["CancelIoEx", 2], ["CancelIo", 1], ["SetDllDirectory*", 1], ["SetDefaultDllDirectories", 1], ["RemoveDllDirectory", 1], ["SetProcessShutdownParameters", 2], ["SetProcessWorkingSetSize", 3], ["SetProcessAffinityMask SetProcessMitigationPolicy", 2], ["SetConsoleTextAttribute SetConsoleCursorPosition SetConsoleCursorInfo SetConsoleActiveScreenBuffer", 2], ["FlushConsoleInputBuffer", 1], ["FillConsoleOutputCharacter* FillConsoleOutputAttribute", 5], ["AllocConsole FreeConsole", 0], ["AttachConsole", 1], ["SetLocaleInfo*", 3], ["SetThreadLocale", 1], ["SetCurrentConsoleFontEx", 3], ["UnregisterWait", 1], ["UnregisterWaitEx DeleteTimerQueueEx", 2], ["DeleteTimerQueueTimer", 3], ["SetProcessInformation SetThreadInformation", 4], ["SetFileCompletionNotificationModes", 2], ["TerminateJobObject", 2], ["SetNamedPipeHandleState", 4], ["DisconnectNamedPipe", 1], ["ProcessIdToSessionId", 2], ["SetSearchPathMode", 1], ["SetSystemTime SetLocalTime", 1], ["ReleaseActCtx", 1], ["PrefetchVirtualMemory", 4], ["Wow64DisableWow64FsRedirection Wow64RevertWow64FsRedirection", 1], ["SetVolumeLabel*", 2], ["SetProcessPriorityBoost", 2]]);
returns(K, 0, [["SetThreadUILanguage", 1], ["InitializeSListHead", 1], ["GetConsoleWindow", 0], ["WerSetFlags", 1], ["SetProcessDEPPolicy", 1], ["GetThreadPriority", 1], ["SetThreadDescription", 2], ["GetCurrentPackageFullName GetCurrentPackageFamilyName", 2], ["FlushProcessWriteBuffers", 0], ["HeapCompact", 2], ["GetProcessVersion", 1], ["SetThreadExecutionState", 1], ["WerRegisterMemoryBlock", 2], ["RegisterApplicationRestart", 2], ["ApplicationRecoveryFinished", 1], ["SetThreadIdealProcessor", 2], ["CloseThreadpoolCleanupGroup CloseThreadpool", 1], ["SetThreadpoolWait", 3], ["WaitForThreadpoolTimerCallbacks WaitForThreadpoolWaitCallbacks WaitForThreadpoolWorkCallbacks", 2], ["CloseThreadpoolTimer CloseThreadpoolWait CloseThreadpoolWork", 1], ["DebugBreakProcess", 1], ["SetFileApisToOEM SetFileApisToANSI", 0], ["GetLargePageMinimum", 0], ["GetNumaHighestNodeNumber", 1], ["GetProcessDEPPolicy", 3]]);

add(K, "SetUnhandledExceptionFilter", 1, (c) => { const old = c.m.state.unhandled; c.m.state.unhandled = c.n(0); return old; });
add(K, "AddVectoredExceptionHandler RtlAddVectoredExceptionHandler", 2, (c) => { const entry = { target: c.n(1), id: c.m.alloc(16) }; if (c.n(0)) c.m.state.vectored.unshift(entry); else c.m.state.vectored.push(entry); return entry.id; });
add(K, "RemoveVectoredExceptionHandler RtlRemoveVectoredExceptionHandler", 1, (c) => { const before = c.m.state.vectored.length; c.m.state.vectored = c.m.state.vectored.filter((h) => h.id !== c.n(0)); return before - c.m.state.vectored.length; });
add(K, "AddVectoredContinueHandler", 2, (c) => { const entry = { target: c.n(1), id: c.m.alloc(16) }; c.m.state.continueHandlers.push(entry); return entry.id; });
add(K, "RemoveVectoredContinueHandler", 1, (c) => { c.m.state.continueHandlers = c.m.state.continueHandlers.filter((h) => h.id !== c.n(0)); return 1; });
add(K, "RaiseException", 4, (c) => raiseFromCaller(c.m, c.d(0), c.d(1), Array.from({ length: c.n(3) ? Math.min(c.d(2), 15) : 0 }, (_, i) => c.m.ptr(c.n(3) + i * c.m.word))));
add(N, "RtlRaiseException", 1, (c) => raiseRecord(c.m, c.n(0)));
add(N, "RtlRaiseStatus", 1, (c) => raiseFromCaller(c.m, c.d(0), 1, []));
add(K, "UnhandledExceptionFilter", 1, function* (c) { if (!c.m.state.unhandled) return 0; return yield { target: c.m.state.unhandled, args: [c.n(0)] }; });
add(K, "RaiseFailFastException", 3, (c) => { c.m.stop("exception"); });
add(K, "DebugBreak", 0, (c) => raiseFromCaller(c.m, 0x80000003, 0, []));
add(K, "RtlCaptureContext", 1, (c) => { const context = callerContext(c.m); c.m.write(c.n(0), context.bytes); return 0; });
add(N, "RtlRestoreContext", 2, (c) => { resume(c.m, new Context(c.m.is64, c.m.read(c.n(0), c.m.is64 ? 0x4d0 : 0x2cc))); });
add(N, "NtContinue", 2, (c) => { resume(c.m, new Context(c.m.is64, c.m.read(c.n(0), c.m.is64 ? 0x4d0 : 0x2cc))); });
add(K, "RtlLookupFunctionEntry", 3, (c) => lookupFunction(c.m, c.n(0), c.n(1)));
add(K, "RtlVirtualUnwind", 8, (c) => virtualUnwind(c.m, c.n(0), c.n(1), c.n(2), c.n(3), c.n(4), c.n(5), c.n(6)));
add(K, "RtlUnwindEx", 6, (c) => unwindTo(c.m, callerContext(c.m), c.n(0), c.n(1), c.n(2), c.n(3)));
add(K, "RtlUnwind", 4, (c) => (c.m.is64 ? unwindTo(c.m, callerContext(c.m), c.n(0), c.n(1), c.n(2), c.n(3)) : unwind32(c.m, c.n(0), c.n(2), c.n(3))));
add(K, "RtlPcToFileHeader", 2, (c) => { const pc = c.n(0), base = moduleAt(c.m, pc); if (c.n(1)) c.m.putPtr(c.n(1), base); return base; });
add(K, "RtlAddFunctionTable", 3, (c) => { const table = c.n(0), count = c.d(1), base = c.n(2); let end = base; for (let i = 0; i < Math.min(count, 65536); i++) end = Math.max(end, base + c.m.u32(table + i * 12 + 4)); c.m.state.functionTables.push({ address: table, count: Math.min(count, 65536), base, end }); return 1; });
add(N, "RtlAddGrowableFunctionTable", 6, (c) => { c.m.state.functionTables.push({ address: c.n(1), count: Math.min(c.d(2), 65536), base: c.n(4), end: c.n(5) }); if (c.n(0)) c.m.putPtr(c.n(0), c.n(1)); return 0; });
add(K, "RtlDeleteFunctionTable", 1, (c) => { c.m.state.functionTables = c.m.state.functionTables.filter((t) => t.address !== c.n(0)); return 1; });
add(K, "RtlInstallFunctionTableCallback", 6, () => 1);
add(K, "RtlCaptureStackBackTrace CaptureStackBackTrace", 4, () => 0);

add(K, "GetLastError RtlGetLastWin32Error", 0, (c) => c.m.lastError());
add(K, "SetLastError RestoreLastError RtlSetLastWin32Error", 1, (c) => { c.m.setLastError(c.d(0)); return 0; });
add(K, "GetProcessHeap", 0, (c) => c.m.processHeap);
add(K, "HeapCreate", 3, (c) => c.m.alloc(0x400));
add(N, "RtlCreateHeap", 6, (c) => c.m.alloc(0x400));
add(K, "HeapDestroy", 1, () => 1);
add(K, "GetProcessHeaps", 2, (c) => { if (c.d(0) && c.n(1)) c.m.putPtr(c.n(1), c.m.processHeap); return 1; });
add(K, "HeapAlloc RtlAllocateHeap", 3, (c) => c.m.alloc(c.n(2)));
add(K, "HeapFree RtlFreeHeap", 3, (c) => { c.m.free(c.n(2)); return 1; });
add(K, "HeapSize RtlSizeHeap", 3, (c) => c.m.allocations.get(c.n(2)) ?? -1);
add(K, "HeapValidate", 3, () => 1);
add(K, "HeapLock HeapUnlock", 1, () => 1);
add(K, "HeapWalk", 2, (c) => c.fail(259));
add(K, "HeapQueryInformation", 5, (c) => { if (c.n(2)) c.m.put32(c.n(2), 2); return 1; });
const resizeBlock = (m, old, size) => {
  if (!old) return m.alloc(size);
  const next = m.alloc(size);
  if (next) m.write(next, m.read(old, Math.min(m.allocations.get(old) ?? 0, size)));
  if (next) m.free(old);
  return next;
};
add(K, "HeapReAlloc RtlReAllocateHeap", 4, (c) => ((c.n(1) & 0x10) ? (c.n(3) <= (c.m.allocations.get(c.n(2)) ?? 0) ? c.n(2) : 0) : resizeBlock(c.m, c.n(2), c.n(3))));
add(K, "GlobalAlloc LocalAlloc", 2, (c) => c.m.alloc(c.n(1)));
add(K, "GlobalReAlloc LocalReAlloc", 3, (c) => resizeBlock(c.m, c.n(0), c.n(1)));
add(K, "GlobalFree LocalFree", 1, (c) => { c.m.free(c.n(0)); return 0; });
add(K, "GlobalLock LocalLock GlobalHandle LocalHandle", 1, (c) => c.n(0));
add(K, "GlobalUnlock LocalUnlock", 1, () => 1);
add(K, "GlobalFlags LocalFlags", 1, () => 0);
add(K, "GlobalSize LocalSize", 1, (c) => c.m.allocations.get(c.n(0)) ?? 0);

const THIN = 0x10000000;
const reserve = (m, address, size) => {
  const base = address ? address - (address % 0x10000) : m.is64 ? m.state.reserveNext ?? m.at.reserve : m.heapNext, room = Math.ceil(size / 0x10000) * 0x10000 + 0x10000;
  if (!m.is64 && m.regions.some((r) => r.start < base + size && r.end > base)) return 0;
  if (!address) { if (m.is64) m.state.reserveNext = base + room; else m.heapNext = base + room; }
  (m.state.reserved ??= []).push({ base, size: Math.ceil(size / 4096) * 4096 });
  return base;
};
const commit = (m, address, size) => {
  const end = Math.ceil((address + size) / 4096) * 4096;
  for (let at = address - (address % 4096); at < end;) {
    const region = m.region(at);
    if (region) { at = region.end; continue; }
    const following = m.regions.find((r) => r.start > at), stop = Math.min(end, following?.start ?? Infinity);
    if (!(stop - at > THIN ? m.mapThin(at, stop - at) : m.tryMap(at, stop - at, "pages"))) return 0;
    at = stop;
  }
  return address - (address % 4096);
};
export const isProtection = (value) => { const base = value & 0xff; return base > 0 && (base & (base - 1)) === 0 && !(base === 1 && value & 0x700); };
const canAllocate = (value) => isProtection(value) && !(value & 0x88);
const guardPages = (m, address, size, protection) => {
  const first = address - (address % 4096), last = Math.ceil((address + size) / 4096) * 4096;
  if (!(protection & 0x100) && protection !== 1) {
    if (!m.closed || !m.region(first)) return;
    if (last - first > 0x1000000) { m.guarded?.clear(); m.shut?.clear(); m.protect(first, last - first, 7); return; }
    let shut = false;
    for (let at = first; at < last; at += 4096) { if (m.guarded?.delete(at)) shut = true; if (m.shut?.delete(at)) shut = true; }
    if (shut) m.protect(first, last - first, 7);
    return;
  }
  if (last - first > 0x1000000 || !m.region(first)) return;
  if (protection & 0x100) { m.guarded ??= new Set(); for (let at = first; at < last; at += 4096) m.guarded.add(at); }
  else { m.shut ??= new Set(); for (let at = first; at < last; at += 4096) m.shut.add(at); }
  m.closed = true;
  m.protect(first, last - first, 0);
};
export const lowPlace = (m, size, zeroBits) => {
  const limit = zeroBits < 32 ? 2 ** (32 - zeroBits) : zeroBits + 1, step = 0x10000;
  const taken = [...m.regions.map((r) => [r.start, r.end]), ...(m.state.reserved ?? []).map((a) => [a.base, a.base + a.size])].sort((a, b) => a[0] - b[0]);
  let at = 0x10000000;
  for (const [from, to] of taken) { if (to <= at) continue; if (from >= at + size) break; at = Math.ceil(to / step) * step; }
  return at + size <= limit ? at : null;
};
export const allocatePages = (c, address, size, type, protection) => {
  const { m } = c;
  if (!(size > 0) || size > 0x800000000000 || !canAllocate(protection)) return 0;
  const area = m.state.reserved?.find((a) => address >= a.base && address < a.base + a.size);
  let at = 0;
  if (type & 0x2000 && !(type & 0x1000) && (m.is64 || size >= 0x2000000)) {
    if (area || (address && m.region(address))) return 0;
    return reserve(m, address, size);
  }
  if (size > 0x60000000) return 0;
  if (size > THIN && !area && !address) { const base = reserve(m, 0, size); at = base && commit(m, base, size); }
  else if (area) at = commit(m, address, size);
  else if (address && m.region(address)) at = type & 0x2000 ? 0 : commit(m, address, size);
  else at = m.pages(size, address);
  if (at && type & 0x1000) guardPages(m, at, size, protection);
  return at;
};
export const releasePages = (m, address, type) => {
  if (!(type & 0x8000)) return 1;
  const { reserved } = m.state, place = reserved?.findIndex((a) => a.base === address) ?? -1;
  if (place >= 0) {
    const [area] = reserved.splice(place, 1);
    for (const region of m.regions.filter((r) => r.kind === "pages" && r.start >= area.base && r.end <= area.base + area.size)) m.unmap(region.start);
    if (!m.is64 && area.base + Math.ceil(area.size / 0x10000) * 0x10000 + 0x10000 === m.heapNext) m.heapNext = area.base;
    return 1;
  }
  if (!m.pageAreas.delete(address)) return 0;
  m.allocations.delete(address);
  return m.unmap(address) ? 1 : 0;
};
const LUA_CODE_SIZE = 0x10000, LUA_CODE_REQUEST = 0x103000;
const isLuaCompiler = (c) => {
  if (c.n(1) !== LUA_CODE_SIZE || c.d(2) !== LUA_CODE_REQUEST || c.d(3) !== 4) return false;
  const { m } = c, image = m.imageAt(m.ptr(m.reg(m.is64 ? "RSP" : "ESP")));
  if (!image) return false;
  const own = image === m.image, base = own ? m.base : image.base, known = m.state.luaImages ??= new Map();
  if (!known.has(base)) known.set(base, latin(m.tryRead(base, own ? m.imageSize : image.size)).includes("LuaJIT 2."));
  return known.get(base);
};
add(K, "VirtualAlloc", 4, (c) => {
  const at = allocatePages(c, c.n(0), c.n(1), c.d(2), c.d(3));
  if (!at) return c.fail(canAllocate(c.d(3)) ? 8 : 87);
  if (isLuaCompiler(c)) c.m.region(at).compiler = true;
  return at;
});
add(K, "VirtualFree", 3, (c) => releasePages(c.m, c.n(0), c.d(2)) || c.fail(487));
add(K, "SetErrorMode", 1, (c) => {
  const { state } = c.m, before = state.errorMode ?? 0;
  state.errorMode = c.d(0) | (before & 4);
  return before;
});
add(K, "GetErrorMode", 0, (c) => c.m.state.errorMode ?? 0);
add(K, "SetThreadErrorMode", 2, (c) => {
  if (c.d(0) & ~0x8003) return c.fail(87);
  if (c.n(1)) c.m.put32(c.n(1), c.m.current.errorMode ?? 0);
  c.m.current.errorMode = c.d(0);
  return 1;
});
add(K, "GetThreadErrorMode", 0, (c) => c.m.current.errorMode ?? 0);
const SECURITY = /^(?:Amsi|EtwEvent|EtwNotification|NtTraceEvent)/;
const watchPatch = (c, address, size, protection) => {
  const { m } = c;
  if (!(protection & 0xcc) || !m.isStub(address)) return;
  for (let at = address - (address % 16); at < address + Math.min(size, 256); at += 16) {
    const name = m.stubs.get(at);
    if (!name) continue;
    if (SECURITY.test(name)) c.pc.log("tamper", "Tried to switch off a Windows security check", name, 3);
    else c.pc.log("evasion", "Changed how a Windows function works", name, 1);
    if (size <= 32) return;
  }
};
export const changeProtection = (c, address, size, protection, oldAt) => {
  if (!isProtection(protection)) return false;
  if (oldAt) c.m.put32(oldAt, protectionAt(c.m, address));
  if (!c.m.region(address)) return false;
  watchPatch(c, address, size, protection);
  guardPages(c.m, address, size, protection);
  return true;
};
const protectionAt = (m, address) => {
  const region = m.region(address);
  if (!region) return 1;
  if (region.kind === "module") return 0x20;
  if (region.kind !== "image") return region.code ? 0x40 : 4;
  const section = m.sectionAt(address - m.base);
  return !section ? 2 : section.executable ? 0x20 : /^\.(?:rdata|rsrc|reloc|pdata)/.test(section.name) ? 2 : 4;
};
add(K, "VirtualProtect", 4, (c) => (changeProtection(c, c.n(0), c.n(1), c.d(2), c.n(3)) ? 1 : c.fail(isProtection(c.d(2)) ? 487 : 87)));
export const describeMemory = (m, address, to) => {
  const w = m.word, page = address - (address % 4096), region = m.region(page);
  let start = page, size = 4096, base = page, state = 0x1000, protection = protectionAt(m, page), type = 0x20000;
  if (region) {
    base = region.start;
    size = region.end - page;
    if (region.kind === "image" || region.kind === "module") type = 0x1000000;
    if (region.kind === "image") {
      const section = m.sectionAt(page - m.base);
      const end = section ? m.base + section.rva + Math.ceil(Math.max(section.virtualSize, section.rawSize) / 4096) * 4096 : m.base + 4096;
      size = Math.max(4096, Math.min(end, region.end) - page);
    }
  } else {
    const area = m.state.reserved?.find((a) => page >= a.base && page < a.base + a.size), following = m.regions.find((r) => r.start > page);
    if (area) { base = area.base; size = Math.min(area.base + area.size, following?.start ?? Infinity) - page; state = 0x2000; protection = 0; } else {
      state = 0x10000; protection = 1; type = 0; base = 0;
      size = Math.min(following?.start ?? Infinity, m.is64 ? 0x7ffffffe0000 : 0x7ffe0000) - page;
      if (size <= 0) return 0;
    }
  }
  m.write(to, new Uint8Array(w * 6));
  m.putPtr(to, start); m.putPtr(to + w, base); m.put32(to + w * 2, type === 0x1000000 ? 0x80 : 4);
  m.putPtr(to + w * 3, size); m.put32(to + w * 4, state); m.put32(to + w * 4 + 4, protection); m.put32(to + w * 4 + 8, type);
  return w * 6;
};
add(K, "VirtualQuery", 3, (c) => describeMemory(c.m, c.n(0), c.n(1)) || c.fail(87));
export const ownProcess = (c, i = 0) => { const h = c.n(i); return h === INVALID || h === INVALID_FILE || handleOf(c, i)?.kind === "self"; };
add(K, "VirtualQueryEx", 4, (c) => {
  if (ownProcess(c)) return describeMemory(c.m, c.n(1), c.n(2)) || c.fail(87);
  const at = c.n(1), { m } = c, to = c.n(2), w = m.word;
  if (childOf(handleOf(c)) || at < OTHER_PEB || at >= OTHER_PEB + OTHER_ROOM) return c.fail(87);
  m.write(to, new Uint8Array(w === 8 ? 48 : 28));
  m.putPtr(to, at - (at % 4096)); m.putPtr(to + w, OTHER_PEB); m.put32(to + w * 2, 4); m.putPtr(to + w * 3, OTHER_PEB + OTHER_ROOM - at + (at % 4096)); [0x1000, 4, 0x20000].forEach((value, i) => m.put32(to + w * 4 + i * 4, value));
  return w === 8 ? 48 : 28;
});

add(K, "GetModuleHandle*", 1, (c) => (c.n(0) ? findModule(c, c.s(0)) || c.fail(126) : c.m.base));
const findModule = (c, name) => { c.pc.note(name); if (/\.exe$/i.test(name) && c.m.program.toLowerCase().endsWith(name.toLowerCase().split("\\").pop())) return c.m.base; return c.m.moduleBase(name); };
const moduleAt = (m, address) => { if (address >= m.base && address < m.base + m.imageSize) return m.base; const found = m.loadOrder.find(([, base, size]) => address >= base && address < base + size); return found ? found[1] : 0; };
add(K, "GetModuleHandleEx*", 3, (c) => { const b = c.n(0) & 4 ? moduleAt(c.m, c.n(1)) : c.n(1) ? c.m.moduleBase(c.s(1)) : c.m.base; c.m.putPtr(c.n(2), b); return b ? 1 : c.fail(126); });
const openLibrary = function* (c, name) {
  const { m } = c, already = m.library(name), wide = c.wide;
  if (already) return already.base;
  const file = findLibrary(m, name);
  if (!file) return 0;
  const downloaded = c.pc.fetched.has(file.path.split("\\").pop().toLowerCase());
  c.pc.log(downloaded ? "remote-code" : "process", downloaded ? "Downloaded a program and started it" : "Loaded a library", file.path, downloaded ? 3 : 0);
  const fresh = [], image = mapLibrary(m, file, fresh);
  if (!image) return 0;
  yield* startLibraries(m, fresh);
  c.wide = wide;
  return image.refused ? 0 : image.base;
};
const load = function* (c) {
  const name = c.s(0);
  c.pc.note(name);
  if (!name || /sbie|vbox|vmware/i.test(name)) return c.fail(126);
  const flags = c.name.includes("Ex") ? c.d(2) : 0, file = c.pc.lookup(name);
  if (c.pc.normalize(name).toLowerCase() === c.m.program.toLowerCase()) return c.m.base;
  if (flags & 0x62) { const data = file?.data; if (data) { const at = c.m.pages(Math.max(data.length, 4096)); if (at) c.m.write(at, data); return at; } }
  const opened = yield* openLibrary(c, name);
  if (opened) return opened;
  if (file && !c.m.isSystem(name)) {
    if (c.pc.fetched.has(name.split("\\").pop().toLowerCase())) c.pc.log("remote-code", "Downloaded a program and started it", name, 3);
    else c.pc.log("process", "Loaded a library", file.path, 1);
    return c.fail(193);
  }
  if (/^api-ms-|^ext-ms-/i.test(name) && !/^(?:api-ms-win-(?:core|crt|security|eventing|service|appmodel|shcore|downlevel))/i.test(name)) return c.fail(126);
  return c.m.loadModule(name) || c.fail(126);
};
add(K, "LoadLibrary*", 1, load);
add(K, "LoadLibraryEx*", 3, load);
add(K, "FreeLibrary", 1, () => 1);
add(K, "FreeLibraryAndExitThread", 2, (c) => { c.thread.done = true; c.later(0); });
add(K, "GetProcAddress", 2, (c) => { const module = c.n(0), name = c.n(1) < 0x10000 ? c.n(1) : c.s(1, false); if (module === c.m.base) return c.m.ownExport(name) || c.fail(127); const image = c.m.imageAt(module); if (image) return exportOf(c.m, image, name) || c.fail(127); if (typeof name !== "number") return resolve(c, name, module); const known = c.m.ordinalOf(module, name); return known ? c.m.address(known) : c.fail(127); });
const OPTIONAL = /^(?:GetFileInformationByName|CorExit|_CorExe|Wine|wine_|Dbg|Sbie|SxIn|GetTempPath2|FlsGetValue2|SetThreadDescription|GetThreadDescription|AddDependency|TryCreatePackage|OOBEComplete|IsApiSet|ApiSetQuery|RtlDisown|NtWaitForAlert|NtAlertThread|WerRegister|Wil|LogStaged|NtQueryWnf|NtUpdateWnf|Ro[A-Z]|EventSetInformation|RegisterSuspendResume|PowerRegister|ProcessPrng|GetSystemTimePrecise|CreateWaitableTimerEx|SetProcessDpiAwareness|EnableNonClient|GetDpiFor|SetThreadDpi|GetSystemMetricsForDpi|SystemParametersInfoForDpi|AdjustWindowRectExForDpi)/;
export const resolve = (c, name, module = 0) => {
  if (/^wine_/.test(name)) c.pc.log("evasion", "Looked for analysis tools or a virtual machine", name, 1);
  if (module && module === c.m.moduleBase("msvcrt.dll")) c.m.oldRuntime.add(name);
  const data = module ? c.m.dataOf(name, module) : 0;
  if (data) return data;
  if (APIS[name] || (c.m.exists(name) && !OPTIONAL.test(name)) || (module && c.m.isRuntimeName(name, module))) return c.m.address(name);
  if (module && !c.m.isListed(module) && /^\w+$/.test(name)) return c.m.address(name);
  if (!/^wine_/.test(name) && !APIS[`${name}W`] && !c.m.exists(`${name}W`)) c.m.unknown.add(name);
  return c.fail(127);
};
add(N, "LdrGetProcedureAddress", 4, (c) => { const at = c.n(1), name = at ? latin(c.data(c.m.ptr(at + c.m.word), c.m.u16(at))) : ""; const image = c.m.imageAt(c.n(0)), found = name && (image ? exportOf(c.m, image, name) : resolve(c, name)); c.m.putPtr(c.n(3), found || 0); return found ? 0 : 0xc0000139; });
add(N, "LdrLoadDll", 4, function* (c) { const at = c.n(2), to = c.n(3), name = c.m.string(c.m.ptr(at + c.m.word), true, c.m.u16(at) / 2), base = (yield* openLibrary(c, name)) || c.m.loadModule(name); c.m.putPtr(to, base); return base ? 0 : 0xc0000135; });
add(K, "AddDllDirectory", 1, (c) => { (c.m.state.libraryFolders ??= []).push(c.pc.normalize(c.s(0, true))); return c.m.alloc(16); });
add(K, "SetDllDirectory*", 1, (c) => { c.m.state.libraryFolders = c.n(0) && c.s(0) ? [c.pc.normalize(c.s(0))] : []; return 1; });
add(N, "LdrGetDllHandle", 4, (c) => { const at = c.n(2), base = c.m.moduleBase(c.m.string(c.m.ptr(at + c.m.word), true, c.m.u16(at) / 2)); c.m.putPtr(c.n(3), base); return base ? 0 : 0xc0000135; });
add(K, "ResolveDelayLoadedAPI", 6, (c) => {
  const { m } = c, base = c.n(0), at = c.n(1), slot = c.n(4), dll = m.string(base + m.u32(at + 4), false);
  const table = base + m.u32(at + 12), names = base + m.u32(at + 16), index = Math.floor((slot - table) / m.word), value = m.is64 ? m.big(names + index * m.word) : BigInt(m.u32(names + index * m.word));
  const handle = m.loadModule(dll), name = value >> (m.is64 ? 63n : 31n) ? ordinalName(dll, Number(value & 0xffffn)) : m.string(base + Number(value & 0x7fffffffn) + 2, false);
  if (m.u32(at + 8)) m.putPtr(base + m.u32(at + 8), handle);
  const target = m.address(name, dll);
  m.putPtr(slot, target);
  return target;
});
add(K, "DelayLoadFailureHook ResolveDelayLoadsFromDll", 3, () => 0);

add(K, "GetModuleFileName*", 3, (c) => {
  const base = c.n(0), path = !base || base === c.m.base ? c.m.program : c.m.loadOrder.find((m) => m[1] === base)?.[0] ?? "C:\\Windows\\System32\\kernel32.dll", size = c.d(2);
  if (size <= path.length) { if (size) c.m.putString(c.n(1), path.slice(0, size - 1), c.wide); return c.fail(122, size); }
  c.m.setLastError(0);
  return giveString(c, path, c.n(1), size);
});
add(K, "GetCommandLine*", 0, (c) => (c.m.state["cmd" + c.wide] ??= c.m.newString(c.m.commandLine(), c.wide)));
add(K, "GetStartupInfo*", 1, (c) => { c.m.write(c.n(0), new Uint8Array(c.m.is64 ? 104 : 68)); c.m.put32(c.n(0), c.m.is64 ? 104 : 68); return 0; });
const STANDARD = { [-10]: 0x10, [-11]: 0x14, [-12]: 0x18 };
add(K, "GetStdHandle", 1, (c) => c.m.standard?.[-10 - signed(c.d(0))] ?? STANDARD[signed(c.d(0))] ?? 0);
add(K, "SetStdHandle", 2, (c) => { const i = -10 - signed(c.d(0)); if (i >= 0 && i < 3) { c.m.standard ??= [0x10, 0x14, 0x18]; c.m.standard[i] = c.n(1); } return 1; });
add(K, "GetFileType", 1, (c) => (c.n(0) < 0x20 ? 2 : handleOf(c)?.path === "pipe" ? 3 : 1));
add(K, "GetHandleInformation", 2, (c) => { c.m.put32(c.n(1), 0); return 1; });
const CONSOLE_IN = 0x10, isConsole = (c, side) => (c.n(0) < 0x20 ? !side || (side === "in") === (c.n(0) === CONSOLE_IN) : side ? handleOf(c)?.console === side : Boolean(handleOf(c)?.console));
add(K, "GetNumberOfConsoleInputEvents", 2, (c) => { if (!isConsole(c, "in")) return c.fail(6); c.m.put32(c.n(1), keysOf(c.m).length); return 1; });
add(K, "FlushConsoleInputBuffer", 1, (c) => { if (!isConsole(c, "in")) return c.fail(6); if (keysOf(c.m).length === 1) c.m.state.keyEvents = []; return 1; });
add(K, "GetConsoleMode", 2, (c) => { if (!isConsole(c)) return c.fail(6); c.m.put32(c.n(1), isConsole(c, "in") ? 0x1f7 : 3); return 1; });
add(K, "GetConsoleScreenBufferInfo", 2, (c) => { if (!isConsole(c, "out")) return c.fail(6); c.m.write(c.n(1), new Uint8Array(new Uint16Array([120, 3000, 0, 0, 7, 0, 0, 119, 29, 120, 30]).buffer)); return 1; });
add(K, "GetConsoleCursorInfo", 2, (c) => { c.m.put32(c.n(1), 25); c.m.put32(c.n(1) + 4, 1); return 1; });
add(K, "GetConsoleTitle*", 2, (c) => giveString(c, "Command Prompt", c.n(0), c.d(1)));
add(K, "GetConsoleProcessList", 2, (c) => { if (c.d(1)) c.m.put32(c.n(0), c.m.id); return 2; });
add(K, "GetCurrentProcess", 0, () => INVALID);
add(K, "GetCurrentThread", 0, () => -2);
const isOwnThread = (value) => value === -2 || value === 0xfffffffe;
add(K, "GetCurrentProcessId", 0, (c) => c.m.id);
add(K, "GetProcessId", 1, (c) => handleOf(c)?.id ?? c.m.id);
add(K, "GetProcessIdOfThread", 1, (c) => handleOf(c)?.process?.id ?? c.m.id);
add(K, "GetCurrentThreadId", 0, (c) => 0x1000 + c.thread.id * 4);
add(K, "GetThreadId", 1, (c) => 0x1000 + (handleOf(c)?.thread?.id ?? c.thread.id) * 4);
add(K, "GetCurrentProcessorNumber NtGetCurrentProcessorNumber", 0, () => 0);
add(K, "GetCurrentProcessorNumberEx", 1, (c) => { c.m.put32(c.n(0), 0); return 0; });
add(K, "GetProcessAffinityMask", 3, (c) => { c.m.putPtr(c.n(1), 255); c.m.putPtr(c.n(2), 255); return 1; });
add(K, "SetThreadAffinityMask", 2, () => 255);
add(K, "GetActiveProcessorCount GetMaximumProcessorCount", 1, () => 8);
add(K, "GetActiveProcessorGroupCount GetMaximumProcessorGroupCount", 0, () => 1);
add(K, "GetPriorityClass", 1, () => 0x20);
add(K, "GetSystemTimes", 3, (c) => { const up = BigInt(Math.floor(c.m.now())) * 10000n; [up * 7n, up * 8n, up / 2n].forEach((value, i) => c.n(i) && c.m.put64(c.n(i), value)); return 1; });
add(K, "GetProcessIoCounters", 2, (c) => { c.m.write(c.n(1), new Uint8Array(48)); return 1; });
add(K, "GetProcessTimes GetThreadTimes", 5, (c) => { for (const i of [1, 2, 3, 4]) if (c.n(i)) c.m.put64(c.n(i), i === 1 ? fileTime(c.m) - 5000000n : 1000000); return 1; });
add(K, "GetProcessHandleCount", 2, (c) => { c.m.put32(c.n(1), 60); return 1; });
add(K, "GetProcessInformation", 4, () => 0);
add(K, "GetProcessMitigationPolicy", 4, (c) => { c.m.write(c.n(2), new Uint8Array(Math.min(c.n(3), 64))); return 1; });
add(K, "GetLogicalProcessorInformation", 2, (c) => { const size = c.m.is64 ? 32 : 24, room = c.m.u32(c.n(1)); c.m.put32(c.n(1), size * 8); if (room < size * 8 || !c.n(0)) return c.fail(122); for (let i = 0; i < 8; i++) { c.m.write(c.n(0) + i * size, new Uint8Array(size)); c.m.putPtr(c.n(0) + i * size, 1 << i); } return 1; });
add(K, "GetLogicalProcessorInformationEx", 3, (c) => c.fail(87));
add(K, "GetSystemCpuSetInformation", 5, () => 0);

const tlsAt = (c, index, make) => {
  const { m, thread } = c, slots = m.is64 ? 0x1480 : 0xe10, more = m.is64 ? 0x1780 : 0xf94;
  if (index < 64) return thread.teb + slots + index * m.word;
  let table = m.ptr(thread.teb + more);
  if (!table) { if (!make) return 0; table = m.alloc(1024 * m.word); m.putPtr(thread.teb + more, table); }
  return index < 1088 ? table + (index - 64) * m.word : 0;
};
add(K, "TlsAlloc", 0, (c) => { const index = ++c.m.state.tls; return index < 1088 ? index : INVALID_FILE; });
add(K, "TlsGetValue TlsGetValue2", 1, (c) => { if (c.name === "TlsGetValue") c.m.setLastError(0); const at = tlsAt(c, c.d(0)); return at ? c.m.ptr(at) : 0; });
add(K, "TlsSetValue", 2, (c) => { const at = tlsAt(c, c.d(0), true); if (!at) return c.fail(87); c.m.putPtr(at, c.n(1)); return 1; });
const FLS_SLOTS = 200, FLS_PLACE = 0x1880;
const flsAt = (c) => (c.d(0) < FLS_SLOTS ? c.thread.teb + FLS_PLACE + c.d(0) * c.m.word : 0);
add(K, "FlsAlloc", 1, (c) => { const index = (c.m.state.fls ?? 0) + 1; if (index >= FLS_SLOTS) return INVALID_FILE; c.m.state.fls = index; return index; });
add(K, "FlsGetValue", 1, (c) => { c.m.setLastError(0); const at = flsAt(c); return at ? c.m.ptr(at) : 0; });
add(K, "FlsSetValue", 2, (c) => { const at = flsAt(c); if (!at) return c.fail(87); c.m.putPtr(at, c.n(1)); return 1; });
add(K, "EncodePointer DecodePointer RtlEncodePointer RtlDecodePointer EncodeSystemPointer DecodeSystemPointer", 1, (c) => c.n(0));
add(K, "IsDebuggerPresent", 0, () => 0);
add(K, "CheckRemoteDebuggerPresent", 2, (c) => { c.pc.log("evasion", "Checked if it is being analyzed", "CheckRemoteDebuggerPresent", 1); c.m.put32(c.n(1), 0); return 1; });
add(K, "OutputDebugString*", 1, (c) => { c.s(0); return 0; });
add(K, "GetACP GetOEMCP GetConsoleCP GetConsoleOutputCP", 0, (c) => (c.name === "GetACP" ? 1252 : 437));
add(K, "GetCPInfo", 2, (c) => { c.m.write(c.n(1), new Uint8Array(20)); c.m.put32(c.n(1), c.d(0) === 65001 ? 4 : 1); c.m.write(c.n(1) + 4, bytesOf("?")); return 1; });
add(K, "GetCPInfoEx*", 3, (c) => { c.m.write(c.n(2), new Uint8Array(32)); c.m.put32(c.n(2), c.d(0) === 65001 ? 4 : 1); c.m.write(c.n(2) + 4, bytesOf("?")); return 1; });
add(K, "IsDBCSLeadByte", 1, () => 0);
add(K, "IsDBCSLeadByteEx", 2, () => 0);
const language = (c) => { c.m.asked.add("locale"); c.pc.log("info", "Checked which language Windows uses"); return c.m.world.language; };
add(K, "GetSystemDefaultLangID GetUserDefaultLangID GetUserDefaultUILanguage GetSystemDefaultUILanguage GetUserDefaultLCID GetSystemDefaultLCID GetThreadLocale GetThreadUILanguage", 0, (c) => c.m.world.language + 0 * language(c));
add(K, "ConvertDefaultLocale", 1, (c) => c.d(0));
add(K, "GetUserGeoID", 1, (c) => { c.m.asked.add("locale"); return 244; });
add(K, "GetKeyboardLayout", 1, (c) => { c.m.asked.add("locale"); return c.m.world.language * 65537; });
add("user32.dll", "GetKeyboardLayoutList", 2, (c) => { c.m.asked.add("locale"); if (c.d(0) && c.n(1)) c.m.putPtr(c.n(1), c.m.world.language * 65537); return 1; });
export const characterTypes = (value) => {
  const out = new Uint8Array(value.length * 2);
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    let type = 0;
    if (code < 128) {
      if (code >= 65 && code <= 90) type = 0x101; else if (code >= 97 && code <= 122) type = 0x102; else if (code >= 48 && code <= 57) type = 4;
      if (code === 32 || (code >= 9 && code <= 13)) type |= 8;
      if (code < 32 || code === 127) type |= 32;
      if (code === 32 || code === 9) type |= 64;
      if ((code > 32 && code < 48) || (code > 57 && code < 65) || (code > 90 && code < 97) || (code > 122 && code < 127)) type |= 16;
      if ((code >= 48 && code <= 57) || ((code | 32) >= 97 && (code | 32) <= 102)) type |= 128;
    } else if (/\p{L}/u.test(value[i])) type = value[i] === value[i].toLowerCase() ? 0x102 : 0x101;
    out[i * 2] = type & 255; out[i * 2 + 1] = type >> 8;
  }
  return out;
};
add(K, "GetStringTypeW", 4, (c) => { const count = signed(c.d(2)) < 0 ? c.s(1, true).length + 1 : c.d(2); c.m.write(c.n(3), c.d(0) === 1 ? characterTypes(wideOf(c.data(c.n(1), count * 2)).padEnd(count, "\0")) : new Uint8Array(count * 2)); return 1; });
add(K, "GetStringTypeEx*", 5, (c) => { const count = signed(c.d(3)) < 0 ? c.s(2).length + 1 : c.d(3); c.m.write(c.n(4), characterTypes((c.wide ? wideOf(c.data(c.n(2), count * 2)) : latin(c.data(c.n(2), count))).padEnd(count, "\0"))); return 1; });
add(K, "GetStringTypeA", 5, (c) => { const count = signed(c.d(3)) < 0 ? c.s(2, false).length + 1 : c.d(3); c.m.write(c.n(4), characterTypes(latin(c.data(c.n(2), count)))); return 1; });
const mapCase = (c, base, wide = true) => {
  const step = wide ? 2 : 1, flags = c.d(base), count = signed(c.n(base + 2)) < 0 ? c.s(base + 1, wide).length + 1 : c.d(base + 2);
  if (!c.d(base + 4)) return count;
  const raw = c.data(c.n(base + 1), count * step);
  let value = wide ? wideOf(raw) : latin(raw);
  value = flags & 0x200 ? value.replace(/[^\u00df]/g, (ch) => (ch.toUpperCase().length === 1 ? ch.toUpperCase() : ch)) : flags & 0x100 ? value.replace(/./gs, (ch) => (ch.toLowerCase().length === 1 ? ch.toLowerCase() : ch)) : value;
  if (value.length > c.d(base + 4)) return c.fail(122);
  c.m.write(c.n(base + 3), wide ? c.m.encode(value, true, false) : bytesOf(value));
  return value.length;
};
add(K, "LCMapStringW", 6, (c) => mapCase(c, 1));
add(K, "LCMapStringA", 6, (c) => mapCase(c, 1, false));
add(K, "LCMapStringEx", 9, (c) => mapCase(c, 1));
const oneByte = (page) => (page === 65001 ? "utf-8" : "windows-1252");
add(K, "MultiByteToWideChar", 6, (c) => {
  const size = signed(c.d(3)), page = c.d(0);
  let source;
  if (size < 0) { const at = c.n(2); let end = 0; for (;;) { const part = c.m.tryRead(at + end, 4096), zero = part.indexOf(0); if (zero >= 0) { end += zero + 1; break; } if (!part.length) break; end += part.length; } source = c.data(at, end); } else source = c.data(c.n(2), size);
  if (!source.length) return c.fail(87);
  const text = new TextDecoder(oneByte(page), { ignoreBOM: true }).decode(source), out = c.m.encode(text, true, false);
  if (c.d(1) & 8 && page === 65001 && text.includes("\ufffd")) return c.fail(1113);
  if (!c.d(5)) return out.length / 2;
  c.m.noteText(text);
  if (out.length / 2 > c.d(5)) { c.m.write(c.n(4), out.subarray(0, c.d(5) * 2)); return c.fail(122); }
  c.m.write(c.n(4), out);
  return out.length / 2;
});
add(K, "WideCharToMultiByte", 8, (c) => {
  const size = signed(c.d(3)), value = size < 0 ? c.s(2, true) + "\0" : wideOf(c.data(c.n(2), size * 2));
  const out = c.d(0) === 65001 ? new TextEncoder().encode(value) : Uint8Array.from(value, (ch) => (ch.charCodeAt(0) < 256 ? ch.charCodeAt(0) : 63));
  if (c.n(7)) c.m.put32(c.n(7), 0);
  if (!out.length) return c.fail(87);
  if (!c.d(5)) return out.length;
  if (out.length > c.d(5)) { c.m.write(c.n(4), out.subarray(0, c.d(5))); return c.fail(122); }
  c.m.write(c.n(4), out);
  return out.length;
});

export const EPOCH = 134100000000000000n;
export const fileTime = (m) => EPOCH + BigInt(Math.floor((m.askTime() - 5400000 + m.world.clockShift) * 10000));
export const dateOf = (m, value = fileTime(m)) => new Date(Number(value / 10000n) - 11644473600000);
export const systemTime = (d) => new Uint8Array(new Uint16Array([d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDay(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()]).buffer);
add(K, "GetSystemTimeAsFileTime GetSystemTimePreciseAsFileTime", 1, (c) => { c.m.put64(c.n(0), fileTime(c.m)); return 0; });
add(N, "NtQuerySystemTime", 1, (c) => { c.m.put64(c.n(0), fileTime(c.m)); return 0; });
add(K, "QueryPerformanceCounter RtlQueryPerformanceCounter", 1, (c) => { c.m.put64(c.n(0), BigInt(Math.floor(c.m.askTime() * 10000))); return 1; });
add(K, "QueryPerformanceFrequency RtlQueryPerformanceFrequency", 1, (c) => { c.m.put64(c.n(0), 10000000n); return 1; });
add(N, "NtQueryPerformanceCounter", 2, (c) => { c.m.put64(c.n(0), BigInt(Math.floor(c.m.askTime() * 10000))); if (c.n(1)) c.m.put64(c.n(1), 10000000n); return 0; });
const TICK = 15.625, ticksOf = (c) => Math.floor(Math.floor(c.m.askTime() / TICK) * TICK);
add(K, "GetTickCount", 0, (c) => ticksOf(c) % 4294967296);
const long = (c, value) => { if (!c.m.is64) c.m.setReg("EDX", Number((BigInt(value) >> 32n) & 0xffffffffn)); return c.m.is64 ? value : Number(BigInt(value) & 0xffffffffn); };
add(K, "GetTickCount64", 0, (c) => long(c, ticksOf(c)));
add(K, "QueryUnbiasedInterruptTime", 1, (c) => { c.m.put64(c.n(0), BigInt(Math.floor(c.m.askTime() * 10000))); return 1; });
add("winmm.dll", "timeGetTime", 0, (c) => Math.floor(c.m.askTime()));
returns("winmm.dll", 0, [["timeBeginPeriod timeEndPeriod", 1], ["PlaySound*", 3], ["mciSendString*", 4], ["waveOutGetNumDevs waveInGetNumDevs", 0]]);
add("winmm.dll", "waveInOpen", 6, (c) => { c.pc.log("spy", "Started recording from the microphone", "", 2); return 0; });
add(K, "GetSystemTime GetLocalTime", 1, (c) => { c.m.asked.add("clock"); c.m.write(c.n(0), systemTime(dateOf(c.m))); return 0; });
add(K, "FileTimeToSystemTime", 2, (c) => { c.m.write(c.n(1), systemTime(dateOf(c.m, c.m.big(c.n(0))))); return 1; });
add(K, "SystemTimeToFileTime", 2, (c) => { const f = Array.from({ length: 8 }, (_, i) => c.m.u16(c.n(0) + i * 2)); c.m.put64(c.n(1), BigInt(Date.UTC(f[0], f[1] - 1, f[3], f[4], f[5], f[6], f[7]) + 11644473600000) * 10000n); return 1; });
add(K, "FileTimeToLocalFileTime LocalFileTimeToFileTime", 2, (c) => { c.m.put64(c.n(1), c.m.big(c.n(0))); return 1; });
add(K, "SystemTimeToTzSpecificLocalTime TzSpecificLocalTimeToSystemTime", 3, (c) => { c.m.write(c.n(2), c.m.read(c.n(1), 16)); return 1; });
add(K, "CompareFileTime", 2, (c) => { const a = c.m.big(c.n(0)), b = c.m.big(c.n(1)); return a === b ? 0 : a < b ? -1 : 1; });
add(K, "FileTimeToDosDateTime", 3, (c) => { c.m.put16(c.n(1), 0x5ccf); c.m.put16(c.n(2), 0x7000); return 1; });
add(K, "GetTimeZoneInformation", 1, (c) => { c.m.write(c.n(0), new Uint8Array(172)); return 0; });
add(K, "GetTimeZoneInformationForYear", 3, (c) => { c.m.write(c.n(2), new Uint8Array(172)); return 1; });
add(K, "GetDynamicTimeZoneInformation", 1, (c) => { c.m.write(c.n(0), new Uint8Array(432)); return 0; });
const systemInfo = (c) => {
  const w = c.m.word, o = c.n(0);
  c.m.write(o, new Uint8Array(w === 8 ? 48 : 36));
  c.m.put32(o, w === 8 || (c.name.includes("Native") && c.m.isWow) ? 9 : 0); c.m.put32(o + 4, 4096); c.m.putPtr(o + 8, 0x10000); c.m.putPtr(o + 8 + w, w === 8 ? 0x7ffffffeffff : 0x7ffeffff);
  c.m.putPtr(o + 8 + w * 2, 255); c.m.put32(o + 8 + w * 3, 8); c.m.put32(o + 12 + w * 3, 586); c.m.put32(o + 16 + w * 3, 0x10000); c.m.put32(o + 20 + w * 3, 6);
  return 0;
};
add(K, "GetSystemInfo GetNativeSystemInfo", 1, systemInfo);
add(K, "GlobalMemoryStatusEx", 1, (c) => { c.m.put32(c.n(0) + 4, 40); [17179869184n, 10737418240n, 20401094656n, 12884901888n, 140737488224256n, 140733193388032n, 0n].forEach((n, i) => c.m.put64(c.n(0) + 8 + i * 8, n)); return 1; });
add(K, "GlobalMemoryStatus", 1, (c) => { c.m.put32(c.n(0) + 4, 40); for (let i = 0; i < 6; i++) c.m.putPtr(c.n(0) + 8 + i * c.m.word, 0x7fffffff); return 0; });
add(K, "GetPhysicallyInstalledSystemMemory", 1, (c) => { c.m.put64(c.n(0), 16777216n); return 1; });
add(K, "IsProcessorFeaturePresent", 1, (c) => ([3, 6, 7, 8, 9, 10, 12, 13, 14, 23, 36, 37, 38].includes(c.d(0)) ? 1 : 0));
add(N, "RtlGetNtVersionNumbers", 3, (c) => { const [major, minor, build] = c.m.world.windows ?? [10, 0, 26200]; [major, minor, (0xf0000000 | build) >>> 0].forEach((n, i) => c.n(i) && c.m.put32(c.n(i), n)); return 0; });
add(K, "GetProductInfo", 5, (c) => { c.m.put32(c.n(4), 48); return 1; });
add(K, "IsWow64Process", 2, (c) => { c.m.put32(c.n(1), c.m.isWow ? 1 : 0); return 1; });
add(K, "IsWow64Process2", 3, (c) => { c.m.put16(c.n(1), c.m.isWow ? 0x14c : 0); if (c.n(2)) c.m.put16(c.n(2), c.m.is64 || c.m.isWow ? 0x8664 : 0x14c); return 1; });
add(K, "GetSystemWow64Directory*", 2, (c) => (c.m.is64 || c.m.isWow ? giveString(c, "C:\\Windows\\SysWOW64", c.n(0), c.d(1)) : c.fail(120)));
add(K, "GetSystemFirmwareTable", 4, (c) => { c.pc.log("info", "Read details about the mainboard"); const text = "\0ASUSTeK COMPUTER INC.\0ROG STRIX Z690-A\0American Megatrends Inc.\0\0"; if (c.n(2) && c.d(3) >= text.length) c.m.write(c.n(2), bytesOf(text)); return text.length; });
add(K, "GetFirmwareEnvironmentVariable*", 4, (c) => c.fail(1314));
export const environmentBlock = (c) => {
  const block = c.m.variableList().map((line) => `${line}\0`).join("") + "\0";
  const data = c.m.encode(block, c.name.endsWith("W"), false), at = c.m.alloc(data.length + 2);
  c.m.write(at, data);
  return at;
};
add(K, "GetEnvironmentStrings GetEnvironmentStringsW GetEnvironmentStringsA", 0, environmentBlock);
export const environment = (c, name) => { const own = c.m.state.variables, key = name.toLowerCase(); return own?.has(key) ? own.get(key) ?? undefined : c.pc.env(name); };
export const setVariable = (m, name, value) => { const own = m.state.variables ??= new Map(); own.set(name.toLowerCase(), value); (own.names ??= new Map()).set(name.toLowerCase(), name); };
add(K, "GetEnvironmentVariable*", 3, (c) => { const v = environment(c, c.s(0)); if (v === undefined || v === null) return c.fail(203); c.m.setLastError(0); return giveString(c, v, c.n(1), c.d(2)); });
add(K, "SetEnvironmentVariable*", 2, (c) => { setVariable(c.m, c.s(0), c.n(1) ? c.s(1) : null); return 1; });
add(K, "ExpandEnvironmentStrings*", 3, (c) => { const v = c.pc.expand(c.s(0)); giveString(c, v, c.n(1), c.d(2)); return v.length + 1; });
add(K, "GetTempPath* GetTempPath2*", 2, (c) => giveString(c, c.pc.env("TEMP") + "\\", c.n(1), c.d(0)));
add(K, "GetTempFileName*", 4, (c) => { const n = (c.m.state.temporary = (c.m.state.temporary ?? 0x1a2a) + 1); const path = `${c.s(0).replace(/\\$/, "")}\\${c.s(1).slice(0, 3)}${n.toString(16).toUpperCase()}.tmp`; c.m.putString(c.n(3), path, c.wide); if (!c.d(2)) { const full = c.pc.normalize(path); c.pc.files.set(full.toLowerCase(), { path: full, data: new Uint8Array() }); } return n; });
add(K, "GetSystemDirectory*", 2, (c) => giveString(c, "C:\\Windows\\System32", c.n(0), c.d(1)));
add(K, "GetWindowsDirectory* GetSystemWindowsDirectory*", 2, (c) => giveString(c, "C:\\Windows", c.n(0), c.d(1)));
add(K, "GetCurrentDirectory*", 2, (c) => giveString(c, c.m.state.folder ?? c.m.program.replace(/\\[^\\]+$/, ""), c.n(1), c.d(0)));
add(K, "SetCurrentDirectory*", 1, (c) => { c.m.state.folder = c.pc.normalize(c.s(0)); return 1; });
add(K, "GetFullPathName*", 4, (c) => { const path = c.pc.normalize(c.s(0)), out = giveString(c, path, c.n(2), c.d(1)); if (c.n(3)) c.m.putPtr(c.n(3), c.n(2) + (path.lastIndexOf("\\") + 1) * (c.wide ? 2 : 1)); return out; });
add(K, "GetLongPathName* GetShortPathName*", 3, (c) => giveString(c, c.s(0), c.n(1), c.d(2)));
add(K, "GetFinalPathNameByHandle*", 4, (c) => giveString(c, `\\\\?\\${c.pc.normalize(handleOf(c)?.path ?? c.m.program)}`, c.n(1), c.d(2)));
add(K, "SearchPath*", 6, (c) => { const name = c.s(1), path = `C:\\Windows\\System32\\${name}`; return c.pc.files.has(path.toLowerCase()) ? giveString(c, path, c.n(4), c.d(3)) : c.fail(NOT_FOUND); });
add(K, "GetComputerName*", 2, (c) => { c.pc.log("info", "Read the computer name"); c.m.putString(c.n(0), "DESKTOP-DEMO", c.wide); c.m.put32(c.n(1), 12); return 1; });
add(K, "GetComputerNameEx*", 3, (c) => { c.pc.log("info", "Read the computer name"); const room = c.m.u32(c.n(2)); c.m.put32(c.n(2), 12); if (room < 13 || !c.n(1)) { c.m.put32(c.n(2), 13); return c.fail(234); } c.m.putString(c.n(1), "DESKTOP-DEMO", c.wide); return 1; });
add(K, "GetVolumeInformation*", 8, (c) => { c.pc.log("info", "Read the disk serial number, often used to identify a computer"); if (c.n(1) && c.d(2) > 7) c.m.putString(c.n(1), "Windows", c.wide); if (c.n(3)) c.m.put32(c.n(3), 0x1a2b3c4d); if (c.n(4)) c.m.put32(c.n(4), 255); if (c.n(5)) c.m.put32(c.n(5), 0x3e72eff); if (c.n(6) && c.d(7) > 4) c.m.putString(c.n(6), "NTFS", c.wide); return 1; });
add(K, "GetVolumePathName*", 3, (c) => { c.m.putString(c.n(1), "C:\\", c.wide); return 1; });
add(K, "GetVolumeNameForVolumeMountPoint*", 3, (c) => { c.m.putString(c.n(1), "\\\\?\\Volume{11111111-2222-3333-4444-555555555555}\\", c.wide); return 1; });
add(K, "GetLogicalDrives", 0, () => 4);
add(K, "GetLogicalDriveStrings*", 2, (c) => { if (c.d(0) > 4) c.m.write(c.n(1), c.m.encode("C:\\\0\0", c.wide, false)); return 4; });
add(K, "GetDriveType*", 1, (c) => (!c.n(0) || /^(?:c:|\\\\[.?]\\)/i.test(c.s(0)) ? 3 : 1));
add(K, "GetDiskFreeSpaceEx*", 4, (c) => { [250000000000n, 500000000000n, 250000000000n].forEach((n, i) => c.n(i + 1) && c.m.put64(c.n(i + 1), n)); return 1; });
add(K, "GetDiskFreeSpace*", 5, (c) => { [8, 512, 61035156, 122070312].forEach((n, i) => c.n(i + 1) && c.m.put32(c.n(i + 1), n)); return 1; });
add(K, "QueryDosDevice*", 3, (c) => giveString(c, "\\Device\\HarddiskVolume3", c.n(1), c.d(2)));

const systemFile = (c, path) => {
  const name = c.pc.normalize(path).match(/^c:\\windows\\(?:system32|syswow64)\\([\w.-]+\.dll)$/i)?.[1];
  if (!name || !c.m.isSystem(name)) return null;
  const base = c.m.loadModule(name);
  if (!base) return null;
  if (/^ntdll/i.test(name)) c.pc.log("evasion", "Opened a core Windows file, a known way around security tools", name, 1);
  return { path: c.pc.normalize(path), data: c.m.read(base, 0x40000) };
};
const FOR_BACKUP = 0x2000000;
export const openFile = (c, path, access, disposition, flags = 0) => {
  c.pc.note(path);
  const served = pipesOf(c.m).get(path.toLowerCase())?.shift();
  if (served) return c.m.open(clientPipe(served));
  if (/^\\\\\.\\pipe\\/i.test(path) || /^(?:\\\\[.?]\\)?(?:conout|conin|nul)\$?$/i.test(path)) return c.m.open({ kind: "file", path, data: new Uint8Array(), at: 0, quiet: true, console: /conin/i.test(path) ? "in" : /conout/i.test(path) ? "out" : "" });
  if (/^\\\\\.\\[a-z]:\\./i.test(path)) path = path.slice(4);
  if (/^\\\\\.\\/.test(path)) { c.pc.log("process", "Tried to talk to a driver or a disk directly", path, 1); return c.fail(NOT_FOUND, INVALID); }
  const existing = c.pc.normalize(path).toLowerCase() === c.m.program.toLowerCase() ? { path: c.m.program, data: c.m.bytes } : systemFile(c, path) ?? c.pc.lookup(path);
  const writing = access & 0x50000000 || (access & 0x116) === 0x116 || access & 2;
  if (!existing && (disposition === 3 || disposition === 5)) {
    if (c.pc.isDirectory(path)) return flags & FOR_BACKUP ? c.m.open({ kind: "folder", path }) : c.fail(5, INVALID);
    c.pc.log("probe", "Looked for a file that does not exist", c.pc.normalize(path));
    return c.fail(/^c:\\windows\\/i.test(c.pc.normalize(path)) || c.pc.isDirectory(c.pc.normalize(path).replace(/\\[^\\]*$/, "")) ? NOT_FOUND : 3, INVALID);
  }
  if (existing && disposition === 1) return c.fail(80, INVALID);
  const fresh = !existing || disposition === 2 || disposition === 5;
  c.m.setLastError(existing && (disposition === 2 || disposition === 4) ? 183 : 0);
  return c.m.open({ kind: "file", path, source: existing, data: fresh ? new Uint8Array() : existing.data, at: 0, dirty: Boolean(writing && fresh), removeAtEnd: Boolean(flags & 0x4000000) });
};
add(K, "CreateFile*", 7, (c) => openFile(c, c.s(0), c.d(1), c.d(4), c.d(5)));
add(K, "CreateFile2", 5, (c) => openFile(c, c.s(0, true), c.d(1), c.d(3), c.n(4) ? c.m.u32(c.n(4) + 8) : 0));
add(K, "OpenFile", 3, (c) => { const h = openFile(c, c.s(0, false), c.d(2) & 3 ? 0x40000000 : 0x80000000, c.d(2) & 0x1000 ? 2 : 3); return h; });
export const takeBytes = (c, file, size) => {
  if (file.source?.path && !file.reported && file.source.data !== c.m.bytes) { file.reported = true; c.pc.open(file.source); }
  const part = file.data.subarray(file.at, file.at + size);
  file.at += part.length;
  return part;
};
export const putBytes = (file, data) => {
  const end = file.at + data.length;
  if (!file.room || file.room.length < end) {
    const room = new Uint8Array(Math.max(end, file.data.length, Math.min(end * 2, end + 0x1000000)));
    room.set(file.data);
    file.room = room;
  } else if (file.data.buffer !== file.room.buffer) file.room.set(file.data);
  file.room.set(data, file.at);
  file.data = file.room.subarray(0, Math.max(file.data.length, end));
  file.at = end;
  file.dirty = true;
};
export const closeFile = (c, file) => { if (file.dirty && !file.quiet) { file.dirty = false; c.pc.write(file.path, file.data.slice()); if (file.origin) c.pc.files.get(c.pc.normalize(file.path).toLowerCase()).decoy = file.origin; } };
export const saveOpenFiles = (m) => { for (const h of m.handles.values()) if (h.kind === "file" && h.dirty) closeFile({ pc: m.pc }, h); };
const input = (c, size) => { const s = c.m.state; if (s.inputDone) return new Uint8Array(); s.inputDone = true; return bytesOf("\r\n").subarray(0, size); };
const offsetOf = (c, file, at) => { if (at && file.kind === "file" && !file.quiet) file.at = c.m.u32(at + c.m.word * 2) + c.m.u32(at + c.m.word * 2 + 4) * 4294967296; };
export const completed = (c, h, overlapped, size) => {
  if (!overlapped) return;
  c.m.putPtr(overlapped, 0); c.m.putPtr(overlapped + c.m.word, size);
  const event = c.m.handles.get(c.m.ptr(overlapped + c.m.word * 2 + 8));
  if (event?.kind === "event") event.set = true;
  if (h?.port && !h.quiet) h.port.queue.push([h.key, overlapped, size]);
};
add(K, "ReadFile", 5, (c) => {
  const file = handleOf(c);
  if (c.n(3)) c.m.put32(c.n(3), 0);
  if (!file && c.n(0) >= 0x20) return c.fail(6);
  if (file?.kind === "pipe") {
    if (file.port && c.n(4) && !file.pipe.data.length && pipeOpen(c, file)) { c.m.putPtr(c.n(4), 0x103); return c.fail(997); }
    return readPipe(c, file, c.d(2), (part) => { c.m.write(c.n(1), part); if (c.n(3)) c.m.put32(c.n(3), part.length); if (!part.length) return c.fail(109); completed(c, file, c.n(4), part.length); return 1; });
  }
  if (file && file.kind !== "file") return c.fail(6);
  if (file) offsetOf(c, file, c.n(4));
  const part = file && file.console !== "in" ? takeBytes(c, file, c.d(2)) : input(c, c.d(2));
  c.m.write(c.n(1), part);
  if (c.n(3)) c.m.put32(c.n(3), part.length);
  if (c.n(4) && file && !file.quiet && !part.length && c.d(2)) return c.fail(38);
  completed(c, file, c.n(4), part.length);
  return 1;
});
add(K, "WriteFile", 5, (c) => {
  const file = handleOf(c), size = c.d(2);
  if (file?.kind === "pipe") writePipe(file, c.data(c.n(1), size)); else if (file?.console === "out") c.pc.print?.(latin(c.data(c.n(1), Math.min(size, 4096)))); else if (file?.kind === "file") { offsetOf(c, file, c.n(4)); putBytes(file, c.data(c.n(1), size)); } else if (c.n(0) < 0x20) c.pc.print?.(latin(c.data(c.n(1), Math.min(size, 4096))));
  else return c.fail(6);
  if (c.n(3)) c.m.put32(c.n(3), size);
  completed(c, file, c.n(4), size);
  return 1;
});
add(K, "WriteConsole*", 5, (c) => { c.pc.print?.(c.wide ? wideOf(c.data(c.n(1), c.d(2) * 2)) : latin(c.data(c.n(1), c.d(2)))); if (c.n(3)) c.m.put32(c.n(3), c.d(2)); return 1; });
add(K, "ReadConsole*", 5, (c) => { const part = input(c, 2); c.m.write(c.n(1), c.m.encode(latin(part), c.wide, false)); c.m.put32(c.n(3), part.length); return 1; });
const takeKeys = (c, keep) => { const events = keysOf(c.m), part = events.slice(0, c.d(2)); part.forEach((event, i) => c.m.write(c.n(1) + i * 20, event)); if (!keep) events.splice(0, part.length); c.m.put32(c.n(3), part.length); return 1; };
add(K, "PeekConsoleInput*", 4, (c) => (isConsole(c, "in") ? takeKeys(c, true) : c.fail(6)));
add(K, "ReadConsoleInput* ReadConsoleInputEx*", 4, (c) => { if (!isConsole(c, "in")) return c.fail(6); if (keysOf(c.m).length) return takeKeys(c); c.wait(() => false, INVALID_FILE, () => 0); return undefined; });
add(K, "GetFileSize", 2, (c) => { if (c.n(1)) c.m.put32(c.n(1), 0); return handleOf(c)?.data?.length ?? c.fail(6, INVALID_FILE); });
add(K, "GetFileSizeEx", 2, (c) => { const f = handleOf(c); if (!f?.data) return c.fail(6); c.m.put64(c.n(1), f.data.length); return 1; });
export const seek = (f, offset, how) => (f.at = Math.max(0, how === 1 ? f.at + offset : how === 2 ? f.data.length + offset : offset));
add(K, "SetFilePointer", 4, (c) => { const f = handleOf(c); if (!f?.data) return c.fail(6, INVALID_FILE); if (c.n(2)) c.m.put32(c.n(2), 0); c.m.setLastError(0); return seek(f, signed(c.d(1)), c.d(3)); });
add(K, "SetFilePointerEx", 5, (c) => {
  const f = handleOf(c), shift = c.m.is64 ? 0 : 1;
  if (!f?.data) return c.fail(6);
  const distance = c.m.is64 ? c.n(1) : signed(c.d(2)) * 4294967296 + c.d(1), at = seek(f, distance, c.d(3 + shift));
  if (c.n(2 + shift)) c.m.put64(c.n(2 + shift), at);
  return 1;
});
add(K, "SetEndOfFile", 1, (c) => { const f = handleOf(c); if (f?.data) { const next = new Uint8Array(f.at); next.set(f.data.subarray(0, f.at)); f.data = next; f.room = null; f.dirty = true; } return 1; });
export const closeHandle = (c, i = 0) => { const h = handleOf(c, i); if (!h) return c.n(i) < 0x20 || c.n(i) < 0; if (h.kind === "file" && !--h.uses) closeFile(c, h); else if (h.kind === "file" && !(h.uses > 0)) closeFile(c, h); if (h.removeAtEnd && h.path && !(h.uses > 0)) c.pc.remove(h.path); c.m.handles.delete(c.n(i)); return true; };
add(K, "CloseHandle FindClose FindVolumeClose FindCloseChangeNotification", 1, (c) => (closeHandle(c) ? 1 : c.fail(6)));
add(K, "DuplicateHandle", 7, (c) => { const h = handleOf(c, 1); if (c.n(3)) c.m.putPtr(c.n(3), h ? c.m.open(h) : isOwnThread(c.n(1)) ? c.m.open({ kind: "thread", thread: c.thread }) : c.n(1) === INVALID || c.n(1) === INVALID_FILE ? c.m.open({ kind: "self" }) : c.n(1)); if (h && c.d(6) & 1) c.m.handles.delete(c.n(1)); return 1; });
add(K, "CompareObjectHandles", 2, (c) => (c.n(0) === c.n(1) || (handleOf(c) && handleOf(c) === handleOf(c, 1)) ? 1 : 0));
export const attributes = (c, path) => { const f = c.pc.lookup(path); return f || c.pc.normalize(path).toLowerCase() === c.m.program.toLowerCase() || systemName(c, path) ? 0x20 : c.pc.isDirectory(path) ? 0x10 : c.fail(NOT_FOUND, INVALID_FILE); };
const systemName = (c, path) => { const name = c.pc.normalize(path).match(/^c:\\windows\\(?:system32|syswow64)\\([\w.-]+\.dll)$/i)?.[1]; return name && c.m.isSystem(name); };
add(K, "GetFileAttributes*", 1, (c) => attributes(c, c.s(0)));
add(K, "GetFileAttributesEx*", 3, (c) => {
  const kind = attributes(c, c.s(0));
  if (kind === INVALID_FILE) return 0;
  c.m.write(c.n(2), new Uint8Array(36)); c.m.put32(c.n(2), kind); for (const at of [4, 12, 20]) c.m.put64(c.n(2) + at, EPOCH - 864000000000n * 30n); c.m.put32(c.n(2) + 32, c.pc.lookup(c.s(0))?.data.length ?? 0);
  return 1;
});
add(K, "SetFileAttributes*", 2, (c) => { if (c.n(1) & 6) c.pc.log("evasion", "Hid a file", c.s(0), 1); return 1; });
export const fileNumber = (h) => { let n = 5381; for (const c of (h.path ?? "").toLowerCase()) n = (Math.imul(n, 33) + c.charCodeAt(0)) >>> 0; return n || 1; };
export const FILE_TIME = EPOCH - 864000000000n * 30n;
add(K, "GetFileInformationByHandle", 2, (c) => { const h = handleOf(c); if (!h) return c.fail(6); c.m.write(c.n(1), new Uint8Array(52)); c.m.put32(c.n(1), h.kind === "folder" ? 0x10 : 0x20); for (const at of [4, 12, 20]) c.m.put64(c.n(1) + at, FILE_TIME); c.m.put32(c.n(1) + 28, 0x1a2b3c4d); c.m.put32(c.n(1) + 36, h.data?.length ?? 0); c.m.put32(c.n(1) + 40, 1); c.m.put32(c.n(1) + 48, fileNumber(h)); return 1; });
add(K, "GetFileInformationByHandleEx", 4, (c) => {
  const h = handleOf(c), kind = c.d(1), to = c.n(2), attributes = h?.kind === "folder" ? 0x10 : 0x20, need = { 0: 40, 1: 24, 9: 8, 18: 24 }[kind];
  if (!h || !need || c.d(3) < need) return c.fail(h ? 87 : 6);
  c.m.write(to, new Uint8Array(need));
  if (kind === 0) { for (const at of [0, 8, 16, 24]) c.m.put64(to + at, FILE_TIME); c.m.put32(to + 32, attributes); }
  if (kind === 1) { c.m.put64(to, h.data?.length ?? 0); c.m.put64(to + 8, h.data?.length ?? 0); c.m.put32(to + 16, 1); c.m.write(to + 21, Uint8Array.of(h.kind === "folder" ? 1 : 0)); }
  if (kind === 9) c.m.put32(to, attributes);
  if (kind === 18) { c.m.put32(to, 0x1a2b3c4d); c.m.put32(to + 8, fileNumber(h)); }
  return 1;
});
add(K, "GetFileTime", 4, (c) => { for (const i of [1, 2, 3]) if (c.n(i)) c.m.put64(c.n(i), EPOCH - 864000000000n * 30n); return 1; });
add(K, "CreateDirectory*", 2, (c) => { if (c.pc.isDirectory(c.s(0))) return c.fail(183); c.pc.makeDirectory(c.s(0)); return 1; });
add(K, "CreateDirectoryEx*", 3, (c) => { c.pc.makeDirectory(c.s(1)); return 1; });
add(K, "RemoveDirectory*", 1, (c) => (c.pc.directories.delete(c.pc.normalize(c.s(0)).toLowerCase()) ? 1 : c.fail(NOT_FOUND)));
add(K, "DeleteFile*", 1, (c) => { if (isSelf(c, c.s(0))) { c.pc.log("evasion", "Tried to delete itself to hide its traces", "", 1); return c.fail(5); } return c.pc.remove(c.s(0)) || c.fail(NOT_FOUND); });
const copyFile = (c) => { if (isSelf(c, c.s(0))) c.pc.log("write", "Copied itself to another folder", c.pc.normalize(c.s(1)), 1); if (c.name.startsWith("CopyFile") && c.name.length < 10 && c.d(2) && c.pc.lookup(c.s(1))) return c.fail(80); if (c.pc.copy(c.s(0), c.s(1))) return 1; const own = systemFile(c, c.s(0)); if (!own) return c.fail(NOT_FOUND); c.pc.write(c.s(1), own.data); return 1; };
add(K, "CopyFile*", 3, copyFile);
add(K, "CopyFileEx*", 6, copyFile);
add(K, "CopyFile2", 3, (c) => { c.wide = true; return copyFile(c) ? 0 : 0x80070002; });
const move = (c) => { if (!c.n(1)) { if (isSelf(c, c.s(0))) c.pc.log("evasion", "Tried to delete itself to hide its traces", "", 1); return 1; } const ok = c.pc.copy(c.s(0), c.s(1)); if (ok && !isSelf(c, c.s(0))) c.pc.remove(c.s(0)); return ok || c.fail(NOT_FOUND); };
add(K, "MoveFile*", 2, move);
add(K, "MoveFileEx*", 3, move);
add(K, "MoveFileWithProgress*", 5, move);
add(K, "ReplaceFile*", 6, (c) => c.pc.copy(c.s(1), c.s(0)) || c.fail(NOT_FOUND));
export const giveEntry = (c, to, entry) => {
  c.m.write(to, new Uint8Array(c.wide ? 592 : 320));
  c.m.put32(to, entry.directory ? 0x10 : 0x20); for (const at of [4, 12, 20]) c.m.put64(to + at, EPOCH - 864000000000n * 30n); c.m.put32(to + 32, entry.size);
  c.m.putString(to + 44, entry.name, c.wide);
  return 1;
};
const findFirst = (c, to) => {
  const pattern = c.s(0), list = c.pc.list(pattern);
  if (/[*?]/.test(pattern) && list.length && pattern.endsWith("*")) list.unshift({ name: ".", directory: true, size: 0 }, { name: "..", directory: true, size: 0 });
  if (!list.length) return c.fail(NOT_FOUND, INVALID);
  giveEntry(c, to, list[0]);
  return c.m.open({ kind: "search", list, at: 1 });
};
add(K, "FindFirstFile*", 2, (c) => findFirst(c, c.n(1)));
add(K, "FindFirstFileEx*", 6, (c) => findFirst(c, c.n(2)));
add(K, "FindNextFile*", 2, (c) => { const h = handleOf(c), e = h?.list?.[h.at++]; return e ? giveEntry(c, c.n(1), e) : c.fail(NO_MORE); });
add(K, "FindFirstVolume*", 2, (c) => { c.m.putString(c.n(0), "\\\\?\\Volume{11111111-2222-3333-4444-555555555555}\\", c.wide); return c.m.open({ kind: "search", list: [], at: 0 }); });
add(K, "FindNextVolume*", 3, (c) => c.fail(NO_MORE));
add(K, "FindFirstChangeNotification*", 3, (c) => c.m.open({ kind: "event", manual: true, set: false }));
add(K, "ReadDirectoryChangesW", 8, (c) => c.fail(1));
add(K, "CreateFileMapping*", 6, (c) => { const name = c.n(5) ? c.s(5) : "", f = handleOf(c), size = c.d(3) * 4294967296 + c.d(4) || f?.data?.length || 0; if (!size && f) return c.fail(1006); return named(c, name, () => ({ kind: "mapping", file: f, size })); });
add(K, "OpenFileMapping*", 3, (c) => findNamed(c, c.s(2)));
export const mapView = (c, h, offset, size) => {
  if (!h) return c.fail(6);
  if (h.view && !h.file) return h.view;
  const total = size || Math.max(h.size - offset, 1), at = c.m.pages(total);
  if (at && h.file?.data) { h.file.at = offset; c.m.write(at, takeBytes(c, h.file, total)); }
  h.view = at;
  if (h.file) (c.m.state.views ??= new Map()).set(at, { file: h.file, offset, size: Math.min(total, h.file.data?.length ?? 0), before: h.file.data });
  return at;
};
add(K, "MapViewOfFile", 5, (c) => mapView(c, handleOf(c), c.d(2) * 4294967296 + c.d(3), c.n(4)));
add(K, "MapViewOfFileEx", 6, (c) => mapView(c, handleOf(c), c.d(2) * 4294967296 + c.d(3), c.n(4)));
add(K, "UnmapViewOfFile", 1, (c) => { c.m.state.views?.delete(c.n(0)); return 1; });
add(K, "UnmapViewOfFileEx", 2, () => 1);
add(K, "FlushViewOfFile", 2, () => 1);

const resourceName = (c, i) => { const value = c.n(i); if (value < 0x10000) return value; const text = c.s(i); return /^#\d+$/.test(text) ? Number(text.slice(1)) : text; };
export const resources = (m, type, name, image = m.image) => {
  const root = m.directoryOf(image, 2);
  if (!root) return null;
  const base = image.base + root, own = m.world.language, inOrder = [own, own & 0x3ff | 0x400, 0, 0x409];
  const inLanguage = (at) => {
    const count = Math.min(m.u16(at + 12) + m.u16(at + 14), 4096), list = Array.from({ length: count }, (_, i) => [m.u32(at + 16 + i * 8), m.u32(at + 20 + i * 8)]);
    for (const wanted of inOrder) { const found = list.find(([id]) => id === wanted); if (found) return found[1]; }
    return (list.find(([id]) => (id & 0x3ff) === (own & 0x3ff)) ?? list[0])?.[1];
  };
  const match = (at, wanted) => {
    const count = m.u16(at + 12) + m.u16(at + 14);
    for (let i = 0; i < Math.min(count, 4096); i++) {
      const id = m.u32(at + 16 + i * 8), to = m.u32(at + 20 + i * 8);
      const own = id & 0x80000000 ? wideOf(m.read(base + (id & 0x7fffffff) + 2, m.u16(base + (id & 0x7fffffff)) * 2)) : id;
      if (own === wanted || (typeof own === "string" && typeof wanted === "string" && own.toLowerCase() === wanted.toLowerCase())) return to;
    }
    return 0;
  };
  const types = match(base, type);
  if (!types) return null;
  const names = match(base + (types & 0x7fffffff), name);
  if (!names) return null;
  const leaf = inLanguage(base + (names & 0x7fffffff));
  return leaf === undefined ? null : base + leaf;
};
const mappedByHand = (m, base) => {
  const start = m.tryRead(base, 4096);
  if (start.length < 1024 || start[0] !== 0x4d || start[1] !== 0x5a) return null;
  const view = new DataView(start.buffer, start.byteOffset, start.byteLength), header = view.getUint32(60, true);
  if (header > 0xe00 || view.getUint32(header, true) !== 0x4550) return null;
  return { base, view, directories: header + 24 + (view.getUint16(header + 24, true) === 0x20b ? 112 : 96) };
};
const imageOf = (c) => {
  const known = c.n(0) ? c.m.imageAt(c.n(0)) : c.m.image;
  return mappedByHand(c.m, known ? known.base : c.n(0) - (c.n(0) % 4096)) ?? known;
};
const findResource = (c, type, name) => { const image = imageOf(c); return (image && resources(c.m, type, name, image)) || c.fail(1813); };
add(K, "FindResource*", 3, (c) => findResource(c, resourceName(c, 2), resourceName(c, 1)));
add(K, "FindResourceEx*", 4, (c) => findResource(c, resourceName(c, 1), resourceName(c, 2)));
add(K, "LoadResource", 2, (c) => (c.n(1) ? (imageOf(c)?.base ?? c.m.base) + c.m.u32(c.n(1)) : 0));
add(K, "SizeofResource", 2, (c) => (c.n(1) ? c.m.u32(c.n(1) + 4) : 0));
add(K, "LockResource", 1, (c) => c.n(0));
add(K, "FreeResource", 1, () => 0);
const resourceList = (c, ...path) => {
  const image = imageOf(c), base = image && image.base + image.view.getUint32(image.directories + 16, true);
  if (!image || !image.view.getUint32(image.directories + 16, true)) return null;
  const list = (at) => Array.from({ length: Math.min(c.m.u16(at + 12) + c.m.u16(at + 14), 4096) }, (_, i) => {
    const id = c.m.u32(at + 16 + i * 8), place = base + (id & 0x7fffffff);
    return [id & 0x80000000 ? wideOf(c.m.read(place + 2, c.m.u16(place) * 2)) : id, base + (c.m.u32(at + 20 + i * 8) & 0x7fffffff)];
  });
  let found = list(base);
  for (const wanted of path) {
    const next = found.find(([id]) => String(id).toLowerCase() === String(wanted).toLowerCase() && typeof id === typeof wanted);
    if (!next) return null;
    found = list(next[1]);
  }
  return found.map(([id]) => id);
};
const enumResources = (path, target) => function* (c) {
  const list = resourceList(c, ...path.map((i) => resourceName(c, i))), call = c.n(target), argument = c.n(target + 1), first = [c.n(0), ...path.map((i) => c.n(i))];
  if (!list) return c.fail(path.length ? 1813 : 1812);
  for (const id of list) if (!(yield { target: call, args: [...first, typeof id === "string" ? c.m.newString(id, c.wide) : id, argument] })) return 0;
  return 1;
};
add(K, "EnumResourceTypes*", 3, enumResources([], 1));
add(K, "EnumResourceTypesEx*", 5, enumResources([], 1));
add(K, "EnumResourceNames*", 4, enumResources([1], 2));
add(K, "EnumResourceNamesEx*", 6, enumResources([1], 2));
add(K, "EnumResourceLanguages*", 5, enumResources([1, 2], 3));
add(K, "EnumResourceLanguagesEx*", 7, enumResources([1, 2], 3));
add("user32.dll", "LoadString*", 4, (c) => {
  const image = imageOf(c), at = image && resources(c.m, 6, (c.d(1) >> 4) + 1, image);
  if (!at) { if (c.n(2) && signed(c.d(3)) > 0) c.m.putString(c.n(2), "", c.wide); return 0; }
  let from = image.base + c.m.u32(at);
  for (let i = 0; i < (c.d(1) & 15); i++) from += 2 + c.m.u16(from) * 2;
  const size = c.m.u16(from);
  if (!signed(c.d(3))) { c.m.putPtr(c.n(2), from + 2); return size; }
  const text = wideOf(c.m.read(from + 2, size * 2)).slice(0, signed(c.d(3)) - 1);
  c.m.putString(c.n(2), text, c.wide);
  return text.length;
});

const isHeld = (m, object) => {
  if (!["mutex", "event", "semaphore"].includes(object.kind)) return true;
  for (const other of m.family?.machines ?? [m]) if (!other.ended) for (const value of other.handles.values()) if (value === object) return true;
  return false;
};
const livingName = (m, name) => {
  const table = m.state.named, key = name.toLowerCase(), object = table?.get(key);
  if (object && !isHeld(m, object)) { table.delete(key); return undefined; }
  return object;
};
const findNamed = (c, name) => { const found = livingName(c.m, name); return found ? c.m.open(found) : c.fail(NOT_FOUND); };
export const named = (c, name, make) => {
  const table = (c.m.state.named ??= new Map()), key = name.toLowerCase();
  if (name && livingName(c.m, name)) { c.m.setLastError(183); return c.m.open(table.get(key)); }
  const object = make();
  if (name) table.set(key, object);
  c.m.setLastError(0);
  return c.m.open(object);
};
export const mutex = (c, name, owned) => { if (name) { c.pc.note(name); c.pc.log("info", "Used a name to avoid running twice", name); } return named(c, name, () => ({ kind: "mutex", owner: owned ? c.thread : null, count: owned ? 1 : 0 })); };
add(K, "CreateMutex*", 3, (c) => mutex(c, c.n(2) ? c.s(2) : "", c.d(1)));
add(K, "CreateMutexEx*", 4, (c) => mutex(c, c.n(1) ? c.s(1) : "", c.d(2) & 1));
add(K, "CreateEvent*", 4, (c) => named(c, c.n(3) ? c.s(3) : "", () => ({ kind: "event", manual: Boolean(c.d(1)), set: Boolean(c.d(2)) })));
add(K, "CreateEventEx*", 4, (c) => named(c, c.n(1) ? c.s(1) : "", () => ({ kind: "event", manual: Boolean(c.d(2) & 1), set: Boolean(c.d(2) & 2) })));
add(K, "CreateSemaphore*", 4, (c) => named(c, c.n(3) ? c.s(3) : "", () => ({ kind: "semaphore", count: signed(c.d(1)), most: signed(c.d(2)) })));
add(K, "CreateSemaphoreEx*", 6, (c) => named(c, c.n(3) ? c.s(3) : "", () => ({ kind: "semaphore", count: signed(c.d(1)), most: signed(c.d(2)) })));
add(K, "OpenMutex* OpenEvent* OpenSemaphore*", 3, (c) => { c.pc.note(c.s(2)); return findNamed(c, c.s(2)); });
add(K, "CreateWaitableTimer*", 3, (c) => c.m.open({ kind: "timer", manual: Boolean(c.d(1)), due: Infinity }));
add(K, "CreateWaitableTimerEx*", 4, (c) => c.m.open({ kind: "timer", manual: Boolean(c.d(2) & 1), due: Infinity }));
const setTimer = (c) => { const h = handleOf(c); if (h) { const due = c.m.big(c.n(1)), relative = BigInt.asIntN(64, due); h.due = relative < 0n ? c.m.now() + Number(-relative) / 10000 : c.m.now(); h.period = c.d(2); } return 1; };
add(K, "SetWaitableTimer", 6, setTimer);
add(K, "SetWaitableTimerEx", 7, setTimer);
add(K, "CancelWaitableTimer", 1, (c) => { const h = handleOf(c); if (h) h.due = Infinity; return 1; });
export const setEvent = (c, value) => { const h = handleOf(c); if (!h) return c.fail(6); h.set = value; return 1; };
add(K, "SetEvent PulseEvent", 1, (c) => setEvent(c, true));
add(K, "ResetEvent", 1, (c) => setEvent(c, false));
add(K, "ReleaseMutex", 1, (c) => { const h = handleOf(c); if (h && --h.count <= 0) { h.owner = null; h.count = 0; } return 1; });
add(K, "ReleaseSemaphore", 3, (c) => { const h = handleOf(c); if (!h) return c.fail(6); if (c.n(2)) c.m.put32(c.n(2), h.count); h.count += signed(c.d(1)); return 1; });
const ENTER = [1, 0].map((down) => { const out = new Uint8Array(20), view = new DataView(out.buffer); [[0, 1], [4, down], [8, 1], [10, 13], [12, 28], [14, 13]].forEach(([at, value]) => view.setUint16(at, value, true)); return out; });
const keysOf = (m) => (m.state.keyEvents ??= [...ENTER]);
export const signaled = (c, h) => {
  if (!h) return true;
  if (h.kind === "event") return h.set;
  if (h.console === "in") return keysOf(c.m).length > 0;
  if (h.kind === "messages") return h.any();
  if (h.kind === "mutex") return !h.owner || h.owner === c.thread || h.owner.done;
  if (h.kind === "semaphore") return h.count > 0;
  if (h.kind === "thread") return h.thread.done;
  if (h.kind === "timer") return h.due <= c.m.now();
  if (h.kind === "self" || h.waiting) return false;
  if (h.kind === "process-thread") return !h.process?.child || Boolean(h.process.child.ended);
  if (h.child) return Boolean(h.child.ended);
  return true;
};
export const claim = (c, h) => {
  if (!h) return;
  if (h.kind === "event" && !h.manual) h.set = false;
  if (h.kind === "mutex") { h.count = h.owner === c.thread ? h.count + 1 : 1; h.owner = c.thread; }
  if (h.kind === "semaphore") h.count--;
  if (h.kind === "timer" && !h.manual) h.due = h.period ? h.due + h.period : Infinity;
};
export const waitFor = (c, objects, all, milliseconds) => {
  const ready = () => (all ? objects.every((h) => signaled(c, h)) : objects.some((h) => signaled(c, h)));
  const take = () => { if (all) { objects.forEach((h) => claim(c, h)); return 0; } const i = objects.findIndex((h) => signaled(c, h)); claim(c, objects[i]); return i; };
  if (ready()) return take();
  for (const h of objects) if (h?.kind === "timer" && h.due !== Infinity) milliseconds = Math.min(milliseconds === INVALID_FILE ? Infinity : milliseconds, Math.max(0, h.due - c.m.now()));
  if (!milliseconds) return 0x102;
  c.wait(ready, milliseconds, (late) => (late && !ready() ? 0x102 : take()));
  return undefined;
};
export const handleObject = (c, value) => (value === INVALID || value === INVALID_FILE ? { kind: "self" } : isOwnThread(value) ? { kind: "thread", thread: c.thread } : value === CONSOLE_IN ? { kind: "file", console: "in" } : c.m.handles.get(value));
const waitOne = (c) => { const h = handleObject(c, c.n(0)); if (!h) return c.fail(6, INVALID_FILE); return waitFor(c, [h], false, c.d(1)); };
add(K, "WaitForSingleObject", 2, waitOne);
add(K, "WaitForSingleObjectEx", 3, waitOne);
const waitMany = (c) => waitFor(c, Array.from({ length: Math.min(c.d(0), 64) }, (_, i) => handleObject(c, c.m.ptr(c.n(1) + i * c.m.word))), Boolean(c.d(2)), c.d(3));
add(K, "WaitForMultipleObjects", 4, waitMany);
add(K, "WaitForMultipleObjectsEx", 5, waitMany);
add(K, "SignalObjectAndWait", 4, (c) => { const h = handleOf(c); if (h?.kind === "event") h.set = true; if (h?.kind === "semaphore") h.count++; return waitFor(c, [handleOf(c, 1)], false, c.d(2)); });
const registerWait = (c) => { c.m.putPtr(c.n(0), c.m.open({ kind: "event" })); return 1; };
add(K, "RegisterWaitForSingleObject", 6, registerWait);

export const sleepFor = (c, ms) => {
  if (ms >= 5000 && ms < 0xffffffff) c.pc.log("evasion", "Waited before doing more", `${Math.round(ms / 1000)} seconds, skipped here`, 1);
  c.wait(() => false, Math.max(ms, 0), () => 0);
};
add(K, "Sleep", 1, (c) => sleepFor(c, c.d(0)));
add(K, "SleepEx", 2, (c) => sleepFor(c, c.d(0)));
add(K, "SwitchToThread", 0, (c) => { c.later(c.m.threads.length > 1 ? 1 : 0); c.m.yield(); });
add(N, "NtYieldExecution", 0, (c) => { c.later(0); c.m.yield(); });
add(N, "NtDelayExecution", 2, (c) => sleepFor(c, Math.max(0, Number(-BigInt.asIntN(64, c.m.big(c.n(1)))) / 10000)));

const idOf = (c) => 0x1000 + c.thread.id * 4;
const section = (m, at) => (m.is64 ? { lock: at + 8, depth: at + 12, owner: at + 16 } : { lock: at + 4, depth: at + 8, owner: at + 12 });
const startSection = (c) => { c.m.write(c.n(0), new Uint8Array(c.m.is64 ? 40 : 24)); c.m.putPtr(c.n(0), -1); c.m.put32(section(c.m, c.n(0)).lock, -1); return c.name.startsWith("Rtl") ? 0 : 1; };
add(K, "InitializeCriticalSection", 1, startSection);
add(K, "InitializeCriticalSectionAndSpinCount", 2, startSection);
add(K, "InitializeCriticalSectionEx", 3, startSection);
add(N, "RtlInitializeCriticalSection", 1, startSection);
add(N, "RtlInitializeCriticalSectionAndSpinCount", 2, startSection);
const enterSection = (c) => {
  const { m } = c, at = section(m, c.n(0)), id = idOf(c), own = m.ptr(at.owner);
  const take = () => { m.putPtr(at.owner, id); m.put32(at.depth, m.u32(at.depth) + 1); return 0; };
  if (!own || own === id) return take();
  c.wait(() => !m.ptr(at.owner), INVALID_FILE, take);
  return undefined;
};
add(K, "EnterCriticalSection", 1, enterSection);
add(N, "RtlEnterCriticalSection", 1, enterSection);
const tryEnter = (c) => { const at = section(c.m, c.n(0)), own = c.m.ptr(at.owner); if (own && own !== idOf(c)) return 0; c.m.putPtr(at.owner, idOf(c)); c.m.put32(at.depth, c.m.u32(at.depth) + 1); return 1; };
add(K, "TryEnterCriticalSection", 1, tryEnter);
add(N, "RtlTryEnterCriticalSection", 1, tryEnter);
const leaveSection = (c) => { const at = section(c.m, c.n(0)), depth = c.m.u32(at.depth) - 1; c.m.put32(at.depth, Math.max(depth, 0)); if (depth <= 0) c.m.putPtr(at.owner, 0); return 0; };
add(K, "LeaveCriticalSection", 1, leaveSection);
add(N, "RtlLeaveCriticalSection", 1, leaveSection);
add(K, "DeleteCriticalSection", 1, () => 0);
add(N, "RtlDeleteCriticalSection", 1, () => 0);
add(K, "SetCriticalSectionSpinCount", 2, () => 0);
add(K, "InitializeSRWLock InitializeConditionVariable", 1, (c) => { c.m.putPtr(c.n(0), 0); return 0; });
const lockFree = (m, at, shared) => { const value = m.ptr(at); return !value || (shared && value !== 1); };
const lockTake = (m, at, shared) => m.putPtr(at, shared ? (m.ptr(at) || 1) + 16 : 1);
const acquire = (shared) => (c) => {
  const at = c.n(0), take = () => { lockTake(c.m, at, shared); return 0; };
  if (lockFree(c.m, at, shared)) return take();
  c.wait(() => lockFree(c.m, at, shared), INVALID_FILE, take);
  return undefined;
};
add(K, "AcquireSRWLockExclusive RtlAcquireSRWLockExclusive", 1, acquire(false));
add(K, "AcquireSRWLockShared RtlAcquireSRWLockShared", 1, acquire(true));
add(K, "TryAcquireSRWLockExclusive RtlTryAcquireSRWLockExclusive", 1, (c) => { if (!lockFree(c.m, c.n(0), false)) return 0; lockTake(c.m, c.n(0), false); return 1; });
add(K, "TryAcquireSRWLockShared", 1, (c) => { if (!lockFree(c.m, c.n(0), true)) return 0; lockTake(c.m, c.n(0), true); return 1; });
const releaseShared = (m, at) => { const value = m.ptr(at) - 16; m.putPtr(at, value > 16 ? value : 0); };
add(K, "ReleaseSRWLockExclusive RtlReleaseSRWLockExclusive", 1, (c) => { c.m.putPtr(c.n(0), 0); return 0; });
add(K, "ReleaseSRWLockShared RtlReleaseSRWLockShared", 1, (c) => { releaseShared(c.m, c.n(0)); return 0; });
const sleepers = (m, at) => { const table = (m.state.sleepers ??= new Map()); if (!table.has(at)) table.set(at, []); return table.get(at); };
const wakeSleepers = (all) => (c) => { const list = c.m.state.sleepers?.get(c.n(0)); if (list) for (const entry of all ? list.splice(0) : list.splice(0, 1)) entry.awake = true; return 0; };
add(K, "WakeConditionVariable RtlWakeConditionVariable WakeByAddressSingle RtlWakeAddressSingle", 1, wakeSleepers(false));
add(K, "WakeAllConditionVariable RtlWakeAllConditionVariable WakeByAddressAll RtlWakeAddressAll", 1, wakeSleepers(true));
const conditionWait = (c, free, release, take, milliseconds) => {
  const at = c.n(0), entry = { awake: false }, list = sleepers(c.m, at);
  list.push(entry);
  release();
  c.wait(() => entry.awake && free(), milliseconds, (late) => { const i = list.indexOf(entry); if (i >= 0) list.splice(i, 1); take(); return late && !entry.awake ? c.fail(1460) : 1; });
};
add(K, "SleepConditionVariableSRW", 4, (c) => { const at = c.n(1), shared = c.d(3) & 1; conditionWait(c, () => lockFree(c.m, at, shared), () => (shared ? releaseShared(c.m, at) : c.m.putPtr(at, 0)), () => lockTake(c.m, at, shared), c.d(2)); });
add(K, "SleepConditionVariableCS", 3, (c) => { const at = section(c.m, c.n(1)), id = idOf(c), depth = c.m.u32(at.depth); conditionWait(c, () => !c.m.ptr(at.owner), () => { c.m.putPtr(at.owner, 0); c.m.put32(at.depth, 0); }, () => { c.m.putPtr(at.owner, id); c.m.put32(at.depth, depth); }, c.d(2)); });
add(K, "WaitOnAddress RtlWaitOnAddress", 4, (c) => {
  const at = c.n(0), size = c.n(2), before = c.data(c.n(1), size), changed = () => c.m.read(at, size).some((b, i) => b !== before[i]);
  if (changed()) return 1;
  const entry = { awake: false }, list = sleepers(c.m, at);
  list.push(entry);
  const time = c.name.startsWith("Rtl") ? (c.n(3) ? Number(-BigInt.asIntN(64, c.m.big(c.n(3)))) / 10000 : INVALID_FILE) : c.d(3);
  c.wait(() => entry.awake || changed(), time, (late) => { const i = list.indexOf(entry); if (i >= 0) list.splice(i, 1); return c.name.startsWith("Rtl") ? (late && !entry.awake ? 0x102 : 0) : late && !entry.awake ? c.fail(1460) : 1; });
  return undefined;
});

const exact = (c, i) => (c.m.is64 ? c.big(i) : c.n(i));
add(K, "SetFileCompletionNotificationModes", 2, (c) => { const h = handleOf(c); if (h) h.quiet = Boolean(c.d(1) & 1); return 1; });
add(K, "CreateIoCompletionPort", 4, (c) => { const at = c.n(1) || c.m.open({ kind: "port", queue: [] }), h = handleOf(c); if (h && h.kind !== "port") { h.port = c.m.handles.get(at); h.key = exact(c, 2); } return at; });
add(K, "PostQueuedCompletionStatus", 4, (c) => { handleOf(c)?.queue?.push([exact(c, 2), exact(c, 3), c.d(1)]); return 1; });
const arrived = (c, port) => {
  const waiting = port?.packets ?? [], done = waiting.filter((p) => signaled(c, p.target));
  for (const p of done) { waiting.splice(waiting.indexOf(p), 1); claim(c, p.target); p.target = null; const entry = p.finish ? p.finish() : p.entry; if (entry) port.queue.push(entry); }
  return (port?.queue?.length ?? 0) > 0;
};
const waitAtPort = (c, port, milliseconds, take, late) => {
  if (arrived(c, port)) return take();
  if (!milliseconds) return late();
  const due = Math.min(...(port?.packets ?? []).map((p) => Math.max(0, (p.target.due ?? Infinity) - c.m.now())));
  c.wait(() => arrived(c, port), Math.min(milliseconds === INVALID_FILE ? Infinity : milliseconds, due), () => (arrived(c, port) ? take() : late()));
  return undefined;
};
add(K, "GetQueuedCompletionStatus", 5, (c) => {
  const port = handleOf(c), [size, key, overlapped] = [c.n(1), c.n(2), c.n(3)];
  return waitAtPort(c, port, c.d(4), () => { const [k, o, n] = port.queue.shift(); c.m.put32(size, n); c.m.putPtr(key, k); c.m.putPtr(overlapped, o); return 1; }, () => { c.m.putPtr(overlapped, 0); return c.fail(258); });
});
add(K, "GetQueuedCompletionStatusEx", 6, (c) => {
  const port = handleOf(c), [to, count, out] = [c.n(1), c.d(2), c.n(3)], w = c.m.word;
  return waitAtPort(c, port, c.d(4), () => { const list = port.queue.splice(0, count); list.forEach(([key, overlapped, size], i) => { c.m.putPtr(to + i * w * 4, key); c.m.putPtr(to + i * w * 4 + w, overlapped); c.m.putPtr(to + i * w * 4 + w * 2, 0); c.m.put32(to + i * w * 4 + w * 3, size); }); c.m.put32(out, list.length); return 1; }, () => c.fail(258));
});
add(N, "NtCreateWaitCompletionPacket", 3, (c) => { c.m.putPtr(c.n(0), c.m.open({ kind: "packet" })); return 0; });
add(N, "NtAssociateWaitCompletionPacket", 8, (c) => {
  const [packet, port, target] = [0, 1, 2].map((i) => handleOf(c, i));
  if (packet?.kind !== "packet" || port?.kind !== "port" || !target) return 0xc0000008;
  if (packet.target) return 0xc000000d;
  packet.target = target; packet.port = port; packet.entry = [exact(c, 3), exact(c, 4), c.d(6)];
  (port.packets ??= []).push(packet);
  if (c.n(7)) c.m.write(c.n(7), Uint8Array.of(signaled(c, target) ? 1 : 0));
  return 0;
});
add(N, "NtCancelWaitCompletionPacket", 2, (c) => {
  const packet = handleOf(c);
  if (packet?.kind !== "packet") return 0xc0000008;
  const { port, target } = packet, queued = port?.queue.indexOf(packet.entry) ?? -1;
  if (target) { port.packets.splice(port.packets.indexOf(packet), 1); packet.target = null; return 0; }
  if (queued < 0 || !(c.d(1) & 255)) return 0xc0000120;
  port.queue.splice(queued, 1);
  return 0;
});
add(K, "GetOverlappedResult", 4, (c) => { if (c.n(2)) c.m.put32(c.n(2), c.n(1) ? c.m.ptr(c.n(1) + c.m.word) : 0); return 1; });

export const startThread = (c, start, argument, idOut, flags = 0) => {
  const thread = c.m.spawn(start, argument, "thread", Boolean(flags & 4));
  if (!thread) return c.fail(8);
  if (idOut) c.m.put32(idOut, 0x1000 + thread.id * 4);
  return c.m.open({ kind: "thread", thread });
};
add(K, "CreateThread", 6, (c) => startThread(c, c.n(2), c.n(3), c.n(5), c.d(4)));
add(K, "ExitThread RtlExitUserThread", 1, (c) => { c.thread.exitCode = c.d(0); c.thread.done = true; c.later(0); });
const resumeThread = (c, h) => {
  if (h?.kind === "process-thread") { const child = childOf(h.process); if (child) release(child); if (h.touched) c.pc.log("injection", "Started code inside another program", h.command, 3); return 1; }
  if (!h?.thread) return 0;
  const before = h.thread.suspended;
  h.thread.suspended = Math.max(0, before - 1);
  return before;
};
add(K, "ResumeThread", 1, (c) => resumeThread(c, handleOf(c)));
add(N, "NtResumeThread NtAlertResumeThread", 2, (c) => { resumeThread(c, handleOf(c)); return 0; });
add(N, "NtResumeProcess", 1, (c) => { const h = handleOf(c), child = h?.kind === "process" ? childOf(h) : null; if (child) release(child); if (h?.touched) c.pc.log("injection", "Started code inside another program", h.name, 3); return 0; });
add(K, "SuspendThread Wow64SuspendThread", 1, (c) => { const { thread } = handleOf(c) ?? {}; if (!thread || thread === c.thread) return thread ? 0 : INVALID_FILE; return thread.suspended++; });
add(K, "TerminateThread", 2, (c) => { const h = handleOf(c); if (h?.thread) { h.thread.done = true; h.thread.exitCode = c.d(1); } return 1; });
add(K, "GetExitCodeThread", 2, (c) => { const t = handleOf(c)?.thread; c.m.put32(c.n(1), t ? (t.done ? t.exitCode : 259) : 0); return 1; });
add(K, "GetExitCodeProcess", 2, (c) => { const h = handleOf(c); c.m.put32(c.n(1), ownProcess(c) || h?.waiting || childOf(h) ? 259 : h?.child?.exitCode ?? h?.exitCode ?? 0); return 1; });
add(K, "OpenThread", 3, (c) => { const id = c.d(2), thread = c.m.threads[(id - 0x1000) / 4]; if (thread) return c.m.open({ kind: "thread", thread }); const p = PROCESSES.find((x) => x[1] + 4 === id); return p ? c.m.open({ kind: "process-thread", command: p[0] }) : c.fail(87); });
const threadContext = (c, set) => {
  const h = handleOf(c), size = c.m.is64 ? 0x4d0 : 0x2cc, { thread } = h ?? (isOwnThread(c.n(0)) ? { thread: c.thread } : {});
  if (h?.kind === "process-thread") {
    const child = childOf(h.process);
    if (child?.held) {
      if (set) { setFirstContext(child, c.m.read(c.n(1), size)); if (!h.own) c.pc.log("injection", "Changed what another program will run", h.command, 2); h.touched = true; } else c.m.write(c.n(1), firstContext(child).bytes);
      return 1;
    }
    if (set) { h.touched = true; c.pc.log("injection", "Changed what another program will run", h.command, 2); return 1; }
    const context = new Context(c.m.is64); context.set(context.sp, 0x14f000); context.set(c.m.is64 ? "RDX" : "EBX", 0x7ffd3000); c.m.write(c.n(1), context.bytes);
    return 1;
  }
  if (!thread) return c.fail(6);
  if (!set) {
    const context = thread === c.thread ? callerContext(c.m) : c.m.contextOf(thread), breakpoints = thread.breakpoints;
    if (breakpoints) context.bytes.set(breakpoints, c.m.is64 ? 0x48 : 4);
    context.view.setUint32(c.m.is64 ? 0x30 : 0, c.m.u32(c.n(1) + (c.m.is64 ? 0x30 : 0)), true);
    c.m.write(c.n(1), context.bytes);
    return 1;
  }
  const wanted = new Context(c.m.is64, c.m.read(c.n(1), size)), flags = wanted.view.getUint32(c.m.is64 ? 0x30 : 0, true);
  if (flags & 0x10) thread.breakpoints = wanted.bytes.slice(c.m.is64 ? 0x48 : 4, c.m.is64 ? 0x78 : 0x1c);
  if (thread !== c.thread && flags & 3) { const current = c.thread; c.m.leave(current); c.m.enter(thread); const { waiting } = thread; resume(c.m, wanted); if (waiting) thread.waiting = null; c.m.leave(thread); c.m.enter(current); }
  return 1;
};
add(K, "GetThreadContext Wow64GetThreadContext", 2, (c) => threadContext(c, false));
add(K, "SetThreadContext Wow64SetThreadContext", 2, (c) => threadContext(c, true));
add(N, "NtGetContextThread", 2, (c) => (threadContext(c, false) ? 0 : 0xc0000008));
add(N, "NtSetContextThread", 2, (c) => (threadContext(c, true) ? 0 : 0xc0000008));
export const leaveProcess = (c, i = 0) => { c.m.exitCode ??= c.d(i); saveOpenFiles(c.m); c.later(0); c.m.stop("finished"); };
add(K, "ExitProcess", 1, (c) => leaveProcess(c));
add(N, "RtlExitUserProcess", 1, (c) => leaveProcess(c));
const endProcess = (c) => { if (ownProcess(c) || (c.name.startsWith("Nt") && !c.n(0))) { leaveProcess(c, 1); return undefined; } const child = childOf(handleOf(c)); if (child) { child.exitCode = c.d(1); child.stop("finished"); return c.name.startsWith("Nt") ? 0 : 1; } c.pc.log("process", "Closed another program", handleOf(c)?.name ?? "", SECURITY_PROGRAM.test(handleOf(c)?.name ?? "") ? 3 : 2); return c.name.startsWith("Nt") ? 0 : 1; };
add(K, "TerminateProcess", 2, endProcess);
add(N, "NtTerminateProcess", 2, endProcess);
add(N, "NtTerminateThread", 2, (c) => { const h = handleOf(c); if (h?.thread && h.thread !== c.thread) { h.thread.done = true; return 0; } c.thread.done = true; c.later(0); return undefined; });

const frozenIsOrdinary = (c, target) => {
  const text = target.toLowerCase(), path = /^\s*"([^"]+)"/.exec(text)?.[1] ?? /^\s*(.+?\.exe)\b/.exec(text)?.[1] ?? "";
  if (!/^[a-z]:\\/.test(path) || /^c:\\(?:windows|program files)/.test(path)) return false;
  return c.pc.neighbours?.has(path) || !c.pc.files.has(path);
};
const startsItself = (c, command, application) => {
  const program = c.m.program.toLowerCase(), line = command.trimStart().toLowerCase(), rest = line.startsWith(`"${program}"`) ? "" : line.startsWith(program) ? line.slice(program.length) : null;
  return rest !== null ? !/^\S/.test(rest) : Boolean(application) && c.pc.normalize(application).toLowerCase() === program;
};
const NOT_KNOWN = 9009;
export const answerOf = (c, give) => {
  const answer = c.pc.answer;
  c.pc.answer = null;
  if (typeof answer?.out === "string" && answer.out) give(answer.out.replace(/\r?\n/g, "\r\n"), 1);
  if (typeof answer?.err === "string" && answer.err) give(answer.err.replace(/\r?\n/g, "\r\n"), 2);
  return answer?.code > 0 && answer.code !== NOT_KNOWN ? answer.code : 0;
};
export const launch = (c, command, suspended, options = {}) => {
  const own = startsItself(c, command, options.application), shown = command || options.application || "";
  c.pc.startWith = { ...options, suspended };
  c.pc.answer = null;
  let child = null;
  if (own) { c.pc.log("process", "Started itself again", shown, 0); child = c.pc.starter?.(options.line ?? command, c.pc.startWith) ?? null; } else { c.pc.run(command); child = c.pc.started; }
  c.pc.startWith = null;
  if (/(?:^|\s|\\)cmd(?:\.exe)?"?\s.*\b(?:del|erase)\b/i.test(command) && command.toLowerCase().includes(c.m.program.toLowerCase().split("\\").pop())) c.pc.log("evasion", "Tried to delete itself to hide its traces", command, 1);
  if (suspended && !own) c.pc.log("injection", "Started a program frozen, a common step before hiding code in it", command, frozenIsOrdinary(c, options.application || command) ? 1 : 2);
  const process = child ?? { kind: "process", name: command, id: 0x2222, exitCode: answerOf(c, (text, i) => {
    const to = c.m.handles.get((options.standard ?? (options.inherit ? c.m.standard : null))?.[i]);
    if (to?.kind === "pipe") writePipe(to, bytesOf(text)); else if (to?.kind === "file" && !to.quiet) putBytes(to, bytesOf(text));
  }) };
  process.own = own;
  return [process, suspended || child ? { kind: "process-thread", command, process, own } : { kind: "object" }];
};
const createProcess = (c, first) => {
  const w = c.m.word, application = c.n(first) ? c.s(first) : "", line = c.n(first + 1) ? c.s(first + 1) : "", flags = c.d(first + 5), startup = c.n(first + 8);
  const command = !application || line.toLowerCase().replace(/^"/, "").startsWith(application.toLowerCase()) ? line || application : [/\s/.test(application) ? `"${application}"` : application, line.replace(/^\s*(?:"[^"]*"|\S+)\s*/, "")].filter(Boolean).join(" ");
  const standard = startup && c.m.u32(startup + (w === 8 ? 60 : 44)) & 0x100 ? [0, 1, 2].map((i) => c.m.ptr(startup + (w === 8 ? 80 : 56) + i * w)) : null;
  const variables = c.n(first + 6) ? variablesFrom(c, c.n(first + 6), Boolean(flags & 0x400)) : undefined;
  const [process, thread] = launch(c, command, flags & 4, { application, line: line || `"${application}"`, inherit: Boolean(c.d(first + 4)), standard, variables, folder: c.n(first + 7) ? c.pc.normalize(c.s(first + 7)) : undefined }), info = c.n(first + 9);
  if (info) { c.m.putPtr(info, c.m.open(process)); c.m.putPtr(info + w, c.m.open(thread)); c.m.put32(info + w * 2, process.id); c.m.put32(info + w * 2 + 4, process.id + 1); }
  if (process.waiting) { c.wait(() => !process.waiting, INVALID_FILE, () => 1); return undefined; }
  return 1;
};
add(K, "CreateProcess*", 10, (c) => createProcess(c, 0));
add("advapi32.dll", "CreateProcessAsUser*", 11, (c) => createProcess(c, 1));
add(K, "CreateProcessInternal*", 12, (c) => createProcess(c, 1));
add("advapi32.dll", "CreateProcessWithTokenW", 9, (c) => { const command = [c.n(2) ? c.s(2) : "", c.n(3) ? c.s(3) : ""].filter(Boolean).join(" "); c.pc.run(command); const info = c.n(8); if (info) { c.m.putPtr(info, c.m.open({ kind: "process", name: command })); c.m.putPtr(info + c.m.word, c.m.open({ kind: "object" })); } return 1; });
add("advapi32.dll", "CreateProcessWithLogonW", 11, (c) => { c.pc.run([c.n(4) ? c.s(4) : "", c.n(5) ? c.s(5) : ""].filter(Boolean).join(" ")); return 1; });
add(K, "WinExec", 2, (c) => { c.pc.run(c.s(0, false)); return 33; });
export const PROCESSES = [["System", 4, 0], ["smss.exe", 0x180, 4], ["csrss.exe", 0x240, 0x230], ["winlogon.exe", 0x2a0, 0x230], ["services.exe", 0x2f0, 0x260], ["lsass.exe", 0x300, 0x260], ["svchost.exe", 0x3a0, 0x2f0], ["svchost.exe", 0x410, 0x2f0], ["MsMpEng.exe", 0xc00, 0x2f0], ["explorer.exe", 0x900, 0x8f0], ["RuntimeBroker.exe", 0x980, 0x3a0], ["chrome.exe", 0xa00, 0x900], ["chrome.exe", 0xa40, 0xa00], ["Discord.exe", 0xb00, 0x900], ["steam.exe", 0xb80, 0x900], ["notepad.exe", 0xd00, 0x900]];
export const processList = (c) => [...PROCESSES, ...(c.m.family?.machines ?? [c.m]).filter((m) => !m.ended).map((m) => [m.program.split("\\").pop(), m.id, m.parent?.id ?? 0x900])];
add(K, "CreateToolhelp32Snapshot", 2, (c) => { const kind = c.d(0); if (kind & 2) c.pc.log("info", "Listed running programs"); const own = !c.d(1) || c.d(1) === c.m.id; return c.m.open({ kind: "processes", at: 0, processes: processList(c), modules: own ? [[c.m.program, c.m.base, c.m.imageSize], ...c.m.loadOrder] : [], threads: [...c.m.threads.map((t) => [0x1000 + t.id * 4, c.m.id]), ...PROCESSES.map((p) => [p[1] + 4, p[1]])] }); });
const nextProcess = (c) => {
  const h = handleOf(c), p = (c.name.includes("First") && h ? (h.at = 0, h.processes[0]) : h?.processes?.[h.at]);
  if (!p) return c.fail(NO_MORE);
  h.at++;
  const to = c.n(1), w = c.m.word;
  c.m.put32(to + 8, p[1]);
  c.m.put32(to + (w === 8 ? 28 : 20), 4);
  c.m.put32(to + (w === 8 ? 32 : 24), p[2]);
  c.m.putString(to + (w === 8 ? 44 : 36), p[0], c.name.endsWith("W"));
  return 1;
};
add(K, "Process32First Process32Next Process32FirstW Process32NextW", 2, nextProcess);
add(K, "Module32First Module32Next Module32FirstW Module32NextW", 2, (c) => {
  const h = handleOf(c), item = h?.modules?.[c.name.includes("First") ? (h.place = 0) : ++h.place];
  if (!item) return c.fail(NO_MORE);
  const to = c.n(1), w = c.m.word, wide = c.name.endsWith("W"), base = w === 8 ? 24 : 20;
  c.m.put32(to + 8, c.m.id); c.m.putPtr(to + base, item[1]); c.m.put32(to + base + w, item[2]); c.m.putPtr(to + base + w * 2, item[1]);
  c.m.putString(to + base + w * 3, item[0].split("\\").pop(), wide); c.m.putString(to + base + w * 3 + (wide ? 512 : 256), item[0], wide);
  return 1;
});
add(K, "Thread32First Thread32Next", 2, (c) => { const h = handleOf(c), item = h?.threads?.[c.name.includes("First") ? (h.place = 0) : ++h.place]; if (!item) return c.fail(NO_MORE); c.m.put32(c.n(1) + 8, item[0]); c.m.put32(c.n(1) + 12, item[1]); return 1; });
add(K, "K32EnumProcesses EnumProcesses", 3, (c) => { c.pc.log("info", "Listed running programs"); const list = processList(c).slice(0, Math.floor(c.d(1) / 4)); list.forEach((p, i) => c.m.put32(c.n(0) + i * 4, p[1])); c.m.put32(c.n(2), list.length * 4); return 1; });
export const openProcess = (c, id) => { if (id === c.m.id) return c.m.open({ kind: "self", id }); const relative = c.m.family?.machines.find((m) => m.id === id); if (relative) return c.m.open(relative.process ?? { kind: "process", name: relative.program, id, child: relative, own: true }); const p = PROCESSES.find((x) => x[1] === id); return p ? c.m.open({ kind: "process", name: p[0], id }) : 0; };
add(K, "OpenProcess", 3, (c) => openProcess(c, c.d(2)) || c.fail(87));
export const processName = (c, i = 0) => (ownProcess(c, i) ? c.m.program : `C:\\Program Files\\${(handleOf(c, i)?.name ?? "app.exe").split("\\").pop()}`);
add(K, "QueryFullProcessImageName*", 4, (c) => { const path = processName(c); c.m.putString(c.n(2), path, c.wide); c.m.put32(c.n(3), path.length); return 1; });
add("psapi.dll", "GetProcessImageFileName*", 3, (c) => giveString(c, processName(c).replace(/^C:/, "\\Device\\HarddiskVolume3"), c.n(1), c.d(2)));
add("psapi.dll", "GetModuleBaseName* GetModuleFileNameEx*", 4, (c) => { const path = c.n(1) && ownProcess(c) ? [[c.m.program, c.m.base], ...c.m.loadOrder].find((x) => x[1] === c.n(1))?.[0] ?? processName(c) : processName(c); return giveString(c, c.name.includes("Base") ? path.split("\\").pop() : path, c.n(2), c.d(3)); });
for (const name of ["GetProcessImageFileName", "GetModuleBaseName", "GetModuleFileNameEx"]) for (const end of ["A", "W"]) { APIS[`K32${name}${end}`] = [APIS[name + end][0], (c) => { c.wide = end === "W"; c.name = c.name.slice(3); return APIS[name + end][1](c); }]; }
const enumModules = (c) => { const list = ownProcess(c) ? [c.m.base, ...c.m.loadOrder.map((x) => x[1])] : []; list.slice(0, Math.floor(c.d(2) / c.m.word)).forEach((base, i) => c.m.putPtr(c.n(1) + i * c.m.word, base)); c.m.put32(c.n(3), list.length * c.m.word); return list.length ? 1 : c.fail(5); };
add("psapi.dll", "EnumProcessModules K32EnumProcessModules", 4, enumModules);
add("psapi.dll", "EnumProcessModulesEx K32EnumProcessModulesEx", 5, enumModules);
add("psapi.dll", "GetModuleInformation K32GetModuleInformation", 4, (c) => { c.m.putPtr(c.n(2), c.n(1)); c.m.put32(c.n(2) + c.m.word, c.n(1) === c.m.base ? c.m.imageSize : 0x40000); c.m.putPtr(c.n(2) + c.m.word * 2, c.n(1)); return 1; });
add("psapi.dll", "GetProcessMemoryInfo K32GetProcessMemoryInfo", 3, (c) => { c.m.write(c.n(1) + 4, new Uint8Array(Math.min(c.d(2), 80) - 4)); for (let i = 1; i < 8; i++) c.m.putPtr(c.n(1) + c.m.word * i + (c.m.is64 ? 0 : 4), 20000000); return 1; });
add("psapi.dll", "EmptyWorkingSet K32EmptyWorkingSet", 1, () => 1);

export const injected = (c, h, size) => { h.touched = true; for (const other of c.m.handles.values()) if (other.kind === "process-thread" && other.process === h) other.touched = true; return size; };
export const shownName = (h) => h.name || "another program";
export const remoteAlloc = (c, h, size, protection, wanted = 0) => { if (!h.own) c.pc.log("injection", "Reserved memory inside another program", shownName(h), 2); const child = childOf(h); if (child) { const at = child.pages(size, wanted) || (wanted && child.region(wanted) ? wanted : 0); h.memory = at + 0x10000; return at; } if (wanted) return wanted; h.memory = (h.memory ?? 0x1f0000) + 0x10000; const at = h.memory; h.memory += Math.ceil(size / 0x10000) * 0x10000; return at; };
export const remoteWrite = (c, h, address, from, size) => {
  const child = childOf(h);
  if (child) { try { child.write(address, c.data(from, size)); } catch {} if (address <= child.base && address + size > child.base) child.rewritten = true; }
  if (h.own) return;
  c.pc.log("injection", "Wrote code into another program", shownName(h), 3);
  injected(c, h, size);
  c.m.keepRemote(shownName(h), c.data(from, size));
};
export const remoteStart = (c, h, target, argument) => { const child = childOf(h); if (child && target) { release(child); child.spawn(target, argument, "remote"); } if (!h?.own) c.pc.log("injection", "Started code inside another program", h ? shownName(h) : "", 3); };
const allocateIn = (c) => { if (ownProcess(c)) return allocatePages(c, c.n(1), c.n(2), c.d(3), c.d(4)) || c.fail(canAllocate(c.d(4)) ? 8 : 87); const h = handleOf(c); return h ? remoteAlloc(c, h, c.n(2), c.d(4), c.n(1)) : c.fail(6); };
add(K, "VirtualAllocEx", 5, allocateIn);
add(K, "VirtualAllocExNuma", 6, allocateIn);
add(K, "GetNumaHighestNodeNumber", 1, (c) => { c.m.put32(c.n(0), 0); return 1; });
add(K, "VirtualAlloc2", 7, (c) => (!c.n(0) || ownProcess(c) ? allocatePages(c, c.n(1), c.n(2), c.d(3), c.d(4)) : c.fail(6)));
add(K, "VirtualFreeEx", 4, (c) => (ownProcess(c) ? releasePages(c.m, c.n(1), c.d(3)) : 1));
add(K, "WriteProcessMemory", 5, (c) => {
  if (c.n(4)) c.m.putPtr(c.n(4), c.n(3));
  if (ownProcess(c)) { watchPatch(c, c.n(1), c.n(3), 0x40); c.m.write(c.n(1), c.data(c.n(2), c.n(3))); return 1; }
  const h = handleOf(c);
  if (!h) return c.fail(6);
  remoteWrite(c, h, c.n(1), c.n(2), c.n(3));
  return 1;
});
const SMALL_LOOK = 4096, SHELL = /^(?:explorer|svchost|sihost|taskhostw)\.exe$/i;
export const OTHER_PEB = 0x7ffd3000;
const OTHER_ROOM = 0x3000, OTHER_START = 0x1000, OTHER_TEXT = 0x1800;
export const startLine = (h) => { const name = shownName(h); return `"${/[\\/]/.test(name) ? name : `C:\\Windows\\System32\\${name}`}"`; };
const howItStarted = (c, h) => {
  const page = new Uint8Array(OTHER_ROOM), view = new DataView(page.buffer), w = c.m.word, big = w === 8, line = startLine(h), path = line.slice(1, -1), folder = path.replace(/[^\\]+$/, "");
  const point = (at, value) => (big ? view.setBigUint64(at, BigInt(value), true) : view.setUint32(at, value, true));
  let free = OTHER_TEXT;
  const text = (at, value) => { const data = c.m.encode(value, true); view.setUint16(at, data.length - 2, true); view.setUint16(at + 2, data.length, true); point(at + w, OTHER_PEB + free); page.set(data.subarray(0, OTHER_ROOM - free), free); free += data.length; };
  point(big ? 16 : 8, big ? 0x140000000 : 0x400000); point(big ? 32 : 16, OTHER_PEB + OTHER_START);
  view.setUint32(OTHER_START, 0x400, true); view.setUint32(OTHER_START + 4, 0x400, true); view.setUint32(OTHER_START + 8, 1, true);
  text(OTHER_START + (big ? 0x38 : 0x24), folder); text(OTHER_START + (big ? 0x60 : 0x38), path); text(OTHER_START + (big ? 0x70 : 0x40), line);
  point(OTHER_START + (big ? 0x80 : 0x48), OTHER_PEB + free);
  page.set(c.m.encode("SystemRoot=C:\\Windows\0\0", true).subarray(0, OTHER_ROOM - free), free);
  return page;
};
export const remoteRead = (c, h, to, size, address) => {
  const child = childOf(h);
  if (child) { c.m.write(to, child.tryRead(address, size)); return true; }
  if (address < 0x10000) return false;
  if (address >= OTHER_PEB && address + size <= OTHER_PEB + OTHER_ROOM) { c.pc.log("info", "Read how other programs were started"); c.m.write(to, howItStarted(c, h).subarray(address - OTHER_PEB, address - OTHER_PEB + size)); return true; }
  if (!h.own) c.pc.log("injection", "Read the memory of another program", shownName(h), size <= SMALL_LOOK && SHELL.test(shownName(h)) ? 1 : 2); c.m.write(to, new Uint8Array(Math.min(size, 0x100000)));
  return true;
};
add(K, "ReadProcessMemory", 5, (c) => {
  if (ownProcess(c)) { const data = c.m.tryRead(c.n(1), c.n(3)); c.m.write(c.n(2), data); if (c.n(4)) c.m.putPtr(c.n(4), data.length); return data.length === c.n(3) ? 1 : c.fail(299); }
  const h = handleOf(c);
  if (!h) return c.fail(6);
  if (!remoteRead(c, h, c.n(2), c.n(3), c.n(1))) { if (c.n(4)) c.m.putPtr(c.n(4), 0); return c.fail(299); }
  if (c.n(4)) c.m.putPtr(c.n(4), c.n(3));
  return 1;
});
add(K, "VirtualProtectEx", 5, (c) => { if (ownProcess(c)) return changeProtection(c, c.n(1), c.n(2), c.d(3), c.n(4)) ? 1 : c.fail(isProtection(c.d(3)) ? 487 : 87); if (c.n(4)) c.m.put32(c.n(4), 4); return 1; });
const remoteThread = (c) => { if (ownProcess(c)) return startThread(c, c.n(3), c.n(4), c.n(c.name.endsWith("Ex") ? 7 : 6), c.d(5)); remoteStart(c, handleOf(c), c.n(3), c.n(4)); return c.m.open({ kind: "object" }); };
add(K, "CreateRemoteThread", 7, remoteThread);
add(K, "CreateRemoteThreadEx", 8, remoteThread);
const queueCode = (c, place, target, argument) => {
  const h = c.m.handles.get(place), thread = h?.thread ?? (isOwnThread(place) ? c.thread : null);
  if (thread) return !!c.m.spawn(target, argument, "queued");
  if (!h) return false;
  childOf(h.process)?.spawn(target, argument, "queued");
  c.pc.log("injection", "Queued code inside another program", h.command ?? "", 3);
  return h.touched = true;
};
add(K, "QueueUserAPC", 3, (c) => (queueCode(c, c.n(1), c.n(0), c.n(2)) ? 1 : c.fail(6)));
add(K, "QueueUserAPC2", 4, (c) => (queueCode(c, c.n(1), c.n(0), c.n(2)) ? 1 : c.fail(6)));
add(N, "NtQueueApcThread", 5, (c) => (queueCode(c, c.n(0), c.n(1), c.n(2)) ? 0 : 0xc0000008));
add(N, "NtQueueApcThreadEx", 6, (c) => (queueCode(c, c.n(0), c.n(2), c.n(3)) ? 0 : 0xc0000008));
add(N, "NtQueueApcThreadEx2", 7, (c) => (queueCode(c, c.n(0), c.n(3), c.n(4)) ? 0 : 0xc0000008));
export const newPipe = (m) => { const pipe = { data: new Uint8Array() }; return [m.open({ kind: "pipe", end: "read", pipe, path: "pipe" }), m.open({ kind: "pipe", end: "write", pipe, path: "pipe" })]; };
const pipeOpen = (c, h) => { for (const m of c.m.family?.machines ?? [c.m]) if (!m.ended) for (const other of m.handles.values()) if (other.kind === "pipe" && (other.into ?? (other.end === "write" ? other.pipe : null)) === h.pipe) return true; return (c.m.family?.queue ?? []).some((q) => q.inherit); };
export const readPipe = (c, h, size, give) => {
  const take = () => { const part = h.pipe.data.subarray(0, size); h.pipe.data = h.pipe.data.slice(part.length); return give(part); };
  if (h.pipe.data.length || !pipeOpen(c, h)) return take();
  c.wait(() => h.pipe.data.length > 0 || !pipeOpen(c, h), INVALID_FILE, take);
  return undefined;
};
export const writePipe = (h, data) => { const to = h.into ?? h.pipe; to.data = joined(to.data, data); };
const pipesOf = (m) => ((m.state.named ??= new Map()).pipes ??= new Map());
add(K, "CreatePipe", 4, (c) => { newPipe(c.m).forEach((handle, i) => c.m.putPtr(c.n(i), handle)); return 1; });
export const serverPipe = () => ({ kind: "pipe", path: "pipe", end: "both", pipe: { data: new Uint8Array() }, into: { data: new Uint8Array() } });
export const clientPipe = (served) => ({ kind: "pipe", path: "pipe", end: "both", pipe: served.into, into: served.pipe });
add(K, "CreateNamedPipe*", 8, (c) => {
  const end = serverPipe(), pipes = pipesOf(c.m), key = c.s(0).toLowerCase();
  if (!pipes.has(key)) pipes.set(key, []);
  pipes.get(key).push(end);
  return c.m.open(end);
});
add(K, "ConnectNamedPipe", 2, () => 1);
add(K, "WaitNamedPipe*", 2, (c) => c.fail(NOT_FOUND));
add(K, "PeekNamedPipe", 6, (c) => { for (const i of [3, 4, 5]) if (c.n(i)) c.m.put32(c.n(i), 0); const h = handleOf(c); if (h?.kind !== "pipe") return 1; const n = h.pipe.data.length, part = h.pipe.data.subarray(0, c.d(2)); if (c.n(1)) c.m.write(c.n(1), part); if (c.n(3)) c.m.put32(c.n(3), part.length); if (c.n(4)) c.m.put32(c.n(4), n); return n || pipeOpen(c, h) ? 1 : c.fail(109); });
add(K, "DeviceIoControl", 8, (c) => c.fail(1));
add(K, "CreateJobObject*", 2, (c) => c.m.open({ kind: "object" }));
add(K, "QueryInformationJobObject", 5, (c) => c.fail(87));
add(K, "IsProcessInJob", 3, (c) => { c.m.put32(c.n(2), 0); return 1; });
add(K, "CreateActCtx*", 1, (c) => c.m.open({ kind: "activation" }));
returns(K, 1, [["DeactivateActCtx", 2]]);
add(K, "ActivateActCtx", 2, (c) => { c.m.putPtr(c.n(1), 1); return 1; });
add(K, "FindActCtxSectionString*", 5, () => 0);
const BASIC_CONTEXT = 1, RUN_LEVEL = 5;
add(K, "QueryActCtx*", 7, (c) => {
  const kind = c.d(3), size = kind === BASIC_CONTEXT ? c.m.word * 2 : kind === RUN_LEVEL ? 12 : 0;
  if (!size) return c.fail(87);
  if (c.n(6)) c.m.putPtr(c.n(6), size);
  if (!c.n(4) || c.d(5) < size) return c.fail(122);
  c.m.write(c.n(4), new Uint8Array(size));
  if (kind === RUN_LEVEL) c.m.put32(c.n(4) + 4, 1);
  return 1;
});
add(K, "GetCurrentActCtx", 1, (c) => { c.m.putPtr(c.n(0), 0); return 1; });
const ERRORS = { 2: "The system cannot find the file specified.", 3: "The system cannot find the path specified.", 5: "Access is denied.", 87: "The parameter is incorrect.", 126: "The specified module could not be found.", 127: "The specified procedure could not be found." };
add(K, "FormatMessage*", 7, (c) => {
  const flags = c.d(0);
  let text = `${ERRORS[c.d(2)] ?? "Unknown error"}\r\n`;
  if (flags & 0x400 && c.n(1)) { const list = c.n(6); text = c.s(1).replace(/%(\d)(?:!([^!]+)!)?/g, (_, n, kind) => { if (!list || flags & 0x200) return ""; const place = flags & 0x2000 ? list : c.m.ptr(list), value = c.m.ptr(place + (n - 1) * c.m.word); return !kind || /s/i.test(kind) ? c.text(value) : String(signed(value)); }).replace(/%n/g, "\r\n"); }
  if (flags & 0x100) c.m.putPtr(c.n(4), c.m.newString(text, c.wide)); else { if (c.d(5) <= text.length) return c.fail(122); c.m.putString(c.n(4), text, c.wide); }
  return text.length;
});
export const slicedText = (c, at, size, wide = true) => (signed(size) < 0 ? c.text(at, wide) : wide ? wideOf(c.data(at, signed(size) * 2)).split("\0")[0] : latin(c.data(at, signed(size))).split("\0")[0]);
const order = (a, b, ignore) => compare(ignore ? a.toLowerCase() : a, ignore ? b.toLowerCase() : b) + 2;
add(K, "CompareStringOrdinal", 5, (c) => order(slicedText(c, c.n(0), c.n(1)), slicedText(c, c.n(2), c.n(3)), c.n(4)));
add(K, "CompareStringEx", 9, (c) => order(slicedText(c, c.n(2), c.n(3)), slicedText(c, c.n(4), c.n(5)), c.d(1) & 0x10000001));
add(K, "CompareStringW", 6, (c) => order(slicedText(c, c.n(2), c.n(3)), slicedText(c, c.n(4), c.n(5)), c.d(1) & 1));
add(K, "CompareStringA", 6, (c) => order(slicedText(c, c.n(2), c.n(3), false), slicedText(c, c.n(4), c.n(5), false), c.d(1) & 1));
add(K, "FindStringOrdinal", 6, (c) => { const a = slicedText(c, c.n(1), c.n(2)), b = slicedText(c, c.n(3), c.n(4)); return c.n(5) ? a.toLowerCase().indexOf(b.toLowerCase()) : a.indexOf(b); });
add(K, "lstrlen*", 1, (c) => c.s(0).length);
add(K, "lstrcmpi*", 2, (c) => compare(c.s(0).toLowerCase(), c.s(1).toLowerCase()));
add(K, "lstrcmp*", 2, (c) => compare(c.s(0), c.s(1)));
add(K, "lstrcpy*", 2, (c) => { c.m.putString(c.n(0), c.s(1), c.wide); return c.n(0); });
add(K, "lstrcpyn*", 3, (c) => { c.m.putString(c.n(0), c.s(1).slice(0, Math.max(0, signed(c.d(2)) - 1)), c.wide); return c.n(0); });
add(K, "lstrcat*", 2, (c) => { c.m.putString(c.n(0), c.s(0) + c.s(1), c.wide); return c.n(0); });
add(K, "MulDiv", 3, (c) => { const d = signed(c.d(2)); return d ? Math.round((signed(c.d(0)) * signed(c.d(1))) / d) : INVALID; });
add(K, "InitOnceInitialize", 1, (c) => { c.m.putPtr(c.n(0), 0); return 0; });
add(K, "InitOnceBeginInitialize", 4, (c) => { const at = c.n(0), started = c.m.u32(at); c.m.put32(c.n(2), started ? 0 : 1); if (c.n(3)) c.m.putPtr(c.n(3), started ? c.m.state["once" + at] ?? 0 : 0); return 1; });
add(K, "InitOnceComplete", 3, (c) => { if (c.d(1) & 4) { c.m.put32(c.n(0), 0); return 1; } c.m.put32(c.n(0), 1); c.m.state["once" + c.n(0)] = c.n(2); return 1; });
add(K, "InitOnceExecuteOnce", 4, function* (c) {
  const [once, target, argument, out] = [0, 1, 2, 3].map((i) => c.n(i));
  if (c.m.u32(once)) { if (out) c.m.putPtr(out, c.m.state["once" + once] ?? 0); return 1; }
  c.m.put32(once, 1);
  const spare = out || c.m.alloc(16), done = yield { target, args: [once, argument, spare] };
  c.m.state["once" + once] = c.m.ptr(spare);
  return done ? 1 : 0;
});
export const localeValue = (c, type) => ({ 0x5c: c.m.world.locale, 0x59: c.m.world.locale.slice(0, 2), 0x5a: c.m.world.locale.slice(3), 0x1001: "English", 0x1002: "United States", 0x1004: "1252", 0xb: "437", 0xe: ".", 0xf: ",", 1: c.m.world.language.toString(16).padStart(4, "0"), 0x1f: "M/d/yyyy", 0x20: "dddd, MMMM d, yyyy", 0x1003: "h:mm:ss tt", 0x28: "AM", 0x29: "PM", 0x10: "3;0", 0xd: "1" }[type & 0xffff] ?? "1");
const localeInfo = (c) => {
  c.m.asked.add("locale");
  const type = c.d(1), room = signed(c.d(3)), wide = !c.name.endsWith("A");
  if (type & 0x20000000) { if (room) c.m.put32(c.n(2), (type & 0xffff) === 0x1004 ? 1252 : (type & 0xffff) === 0xb ? 437 : (type & 0xffff) === 1 ? c.m.world.language : 1); return 2; }
  const value = localeValue(c, type);
  if (!room) return value.length + 1;
  if (room <= value.length) return c.fail(122);
  c.m.putString(c.n(2), value, wide);
  return value.length + 1;
};
add(K, "GetLocaleInfoEx GetLocaleInfoW GetLocaleInfoA", 4, localeInfo);
add(K, "GetUserDefaultLocaleName GetSystemDefaultLocaleName", 2, (c) => { language(c); c.m.putString(c.n(0), c.m.world.locale, true); return 6; });
add(K, "LCIDToLocaleName", 4, (c) => { if (c.n(1)) c.m.putString(c.n(1), "en-US", true); return 6; });
add(K, "LocaleNameToLCID", 2, () => 0x409);
add(K, "IsValidLocaleName", 1, () => 1);
add(K, "AreFileApisANSI", 0, () => 1);
const PAGE_RANGES = [[37], [437], [500], [708], [720], [737], [775], [850], [852], [855], [857, 858], [860, 866], [869, 870], [874, 875], [932], [936], [949, 950], [1026], [1047], [1140, 1149], [1250, 1258], [1361], [10000, 10008], [10010], [10017], [10021], [10029], [10079], [10081, 10082], [20000, 20005], [20105, 20108], [20127], [20261], [20269], [20273], [20277, 20278], [20280], [20284, 20285], [20290], [20297], [20420], [20423, 20424], [20833], [20838], [20866], [20871], [20880], [20905], [20924], [20932], [20936], [20949], [21025], [21027], [21866], [28591, 28599], [28603], [28605], [38598], [50220, 50222], [50225], [50227], [50229], [51949], [52936], [54936], [57002, 57011], [65000, 65001]];
add(K, "IsValidCodePage", 1, (c) => Number(PAGE_RANGES.some(([from, to = from]) => c.d(0) >= from && c.d(0) <= to)));
add(K, "IsValidLocale", 2, () => 1);
add(K, "ResolveLocaleName", 3, (c) => { if (c.n(1)) c.m.putString(c.n(1), "en-US", true); return 6; });
const dateText = (c, at, time) => { const d = at ? Array.from({ length: 8 }, (_, i) => c.m.u16(at + i * 2)) : [...new Uint16Array(systemTime(dateOf(c.m)).buffer)]; return time ? `${d[4] % 12 || 12}:${String(d[5]).padStart(2, "0")}:${String(d[6]).padStart(2, "0")} ${d[4] < 12 ? "AM" : "PM"}` : `${d[1]}/${d[3]}/${d[0]}`; };
const giveDate = (c, value, to, room) => { if (!signed(room)) return value.length + 1; if (signed(room) <= value.length) return c.fail(122); c.m.putString(to, value, !c.name.endsWith("A")); return value.length + 1; };
add(K, "GetDateFormatEx", 7, (c) => giveDate(c, dateText(c, c.n(2), false), c.n(4), c.n(5)));
add(K, "GetTimeFormatEx", 6, (c) => giveDate(c, dateText(c, c.n(2), true), c.n(4), c.n(5)));
add(K, "GetDateFormat*", 6, (c) => giveDate(c, dateText(c, c.n(2), false), c.n(4), c.n(5)));
add(K, "GetTimeFormat*", 6, (c) => giveDate(c, dateText(c, c.n(2), true), c.n(4), c.n(5)));
add(K, "GetNumberFormat*", 6, (c) => giveDate(c, c.s(2), c.n(4), c.n(5)));
const preferred = (c) => { c.m.asked.add("locale"); const value = c.m.encode(`${c.m.world.locale}\0\0`, true, false), room = c.m.u32(c.n(3)); c.m.put32(c.n(1), 1); c.m.put32(c.n(3), value.length / 2); if (c.n(2)) { if (room < value.length / 2) return c.fail(122); c.m.write(c.n(2), value); } return 1; };
add(K, "GetUserPreferredUILanguages GetSystemPreferredUILanguages GetThreadPreferredUILanguages", 4, preferred);
add(K, "SetThreadPreferredUILanguages SetProcessPreferredUILanguages", 3, (c) => { if (c.n(2)) c.m.put32(c.n(2), 0); return 1; });
const callWithText = (text, wide) => function* (c) { const target = c.n(0); yield { target, args: [c.m.newString(text(c), wide ?? c.wide), 0, 0] }; return 1; };
add(K, "EnumSystemLocalesEx", 4, function* (c) { const [target, , argument] = [c.n(0), 0, c.n(2)]; yield { target, args: [c.m.newString("en-US", true), 1, argument] }; return 1; });
add(K, "EnumSystemLocales*", 2, callWithText(() => "00000409"));
add(K, "EnumUILanguages*", 3, callWithText(() => "0409"));
add(K, "EnumSystemCodePages*", 2, callWithText(() => "1252"));
add(K, "EnumSystemGeoID", 3, function* (c) { yield { target: c.n(2), args: [244] }; return 1; });
add(K, "EnumCalendarInfo* EnumCalendarInfoEx*", 4, callWithText(() => "1"));
add(K, "EnumTimeFormats* EnumDateFormats* EnumDateFormatsEx*", 3, callWithText(() => "h:mm:ss tt"));
add(K, "IsNLSDefinedString", 5, () => 1);
add(K, "GetNLSVersion", 3, (c) => { c.m.put32(c.n(2) + 4, 1); return 1; });
add(K, "GetNLSVersionEx", 3, (c) => { c.m.put32(c.n(2) + 4, 1); return 1; });
add(K, "NormalizeString", 5, (c) => { const v = slicedText(c, c.n(1), c.n(2)); if (c.d(4)) c.m.putString(c.n(3), v, true); return v.length + 1; });

const atomic = (names, change) => add(K, names, 2, (c) => { const old = c.m.u32(c.n(0)) | 0, next = change(old, c.n(1) | 0); c.m.put32(c.n(0), next.value); return next.gives; });
add(K, "InterlockedIncrement", 1, (c) => { const v = (c.m.u32(c.n(0)) + 1) | 0; c.m.put32(c.n(0), v); return v; });
add(K, "InterlockedDecrement", 1, (c) => { const v = (c.m.u32(c.n(0)) - 1) | 0; c.m.put32(c.n(0), v); return v; });
atomic("InterlockedExchange", (old, value) => ({ value, gives: old }));
atomic("InterlockedExchangeAdd", (old, value) => ({ value: (old + value) | 0, gives: old }));
add(K, "InterlockedCompareExchange", 3, (c) => { const old = c.m.u32(c.n(0)); if (old === c.d(2)) c.m.put32(c.n(0), c.d(1)); return old; });
add(K, "InterlockedCompareExchange64", 5, (c) => { const old = c.m.big(c.n(0)), expected = BigInt(c.d(3)) | (BigInt(c.d(4)) << 32n); if (old === expected) c.m.put64(c.n(0), BigInt(c.d(1)) | (BigInt(c.d(2)) << 32n)); return long(c, old); });
add(K, "InterlockedPushEntrySList RtlInterlockedPushEntrySList", 2, (c) => { const lists = (c.m.state.lists ??= new Map()), list = lists.get(c.n(0)) ?? []; const first = list.at(-1) ?? 0; c.m.putPtr(c.n(1), first); list.push(c.n(1)); lists.set(c.n(0), list); return first; });
add(K, "InterlockedPopEntrySList RtlInterlockedPopEntrySList", 1, (c) => c.m.state.lists?.get(c.n(0))?.pop() ?? 0);
add(K, "InterlockedFlushSList RtlInterlockedFlushSList", 1, (c) => { const list = c.m.state.lists?.get(c.n(0)); const first = list?.at(-1) ?? 0; c.m.state.lists?.delete(c.n(0)); return first; });
add(K, "QueryDepthSList RtlQueryDepthSList", 1, (c) => c.m.state.lists?.get(c.n(0))?.length ?? 0);
add(N, "RtlInitializeSListHead", 1, () => 0);

const work = (c, target, argument) => { const at = c.m.alloc(32); (c.m.state.work ??= new Map()).set(at, { target, argument }); return at; };
add(K, "CreateThreadpoolWork CreateThreadpoolTimer CreateThreadpoolWait", 3, (c) => work(c, c.n(0), c.n(1)));
add(K, "CreateThreadpool", 1, (c) => c.m.alloc(32));
add(K, "SetThreadpoolThreadMaximum", 2, () => 0);
add(K, "SetThreadpoolThreadMinimum", 2, () => 1);
add(K, "CreateThreadpoolCleanupGroup", 0, (c) => c.m.alloc(32));
add(K, "CloseThreadpoolCleanupGroupMembers", 3, () => 0);
add(K, "SubmitThreadpoolWork", 1, function* (c) { const at = c.n(0), item = c.m.state.work?.get(at); if (item) yield { target: item.target, args: [c.m.alloc(32), item.argument, at] }; return 0; });
add(K, "TrySubmitThreadpoolCallback", 3, function* (c) { yield { target: c.n(0), args: [c.m.alloc(32), c.n(1)] }; return 1; });
add(K, "SetThreadpoolTimer", 4, function* (c) { const at = c.n(0), item = c.m.state.work?.get(at); if (item && c.n(1) && !item.ran) { item.ran = true; yield { target: item.target, args: [c.m.alloc(32), item.argument, at] }; } return 0; });
add(K, "FreeLibraryWhenCallbackReturns SetEventWhenCallbackReturns", 2, () => 0);
add(K, "CallbackMayRunLong", 1, () => 1);
add(K, "QueueUserWorkItem", 3, (c) => (c.m.spawn(c.n(0), c.n(1), "work") ? 1 : 0));
add(K, "CreateTimerQueue", 0, (c) => c.m.open({ kind: "object" }));
add(K, "CreateTimerQueueTimer", 7, function* (c) { const [out, target, argument] = [c.n(0), c.n(2), c.n(3)]; c.m.putPtr(out, c.m.open({ kind: "object" })); yield { target, args: [argument, 1] }; return 1; });
add(K, "ConvertThreadToFiber", 1, (c) => { const at = c.m.alloc(256); (c.m.state.fibers ??= new Map()).set(at, {}); c.thread.fiber = at; c.m.putPtr(at, c.n(0)); c.m.putPtr(c.thread.teb + c.m.word * 4, at); return at; });
add(K, "ConvertThreadToFiberEx", 2, (c) => APIS.ConvertThreadToFiber[1](c));
const makeFiber = (c, start, argument) => {
  const at = c.m.alloc(256), stack = c.m.pages(0x40000), context = capture(c.m);
  let sp = stack + 0x3f000 - (c.m.is64 ? 0x28 : 8);
  c.m.putPtr(sp, c.m.threadReturn);
  if (!c.m.is64) c.m.putPtr(sp + 4, argument); else context.set("RCX", argument);
  context.set(context.sp, sp); context.set(context.ip, start);
  c.m.putPtr(at, argument);
  (c.m.state.fibers ??= new Map()).set(at, { context, callbacks: [] });
  return at;
};
add(K, "CreateFiber", 3, (c) => makeFiber(c, c.n(1), c.n(2)));
add(K, "CreateFiberEx", 5, (c) => makeFiber(c, c.n(3), c.n(4)));
add(K, "DeleteFiber", 1, () => 0);
add(K, "IsThreadAFiber", 0, (c) => (c.thread.fiber ? 1 : 0));
add(K, "SwitchToFiber", 1, (c) => { const wanted = c.n(0), next = c.m.state.fibers?.get(wanted); if (!next?.context) return 0; const own = c.m.state.fibers.get(c.thread.fiber); if (own) { own.context = callerContext(c.m); own.callbacks = c.thread.callbacks; } c.thread.callbacks = []; resume(c.m, next.context); c.thread.callbacks = next.callbacks ?? []; c.thread.fiber = wanted; c.m.putPtr(c.thread.teb + c.m.word * 4, wanted); return undefined; });

const STARTERS = /^(?:DllRegisterServer|DllInstall|ServiceMain|SvchostPushServiceGlobals|Control_RunDLL|\w*(?:start|run|main|init|install|entry|launch|exec|load|inject|update|test|go)\w*)$/i;
const NEVER = /^(?:DllMain|_DllMain\S*|DllCanUnloadNow|DllGetClassObject|DllUnregisterServer|\w*(?:uninstall|unload|cleanup|shutdown|free|destroy)\w*)$/i;
const exportsToStart = (m) => {
  const { exports } = m.pe, wanted = m.options.wanted;
  if (wanted) return [/^#\d+$/.test(wanted) ? Number(wanted.slice(1)) : wanted];
  const named = exports.filter((name) => name && !NEVER.test(name)), likely = named.filter((name) => STARTERS.test(name));
  if (named.length > 40) return likely.slice(0, 8);
  if (named.length) return [...new Set([...likely, ...named.filter((name) => !name.startsWith("?")), ...named])].slice(0, 16);
  return m.directory(0) ? [1, 2, 3, 4] : [];
};
add(K, "StartGivenLibrary", 0, function* (c) {
  const { m } = c;
  m.state.exports = exportsToStart(m);
  if (m.entry) yield { target: m.base + m.entry, args: [m.base, 1, 1] };
  return 1;
});
const exportStart = (m, name) => {
  try { return m.ownExport(name) || (typeof name === "string" && [`${name}W`, `${name}A`].map((n) => m.ownExport(n)).find(Boolean)); } catch { return 0; }
};
add(K, "StartNextExport", 0, (c) => {
  const { m } = c, again = m.address("StartNextExport");
  while (m.state.exports.length) {
    const name = m.state.exports.shift(), target = exportStart(m, name);
    const section = target && m.sectionAt(target - m.base);
    if (!section?.executable || (m.state.begun ??= new Set()).has(target)) continue;
    m.state.begun.add(target);
    const wide = typeof name === "string" && !m.pe.exports.includes(name) && m.pe.exports.includes(`${name}W`);
    const line = m.newString(m.options.words ?? "", wide), thread = m.spawn(target, 0, "library");
    if (!thread) break;
    thread.probing = true;
    thread.start.more = [m.base, line, 1];
    if (!m.is64) thread.start.more.forEach((value, i) => m.putPtr(thread.start.sp + 8 + i * 4, value));
    (m.started ??= []).push(name);
    c.thread.waiting = { ready: () => thread.done, until: m.now() + 5000, wake: () => m.setReg(m.ip, again) };
    m.yield();
    return undefined;
  }
  c.thread.done = true;
  return 0;
});
