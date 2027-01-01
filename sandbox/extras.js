import "./system.js";
import { APIS, INVALID, INVALID_FILE, add, atoms, handleOf, returns, signed, steady, wideOf } from "./api.js";
import { environment, fileTime, sleepFor } from "./kernel.js";
import { SIGNATURES } from "./signatures.js";

const K = "kernel32.dll", N = "ntdll.dll", M = "msvcrt.dll", D = "dbghelp.dll", R = "combase.dll", PC = "kernelbase.dll";
const crt = (names, handler) => add(M, names, 0, handler, "c");
const LONG = 0x80070000;

const counted = (c, at) => (at ? c.m.string(c.m.ptr(at + c.m.word), true, c.m.u16(at) / 2) : "");
const giveCounted = (c, at, value) => { c.m.put32(at, (value.length * 2) | ((value.length * 2 + 2) << 16)); c.m.putPtr(at + c.m.word, c.m.newString(value, true)); };
const giveBytes = (c, value, to, size) => { if (size < value.length * 2 + 2) return value.length * 2 + 2; c.m.putString(to, value, true); return value.length * 2; };
add(N, "RtlGetFullPathName_U", 4, (c) => { const path = c.pc.normalize(c.s(0, true)), size = giveBytes(c, path, c.n(2), c.d(1)); if (c.n(3)) c.m.putPtr(c.n(3), c.n(2) + (path.lastIndexOf("\\") + 1) * 2); return size; });
add(N, "RtlGetCurrentDirectory_U", 2, (c) => giveBytes(c, `${c.m.state.folder ?? c.m.program.replace(/\\[^\\]+$/, "")}\\`, c.n(1), c.d(0)));
add(N, "RtlSetCurrentDirectory_U", 1, (c) => { c.m.state.folder = c.pc.normalize(counted(c, c.n(0))); return 0; });
add(N, "RtlDosPathNameToNtPathName_U_WithStatus", 4, (c) => { giveCounted(c, c.n(1), `\\??\\${c.pc.normalize(c.s(0, true))}`); return 0; });
add(N, "RtlDosPathNameToRelativeNtPathName_U", 4, (c) => { giveCounted(c, c.n(1), `\\??\\${c.pc.normalize(c.s(0, true))}`); if (c.n(3)) c.m.write(c.n(3), new Uint8Array(c.m.word * 4)); return 1; });
add(N, "RtlCompareUnicodeString", 3, (c) => { let a = counted(c, c.n(0)), b = counted(c, c.n(1)); if (c.d(2) & 255) { a = a.toUpperCase(); b = b.toUpperCase(); } return a === b ? 0 : a < b ? -1 : 1; });
add(N, "RtlFormatCurrentUserKeyPath", 1, (c) => { giveCounted(c, c.n(0), "\\Registry\\User\\S-1-5-21-1000-1000-1000-1001"); return 0; });
add(N, "RtlQueryEnvironmentVariable_U", 3, (c) => { const value = environment(c, counted(c, c.n(1))); if (value === undefined || value === null) return 0xc0000100; const room = c.m.u16(c.n(2) + 2); c.m.put16(c.n(2), value.length * 2); if (room < value.length * 2 + 2) return 0xc0000023; c.m.putString(c.m.ptr(c.n(2) + c.m.word), value, true); return 0; });
add(N, "RtlUnicodeStringToAnsiString", 3, (c) => { const text = counted(c, c.n(1)), to = c.d(2) & 255 ? c.m.newString(text, false) : c.m.ptr(c.n(0) + c.m.word); if (!(c.d(2) & 255)) c.m.putString(to, text, false); c.m.put32(c.n(0), text.length | ((text.length + 1) << 16)); c.m.putPtr(c.n(0) + c.m.word, to); return 0; });
add(N, "RtlUnicodeToMultiByteN RtlUnicodeToUTF8N", 5, (c) => { const text = c.m.string(c.n(3), true, c.d(4) / 2), data = c.m.encode(text, false, false).subarray(0, c.d(1)); c.m.write(c.n(0), data); if (c.n(2)) c.m.put32(c.n(2), data.length); return 0; });
add(N, "RtlMultiByteToUnicodeN RtlUTF8ToUnicodeN", 5, (c) => { const data = c.m.encode(new TextDecoder().decode(c.data(c.n(3), c.d(4))), true, false).subarray(0, c.d(1)); c.m.write(c.n(0), data); if (c.n(2)) c.m.put32(c.n(2), data.length); return 0; });
returns(N, 0, [["RtlDllShutdownInProgress RtlIsThreadWithinLoaderCallout", 0], ["RtlDisownModuleHeapAllocation", 2], ["RtlReleaseRelativeName", 1], ["RtlInitializeResource RtlReleaseResource RtlDeleteResource", 1], ["RtlQueryFeatureConfiguration", 4], ["RtlRegisterFeatureConfigurationChangeNotification", 4], ["NtSetEaFile", 4], ["RtlSetThreadErrorMode", 2]]);
add(N, "RtlAcquireResourceExclusive RtlAcquireResourceShared", 2, () => 1);
const NAME_AT = { 1: 64, 2: 68, 3: 94, 12: 12, 37: 104, 38: 80 };
const giveFolder = (c, h, { to, room, kind, single, mask, again }) => {
  const start = NAME_AT[kind];
  if (!h?.path || !start) return { status: 0xc000000d };
  if (!h.listing || again) { h.listing = c.pc.list(`${h.path.replace(/^\\\?\?\\/, "")}\\${mask || "*"}`); h.place = 0; }
  if (h.place >= h.listing.length) return { status: h.place ? 0x80000006 : 0xc000000f };
  let at = 0, last = -1;
  while (h.place < h.listing.length) {
    const entry = h.listing[h.place], size = start + entry.name.length * 2;
    if (at + size > room) break;
    c.m.write(to + at, new Uint8Array(size));
    if (kind === 12) c.m.put32(to + at + 8, entry.name.length * 2);
    else { for (const time of [8, 16, 24, 32]) c.m.put64(to + at + time, 134000000000000000n); c.m.put64(to + at + 40, entry.size); c.m.put64(to + at + 48, entry.size); c.m.put32(to + at + 56, entry.directory ? 16 : 32); c.m.put32(to + at + 60, entry.name.length * 2); }
    c.m.write(to + at + start, c.m.encode(entry.name, true, false));
    if (last >= 0) c.m.put32(to + last, at - last);
    last = at; at = Math.ceil((at + size) / 8) * 8; h.place++;
    if (single) break;
  }
  return { status: last < 0 ? 0x80000005 : 0, used: at };
};
add(N, "NtQueryDirectoryFile", 11, (c) => {
  const { status, used } = giveFolder(c, handleOf(c), { to: c.n(5), room: c.d(6), kind: c.d(7), single: c.d(8) & 255, mask: counted(c, c.n(9)), again: c.d(10) & 255 });
  if (!status && c.n(4)) { c.m.putPtr(c.n(4), 0); c.m.putPtr(c.n(4) + c.m.word, used); }
  return status;
});
const FOLDER_KINDS = { 10: [37, false], 11: [37, true], 14: [2, false], 15: [2, true] }, fileDetails = APIS.GetFileInformationByHandleEx[1];
add(K, "GetFileInformationByHandleEx", 4, (c) => {
  const [kind, again] = FOLDER_KINDS[c.d(1)] ?? [];
  if (!kind) return fileDetails(c);
  const { status } = giveFolder(c, handleOf(c), { to: c.n(2), room: c.d(3), kind, again });
  return status ? c.fail(status === 0x80000006 || status === 0xc000000f ? 18 : status === 0x80000005 ? 234 : 87) : 1;
});
add(K, "GetVolumeInformationByHandleW", 8, (c) => { if (c.n(1) && c.d(2) > 7) c.m.putString(c.n(1), "Windows", true); [0x1a2b3c4d, 255, 255].forEach((value, i) => { if (c.n(3 + i)) c.m.put32(c.n(3 + i), value); }); if (c.n(6) && c.d(7) > 4) c.m.putString(c.n(6), "NTFS", true); return 1; });

