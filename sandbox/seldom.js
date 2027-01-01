import "./pool.js";
import "./shell.js";
import { APIS, INVALID, add, compare, handleOf, latin, returns, signed, steady, wideOf } from "./api.js";
import { crc32 } from "./js-crypto.js";
import { leaveScopes, unwind32 } from "./exceptions.js";
import { leaveProcess, putBytes, takeBytes } from "./kernel.js";
import { DRIVERS, driverBase } from "./system.js";

const K = "kernel32.dll", N = "ntdll.dll", A = "advapi32.dll", U = "user32.dll", G = "gdi32.dll", L = "shlwapi.dll", S = "shell32.dll", W = "ws2_32.dll", M = "msvcrt.dll", C = "crypt32.dll", V = "vaultcli.dll", H = "iphlpapi.dll";
const crt = (names, handler) => add(M, names, 0, handler, "c");
const fails = (code, dll, table, value = 0) => { for (const [names, count] of table) add(dll, names, count, (c) => c.fail(code, value)); };
const as = (c, name, kept) => APIS[name][1](Object.assign(Object.create(c), { kept, name, wide: name.endsWith("W") }));
const same = (dll, name, from, count = APIS[from][0]) => add(dll, name, count, (c) => APIS[from][1](c));
const NOT_IMPLEMENTED = 0x80004001;

const TREE = { size: 0x40 };
const tableOf = (c) => ((c.m.state.trees ??= new Map()).get(c.n(0)) ?? c.m.state.trees.set(c.n(0), { nodes: [], compare: 0, make: 0, leave: 0, context: 0, at: 0 }).get(c.n(0)));
const find = function* (c, tree, wanted) {
  let low = 0, high = tree.nodes.length;
  while (low < high) {
    const middle = (low + high) >> 1, order = (yield { target: tree.compare, args: [c.n(0), wanted, tree.nodes[middle] + TREE.size] }) >>> 0;
    if (order === 2) return { at: middle, node: tree.nodes[middle] };
    if (order === 0) high = middle; else low = middle + 1;
  }
  return { at: low, node: 0 };
};
const count = (c, tree) => c.m.put32(c.n(0) + (c.m.is64 ? 44 : 24), tree.nodes.length);
add(N, "RtlInitializeGenericTableAvl RtlInitializeGenericTable", 5, (c) => { c.m.write(c.n(0), new Uint8Array(c.m.is64 ? 72 : 40)); const tree = tableOf(c); Object.assign(tree, { nodes: [], compare: c.n(1), make: c.n(2), leave: c.n(3), context: c.n(4), at: 0 }); if (c.m.is64) c.m.putPtr(c.n(0) + 96, c.n(4)); else c.m.putPtr(c.n(0) + 52, c.n(4)); return 0; });
add(N, "RtlInsertElementGenericTableAvl RtlInsertElementGenericTable", 4, function* (c) {
  const [, from, size, isNew] = [0, 1, 2, 3].map((i) => c.n(i)), tree = tableOf(c), found = yield* find(c, tree, from);
  if (isNew) c.m.write(isNew, Uint8Array.of(found.node ? 0 : 1));
  if (found.node) return found.node + TREE.size;
  const node = yield { target: tree.make, args: [c.n(0), (size & 0xffffffff) + TREE.size] };
  if (!node) return 0;
  c.m.write(node, new Uint8Array(TREE.size)); c.m.write(node + TREE.size, c.m.read(from, size & 0xffffffff).slice());
  tree.nodes.splice(found.at, 0, node); count(c, tree);
  return node + TREE.size;
});
add(N, "RtlLookupElementGenericTableAvl RtlLookupElementGenericTable", 2, function* (c) { const { node } = yield* find(c, tableOf(c), c.n(1)); return node ? node + TREE.size : 0; });
add(N, "RtlDeleteElementGenericTableAvl RtlDeleteElementGenericTable", 2, function* (c) { const tree = tableOf(c), { at, node } = yield* find(c, tree, c.n(1)); if (!node) return 0; tree.nodes.splice(at, 1); count(c, tree); if (tree.leave) yield { target: tree.leave, args: [c.n(0), node] }; return 1; });
add(N, "RtlNumberGenericTableElementsAvl RtlNumberGenericTableElements", 1, (c) => tableOf(c).nodes.length);
add(N, "RtlIsGenericTableEmptyAvl RtlIsGenericTableEmpty", 1, (c) => !tableOf(c).nodes.length);
add(N, "RtlGetElementGenericTableAvl RtlGetElementGenericTable", 2, (c) => { const node = tableOf(c).nodes[c.d(1)]; return node ? node + TREE.size : 0; });
add(N, "RtlEnumerateGenericTableAvl RtlEnumerateGenericTable", 2, (c) => { const tree = tableOf(c); if (c.d(1) & 255) tree.at = 0; const node = tree.nodes[tree.at++]; return node ? node + TREE.size : 0; });
add(N, "RtlEnumerateGenericTableWithoutSplayingAvl RtlEnumerateGenericTableWithoutSplaying", 2, (c) => { const { nodes } = tableOf(c), last = c.m.ptr(c.n(1)), node = nodes[last ? nodes.indexOf(last) + 1 : 0]; if (!node) return 0; c.m.putPtr(c.n(1), node); return node + TREE.size; });