add(K, "InitializeProcThreadAttributeList", 4, (c) => { const size = 48 + c.d(1) * 24; const room = c.n(3) ? c.m.ptr(c.n(3)) : 0; if (c.n(3)) c.m.putPtr(c.n(3), size); return c.n(0) && room >= size ? 1 : c.fail(122); });
add(K, "UpdateProcThreadAttribute", 7, (c) => { if (c.d(2) === 0x20000) c.pc.log("evasion", "Pretended that another program started it", "", 1); return 1; });
returns(K, 0, [["DeleteProcThreadAttributeList", 1], ["GetThreadIdealProcessorEx", 2], ["DecryptFile*", 2]]);
add(K, "ApiSetQueryApiSetPresence", 2, (c) => { c.m.write(c.n(1), Uint8Array.of(0)); return 0; });
add(K, "ApiSetQueryApiSetPresenceEx", 3, (c) => { for (const i of [1, 2]) c.m.write(c.n(i), Uint8Array.of(0)); return 0; });
add(K, "SetHandleCount", 1, (c) => c.d(0));
add(K, "GetCurrentThreadStackLimits", 2, (c) => { const { teb } = c.thread; c.m.putPtr(c.n(0), c.m.ptr(teb + c.m.word * 2)); c.m.putPtr(c.n(1), c.m.ptr(teb + c.m.word)); return 0; });
add(K, "GetThreadPriorityBoost GetProcessPriorityBoost", 2, (c) => { c.m.put32(c.n(1), 0); return 1; });
add(K, "QueryThreadCycleTime QueryProcessCycleTime", 2, (c) => { c.m.put64(c.n(1), Math.floor(c.m.askTime() * 3600000)); return 1; });
add(K, "CreateHardLink*", 3, (c) => (c.pc.copy(c.s(1), c.s(0)) ? 1 : c.fail(2)));
add(K, "CreateSymbolicLink*", 3, (c) => c.fail(1314));
add(K, "K32QueryWorkingSetEx QueryWorkingSetEx", 3, () => 1);
add(K, "GetNamedPipeHandleState*", 7, () => 1);
add(K, "GetNamedPipeInfo", 5, () => 1);
add(K, "GetPrivateProfileString*", 6, (c) => {
  const file = iniFile(c, 5);
  if (!c.n(0)) return giveList(c, c.n(3), c.d(4), iniSections(file).map((one) => one.name));
  if (!c.n(1)) return giveList(c, c.n(3), c.d(4), (iniSection(file, c.s(0))?.lines ?? []).map(([name]) => name));
  const value = (iniValue(file, c.s(0), c.s(1)) ?? (c.n(2) ? c.s(2) : "")).slice(0, Math.max(0, c.d(4) - 1));
  if (c.d(4)) c.m.putString(c.n(3), value, c.wide);
  return value.length;
});
add(K, "GetPrivateProfileInt*", 4, (c) => { const file = c.n(3) ? c.pc.lookup(c.s(3)) : null; return parseInt(iniValue(file, c.s(0), c.s(1)), 10) || c.d(2); });
add(K, "WritePrivateProfileString*", 4, (c) => {
  if (!c.n(3) || !c.n(0)) return 1;
  const path = c.s(3), before = c.pc.lookup(path), lines = iniText(before).split(/\r?\n/), section = c.s(0);
  const start = lines.findIndex((line) => sameName(/^\s*\[([^\]]*)/.exec(line)?.[1].trim() ?? "\0", section));
  let end = start < 0 ? -1 : lines.findIndex((line, i) => i > start && /^\s*\[/.test(line));
  if (end < 0) end = lines.length;
  if (!c.n(1)) { if (start >= 0) lines.splice(start, end - start); }
  else {
    const key = c.s(1), text = c.n(2) ? [`${key}=${c.s(2)}`] : [], at = start < 0 ? -1 : lines.findIndex((line, i) => i > start && i < end && sameName(line.split("=")[0].trim(), key));
    while (end > start + 1 && !lines[end - 1]?.trim()) end--;
    if (at >= 0) lines.splice(at, 1, ...text);
    else if (start >= 0) lines.splice(end, 0, ...text);
    else if (text.length) { while (lines.length && !lines.at(-1).trim()) lines.pop(); lines.push(`[${section}]`, ...text, ""); }
  }
  c.pc.write(path, c.m.encode(lines.join("\r\n"), false, false));
  return 1;
});
const iniText = (file) => { const d = file?.data; return !d ? "" : d[0] === 0xff && d[1] === 0xfe ? wideOf(d.subarray(2)) : new TextDecoder().decode(d); };
const iniSections = (file) => {
  const sections = [];
  for (const raw of iniText(file).split(/\r?\n/)) {
    const line = raw.trim(), head = /^\[([^\]]*)\]?/.exec(line), at = line.indexOf("=");
    if (head) sections.push({ name: head[1].trim(), lines: [] });
    else if (line && line[0] !== ";") sections.at(-1)?.lines.push(at < 0 ? [line, null] : [line.slice(0, at).trim(), line.slice(at + 1).trim()]);
  }
  return sections;
};
const sameName = (one, two) => one.toLowerCase() === two.toLowerCase();
const iniSection = (file, name) => iniSections(file).find((one) => sameName(one.name, name));
const iniValue = (file, section, key) => iniSection(file, section)?.lines.find(([name, value]) => value !== null && sameName(name, key))?.[1]?.replace(/^(["'])(.*)\1$/, "$2") ?? null;
const iniFile = (c, i) => { const file = c.n(i) ? c.pc.lookup(c.s(i)) : null; if (file?.decoy) c.pc.open(file); return file; };
const giveList = (c, at, room, list) => {
  if (!room) return 0;
  const text = list.map((one) => `${one}\0`).join(""), cut = text.length + 1 > room, given = cut ? text.slice(0, Math.max(0, room - 2)) : text;
  c.m.putString(at, cut ? `${given}\0` : given, c.wide);
  return cut ? Math.max(0, room - 2) : given.length;
};
add(K, "GetPrivateProfileSectionNames*", 3, (c) => giveList(c, c.n(0), c.d(1), iniSections(iniFile(c, 2)).map((one) => one.name)));
add(K, "GetPrivateProfileSection*", 4, (c) => giveList(c, c.n(1), c.d(2), (iniSection(iniFile(c, 3), c.s(0))?.lines ?? []).map(([name, value]) => (value === null ? name : `${name}=${value}`))));
add(K, "GetSystemPowerStatus", 1, (c) => { c.m.write(c.n(0), Uint8Array.of(1, 128, 255, 0, 255, 255, 255, 255, 255, 255, 255, 255)); return 1; });
add(K, "WTSGetActiveConsoleSessionId", 0, () => 1);
add(K, "ReadFileEx WriteFileEx", 5, (c) => c.fail(50));
add(K, "K32GetPerformanceInfo GetPerformanceInfo", 2, (c) => { c.m.write(c.n(0), new Uint8Array(Math.min(c.d(1), 104))); return 1; });
add(K, "DiscardVirtualMemory", 2, () => 0);
add(K, "DosDateTimeToFileTime", 3, (c) => { const day = c.d(0), time = c.d(1), at = Date.UTC(1980 + ((day >> 9) & 127), ((day >> 5) & 15) - 1, day & 31, (time >> 11) & 31, (time >> 5) & 63, (time & 31) * 2); c.m.put64(c.n(2), (BigInt(at) + 11644473600000n) * 10000n); return 1; });
add(K, "CreateMemoryResourceNotification", 1, (c) => c.m.open({ kind: "event", manual: true, set: false }));
add(K, "QueryMemoryResourceNotification", 2, (c) => { c.m.put32(c.n(1), 0); return 1; });
add(K, "ReOpenFile", 4, (c) => c.n(0));
add("advapi32.dll", "IsWellKnownSid", 2, () => 0);
add("advapi32.dll", "GetSecurityDescriptorDacl GetSecurityDescriptorSacl", 4, (c) => { c.m.put32(c.n(1), 0); return 1; });
add("advapi32.dll", "GetSecurityDescriptorGroup GetSecurityDescriptorOwner", 3, (c) => { c.m.putPtr(c.n(1), 0); return 1; });

add(D, "MiniDumpWriteDump", 7, (c) => { const other = handleOf(c); if (/lsass/i.test(other?.name ?? "")) c.pc.log("tamper", "Tried to copy the memory where Windows keeps passwords", other.name, 3); return 1; });
returns(D, 1, [["SymInitialize*", 3], ["SymCleanup", 1], ["SymSetSearchPath*", 2], ["SymRefreshModuleList", 1]]);
returns(D, 0, [["SymFromAddr*", 4], ["SymGetLineFromAddr64 SymGetLineFromAddrW64", 4], ["SymGetModuleInfo64 SymGetModuleInfoW64", 3], ["SymSetOptions", 1], ["SymGetOptions", 0], ["SymGetSearchPath*", 3], ["StackWalk64", 9], ["SymFunctionTableAccess64", 3], ["SymGetModuleBase64", 3]]);

returns(R, 0, [["RoInitialize", 1], ["RoUninitialize", 0], ["CoIncrementMTAUsage CoDecrementMTAUsage", 1], ["CoRegisterInitializeSpy", 2], ["CoRevokeInitializeSpy", 2], ["RoOriginateError", 2], ["RoOriginateErrorW", 3], ["CoResumeClassObjects", 0]]);
returns(R, 0x80040154, [["RoGetActivationFactory", 3], ["RoActivateInstance", 2]]);
const giveText = (c, from, size, out) => { const at = c.m.alloc(size * 2 + 32); c.m.put32(at, size); if (size) c.m.write(at + 16, c.data(from, size * 2)); c.m.putPtr(out, size ? at : 0); return 0; };
add(R, "WindowsCreateString", 3, (c) => giveText(c, c.n(0), c.d(1), c.n(2)));
add(R, "WindowsCreateStringReference", 4, (c) => giveText(c, c.n(0), c.d(1), c.n(3)));
add(R, "WindowsDeleteString", 1, () => 0);
add(R, "WindowsDuplicateString", 2, (c) => { c.m.putPtr(c.n(1), c.n(0)); return 0; });
add(R, "WindowsGetStringRawBuffer", 2, (c) => { if (c.n(1)) c.m.put32(c.n(1), c.n(0) ? c.m.u32(c.n(0)) : 0); return c.n(0) ? c.n(0) + 16 : (c.m.state.noText ??= c.m.alloc(16)); });
add(R, "WindowsGetStringLen", 1, (c) => (c.n(0) ? c.m.u32(c.n(0)) : 0));
add(R, "WindowsIsStringEmpty", 1, (c) => (c.n(0) ? 0 : 1));

const roomFor = (c, value, i = 0) => { if (c.n(1) <= value.length) return LONG | 0x7a; c.m.putString(c.n(i), value, true); return 0; };
const glue = (a, b) => (/^[a-z]:|^\\\\/i.test(b) ? b : b ? `${a.replace(/\\$/, "")}${a ? "\\" : ""}${b.replace(/^\\/, "")}` : a);
add(PC, "PathCchAppend", 3, (c) => roomFor(c, glue(c.s(0, true), c.n(2) ? c.s(2, true) : "")));
add(PC, "PathCchAppendEx", 4, (c) => roomFor(c, glue(c.s(0, true), c.n(2) ? c.s(2, true) : "")));
add(PC, "PathCchCombine", 4, (c) => roomFor(c, glue(c.n(2) ? c.s(2, true) : "", c.n(3) ? c.s(3, true) : "")));
add(PC, "PathCchCombineEx", 5, (c) => roomFor(c, glue(c.n(2) ? c.s(2, true) : "", c.n(3) ? c.s(3, true) : "")));
add(PC, "PathCchRemoveFileSpec", 2, (c) => { const path = c.s(0, true), at = path.lastIndexOf("\\"); if (at < 0) return 1; c.m.putString(c.n(0), path.slice(0, at === 2 ? 3 : at), true); return 0; });
add(PC, "PathCchAddBackslash", 2, (c) => { const path = c.s(0, true); return path.endsWith("\\") ? 1 : roomFor(c, `${path}\\`); });
add(PC, "PathCchCanonicalize", 3, (c) => roomFor(c, c.pc.normalize(c.s(2, true))));
add(PC, "PathCchCanonicalizeEx", 4, (c) => roomFor(c, c.pc.normalize(c.s(2, true))));
add(PC, "PathCchRemoveExtension", 2, (c) => { c.m.putString(c.n(0), c.s(0, true).replace(/\.[^.\\]*$/, ""), true); return 0; });

crt("_flushall _lock_locales _unlock_locales", () => 0);
crt("___lc_locale_name_func", (c) => (c.m.state.localeNames ??= c.m.alloc(c.m.word * 6)));
crt("_Cnd_init_in_situ _Cnd_destroy_in_situ _Cnd_destroy _Thrd_detach", () => 0);
const locks = (c) => (c.m.state.standardLocks ??= new Map());
const lockAt = (c, at) => { const all = locks(c); if (!all.has(at)) all.set(at, { owner: null, count: 0 }); return all.get(at); };
const isOpen = (c, lock, thread) => !lock.owner || lock.owner === thread || lock.owner.done;
const takeLock = (lock, thread, count = 1) => { lock.count = lock.owner === thread ? lock.count + count : count; lock.owner = thread; };
const leaveLock = (lock) => { if (--lock.count <= 0) { lock.owner = null; lock.count = 0; } };
crt("_Mtx_init_in_situ _Mtx_destroy_in_situ _Mtx_destroy", (c) => { locks(c).delete(c.n(0)); return 0; });
crt("_Mtx_init _Cnd_init", (c) => { c.m.putPtr(c.n(0), c.m.alloc(96)); return 0; });
crt("_Mtx_lock", (c) => { const lock = lockAt(c, c.n(0)), { thread } = c; if (isOpen(c, lock, thread)) { takeLock(lock, thread); return 0; } c.wait(() => isOpen(c, lock, thread), INVALID_FILE, () => { takeLock(lock, thread); return 0; }); return undefined; });
crt("_Mtx_trylock", (c) => { const lock = lockAt(c, c.n(0)); if (!isOpen(c, lock, c.thread)) return 3; takeLock(lock, c.thread); return 0; });
crt("_Mtx_unlock", (c) => { leaveLock(lockAt(c, c.n(0))); return 0; });
crt("_Mtx_current_owns", (c) => lockAt(c, c.n(0)).owner === c.thread);
const signals = (c) => (c.m.state.standardSignals ??= new Map());
const raiseSignal = (c, at) => signals(c).set(at, (signals(c).get(at) ?? 0) + 1);
crt("_Cnd_signal _Cnd_broadcast", (c) => { raiseSignal(c, c.n(0)); return 0; });
crt("_Cnd_register_at_thread_exit", (c) => { (c.m.state.exitSignals ??= []).push({ thread: c.thread, signal: c.n(0), lock: c.n(1), flag: c.n(2) }); return 0; });
crt("_Cnd_unregister_at_thread_exit", (c) => { c.m.state.exitSignals = (c.m.state.exitSignals ?? []).filter((one) => one.lock !== c.n(0)); return 0; });
crt("_Cnd_do_broadcast_at_thread_exit", (c) => {
  for (const one of c.m.state.exitSignals ?? []) if (one.thread === c.thread) { if (one.flag) c.m.put32(one.flag, 1); leaveLock(lockAt(c, one.lock)); raiseSignal(c, one.signal); }
  c.m.state.exitSignals = (c.m.state.exitSignals ?? []).filter((one) => one.thread !== c.thread);
  return 0;
});
const TIMED_OUT = 2, UNIX_START = 116444736000000000n;
const untilTime = (c, at) => Number(BigInt.asIntN(64, c.m.big(at)) * 10000000n + BigInt(Math.floor(signed(c.m.u32(at + 8)) / 100)) - (fileTime(c.m) - UNIX_START)) / 10000;
const waitSignal = function* (c, limit) {
  const { thread } = c, at = c.n(0), lock = lockAt(c, c.n(1)), { count } = lock, before = signals(c).get(at) ?? 0, raised = () => (signals(c).get(at) ?? 0) !== before;
  lock.owner = null; lock.count = 0;
  yield { ready: () => raised() && isOpen(c, lock, thread), milliseconds: limit };
  const late = !raised();
  if (!isOpen(c, lock, thread)) yield { ready: () => isOpen(c, lock, thread), milliseconds: INVALID_FILE };
  takeLock(lock, thread, Math.max(count, 1));
  return late ? TIMED_OUT : 0;
};
crt("_Cnd_wait", (c) => waitSignal(c, INVALID_FILE));
crt("_Cnd_timedwait", (c) => waitSignal(c, Math.max(0, untilTime(c, c.n(2)))));
crt("_Thrd_id", (c) => 0x1000 + c.thread.id * 4);
crt("_Thrd_hardware_concurrency", () => 8);
crt("_Thrd_yield", (c) => { c.m.yield(); return 0; });
crt("_Thrd_sleep", (c) => sleepFor(c, Math.max(0, untilTime(c, c.n(0)))));
crt("_Thrd_join", (c) => { const wanted = [...c.m.threads].find((t) => 0x1000 + t.id * 4 === (c.m.is64 ? c.m.u32(c.n(0) + 8) : c.d(1))); if (!wanted || wanted.done) return 0; c.wait(() => wanted.done, INVALID_FILE, () => 0); return undefined; });
crt("_Query_perf_counter", (c) => c.long(BigInt(Math.floor(c.m.askTime() * 10000))));
crt("_Query_perf_frequency", (c) => c.long(10000000n));
crt("_Xtime_get_ticks", (c) => c.long(fileTime(c.m) - UNIX_START));
const member = (names, count, handler) => { for (const name of names.split(" ")) add(M, name, /@(?:QA|UA|UB)/.test(name) ? count : 0, handler); };
const thisOf = (c) => (c.m.is64 ? c.n(0) : c.m.reg("ECX"));
const given = (c, i) => c.n(c.m.is64 ? i + 1 : i);
member("??0exception@@QEAA@XZ ??0exception@@QAE@XZ", 0, (c) => { const at = thisOf(c); c.m.putPtr(at + c.m.word, 0); c.m.putPtr(at + c.m.word * 2, 0); return at; });
member("??0exception@@QEAA@AEBQEBD@Z ??0exception@@QAE@ABQBD@Z", 1, (c) => { const at = thisOf(c); c.m.putPtr(at + c.m.word, c.m.ptr(given(c, 0))); c.m.putPtr(at + c.m.word * 2, 0); return at; });
member("??0exception@@QEAA@AEBQEBDH@Z ??0exception@@QAE@ABQBDH@Z", 2, (c) => { const at = thisOf(c); c.m.putPtr(at + c.m.word, c.m.ptr(given(c, 0))); c.m.putPtr(at + c.m.word * 2, 0); return at; });
member("??0exception@@QEAA@AEBV0@@Z ??0exception@@QAE@ABV0@@Z", 1, (c) => { const at = thisOf(c), from = given(c, 0); c.m.write(at + c.m.word, c.m.read(from + c.m.word, c.m.word * 2)); return at; });
member("??1exception@@UEAA@XZ ??1exception@@UAE@XZ ??1type_info@@UEAA@XZ ??1type_info@@UAE@XZ", 0, () => 0);
member("?what@exception@@UEBAPEBDXZ ?what@exception@@UBEPBDXZ", 0, (c) => c.m.ptr(thisOf(c) + c.m.word) || c.m.newString("Unknown exception", false));
add("powrprof.dll", "SetSuspendState", 3, () => 1);
add(K, "OpenFileById", 6, () => INVALID);

const wholeBits = new DataView(new ArrayBuffer(8));
const neighbour = (x, y) => { if (Number.isNaN(x) || Number.isNaN(y)) return NaN; if (x === y) return y; if (x === 0) return y > 0 ? 5e-324 : -5e-324; wholeBits.setFloat64(0, x); wholeBits.setBigInt64(0, wholeBits.getBigInt64(0) + ((y > x) === (x > 0) ? 1n : -1n)); return wholeBits.getFloat64(0); };
const errorPart = (x) => { if (Math.abs(x) < 2.5) { let sum = x, term = x; for (let n = 1; n < 80; n++) { term *= -x * x / n; sum += term / (2 * n + 1); } return sum * 2 / Math.sqrt(Math.PI); } return Math.sign(x) * (1 - tailPart(Math.abs(x))); };
const tailPart = (x) => { if (x < 2.5) return 1 - errorPart(x); let f = 0; for (let n = 80; n > 0; n--) f = n / 2 / (x + f); return Math.exp(-x * x) / Math.sqrt(Math.PI) / (x + f); };
crt("nextafter _nextafter", (c) => c.real(neighbour(c.f(0), c.f(1))));
crt("erf", (c) => c.real(errorPart(c.f(0))));
crt("erfc", (c) => c.real(tailPart(c.f(0))));
crt("fma", (c) => c.real(c.f(0) * c.f(1) + c.f(2)));
crt("__fpe_flt_rounds", () => 1);
crt("__sys_nerr", (c) => { c.m.state.errorCount ??= c.m.alloc(16); c.m.put32(c.m.state.errorCount, 43); return c.m.state.errorCount; });
crt("__sys_errlist", (c) => { if (!c.m.state.errorNames) { const at = c.m.alloc(c.m.word * 44), text = c.m.newString("Unknown error", false); for (let i = 0; i < 44; i++) c.m.putPtr(at + i * c.m.word, text); c.m.state.errorNames = at; } return c.m.state.errorNames; });
crt("_locking _heapmin", () => 0);
crt("_cwait _wexecve _getwche _ungetwch _ungetch", () => -1);
crt("_putwch _putch", (c) => { c.pc.print(String.fromCharCode(c.d(0) & 0xffff)); return c.d(0); });
add(PC, "PathCchSkipRoot", 2, (c) => { const root = c.s(0, true).match(/^(?:\\\\\?\\)?(?:[a-z]:\\?|\\\\[^\\]+\\[^\\]+\\?|\\)/i)?.[0]; if (!root) return LONG | 87; c.m.putPtr(c.n(1), c.n(0) + root.length * 2); return 0; });
add(K, "GetVolumePathNamesForVolumeName*", 4, (c) => { c.m.write(c.n(1), c.m.encode("C:\\\0", c.wide)); if (c.n(3)) c.m.put32(c.n(3), 5); return 1; });
add(K, "NeedCurrentDirectoryForExePath*", 1, () => 1);
add(K, "GetSystemTimeAdjustment", 3, (c) => { c.m.put32(c.n(0), 156250); c.m.put32(c.n(1), 156250); c.m.put32(c.n(2), 1); return 1; });
add(K, "GenerateConsoleCtrlEvent Beep", 2, () => 1);
returns(K, 120, [["PssCaptureSnapshot PssQuerySnapshot", 4], ["PssFreeSnapshot", 2]]);
add("advapi32.dll", "RegSaveKey* RegLoadKey*", 3, () => 1314);
returns("ws2_32.dll", 0xffffffff, [["WSASendTo WSARecvFrom", 9], ["WSAStringToAddress*", 5], ["WSADuplicateSocket*", 3]]);
returns("iphlpapi.dll", 0, [["if_nametoindex", 1], ["if_indextoname", 2], ["FreeMibTable", 1]]);
returns("iphlpapi.dll", 50, [["GetIfTable2Ex", 2], ["ConvertInterfaceLuidToNameW", 3]]);
returns("crypt32.dll", 0, [["CertFreeCRLContext", 1], ["CertEnumCRLsInStore", 2]]);
add("crypt32.dll", "CertAddStoreToCollection", 4, (c) => { const all = handleOf(c), other = handleOf(c, 1); if (all && other && !other.memory) all.memory = false; return 1; });
returns("ole32.dll", 0x80040154, [["ProgIDFromCLSID", 2]]);

const NOT_SUPPORTED = 0x887a0004, NO_DRIVER = 6;
returns("d3d11.dll", NOT_SUPPORTED, [["D3D11CreateDevice", 10], ["D3D11CreateDeviceAndSwapChain", 12]]);
returns("dxgi.dll", NOT_SUPPORTED, [["CreateDXGIFactory", 2], ["CreateDXGIFactory1", 2], ["CreateDXGIFactory2", 3]]);
returns("dwrite.dll", 0x80004005, [["DWriteCreateFactory", 3]]);
returns("d2d1.dll", 0x80004005, [["D2D1CreateFactory", 4]]);
returns("d3d9.dll", 0, [["Direct3DCreate9", 1]]);
returns("d3d9.dll", NOT_SUPPORTED, [["Direct3DCreate9Ex", 2]]);
returns("dinput8.dll", 0x80004005, [["DirectInput8Create", 5]]);
returns("dsound.dll", 0x88780078, [["DirectSoundCreate", 3], ["DirectSoundCreate8", 3]]);
returns("ddraw.dll", 0x80004005, [["DirectDrawCreate", 3], ["DirectDrawCreateEx", 4]]);
returns("xinput1_4.dll", 1167, [["XInputGetState", 2]]);
returns("msacm32.dll", NO_DRIVER, [["acmStreamOpen", 8], ["acmStreamSize", 4], ["acmStreamConvert", 3], ["acmStreamPrepareHeader", 3], ["acmStreamUnprepareHeader", 3], ["acmFormatSuggest", 5], ["acmMetrics", 3], ["acmDriverOpen", 3], ["acmFormatEnumA", 5], ["acmFormatEnumW", 5], ["acmFormatTagDetailsA", 3], ["acmFormatTagDetailsW", 3]]);
returns("msacm32.dll", 0, [["acmStreamClose acmStreamReset", 2], ["acmGetVersion", 0]]);
returns("gdi32.dll", 1, [["Pie", 9], ["Arc", 9]]);
returns("dbghelp.dll", 0, [["SymFromInlineContextW", 6]]);

const U = "user32.dll";
const rectangle = (c, i) => [0, 4, 8, 12].map((n) => c.m.u32(c.n(i) + n) | 0);
const setRectangle = (c, i, values) => values.forEach((value, n) => c.m.put32(c.n(i) + n * 4, value));
const empty = ([left, top, right, bottom]) => left >= right || top >= bottom;
add(U, "GetKeyboardType", 1, (c) => [4, 0, 12][c.d(0)] ?? 0);
add(U, "IsRectEmpty", 1, (c) => empty(rectangle(c, 0)));
add(U, "EqualRect", 2, (c) => rectangle(c, 0).join() === rectangle(c, 1).join());
add(U, "OffsetRect", 3, (c) => { const [x, y] = [c.d(1) | 0, c.d(2) | 0]; setRectangle(c, 0, rectangle(c, 0).map((value, n) => value + (n & 1 ? y : x))); return 1; });
add(U, "InflateRect", 3, (c) => { const [x, y] = [c.d(1) | 0, c.d(2) | 0], [left, top, right, bottom] = rectangle(c, 0); setRectangle(c, 0, [left - x, top - y, right + x, bottom + y]); return 1; });
add(U, "IntersectRect", 3, (c) => { const a = rectangle(c, 1), b = rectangle(c, 2), both = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]; setRectangle(c, 0, empty(both) ? [0, 0, 0, 0] : both); return !empty(both); });


export const plain = (make, names) => {
  const answer = make.length ? make : steady(make());
  const wanted = new Set(names.split(" "));
  for (const [dll, groups] of Object.entries(SIGNATURES)) for (const [count, list] of Object.entries(groups)) for (const raw of list.split(" ")) {
    for (const name of raw.endsWith("*") ? [`${raw.slice(0, -1)}A`, `${raw.slice(0, -1)}W`] : [raw]) if (wanted.has(name) && !APIS[name]) add(dll, name, Number(count), answer);
  }
};
const both = (names) => names.split(" ").flatMap((name) => [`${name}A`, `${name}W`]).join(" ");
plain(() => 1, "TranslateMDISysAccel ShowScrollBar ShowOwnedPopups SetScrollRange SetScrollPos ScrollWindow GetScrollRange EnableScrollBar FrameRect InvertRect DrawIcon DrawFocusRect UnrealizeObject SetDIBColorTable RectVisible Polyline Polygon PlayEnhMetaFile MaskBlt IntersectClipRect ExcludeClipRect GdiFlush Pie Arc Chord RoundRect ResizePalette GetDCOrgEx GetWindowOrgEx GetBrushOrgEx GetCurrentPositionEx GetCaretPos ImageList_SetIconSize ImageList_DragShowNolock ImageList_SetDragCursorImage ImageList_DragMove ImageList_DragEnter ImageList_BeginDrag ImageList_Remove ImageList_DrawEx ImageList_Draw ImageList_SetImageCount ImageList_Replace ImageList_SetOverlayImage ImageList_Copy InitializeFlatSB FlatSB_SetScrollProp FlatSB_SetScrollInfo UninitializeFlatSB _TrackMouseEvent SetEnhMetaFileBits CreateDIBitmap CreatePalette CreateHalftonePalette CreatePenIndirect ExtCreatePen CreateIcon SetUserObjectInformationA SetUserObjectInformationW");
plain(() => 0, `SelectPalette RealizePalette GetScrollInfo GetLastActivePopup ChildWindowFromPoint MapWindowPoints GetSystemPaletteEntries GetPaletteEntries GetNearestPaletteIndex GetDIBColorTable GetRgnBox GetTextAlign GetEnhMetaFileHeader GetEnhMetaFileBits GetEnhMetaFilePaletteEntries GetWinMetaFileBits SetWinMetaFileBits ImageList_EndDrag ImageList_DragLeave ImageList_GetImageCount ImageList_GetIcon ImageList_GetDragImage ImageList_Read ImageList_Write FlatSB_GetScrollPos FlatSB_GetScrollInfo FlatSB_SetScrollPos ActivateKeyboardLayout ClosePrinter StartPage EndPage EndDoc SetAbortProc OleFlushClipboard OleSetMenuDescriptor GetMenuState waveOutClose waveInClose waveInStart waveInStop waveInReset waveInAddBuffer waveInPrepareHeader waveInUnprepareHeader waveOutWrite waveOutPrepareHeader waveOutUnprepareHeader auxGetNumDevs timeKillEvent ${both("GetProfileString GetMenuString GetMenuItemInfo OpenPrinter EnumPrinters GetDefaultPrinter GetPrinter DocumentProperties StartDoc ChooseFont ChooseColor PrintDlg FindText ReplaceText CopyEnhMetaFile ImageList_LoadImage")}`);
plain(() => 0xffffffff, "ImageList_GetBkColor ImageList_SetBkColor ImageList_AddMasked");
plain(() => 2, "waveOutOpen midiOutOpen waveInGetDevCapsA waveInGetDevCapsW mixerOpen");
add(U, "LoadKeyboardLayout*", 2, () => 0x04090409);
add(U, "DefMDIChildProc*", 4, () => 0);
add(K, "GlobalAddAtom*", 1, (c) => { if (c.n(0) < 0x10000) return c.n(0); const key = c.s(0).toLowerCase(), kept = atoms(c); if (!kept.has(key)) kept.set(key, 0xc000 + kept.size); return kept.get(key); });
add(K, "GlobalFindAtom*", 1, (c) => atoms(c).get(c.s(0).toLowerCase()) ?? c.fail(2));
add(K, "GlobalDeleteAtom", 1, () => 0);
add("ole32.dll", "CoRegisterClassObject", 5, (c) => { c.m.put32(c.n(4), 1); return 0; });
add("version.dll", "GetFileVersionInfoSizeEx*", 3, (c) => { if (c.n(2)) c.m.put32(c.n(2), 0); return c.fail(1812); });
for (const name of ["ProcessTerminationMethod", "ThreadInitializationType", "ShowDeveloperDiagnostic", "WindowingModel"]) add(K, `AppPolicyGet${name}`, 2, (c) => { c.m.put32(c.n(1), 0); return 0; });
add(PC, "WilFailureNotifyWatchers", 0, () => 0);
add("advapi32.dll", "CryptGetDefaultProvider*", 5, (c) => c.fail(1260));
add(U, "DisableProcessWindowsGhosting", 0, () => 0);
add(U, "ShutdownBlockReasonCreate", 2, () => 1);
add(U, "ShutdownBlockReasonDestroy", 1, () => 1);
add("imm32.dll", "ImmIsIME", 1, () => 0);

const DRAWING = `AbortDoc AbortPath BeginPath CancelDC CloseFigure EndDoc EndPage EndPath FillPath FlattenPath GetBkColor GetBkMode GetGraphicsMode GetLayout GetMapMode GetPixelFormat GetPolyFillMode GetROP2 GetStretchBltMode GetTextAlign GetTextCharacterExtra GetTextCharset GetTextColor PathToRegion RealizePalette SaveDC SetMetaRgn StartPage StrokeAndFillPath StrokePath SwapBuffers WidenPath
GetBrushOrgEx GetClipBox GetClipRgn GetCurrentPositionEx GetDCOrgEx GetNearestColor GetRasterizerCaps GetViewportExtEx GetViewportOrgEx GetWindowExtEx GetWindowOrgEx GetWorldTransform InvertRgn PaintRgn RectVisible RestoreDC SelectClipPath SelectClipRgn SelectObject SetArcDirection SetBkColor SetBkMode SetGraphicsMode SetLayout SetMapMode SetMapperFlags SetPolyFillMode SetROP2 SetStretchBltMode SetTextAlign SetTextCharacterExtra SetTextColor SetWorldTransform
DPtoLP ExtSelectClipRgn FillRgn GetPixel LineTo LPtoDP OffsetClipRgn PolyBezier PolyBezierTo Polygon Polyline PolylineTo PtVisible SelectPalette SetTextJustification FloodFill MoveToEx SetPixel SetPixelV SetViewportExtEx SetViewportOrgEx SetWindowExtEx SetWindowOrgEx SetBrushOrgEx Ellipse ExcludeClipRect ExtFloodFill FrameRgn IntersectClipRect Rectangle PatBlt RoundRect Arc ArcTo Pie Chord BitBlt StretchBlt MaskBlt SetDIBitsToDevice StretchDIBits
${both("GetTextMetrics GetOutlineTextMetrics GetTextFace GetTextExtentPoint GetTextExtentPoint32 TextOut ExtTextOut PolyTextOut DrawState GetCharWidth GetCharWidth32 GetCharABCWidths StartDoc")}`.replaceAll("\n", " ");
plain(() => 1, DRAWING);
for (const name of DRAWING.split(" ")) {
  const [count, handler, convention] = APIS[name];
  APIS[name] = [count, Object.assign((c) => (c.n(0) ? handler(c) : c.fail(6)), { steady: handler.steady, needsDevice: true }), convention];
}

const BRAND = { WINDOWS_GENERIC: "Windows", WINDOWS_SHORT: "Windows 11", WINDOWS_LONG: "Windows 11 Pro", WINDOWS_PRODUCT: "Windows 11 Pro", MICROSOFT_COMPANYNAME: "Microsoft Corporation", MICROSOFT_COMPANY_NAME: "Microsoft Corporation" };
const branded = (c, i) => c.m.newString(c.s(i, true).replace(/%(\w+)%/g, (all, name) => BRAND[name.toUpperCase()] ?? all), true);
add("winbrand.dll", "BrandingFormatString", 1, (c) => branded(c, 0));
add("winbrand.dll", "BrandingFormatStringForEdition", 2, (c) => branded(c, 1));
returns("winbrand.dll", 0, [["BrandingLoadString BrandingLoadBitmap BrandingLoadCursor BrandingLoadIcon", 4], ["BrandingLoadImage", 6], ["EulaFreeBuffer", 1]]);