same(N, "RtlRunOnceInitialize", "InitOnceInitialize");
add(N, "RtlRunOnceExecuteOnce", 4, function* (c) { const [once, target, argument, out] = [0, 1, 2, 3].map((i) => c.n(i)); if (c.m.u32(once)) { if (out) c.m.putPtr(out, c.m.state[`once${once}`] ?? 0); return 0; } c.m.put32(once, 1); const spare = out || c.m.alloc(16), done = yield { target, args: [once, argument, spare] }; c.m.state[`once${once}`] = c.m.ptr(spare); return done ? 0 : 0xc0000001; });
add(N, "RtlRunOnceBeginInitialize", 3, (c) => { const at = c.n(0), started = c.m.u32(at); if (c.n(2)) c.m.putPtr(c.n(2), started ? c.m.state[`once${at}`] ?? 0 : 0); return started ? 0 : 0x103; });
add(N, "RtlRunOnceComplete", 3, (c) => { APIS.InitOnceComplete[1](c); return 0; });
add(N, "RtlInitializeSRWLock", 1, (c) => { c.m.putPtr(c.n(0), 0); return 0; });
same(N, "RtlEqualSid", "EqualSid");
add(N, "RtlGetAce", 3, (c) => (APIS.GetAce[1](c) ? 0 : 0xc000000d));
add(N, "RtlAddAce", 5, (c) => (APIS.AddAce[1](c) ? 0 : 0xc000000d));
add(N, "RtlComputeCrc32", 3, (c) => crc32(c.data(c.n(1), c.d(2)), c.d(0)) >>> 0);
add(N, "RtlNumberOfSetBits", 1, (c) => { const size = c.m.u32(c.n(0)), data = c.data(c.m.ptr(c.n(0) + c.m.word), Math.ceil(size / 32) * 4); let sum = 0; for (let i = 0; i < size; i++) if ((data[i >> 3] >> (i & 7)) & 1) sum++; return sum; });
const counted = (c, at) => wideOf(c.data(c.m.ptr(at + c.m.word), c.m.u16(at)));
const giveCounted = (c, at, text) => { const room = c.m.u16(at + 2), size = text.length * 2; if (room < size) return 0xc0000023; c.m.write(c.m.ptr(at + c.m.word), c.m.encode(text, true, false)); c.m.put16(at, size); if (room >= size + 2) c.m.put16(c.m.ptr(at + c.m.word) + size, 0); return 0; };
add(N, "RtlAppendUnicodeToString", 2, (c) => giveCounted(c, c.n(0), counted(c, c.n(0)) + (c.n(1) ? c.s(1, true) : "")));
add(N, "RtlExpandEnvironmentStrings_U", 4, (c) => { const text = counted(c, c.n(1)).replace(/%([^%]+)%/g, (all, name) => c.pc.env(name) ?? all); if (c.n(3)) c.m.put32(c.n(3), text.length * 2 + 2); return giveCounted(c, c.n(2), text); });
add(N, "RtlExpandEnvironmentStrings", 6, (c) => { const text = wideOf(c.data(c.n(1), c.n(2) * 2)).replace(/%([^%]+)%/g, (all, name) => c.pc.env(name) ?? all); if (c.n(5)) c.m.putPtr(c.n(5), text.length + 1); if (c.n(4) < text.length) return 0xc0000023; c.m.write(c.n(3), c.m.encode(text, true, c.n(4) > text.length)); return 0; });
add(N, "RtlDuplicateUnicodeString", 3, (c) => { const text = counted(c, c.n(1)), at = c.m.newString(text, true); c.m.put16(c.n(2), text.length * 2); c.m.put16(c.n(2) + 2, text.length * 2 + 2); c.m.putPtr(c.n(2) + c.m.word, at); return 0; });
add(N, "RtlAnsiCharToUnicodeChar", 1, (c) => { const at = c.m.ptr(c.n(0)); c.m.putPtr(c.n(0), at + 1); return c.m.u8(at); });
add(N, "RtlxUnicodeStringToAnsiSize", 1, (c) => c.m.u16(c.n(0)) / 2 + 1);
add(N, "RtlSecondsSince1970ToTime", 2, (c) => { c.m.put64(c.n(1), (BigInt(c.d(0)) + 11644473600n) * 10000000n); return 0; });
add(N, "RtlTimeToSecondsSince1970", 2, (c) => { const seconds = c.m.big(c.n(0)) / 10000000n - 11644473600n; if (seconds < 0n || seconds > 0xffffffffn) return 0; c.m.put32(c.n(1), Number(seconds)); return 1; });
const fourParts = (text) => { const found = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})/.exec(text), parts = found?.slice(1).map(Number); return parts?.every((n) => n < 256) ? { parts, used: found[0].length } : null; };
add(N, "RtlIpv4StringToAddress*", 4, (c) => { const found = fourParts(c.s(0)); if (c.n(2)) c.m.putPtr(c.n(2), c.n(0) + (found?.used ?? 0) * (c.wide ? 2 : 1)); if (!found) return 0xc000000d; c.m.write(c.n(3), Uint8Array.from(found.parts)); return 0; });
add(N, "RtlIpv4StringToAddressEx*", 4, (c) => { const found = fourParts(c.s(0)), rest = found && /^(?::(\d{1,5}))?$/.exec(c.s(0).slice(found.used)); if (!rest) return 0xc000000d; const port = Number(rest[1] ?? 0); c.m.write(c.n(2), Uint8Array.from(found.parts)); c.m.write(c.n(3), Uint8Array.of(port >> 8, port & 255)); return 0; });
returns(N, 0, [["EtwEventWriteTransfer", 7], ["EtwEventWriteFull", 8], ["EtwEventActivityIdControl", 2], ["WinSqmAddToStreamEx", 5], ["NtFlushKey", 1], ["LdrUnloadDll", 1], ["RtlDestroyEnvironment", 1], ["RtlSubscribeWnfStateChangeNotification", 9], ["RtlUnsubscribeWnfStateChangeNotification", 1], ["RtlFirstEntrySList", 1]]);
returns(N, 0xc0000061, [["NtLoadKey ZwLoadKey", 2], ["NtUnloadKey ZwUnloadKey", 1], ["NtSaveKey ZwSaveKey", 2], ["NtSystemDebugControl", 6]]);
returns(N, 0xc0000022, [["NtQueryBootEntryOrder", 2], ["NtQueryBootOptions", 2], ["NtEnumerateBootEntries", 2], ["NtSetInformationToken", 4]]);
returns(N, 0xc00000bb, [["NtPowerInformation", 5], ["RtlWow64IsWowGuestMachineSupported", 2], ["RtlSetSearchPathMode", 1]]);

const itemsOf = (c) => (c.m.state.pool ??= { items: new Map(), workers: new Set() }).items;
add(K, "CreateThreadpoolIo", 4, (c) => { const file = handleOf(c); if (!file) return c.fail(6); const at = c.m.alloc(32); itemsOf(c).set(at, { at, kind: "work", target: c.n(1), argument: c.n(2), pending: 0, running: 0, due: Infinity, period: 0 }); return at; });
returns(K, 0, [["StartThreadpoolIo CancelThreadpoolIo CloseThreadpoolIo", 1], ["WaitForThreadpoolIoCallbacks", 2], ["DisassociateCurrentThreadFromCallback", 1]]);
add(K, "GetNumaProcessorNode", 2, (c) => { c.m.write(c.n(1), Uint8Array.of(0)); return 1; });
add(K, "GetNumaNodeProcessorMask", 2, (c) => { c.m.put64(c.n(1), 255); return 1; });
add(K, "GetProcessWorkingSetSizeEx", 4, (c) => { c.m.putPtr(c.n(1), 0x32000); c.m.putPtr(c.n(2), 0x159000); c.m.put32(c.n(3), 0); return 1; });
returns(K, 1, [["DeleteVolumeMountPoint*", 1], ["ScrollConsoleScreenBuffer*", 5], ["SetConsoleScreenBufferInfoEx", 2], ["SetComputerName*", 1]]);
add(K, "WriteConsoleInput*", 4, (c) => { c.m.put32(c.n(3), c.d(2)); return 1; });
fails(6, K, [["ClearCommBreak SetCommBreak", 1], ["TransmitCommChar", 2]]);
fails(2, K, [["CallNamedPipe*", 7]]);
fails(1314, K, [["SetSystemPowerState", 2]]);
add(K, "CreateMailslot*", 4, (c) => c.m.open({ kind: "object" }));
add(K, "GetMailslotInfo", 5, (c) => { [0, 0xffffffff, 0, 0xffffffff].forEach((value, i) => { if (c.n(i + 1)) c.m.put32(c.n(i + 1), value); }); return 1; });
const LANGUAGES = { 0x409: "English (United States)", 0x809: "English (United Kingdom)", 0x407: "German (Germany)", 0x40c: "French (France)", 0x40a: "Spanish (Spain)", 0x410: "Italian (Italy)", 0x411: "Japanese (Japan)", 0x804: "Chinese (Simplified, China)" };
add(K, "VerLanguageName*", 3, (c) => { const text = (LANGUAGES[c.d(0) & 0xffff] ?? "Language Neutral").slice(0, Math.max(0, c.d(2) - 1)); c.m.putString(c.n(1), text, c.wide); return text.length; });
add(K, "FatalAppExit*", 2, (c) => { c.pc.log("window", "Showed a message", c.n(1) ? c.s(1) : "", 0); return as(c, "ExitProcess", [3]); });
add(K, "FatalExit", 1, (c) => as(c, "ExitProcess", [c.n(0)]));

const DOWN = 81;
returns("wldap32.dll", DOWN, [["ldap_bind_s* ldap_bind_s", 4], ["ldap_simple_bind_s* ldap_simple_bind_s", 3], ["ldap_connect", 2], ["ldap_search_s* ldap_search_s", 7], ["ldap_search_st* ldap_search_st", 8], ["ldap_search_ext_s* ldap_search_ext_s", 11], ["LdapGetLastError", 0]]);
returns("wldap32.dll", 0, [["ldap_msgfree", 1], ["ldap_value_free_len ldap_value_free ldap_value_free* ldap_memfree ldap_memfree*", 1], ["ldap_first_entry", 2], ["ldap_next_entry", 2], ["ldap_first_attribute ldap_first_attribute*", 3], ["ldap_next_attribute ldap_next_attribute*", 3], ["ldap_get_dn ldap_get_dn*", 2], ["ldap_get_values_len ldap_get_values_len* ldap_get_values ldap_get_values*", 3], ["ldap_count_entries", 2], ["ldap_set_option ldap_set_option* ldap_get_option ldap_get_option*", 3], ["ldap_unbind ldap_unbind_s", 1], ["ber_free", 2]]);
add("wldap32.dll", "ldap_init ldap_init* ldap_open ldap_open*", 2, (c) => c.m.alloc(256));
add("wldap32.dll", "ldap_sslinit ldap_sslinit*", 3, (c) => c.m.alloc(256));
add("wldap32.dll", "ldap_err2string ldap_err2string*", 1, (c) => c.m.newString(c.d(0) ? "Server Down" : "Success", c.wide));
add("wldap32.dll", "LdapMapErrorToWin32", 1, (c) => (c.d(0) ? 1722 : 0));
for (const name of Object.keys(APIS)) if (/^(?:ldap_|ber_|Ldap)/.test(name)) APIS[name][2] = "c";

returns("wer.dll", 0, [["WerReportAddFile", 4], ["WerReportCloseHandle", 1], ["WerReportSetParameter", 4], ["WerReportSetUIOption", 3], ["WerReportAddDump", 7]]);
add("wer.dll", "WerReportCreate", 4, (c) => { c.m.putPtr(c.n(3), c.m.open({ kind: "object" })); return 0; });
add("wer.dll", "WerReportSubmit", 4, (c) => { if (c.n(3)) c.m.put32(c.n(3), 4); return 0; });

returns(V, 0, [["VaultFree", 1], ["VaultCloseVault", 1]]);
returns(V, 1168, [["VaultOpenVault", 3], ["VaultGetItem", 8]]);
add(V, "VaultEnumerateItems", 4, (c) => { c.m.put32(c.n(2), 0); c.m.putPtr(c.n(3), 0); return 0; });

add(L, "SHRegSetPath*", 5, (c) => as(c, `SHSetValue${c.wide ? "W" : "A"}`, [c.n(0), c.n(1), c.n(2), 2, c.n(3), (c.s(3).length + 1) * (c.wide ? 2 : 1)]));
add(L, "StrCpyW", 2, (c) => as(c, "lstrcpyW", [c.n(0), c.n(1)]));
add(L, "StrCatW", 2, (c) => as(c, "lstrcatW", [c.n(0), c.n(1)]));
add(L, "IsCharSpace*", 1, (c) => /\s/.test(String.fromCharCode(c.d(0) & (c.wide ? 0xffff : 255))));
add(L, "StrRStrI*", 3, (c) => { const size = c.wide ? 2 : 1, all = c.s(0), end = c.n(1) ? (c.n(1) - c.n(0)) / size : all.length, wanted = c.s(2).toLowerCase(), at = wanted ? all.toLowerCase().lastIndexOf(wanted, end - 1) : -1; return at < 0 || end <= 0 ? 0 : c.n(0) + at * size; });
add(L, "StrRChrI*", 3, (c) => { const size = c.wide ? 2 : 1, all = c.s(0), end = c.n(1) ? (c.n(1) - c.n(0)) / size : all.length, at = all.slice(0, end).toLowerCase().lastIndexOf(String.fromCharCode(c.d(2) & 0xffff).toLowerCase()); return at < 0 ? 0 : c.n(0) + at * size; });
add(L, "StrToInt64Ex*", 3, (c) => { const text = c.s(0).trim(), found = c.d(1) & 1 && /^0x[\da-f]+/i.exec(text) ? /^0x[\da-f]+/i.exec(text)[0] : /^-?\d+/.exec(text)?.[0]; if (!found) return 0; c.m.put64(c.n(2), found[0] === "-" ? -BigInt(found.slice(1)) : BigInt(found)); return 1; });
add(L, "PathBuildRoot*", 2, (c) => { if (c.d(1) < 26) c.m.putString(c.n(0), `${String.fromCharCode(65 + c.d(1))}:\\`, c.wide); return c.n(0); });
add(L, "PathIsPrefix*", 2, (c) => { const [a, b] = [c.s(0), c.s(1)].map((path) => path.toLowerCase().replace(/\\$/, "")); return b === a || b.startsWith(`${a}\\`); });
add(L, "PathIsSameRoot*", 2, (c) => { const [a, b] = [c.s(0), c.s(1)].map((path) => /^(?:[a-z]:|\\\\[^\\]+\\[^\\]+)/i.exec(path)?.[0].toLowerCase()); return Boolean(a) && a === b; });
add(L, "PathFindOnPath*", 2, (c) => { const room = c.m.alloc(1040), wide = c.wide, found = as(c, `SearchPath${wide ? "W" : "A"}`, [0, c.n(0), 0, 260, room, 0]); if (found) c.m.putString(c.n(0), c.m.string(room, wide), wide); c.m.free(room); return found ? 1 : 0; });
add(L, "PathUnExpandEnvStrings*", 3, (c) => { const path = c.s(0), found = ["ALLUSERSPROFILE", "APPDATA", "ProgramFiles", "SystemRoot", "USERPROFILE", "SystemDrive"].map((name) => [name, c.pc.env(name)]).filter(([, value]) => value && path.toLowerCase().startsWith(value.toLowerCase())).sort((a, b) => b[1].length - a[1].length)[0]; if (!found) return 0; const text = `%${found[0]}%${path.slice(found[1].length)}`; if (text.length >= c.d(2)) return 0; c.m.putString(c.n(1), text, c.wide); return 1; });
returns(L, 1, [["PathMakeSystemFolder* PathUnmakeSystemFolder*", 1]]);
returns(L, 0, [["PathIsSystemFolder*", 2], ["SHSendMessageBroadcast*", 3], ["SHRegSetUSValue*", 6]]);
returns(L, 0x80004002, [["ConnectToConnectionPoint", 6]]);

add(U, "GetWindowInfo", 2, (c) => { const at = c.n(1); if (!as(c, "GetWindowRect", [c.n(0), at + 4])) return 0; as(c, "GetWindowRect", [c.n(0), at + 20]); c.m.put32(at + 36, as(c, "GetWindowLongW", [c.n(0), -16])); c.m.put32(at + 40, as(c, "GetWindowLongW", [c.n(0), -20])); [0, 8, 8].forEach((value, i) => c.m.put32(at + 44 + i * 4, value)); c.m.write(at + 56, Uint8Array.of(0, 0, 0, 10)); return 1; });
add(U, "GetTitleBarInfo", 2, (c) => { if (!as(c, "GetWindowRect", [c.n(0), c.n(1) + 4])) return 0; c.m.write(c.n(1) + 20, new Uint8Array(24)); return 1; });
returns(U, -1, [["EnumProps*", 2], ["EnumPropsEx*", 3]]);
returns(U, 1, [["AnimateWindow", 3], ["SetUserObjectSecurity", 3], ["UnloadKeyboardLayout", 1], ["SetDoubleClickTime", 1], ["DrawAnimatedRects", 4]]);
returns(U, 0, [["ChangeDisplaySettings*", 2], ["CallMsgFilter*", 2], ["GetClipboardViewer", 0], ["DragDetect", 3], ["DdeConnect", 4], ["DdeDisconnect", 1], ["DdeClientTransaction", 8], ["CloseTouchInputHandle", 1], ["GetTouchInputInfo", 4]]);
returns(U, 1, [["DdeUninitialize", 1], ["DdeFreeStringHandle", 2], ["DdeFreeDataHandle", 1]]);
add(U, "DdeInitialize*", 4, (c) => { c.m.put32(c.n(0), 1); return 0; });
add(U, "DdeCreateStringHandle*", 3, (c) => c.m.newString(c.s(1), true));
fails(122, U, [["GetUserObjectSecurity", 5]]);
add(U, "GetProcessDefaultLayout", 1, (c) => { c.m.put32(c.n(0), 0); return 1; });
same(U, "RealGetWindowClassW", "GetClassNameW"); same(U, "RealGetWindowClassA", "GetClassNameA");
add(U, "GetWindowDisplayAffinity", 2, (c) => { c.m.put32(c.n(1), 0); return 1; });
fails(87, U, [["GetLayeredWindowAttributes", 4]]);
add(U, "CreateCursor", 7, (c) => c.m.open({ kind: "object" }));

returns("comctl32.dll", 1, [["FlatSB_GetScrollProp", 3]]);
for (const [flat, real] of [["EnableScrollBar", "EnableScrollBar"], ["ShowScrollBar", "ShowScrollBar"], ["GetScrollRange", "GetScrollRange"], ["SetScrollRange", "SetScrollRange"]]) if (APIS[real]) same("comctl32.dll", `FlatSB_${flat}`, real);
returns("uxtheme.dll", 0x80070006, [["GetThemeString", 6], ["HitTestThemeBackground", 10], ["GetThemeStream", 7], ["GetThemeBitmap", 6], ["GetThemeDocumentationProperty", 4]]);
returns("uxtheme.dll", 0, [["GetThemeSysInt", 3], ["IsThemeDialogTextureEnabled", 1], ["BeginPanningFeedback", 1], ["UpdatePanningFeedback", 4], ["EndPanningFeedback", 2], ["GetBufferedPaintTargetRect", 2]]);

returns(G, 1, [["ModifyWorldTransform", 3], ["PolyDraw", 4], ["SetDeviceGammaRamp", 2], ["UpdateColors", 1]]);
returns(G, 0, [["GetEnhMetaFile* GetMetaFile*", 1], ["GetFontResourceInfoW", 4], ["DescribePixelFormat", 4], ["GetMetaFileBitsEx", 3], ["GetPath", 4], ["SetBitmapBits", 3]]);
returns(G, -1, [["GetGlyphOutline*", 7]]);
returns(G, 0xc0000001, [["D3DKMTCloseAdapter D3DKMTEnumAdapters D3DKMTQueryAdapterInfo D3DKMTQueryStatistics", 1], ["D3DKMTSetProcessSchedulingPriorityClass", 2]]);
add(G, "GetDeviceGammaRamp", 2, (c) => { for (let row = 0; row < 3; row++) for (let i = 0; i < 256; i++) c.m.put16(c.n(1) + (row * 256 + i) * 2, i * 257); return 1; });
fails(2000, "opengl32.dll", [["wglCreateContext", 1], ["wglMakeCurrent", 2], ["wglDeleteContext", 1], ["wglUseFontBitmaps*", 4], ["wglGetProcAddress", 1]]);
returns("opengl32.dll", 0, [["wglGetCurrentContext wglGetCurrentDC", 0], ["glGetString", 1], ["glGetError", 0]]);

returns("winmm.dll", 0, [["joyGetNumDevs", 0]]);
returns("winmm.dll", 165, [["joyGetPos", 2], ["joyGetPosEx", 2]]);
returns("winmm.dll", 2, [["waveOutGetDevCaps*", 3], ["joyGetDevCaps*", 3], ["mixerGetDevCaps*", 3], ["mixerGetID", 3]]);
add("winmm.dll", "timeGetDevCaps", 2, (c) => { c.m.put32(c.n(0), 1); c.m.put32(c.n(0) + 4, 1000000); return 0; });
returns("avicap32.dll", 0, [["capGetDriverDescription*", 5]]);

add(W, "WSAAsyncGetHostByName WSAAsyncGetServByName", 5, (c) => c.fail(10055));
APIS.WSAAsyncGetServByName[0] = 6;
returns(W, -1, [["WSACancelAsyncRequest", 1]]);
add(H, "ConvertInterfaceLuidToIndex", 2, (c) => { c.m.put32(c.n(1), 12); return 0; });
add(H, "ConvertInterfaceGuidToLuid", 2, (c) => { c.m.put64(c.n(1), 0x6008000000000n); return 0; });
returns(H, 1168, [["GetIpNetEntry2", 1], ["ResolveIpNetEntry2", 2], ["GetIfEntry", 1]]);
returns(H, 5, [["CreateIpForwardEntry2 SetIpForwardEntry2 CreateUnicastIpAddressEntry DeleteUnicastIpAddressEntry SetIpInterfaceEntry CreateIpNetEntry", 1]]);
returns(H, 0, [["SetCurrentThreadCompartmentId", 1], ["InitializeUnicastIpAddressEntry InitializeIpForwardEntry", 1]]);
returns(H, 997, [["NotifyAddrChange", 2]]);
returns(H, 1, [["CancelIPChangeNotify", 1]]);

returns("oleaut32.dll", 0x800a01e1, [["OleLoadPicturePath", 6], ["OleLoadPicture", 5]]);
returns("oleaut32.dll", NOT_IMPLEMENTED, [["OleCreateFontIndirect", 3], ["OleCreatePictureIndirect", 4], ["CreateDispTypeInfo", 3], ["CreateStdDispatch", 4]]);
returns("oleaut32.dll", 0x80029c4a, [["LoadTypeLibEx", 3]]);
returns("oleaut32.dll", 0x8002801d, [["QueryPathOfRegTypeLib", 5]]);
returns(S, NOT_IMPLEMENTED, [["SHCreateShellItem", 4], ["SHGetImageList", 3], ["SHCreateItemFromRelativeName", 5], ["SHGetPropertyStoreFromParsingName", 5]]);
returns(S, 0, [["SHFlushSFCache", 0]]);
add(S, "SHGetPathFromIDListEx", 4, (c) => as(c, "SHGetPathFromIDListW", [c.n(0), c.n(1)]));
const hls = (color) => { const [r, g, b] = [color & 255, (color >> 8) & 255, (color >> 16) & 255], high = Math.max(r, g, b), low = Math.min(r, g, b), light = Math.floor(((high + low) * 240 + 255) / 510); if (high === low) return [160, light, 0]; const gap = high - low, sum = high + low, full = light <= 120 ? Math.floor((gap * 240 + (sum >> 1)) / sum) : Math.floor((gap * 240 + ((510 - sum) >> 1)) / (510 - sum)), part = (one) => Math.floor(((high - one) * 40 + (gap >> 1)) / gap), hue = r === high ? part(b) - part(g) : g === high ? 80 + part(r) - part(b) : 160 + part(g) - part(r); return [(hue + 240) % 240, light, full]; };
const fromHls = (hue, light, full) => { if (!full) { const grey = Math.floor((light * 255) / 240); return grey | (grey << 8) | (grey << 16); } const top = light <= 120 ? Math.floor((light * (240 + full) + 120) / 240) : light + full - Math.floor((light * full + 120) / 240), low = 2 * light - top, one = (at) => { const h = (at + 240) % 240, value = h < 40 ? low + Math.floor(((top - low) * h + 20) / 40) : h < 120 ? top : h < 160 ? low + Math.floor(((top - low) * (160 - h) + 20) / 40) : low; return Math.floor((value * 255 + 120) / 240); }; return one(hue + 80) | (one(hue) << 8) | (one(hue - 80) << 16); };
add(L, "ColorRGBToHLS", 4, (c) => { hls(c.d(0)).forEach((value, i) => c.m.put16(c.n(i + 1), value)); return 0; });
add(L, "ColorHLSToRGB", 3, (c) => fromHls(c.d(0) & 0xffff, c.d(1) & 0xffff, c.d(2) & 0xffff));
add(L, "ColorAdjustLuma", 3, (c) => { const [hue, light, full] = hls(c.d(0)), step = signed(c.d(1)), next = !c.d(2) ? light + (step * 240) / 1000 : step > 0 ? light + ((240 - light) * step) / 1000 : (light * (1000 + step)) / 1000; return fromHls(hue, Math.min(240, Math.max(0, Math.trunc(next))), full); });
returns(S, 0x80004005, [["GetCurrentProcessExplicitAppUserModelID", 1]]);
fails(0x80092004, C, [["CertGetIssuerCertificateFromStore", 4], ["CertFindCTLInStore CertGetCRLFromStore", 6], ["CryptAcquireCertificatePrivateKey", 6], ["CryptMsgControl", 4], ["CertDeleteCertificateFromStore", 1], ["CertSaveStore", 6], ["CryptSignMessage", 7], ["CryptMsgOpenToEncode", 6], ["CryptEncodeObjectEx", 7], ["CryptImportPublicKeyInfoEx2", 5]]);
APIS.CertGetCRLFromStore[0] = 4;
add(C, "CryptMemFree", 1, (c) => { c.m.free(c.n(0)); return 0; });
add(C, "PFXIsPFXBlob", 1, (c) => { const data = c.data(c.m.ptr(c.n(0) + c.m.word), Math.min(c.m.u32(c.n(0)), 16)); return data[0] === 0x30 && latin(data).includes("\x02\x01\x03"); });
returns("bcrypt.dll", 0xc00000bb, [["BCryptGenerateKeyPair", 4], ["BCryptFinalizeKeyPair", 2], ["BCryptExportKey", 7], ["BCryptSecretAgreement", 4], ["BCryptDeriveKey", 7]]);
returns(A, 6, [["RegCreateKeyTransacted*", 11]]);
const counters = (c, text) => { const at = c.m.newString(text, true), out = c.m.alloc(16); c.m.put16(out, text.length * 2); c.m.put16(out + 2, text.length * 2 + 2); c.m.putPtr(out + c.m.word, at); return out; };
add(A, "LsaGetUserName", 2, (c) => { if (c.n(0)) c.m.putPtr(c.n(0), counters(c, c.pc.env("USERNAME") ?? "demo")); if (c.n(1)) c.m.putPtr(c.n(1), counters(c, c.pc.env("USERDOMAIN") ?? "DESKTOP-DEMO")); return 0; });
add("wldp.dll", "WldpQueryWindowsLockdownMode", 1, (c) => { c.m.put32(c.n(0), 0); return 0; });
add("wldp.dll", "WldpQueryDynamicCodeTrust", 3, steady(0));
fails(50, K, [["GetFileInformationByName", 4]]);
same(K, "VirtualAlloc2FromApp", "VirtualAlloc2");
fails(5, A, [["EncryptFile*", 1], ["AuditSetSystemPolicy", 2], ["AuditQuerySystemPolicy", 3]]);
returns(A, 5, [["OpenEncryptedFileRaw*", 3]]);
returns(A, 0, [["IsTokenRestricted", 1]]);
returns("dsrole.dll", 0x80070005, [["DsRoleFreeMemory", 1]]);
returns("hid.dll", 0, [["HidD_FreePreparsedData HidD_GetPreparsedData", 1], ["HidD_GetManufacturerString HidD_GetProductString HidD_GetSerialNumberString", 3]]);
APIS.HidD_GetPreparsedData[0] = 2;
fails(126, "dbghelp.dll", [["SymLoadModule64", 7], ["SymFindFileInPath", 10], ["SymSearch", 11]]);
returns("dbghelp.dll", 1, [["SymUnloadModule64", 3]]);

const ERRORS = (c) => c.m.string(as(c, "strerror", [0]), false);
crt("_strerror", (c) => c.m.newString(`${c.n(0) ? `${c.s(0, false)}: ` : ""}${ERRORS(c)}\n`, false));
crt("_wfreopen freopen _wfreopen_s freopen_s", (c) => {
  const safe = c.name.endsWith("_s"), wide = c.name.startsWith("_w"), shift = safe ? 1 : 0, path = c.n(shift) ? c.s(shift, wide) : "", stream = c.n(2 + shift);
  if (safe) c.m.putPtr(c.n(0), stream);
  if (!/^(?:con(?:out|in)?\$?|nul)$/i.test(path)) (c.m.state.reopened ??= new Map()).set(stream, path);
  return safe ? 0 : stream;
});
const clock = (c, at) => { const [second, minute, hour, day, month, year, week] = Array.from({ length: 7 }, (_, i) => signed(c.m.u32(at + i * 4))), two = (n) => String(n).padStart(2, "0"); return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][week] ?? "???"} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][month] ?? "???"} ${two(day)} ${two(hour)}:${two(minute)}:${two(second)} ${year + 1900}\n`; };
crt("asctime _wasctime", (c) => c.m.newString(clock(c, c.n(0)), c.name === "_wasctime"));
crt("asctime_s _wasctime_s", (c) => { c.m.putString(c.n(0), clock(c, c.n(2)), c.name === "_wasctime_s"); return 0; });
crt("_mbslen", (c) => c.s(0, false).length);
crt("_mbsstr", (c) => as(c, "strstr", [c.n(0), c.n(1)]));
crt("_mbsnbcpy", (c) => as(c, "strncpy", [c.n(0), c.n(1), c.n(2)]));
crt("_mbsnicmp", (c) => compare(c.s(0, false).slice(0, c.n(2)).toLowerCase(), c.s(1, false).slice(0, c.n(2)).toLowerCase()));
crt("_ismbcspace", (c) => (/\s/.test(String.fromCharCode(c.d(0))) ? 1 : 0));
crt("_ismbcalnum", (c) => (/[a-z\d]/i.test(String.fromCharCode(c.d(0))) ? 1 : 0));
crt("_ismbcalpha", (c) => (/[a-z]/i.test(String.fromCharCode(c.d(0))) ? 1 : 0));
crt("_getmaxstdio", () => 512);
crt("_setmaxstdio", (c) => c.d(0));
crt("___lc_handle_func", (c) => (c.m.state.localeHandles ??= c.m.alloc(32)));
crt("__p___mb_cur_max", (c) => { const at = (c.m.state.widest ??= c.m.alloc(16)); c.m.put32(at, 1); return at; });
crt("_Stolx _Stollx _Stoulx _Stoullx", (c) => { const long = c.name.includes("ll"), signedKind = !c.name.includes("ou"), text = c.s(0, false), base = c.d(2) || 10, found = /^\s*([-+]?)(0x)?([\da-z]*)/i.exec(text), digits = [...(found?.[3] ?? "")].filter((letter, i, all) => all.slice(0, i + 1).every((one) => parseInt(one, 36) < base)); if (c.n(3)) c.m.put32(c.n(3), 0); if (c.n(1)) c.m.putPtr(c.n(1), c.n(0) + (digits.length ? found[0].length - found[3].length + digits.length : 0)); let value = digits.reduce((sum, one) => sum * BigInt(base) + BigInt(parseInt(one, 36)), 0n); if (found?.[1] === "-") value = -value; return long ? c.long(BigInt.asUintN(64, value)) : Number(BigInt.asUintN(32, value)) | (signedKind ? 0 : 0); });
crt("modff", (c) => { const value = c.f(0, true), rest = Math.trunc(value), at = c.m.is64 ? c.n(1) : c.n(1), view = new DataView(new ArrayBuffer(4)); view.setFloat32(0, rest, true); c.m.write(at, new Uint8Array(view.buffer)); return c.real(value - rest, true); });
crt("fmaf", (c) => c.real(c.f(0, true) * c.f(1, true) + c.f(2, true), true));
add("mfplat.dll", "MFStartup", 2, steady(0));
add("mfplat.dll", "MFShutdown", 0, steady(0));
crt("_mbsnbcpy_s", (c) => as(c, "strncpy_s", [c.n(0), c.n(1), c.n(2), c.n(3)]));
crt("_tempnam _wtempnam", (c) => { const wide = c.name === "_wtempnam", folder = c.pc.env("TMP") ?? (c.n(0) ? c.s(0, wide) : "C:\\Users\\demo\\AppData\\Local\\Temp"), start = c.n(1) ? c.s(1, wide) : ""; for (let number = 2; ; number++) { const path = `${folder.replace(/\\$/, "")}\\${start}${number}`; if (!c.pc.lookup(path) && !c.pc.isDirectory(path)) return c.m.newString(path, wide); } });
add(S, "InitNetworkAddressControl", 0, steady(1));
add(N, "RtlConvertSidToUnicodeString", 3, (c) => {
  const at = c.m.alloc(c.m.word);
  as(c, "ConvertSidToStringSidW", [c.n(1), at]);
  const text = c.text(c.m.ptr(at), true), { word } = c.m;
  if (c.d(2) & 255) c.m.putPtr(c.n(0) + word, c.m.newString(text, true)); else { if (c.m.u16(c.n(0) + 2) < text.length * 2) return 0x80000005; c.m.putString(c.m.ptr(c.n(0) + word), text, true); }
  c.m.put16(c.n(0), text.length * 2);
  if (c.d(2) & 255) c.m.put16(c.n(0) + 2, text.length * 2 + 2);
  return 0;
});
add(N, "RtlOpenCurrentUser", 2, (c) => { c.m.putPtr(c.n(1), c.m.open({ kind: "key", path: "HKCU" })); return 0; });
add(N, "NtQueryMultipleValueKey", 6, steady(0xc0000034));
add(N, "NtQuerySystemInformationEx", 6, steady(0xc0000003));
add(U, "GetDpiForMonitorInternal", 4, (c) => { c.m.put32(c.n(2), 96); c.m.put32(c.n(3), 96); return 1; });
add(U, "IsThreadDesktopComposited", 0, steady(1));
add(U, "GetDisplayConfigBufferSizes", 3, (c) => { c.m.put32(c.n(1), 0); c.m.put32(c.n(2), 0); return 0; });
add(U, "QueryDisplayConfig", 6, (c) => { c.m.put32(c.n(1), 0); c.m.put32(c.n(3), 0); return 0; });
add(U, "DisplayConfigGetDeviceInfo", 1, steady(87));
returns(U, 1, [["SetWindowCompositionAttribute", 2]]);
add(U, "GetUpdateRgn", 3, steady(1));
fails(1168, K, [["GetApplicationRestartSettings", 4]], 0x80070490);
const PDH = "pdh.dll", NO_DATA = 0x800007d5, NO_OBJECT = 0xc0000bb8;
returns(PDH, 0, [["PdhConnectMachine*", 1]]);
returns(PDH, NO_DATA, [["PdhEnumObjects*", 6]]);
returns(PDH, NO_OBJECT, [["PdhEnumObjectItems*", 9], ["PdhGetDefaultPerfObject*", 4], ["PdhExpandWildCardPath*", 5], ["PdhLookupPerfNameByIndex*", 4]]);
returns(G, 0xc000000d, [["D3DKMTOpenAdapterFromHdc D3DKMTOpenAdapterFromDeviceName D3DKMTOpenAdapterFromGdiDisplayName", 1]]);
fails(1168, "setupapi.dll", [["SetupDiGetDeviceInterfacePropertyW", 8]]);
returns(A, 4201, [["WmiOpenBlock", 3], ["WmiQueryAllData*", 3], ["WmiCloseBlock", 1]]);
fails(259, "powrprof.dll", [["EnumPwrSchemes", 2]]);
add("powrprof.dll", "GetActivePwrScheme", 1, (c) => { c.m.put32(c.n(0), 0); return 1; });
const PW = "powrprof.dll", SCHEME = [0x22, 0x42, 0x1b, 0x38, 0x94, 0xf6, 0xf0, 0x41, 0x96, 0x85, 0xff, 0x5b, 0xb2, 0x60, 0xdf, 0x2e], SCHEMES = 16, GONE = 259, MORE_ROOM = 234;
const giveBytes = (c, data, to, size) => { const room = c.m.u32(size); c.m.put32(size, data.length); if (!to) return 0; if (room < data.length) return MORE_ROOM; c.m.write(to, data); return 0; };
add(PW, "PowerGetActiveScheme", 2, (c) => { const at = c.m.alloc(16); c.m.write(at, Uint8Array.from(SCHEME)); c.m.putPtr(c.n(1), at); return 0; });
add(PW, "PowerEnumerate", 7, (c) => (c.d(3) === SCHEMES && c.d(4) === 0 ? giveBytes(c, Uint8Array.from(SCHEME), c.n(5), c.n(6)) : GONE));
add(PW, "PowerReadFriendlyName", 6, (c) => (c.n(3) || c.n(2) ? 2 : giveBytes(c, c.m.encode("Balanced", true), c.n(4), c.n(5))));
add(PW, "PowerReadACValueIndex PowerReadDCValueIndex", 5, (c) => { c.m.put32(c.n(4), 0); return 0; });
returns(PW, 2, [["PowerReadACValue PowerReadDCValue", 7]]);
returns(PW, 0, [["PowerSetActiveScheme", 2], ["PowerWriteACValueIndex PowerWriteDCValueIndex", 5]]);
returns(PW, 1, [["PowerDeterminePlatformRole", 0], ["PowerDeterminePlatformRoleEx", 1]]);
add("hid.dll", "HidD_GetHidGuid", 1, (c) => { c.m.write(c.n(0), Uint8Array.of(0xb2, 0x55, 0x1e, 0x4d, 0x6f, 0xf1, 0xcf, 0x11, 0x88, 0xcb, 0, 0x11, 0x11, 0, 0, 0x30)); return 0; });
fails(87, "hid.dll", [["HidD_GetAttributes", 2], ["HidD_GetPreparsedData", 2], ["HidD_FreePreparsedData", 1], ["HidD_GetProductString HidD_GetManufacturerString HidD_GetSerialNumberString HidD_GetFeature HidD_SetFeature HidD_GetInputReport HidD_SetOutputReport", 3]]);
add("imm32.dll", "ImmCreateContext", 0, (c) => c.m.open({ kind: "input" }));
returns("imm32.dll", 1, [["ImmDestroyContext", 1]]);
const MAG = "magnification.dll", PLAIN_COLOURS = [0, 6, 12, 18, 24];
returns(MAG, 1, [["MagInitialize MagUninitialize", 0], ["MagSetFullscreenColorEffect MagShowSystemCursor", 1], ["MagSetWindowTransform MagSetColorEffect", 2], ["MagSetFullscreenTransform MagSetInputTransform", 3], ["MagSetWindowFilterList", 4]]);
add(MAG, "MagGetFullscreenTransform", 3, (c) => { c.m.put32(c.n(0), 0x3f800000); for (const i of [1, 2]) c.m.put32(c.n(i), 0); return 1; });
add(MAG, "MagGetFullscreenColorEffect", 1, (c) => { c.m.write(c.n(0), new Uint8Array(100)); for (const i of PLAIN_COLOURS) c.m.put32(c.n(0) + i * 4, 0x3f800000); return 1; });
add("mscoree.dll", "CorExitProcess", 1, (c) => leaveProcess(c));
fails(18, K, [["Heap32ListFirst Heap32ListNext", 2], ["Heap32First", 3], ["Heap32Next", 1]]);
const WORKSTATION_NUMBERS = 216, SERVER_NUMBERS = 68;
add("netapi32.dll", "NetStatisticsGet", 5, (c) => { const size = /server/i.test(c.n(1) ? c.s(1, true) : "") ? SERVER_NUMBERS : WORKSTATION_NUMBERS, at = c.m.alloc(size); c.m.write(at, new Uint8Array(size)); c.m.put64(at, 0x1dc6b3d506140c0n); c.m.putPtr(c.n(4), at); return 0; });
fails(2, "wininet.dll", [["DeleteUrlCacheEntry DeleteUrlCacheEntry*", 1]]);

const LZ = "lz32.dll", PACKED_MARK = [0x53, 0x5a, 0x44, 0x44, 0x88, 0xf0, 0x27, 0x33], PACKED_HEAD = 14, WINDOW = 4096;
export const expandOld = (data) => {
  if (data.length < PACKED_HEAD || PACKED_MARK.some((value, i) => data[i] !== value)) return null;
  const size = new DataView(data.buffer, data.byteOffset).getUint32(10, true), out = new Uint8Array(Math.min(size, data.length * 18)), window = new Uint8Array(WINDOW).fill(32);
  let from = PACKED_HEAD, to = 0, at = WINDOW - 16;
  const keep = (value) => { if (to < out.length) out[to++] = value; window[at] = value; at = (at + 1) % WINDOW; };
  while (from < data.length && to < out.length) {
    const kinds = data[from++];
    for (let bit = 0; bit < 8 && from < data.length && to < out.length; bit++) {
      if (kinds & (1 << bit)) { keep(data[from++]); continue; }
      const low = data[from++], high = data[from++] ?? 0, start = low | ((high & 0xf0) << 4);
      for (let i = 0; i < (high & 15) + 3; i++) keep(window[(start + i) % WINDOW]);
    }
  }
  return out.subarray(0, to);
};
const expandFile = (file) => { const data = file?.kind === "file" && !file.dirty ? expandOld(file.data) : null; if (data) { file.data = data; file.at = 0; } };
add(LZ, "LZOpenFile*", 3, (c) => {
  const path = c.s(0), style = c.d(2), handle = as(c, `CreateFile${c.wide ? "W" : "A"}`, [c.n(0), style & 3 ? 0x40000000 : 0x80000000, 3, 0, style & 0x1000 ? 2 : 3, 0, 0]);
  if (handle === INVALID) return -1;
  if (c.n(1)) { c.m.write(c.n(1), new Uint8Array(136)); c.m.write(c.n(1), Uint8Array.of(136, 1)); c.m.putString(c.n(1) + 8, c.pc.normalize(path).slice(0, 127), false); }
  if (!(style & 0x1003)) expandFile(c.m.handles.get(handle));
  return handle;
});
add(LZ, "LZInit", 1, (c) => { const file = handleOf(c); if (file?.kind !== "file") return -1; expandFile(file); return c.n(0); });
add(LZ, "LZClose", 1, (c) => { as(c, "CloseHandle", [c.n(0)]); return 0; });
add(LZ, "LZRead", 3, (c) => { const file = handleOf(c); if (file?.kind !== "file") return -1; const part = takeBytes(c, file, c.d(2)); c.m.write(c.n(1), part); return part.length; });
add(LZ, "LZSeek", 3, (c) => { const file = handleOf(c); if (file?.kind !== "file") return -1; file.at = Math.max(0, signed(c.d(1)) + [0, file.at, file.data.length][c.d(2)]); return file.at; });
add(LZ, "LZCopy CopyLZFile", 2, (c) => {
  const from = handleOf(c), to = c.m.handles.get(c.n(1));
  if (from?.kind !== "file") return -1;
  if (to?.kind !== "file") return -2;
  const part = takeBytes(c, from, from.data.length);
  putBytes(to, part);
  return part.length;
});
add(LZ, "GetExpandedName*", 2, (c) => { const path = c.s(0); if (!c.pc.lookup(path)) return -1; c.m.putString(c.n(1), path, c.wide); return 1; });
returns(LZ, 0, [["LZDone", 0]]);
returns(LZ, 1, [["LZStart", 0]]);

const R2 = "rasapi32.dll", NO_ENTRY_THERE = 623, NOT_CONNECTED = 668;
const nothingListed = (size, count) => (c) => { if (c.n(size)) c.m.put32(c.n(size), 0); c.m.put32(c.n(count), 0); return 0; };
add(R2, "RasEnumConnections*", 3, nothingListed(1, 2));
add(R2, "RasEnumDevices*", 3, nothingListed(1, 2));
add(R2, "RasEnumEntries*", 5, nothingListed(3, 4));
returns(R2, NO_ENTRY_THERE, [["RasDial*", 6], ["RasGetEntryProperties*", 6], ["RasGetEntryDialParams*", 3], ["RasSetEntryDialParams*", 3], ["RasDeleteEntry*", 2], ["RasValidateEntryName*", 2]]);
returns(R2, NOT_CONNECTED, [["RasGetProjectionInfo*", 4], ["RasGetConnectStatus*", 2]]);
returns(R2, 0, [["RasHangUp*", 1], ["RasSetEntryProperties*", 6]]);
returns("imm32.dll", 0, [["ImmSimulateHotKey", 2], ["ImmConfigureIME*", 4], ["ImmGetCandidateListCount*", 2], ["ImmInstallIME*", 2]]);
add("netapi32.dll", "DsRoleGetPrimaryDomainInformation", 3, (c) => {
  if (c.d(1) !== 1) return 87;
  const w = c.m.word, at = c.m.alloc(8 + w * 3 + 16);
  c.m.putPtr(at + 8, c.m.newString("WORKGROUP", true));
  c.m.putPtr(c.n(2), at);
  return 0;
});
returns("netapi32.dll", 0, [["DsRoleFreeMemory", 1]]);
const NO_FOLDER = 0x80070003;
add(S, "SHPathPrepareForWrite*", 4, (c) => { const path = c.s(2), wanted = c.d(3) & 8 ? path.replace(/\\[^\\]*$/, "") : path; if (c.pc.isDirectory(wanted) || /^[a-z]:\\?$/i.test(wanted)) return 0; if (c.d(3) & 1) { as(c, `CreateDirectory${c.wide ? "W" : "A"}`, [c.n(2), 0]); return 0; } return NO_FOLDER; });
const OPEN_PLACES = /^\\(?:|\?\?|GLOBAL\?\?|BaseNamedObjects|Sessions|Sessions\\1|Sessions\\1\\(?:BaseNamedObjects|Windows)|KnownDlls|KnownDlls32|Device|RPC Control|Windows|Callback|AppContainerNamedObjects)$/i, CLOSED_PLACES = /^\\(?:Driver|ObjectTypes|FileSystem|Sessions\\0|Security|NLS|DriverStores|KernelObjects)$/i;
add(N, "NtOpenDirectoryObject", 3, (c) => {
  const at = c.n(2), name = at ? c.m.ptr(at + c.m.word * 2) : 0, root = at ? c.m.handles.get(c.m.ptr(at + c.m.word))?.path ?? "" : "";
  const own = name ? c.m.string(c.m.ptr(name + c.m.word), true, c.m.u16(name) / 2) : "", path = root ? `${root.replace(/\\$/, "")}\\${own}` : own;
  if (CLOSED_PLACES.test(path)) return 0xc0000022;
  if (!OPEN_PLACES.test(path)) return 0xc0000034;
  c.m.putPtr(c.n(0), c.m.open({ kind: "directory", path }));
  return 0;
});
const OBJECTS = {
  "\\": [["BaseNamedObjects", "Directory"], ["Device", "Directory"], ["KnownDlls", "Directory"], ["RPC Control", "Directory"], ["Sessions", "Directory"], ["SystemRoot", "SymbolicLink"], ["Windows", "Directory"]],
  "\\basenamedobjects": [["CoreMessagingRegistrar", "Section"], ["FontCachePort", "Event"], ["SessionImmersiveColorMutex", "Mutant"], ["__ComCatalogCache__", "Section"]],
  "\\knowndlls": ["advapi32", "combase", "gdi32", "kernel32", "kernelbase", "msvcrt", "ntdll", "ole32", "rpcrt4", "shell32", "shlwapi", "user32", "ws2_32"].map((name) => [`${name}.dll`, "Section"]),
  "\\device": [["Afd", "Device"], ["HarddiskVolume1", "Device"], ["HarddiskVolume3", "Device"], ["KsecDD", "Device"], ["NamedPipe", "Device"], ["Null", "Device"], ["Tcp", "Device"]],
};
add(N, "NtQueryDirectoryObject", 7, (c) => {
  const folder = handleOf(c), w = c.m.word, entry = w * 4, room = c.d(2), context = c.n(5);
  if (folder?.kind !== "directory") return 0xc0000008;
  const list = OBJECTS[folder.path.toLowerCase().replace(/32$/, "").replace(/^\\sessions\\1(?=\\base)/, "")] ?? [];
  let next = c.n(4) & 255 ? 0 : c.m.u32(context), used = entry, texts = 0;
  const chosen = [];
  while (next + chosen.length < list.length) {
    const size = list[next + chosen.length].reduce((sum, text) => sum + (text.length + 1) * 2, 0);
    if (used + entry + texts + size > room) break;
    chosen.push(list[next + chosen.length]); used += entry; texts += size;
    if (c.n(3) & 255) break;
  }
  if (next >= list.length) return 0x8000001a;
  if (!chosen.length) { if (c.n(6)) c.m.put32(c.n(6), entry * 2 + (list[next][0].length + list[next][1].length + 2) * 2); return 0xc0000023; }
  let at = c.n(1), text = at + used;
  c.m.write(at, new Uint8Array(used));
  for (const pair of chosen) for (const value of pair) { c.m.put16(at, value.length * 2); c.m.put16(at + 2, value.length * 2 + 2); c.m.putPtr(at + w, text); c.m.putString(text, value, true); text += value.length * 2 + 2; at += w * 2; }
  next += chosen.length;
  c.m.put32(context, next);
  if (c.n(6)) c.m.put32(c.n(6), used + texts);
  return next < list.length && !(c.n(3) & 255) ? 0x105 : 0;
});
const isGuarded = (c, path) => /^c:\\windows\\/i.test(path) && Boolean(c.pc.lookup(path));
add("sfc.dll", "SfcIsFileProtected", 2, (c) => { const path = c.m.string(c.n(1), true); return /^[a-z]:\\/i.test(path) && isGuarded(c, path) ? 1 : c.fail(5); });
returns("sfc.dll", 0, [["SfcIsKeyProtected", 3], ["SfcGetNextProtectedFile", 2]]);
fails(259, "wininet.dll", [["FindFirstUrlCacheEntry*", 3], ["FindNextUrlCacheEntry*", 3], ["FindFirstUrlCacheEntryEx*", 10], ["FindNextUrlCacheEntryEx*", 6]]);
fails(2, "wininet.dll", [["GetUrlCacheEntryInfo*", 3], ["GetUrlCacheEntryInfoEx*", 7], ["RetrieveUrlCacheEntryFile*", 4], ["CreateUrlCacheEntry*", 5], ["CommitUrlCacheEntry*", 11]]);

const IMG = "dbghelp.dll";
const headOf = (c, base) => (base > 0xffff && c.m.tryRead(base, 2)?.[0] === 0x4d ? base + c.m.u32(base + 60) : 0);
const partsOf = (c, head) => Array.from({ length: Math.min(c.m.u16(head + 6), 96) }, (_, i) => { const at = head + 24 + c.m.u16(head + 20) + i * 40, field = (offset) => c.m.u32(at + offset); return { at, start: field(12), room: field(16), size: Math.max(field(8), field(16)), file: field(20) }; });
const partOf = (c, head, rva) => partsOf(c, head).find((part) => rva >= part.start && rva < part.start + part.room) ?? null;
const placeOf = (c, head, base, rva) => { const part = partOf(c, head, rva); return part ? base + rva - part.start + part.file : 0; };
const directoryAt = (c, sectionOut) => {
  const given = c.n(0), mapped = given % 4 ? false : Boolean(c.n(1) & 255), base = given - (given % 4), head = headOf(c, base), index = c.d(2) & 0xffff;
  if (sectionOut) c.m.putPtr(sectionOut, 0);
  c.m.put32(c.n(3), 0);
  if (!head) return 0;
  const at = head + (c.m.u16(head + 24) === 0x20b ? 136 : 120), rva = index < c.m.u32(at - 4) ? c.m.u32(at + index * 8) : 0;
  if (!rva) return 0;
  c.m.put32(c.n(3), c.m.u32(at + index * 8 + 4));
  if (sectionOut) c.m.putPtr(sectionOut, partOf(c, head, rva)?.at ?? 0);
  return mapped || rva < c.m.u32(head + 84) ? base + rva : placeOf(c, head, base, rva);
};
add(N, "RtlImageDirectoryEntryToData", 4, (c) => directoryAt(c, 0));
add(IMG, "ImageDirectoryEntryToData", 4, (c) => directoryAt(c, 0));
add(IMG, "ImageDirectoryEntryToDataEx", 5, (c) => directoryAt(c, c.n(4)));
add(IMG, "ImageNtHeader", 1, (c) => headOf(c, c.n(0)));
add(N, "RtlImageNtHeaderEx", 5, (c) => { const i = c.m.is64 ? 3 : 4, head = headOf(c, c.n(1)); c.m.putPtr(c.n(i), head); return head ? 0 : 0xc000007b; });
for (const [dll, name] of [[N, "RtlImageRvaToSection"], [IMG, "ImageRvaToSection"]]) add(dll, name, 3, (c) => partOf(c, c.n(0), c.d(2))?.at ?? 0);
for (const [dll, name] of [[N, "RtlImageRvaToVa"], [IMG, "ImageRvaToVa"]]) add(dll, name, 4, (c) => { const part = partOf(c, c.n(0), c.d(2)); if (c.n(3)) c.m.putPtr(c.n(3), part?.at ?? 0); return part ? c.n(1) + c.d(2) - part.start + part.file : 0; });

const WORD_KINDS = { alpha: 0x103, alnum: 0x107, blank: 0x40, cntrl: 0x20, digit: 4, graph: 0x117, lower: 2, print: 0x157, punct: 0x10, space: 8, upper: 1, xdigit: 0x80 };
crt("wctype", (c) => WORD_KINDS[c.s(0, false)] ?? 0);
const wideMath = (name, count, work) => add(N, name, count, (c) => { const out = work(c); return typeof out === "bigint" ? c.long(BigInt.asUintN(64, out)) : out; });
const whole = (c, i) => BigInt.asIntN(64, c.big(i)), bare = (c, i) => BigInt.asUintN(64, c.big(i));
const between = (work) => (c) => (bare(c, 2) ? work(c) : c.fail(0));
wideMath("_alldiv", 4, between((c) => whole(c, 0) / whole(c, 2)));
wideMath("_allrem", 4, between((c) => whole(c, 0) % whole(c, 2)));
wideMath("_aulldiv", 4, between((c) => bare(c, 0) / bare(c, 2)));
wideMath("_aullrem", 4, between((c) => bare(c, 0) % bare(c, 2)));
wideMath("_allmul", 4, (c) => bare(c, 0) * bare(c, 2));
add(N, "RtlCopyUnicodeString", 2, (c) => {
  const [to, from] = [c.n(0), c.n(1)], w = c.m.word, size = from ? Math.min(c.m.u16(from), c.m.u16(to + 2)) : 0;
  c.m.put16(to, size);
  if (size) { const target = c.m.ptr(to + w); c.m.write(target, c.m.read(c.m.ptr(from + w), size)); if (size + 2 <= c.m.u16(to + 2)) c.m.put16(target + size, 0); }
  return 0;
});
add(N, "RtlSetUnhandledExceptionFilter", 1, (c) => { c.m.state.unhandled = c.n(0); return 0; });
returns(N, 0, [["NtUnlockFile", 5], ["NtSetInformationKey", 4], ["NtExtendSection", 2]]);
returns(N, 0xc0000061, [["NtRestoreKey", 3], ["NtReplaceKey", 3]]);
returns(N, 0xc0000022, [["NtSetVolumeInformationFile", 5]]);
add(N, "NtLockFile", 10, (c) => { if (c.n(4)) { c.m.putPtr(c.n(4), 0); c.m.putPtr(c.n(4) + c.m.word, 0); } return 0; });
add(N, "NtUnmapViewOfSectionEx", 3, (c) => APIS.NtUnmapViewOfSection[1](c));
add(N, "NtMakeTemporaryObject", 1, (c) => {
  const object = handleOf(c);
  if (!object) return 0xc0000008;
  if (object.known) c.pc.log("tamper", "Tried to swap a Windows library that every program uses", object.known, 3);
  return 0;
});
returns(N, 0, [["NtMakePermanentObject", 1], ["NtImpersonateAnonymousToken", 1]]);
add(S, "SHCloneSpecialIDList", 3, (c) => { const at = c.m.alloc(16); as(c, "SHGetSpecialFolderLocation", [c.n(0), c.d(1), at]); return c.m.ptr(at); });
returns(S, 0, [["SHExtractIconsW", 8]]);
returns("ole32.dll", 0x80004002, [["CoGetInstanceFromFile", 8]]);
add(N, "NtCreateSymbolicLinkObject", 4, (c) => {
  const at = c.n(2), w = c.m.word, name = at && c.m.ptr(at + w * 2) ? c.m.string(c.m.ptr(c.m.ptr(at + w * 2) + w), true, c.m.u16(c.m.ptr(at + w * 2)) / 2) : "", root = at ? c.m.handles.get(c.m.ptr(at + w))?.path ?? "" : "";
  if (/\\KnownDlls(?:32)?(?:\\|$)/i.test(`${root}\\${name}`)) c.pc.log("tamper", "Tried to swap a Windows library that every program uses", name, 3);
  c.m.putPtr(c.n(0), c.m.open({ kind: "object" }));
  return 0;
});
crt("_local_unwind2", function* (c) { yield* leaveScopes(c.m, c.n(0), c.m.u32(c.n(0) + 8), 0xffffffff, c.d(1)); return 0; });
crt("_local_unwind4", function* (c) { const node = c.n(1); yield* leaveScopes(c.m, node, ((c.m.u32(node + 8) ^ c.m.u32(c.n(0))) >>> 0) + 16, 0xfffffffe, c.d(2)); return 0; });
crt("_global_unwind2", (c) => unwind32(c.m, c.n(0), 0, 0));
crt("_abnormal_termination", () => 0);
add(K, "K32EnumDeviceDrivers", 3, (c) => {
  const w = c.m.word, shown = Boolean(c.m.world.windows);
  DRIVERS.slice(0, Math.floor(c.d(1) / w)).forEach((driver, i) => { const base = shown ? driverBase(w, driver) : 0n; if (w === 8) c.m.put64(c.n(0) + i * 8, base); else c.m.put32(c.n(0) + i * 4, Number(base)); });
  c.m.put32(c.n(2), DRIVERS.length * w);
  return 1;
});
const driverAt = (c, short) => {
  const wanted = BigInt.asUintN(c.m.word * 8, c.big(0)), found = c.m.word === 8 || wanted ? DRIVERS.find((driver) => driverBase(c.m.word, driver) === wanted) : null;
  if (!found) return c.fail(6);
  const text = short ? found.path.split("\\").pop() : found.path, room = c.d(2);
  if (room <= text.length) return c.fail(122);
  c.m.putString(c.n(1), text, c.wide);
  return text.length;
};
add(K, "K32GetDeviceDriverBaseName*", 3, (c) => driverAt(c, true));
add(K, "K32GetDeviceDriverFileName*", 3, (c) => driverAt(c, false));
