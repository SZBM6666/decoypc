import "./system.js";
import { add, atoms, handleOf, returns, steady } from "./api.js";
import { systemTime } from "./kernel.js";
import { plain } from "./extras.js";

const K = "kernel32.dll", N = "ntdll.dll", A = "advapi32.dll", U = "user32.dll", S = "setupapi.dll", R = "combase.dll", F = "api-ms-win-core-featurestaging-l1-1-0.dll";
const NOTHING_MORE = 259, NO_ELEMENT = 1168, NOT_SUPPORTED = 50, DENIED = 5, NOT_IMPLEMENTED = 0x80004001;
const fails = (code, names) => plain((c) => c.fail(code), names);
const pairs = (names) => names.split(" ").flatMap((name) => [`${name}A`, `${name}W`]).join(" ");

const makeSid = (c, at, authority, count) => { c.m.write(at, new Uint8Array(8 + count * 4)); c.m.write(at, Uint8Array.of(1, count)); c.m.write(at + 2, c.data(authority, 6)); };
add(A, "InitializeSid", 3, (c) => { makeSid(c, c.n(0), c.n(1), c.d(2) & 255); return 1; });
add(N, "RtlInitializeSid", 3, (c) => { makeSid(c, c.n(0), c.n(1), c.d(2) & 255); return 0; });
add(N, "RtlLengthRequiredSid", 1, (c) => 8 + c.d(0) * 4);
add(N, "RtlLengthSid", 1, (c) => 8 + c.m.u8(c.n(0) + 1) * 4);
add(N, "RtlSubAuthoritySid", 2, (c) => c.n(0) + 8 + c.d(1) * 4);
add(N, "RtlSubAuthorityCountSid", 1, (c) => c.n(0) + 1);
add(N, "RtlValidSid", 1, () => 1);

const describeOwner = (c) => {
  const { m } = c, first = m.word === 8 ? 8 : 4, at = m.alloc(first + m.word * 4 + 64), sid = at + first + m.word * 4, list = sid + 32;
  m.write(at, Uint8Array.of(1, 0, 4, 0));
  m.write(sid, Uint8Array.of(1, 1, 0, 0, 0, 0, 0, 5, 18, 0, 0, 0));
  m.write(list, Uint8Array.of(2, 0, 8, 0, 0, 0, 0, 0));
  [sid, sid, 0, list].forEach((value, i) => m.putPtr(at + first + i * m.word, value));
  return { at, sid, list };
};
const giveOwner = (c) => {
  const made = describeOwner(c);
  [made.sid, made.sid, made.list, 0, made.at].forEach((value, i) => { if (c.n(3 + i)) c.m.putPtr(c.n(3 + i), value); });
  return 0;
};
add(A, "GetSecurityInfo GetNamedSecurityInfo*", 8, giveOwner);
add(A, "GetNamedSecurityInfoA GetNamedSecurityInfoW", 8, giveOwner);
add(A, "GetSecurityDescriptorControl", 3, (c) => { c.m.put16(c.n(1), c.m.u16(c.n(0) + 2)); c.m.put32(c.n(2), 1); return 1; });
add(A, "GetSecurityDescriptorLength", 1, (c) => 20 + c.m.word * 4);
add(A, "GetAclInformation", 4, (c) => {
  if (c.d(3) === 1) { c.m.put32(c.n(1), 2); return 1; }
  const used = 8, all = Math.max(used, c.m.u16(c.n(0) + 2));
  [c.m.u16(c.n(0) + 4), used, all - used].forEach((value, i) => c.m.put32(c.n(1) + i * 4, value));
  return 1;
});
plain(() => 1, "AddAce AddMandatoryAce AddConditionalAce AddAccessDeniedAce AddAccessDeniedAceEx AddAccessAllowedObjectAce DeleteAce MakeAbsoluteSD SetServiceObjectSecurity SetSecurityDescriptorControl");
fails(1332, "GetAce");
fails(DENIED, "CreateRestrictedToken ImpersonateNamedPipeClient QueryServiceObjectSecurity");
add(A, "PrivilegeCheck", 3, (c) => { c.m.asked.add("admin"); c.m.put32(c.n(2), c.m.isAdmin ? 1 : 0); return 1; });
add(A, "AccessCheck", 8, (c) => { c.m.asked.add("admin"); c.m.put32(c.n(6), c.d(2)); c.m.put32(c.n(7), 1); return 1; });
add(A, "MapGenericMask", 2, (c) => { const rights = c.m.u32(c.n(0)); let mask = rights & 0x0fffffff; for (let i = 0; i < 4; i++) if (rights & (0x80000000 >>> i)) mask |= c.m.u32(c.n(1) + i * 4); c.m.put32(c.n(0), mask); return 0; });
plain(() => 0, pairs("BuildTrusteeWithSid BuildTrusteeWithName BuildExplicitAccessWithName"));
plain(() => 87, pairs("BuildSecurityDescriptor"));

plain((c) => c.m.open({ kind: "devices" }), `${pairs("SetupDiGetClassDevs SetupDiGetClassDevsEx SetupDiCreateDeviceInfoListEx")} SetupDiCreateDeviceInfoList`);
plain(() => 1, "SetupDiDestroyDeviceInfoList SetupDiBuildDriverInfoList SetupDiDestroyDriverInfoList SetupDiDeleteDeviceInfo");
fails(NOTHING_MORE, `SetupDiEnumDeviceInfo SetupDiEnumDeviceInterfaces ${pairs("SetupDiEnumDriverInfo")}`);
fails(13, `${pairs("SetupDiGetDeviceRegistryProperty SetupDiGetDeviceInstanceId SetupDiOpenDeviceInfo SetupDiCreateDeviceInfo SetupDiGetDeviceInterfaceDetail")} SetupDiGetDevicePropertyW SetupDiCallClassInstaller`);
add(S, "SetupOpenInfFile*", 4, (c) => c.fail(2, -1));
plain(() => 0, "SetupCloseInfFile");

returns(F, 0, [["SubscribeFeatureStateChangeNotification", 3], ["UnsubscribeFeatureStateChangeNotification", 1], ["GetFeatureEnabledState", 2], ["RecordFeatureUsage", 4], ["RecordFeatureError", 2], ["GetFeatureVariant", 4]]);
add(K, "GetCurrentPackageId", 2, steady(15700));
plain(() => 15700, "GetCurrentPackageInfo GetCurrentPackagePath");
add(K, "PowerCreateRequest", 1, (c) => c.m.open({ kind: "power" }));
plain(() => 1, "PowerSetRequest PowerClearRequest ConvertFiberToThread ChangeTimerQueueTimer FindNextChangeNotification SetNamedPipeHandleState");
returns("powrprof.dll", 0, [["PowerRegisterSuspendResumeNotification", 3], ["PowerUnregisterSuspendResumeNotification", 1], ["CallNtPowerInformation", 5]]);
fails(233, "TransactNamedPipe GetNamedPipeClientProcessId GetNamedPipeServerProcessId");
fails(NOT_SUPPORTED, "GetProcessGroupAffinity");
plain(() => NOT_SUPPORTED, "GetUnicastIpAddressTable GetUnicastIpAddressEntry GetIfEntry2 GetIfTable2 GetIpInterfaceTable GetIpForwardTable2 NotifyIpInterfaceChange NotifyUnicastIpAddressChange CancelMibChangeNotify2");

plain(() => DENIED, `${pairs("StartTrace ControlTrace QueryTrace StopTrace")} EnableTrace EnableTraceEx EnableTraceEx2 ProcessTrace CloseTrace`);
add(A, "OpenTrace*", 1, (c) => c.fail(DENIED, -1));
add(N, "EtwRegisterTraceGuidsW EtwRegisterTraceGuidsA", 8, steady(0));

fails(NO_ELEMENT, "CryptCATAdminEnumCatalogFromHash WTHelperProvDataFromStateData WTHelperGetProvSignerFromChain WTHelperGetProvCertFromChain CryptMsgGetParam CryptDecodeObject CryptDecodeObjectEx CryptGetUserKey PFXImportCertStore CertGetIntendedKeyUsage WTSQueryUserToken");
add("wintrust.dll", "CryptCATAdminAcquireContext", 3, (c) => { c.m.putPtr(c.n(0), c.m.open({ kind: "catalog" })); return 1; });
add("wintrust.dll", "CryptCATAdminAcquireContext2", 5, (c) => { c.m.putPtr(c.n(0), c.m.open({ kind: "catalog" })); return 1; });
plain(() => 1, "CryptCATAdminReleaseContext CryptCATAdminReleaseCatalogContext");
plain(() => 0, "CertFreeCertificateChainEngine NCryptFreeObject");
plain(() => 0x80090030, "NCryptOpenKey NCryptCreatePersistedKey NCryptOpenStorageProvider NCryptGetProperty NCryptSetProperty NCryptFinalizeKey");
fails(NO_ELEMENT, "CertCreateCertificateChainEngine");

plain(() => 1, "SymInitialize SymInitializeW SymCleanup TrackMouseEvent IsProcessDPIAware ScrollWindowEx SetProcessWindowStation SetThreadDesktop ImmDisableIME ImmReleaseContext SetProcessDefaultLayout");
fails(487, "SymFromAddr SymFromAddrW SymGetLineFromAddr64 SymGetLineFromAddrW64 SymGetModuleInfo64 SymGetModuleInfoW64");
plain(() => 0, "ImmGetContext SymLoadModuleEx SymLoadModuleExW NotifyWinEvent GetTextCharsetInfo");
plain(() => 1, "EnableNonClientDpiScaling Wow64EnableWow64FsRedirection EnumFontFamiliesA EnumFontFamiliesW");
add(U, "SetThreadDpiAwarenessContext", 1, (c) => { const old = c.m.state.dpiContext ?? 0x80006010; c.m.state.dpiContext = c.n(0); return old; });
add(U, "GetThreadDpiAwarenessContext", 0, (c) => c.m.state.dpiContext ?? 0x80006010);
add(U, "GetDpiAwarenessContextForProcess GetWindowDpiAwarenessContext", 1, (c) => c.m.state.dpiContext ?? 0x80006010);
add(U, "IsValidDpiAwarenessContext", 1, (c) => c.n(0) !== 0);
add(U, "AreDpiAwarenessContextsEqual", 2, (c) => c.n(0) === c.n(1));
add(U, "GetAwarenessFromDpiAwarenessContext", 1, () => 0);
add(U, "OpenWindowStation* CreateWindowStation*", 3, (c) => c.m.open({ kind: "station" }));
const box = (c, i) => [0, 4, 8, 12].map((n) => c.m.u32(c.n(i) + n) | 0), giveBox = (c, i, list) => list.forEach((value, n) => c.m.put32(c.n(i) + n * 4, value)), isEmpty = ([a, b, x, y]) => a >= x || b >= y;
add(U, "SetRectEmpty", 1, (c) => { giveBox(c, 0, [0, 0, 0, 0]); return 1; });
add(U, "CopyRect", 2, (c) => { giveBox(c, 0, box(c, 1)); return 1; });
add(U, "UnionRect", 3, (c) => { const a = box(c, 1), b = box(c, 2), sum = isEmpty(a) ? b : isEmpty(b) ? a : a.map((value, n) => (n < 2 ? Math.min : Math.max)(value, b[n])); giveBox(c, 0, isEmpty(sum) ? [0, 0, 0, 0] : sum); return !isEmpty(sum); });
add(U, "MapDialogRect", 2, (c) => { giveBox(c, 1, box(c, 1).map((value, n) => Math.round(n & 1 ? (value * 15) / 8 : (value * 7) / 4))); return 1; });
add("comctl32.dll", "CreatePropertySheetPageA CreatePropertySheetPageW", 1, (c) => c.m.open({ kind: "page" }));
plain(() => 0, pairs("PropertySheet"));
plain(() => 1, "DestroyPropertySheetPage");

add("ws2_32.dll", "WSAEnumProtocols*", 3, (c) => { if (c.n(2)) c.m.put32(c.n(2), 0); return 0; });
plain(() => 0x80090305, pairs("QuerySecurityPackageInfo"));
add(N, "RtlCopySid", 3, (c) => { c.m.write(c.n(1), c.data(c.n(2), 8 + c.m.u8(c.n(2) + 1) * 4)); return 0; });
add(N, "RtlGetCriticalSectionRecursionCount", 1, (c) => c.m.u32(c.n(0) + (c.m.is64 ? 12 : 8)));
add(N, "RtlCheckPortableOperatingSystem", 1, (c) => { c.m.write(c.n(0), Uint8Array.of(0)); return 0; });
add(N, "RtlAreLongPathsEnabled", 0, steady(0));
returns(R, NOT_IMPLEMENTED, [["CreateUri", 4], ["CoCreateFreeThreadedMarshaler", 2], ["CoGetCallContext", 2]]);
add(R, "RoOriginateLanguageException", 3, () => 1);
add(R, "CoInitialize", 1, (c) => { const again = Boolean(c.m.state.apartment); c.m.state.apartment = (c.m.state.apartment ?? 0) + 1; return again ? 1 : 0; });
add(R, "CoInitializeEx", 2, (c) => { const again = Boolean(c.m.state.apartment); c.m.state.apartment = (c.m.state.apartment ?? 0) + 1; return again ? 1 : 0; });
add(R, "CoUninitialize", 0, (c) => { c.m.state.apartment = Math.max(0, (c.m.state.apartment ?? 0) - 1); return 0; });
add(R, "CoGetApartmentType", 2, (c) => { if (!c.m.state.apartment) { c.m.put32(c.n(0), -1); c.m.put32(c.n(1), 0); return 0x800401f0; } c.m.put32(c.n(0), 1); c.m.put32(c.n(1), 0); return 0; });
add(R, "CoWaitForMultipleHandles", 5, (c) => { c.m.put32(c.n(4), 0); return 0; });
plain(() => NOT_IMPLEMENTED, "SHCreateItemFromParsingName SHCreateItemFromIDList SHCreateStreamOnFileEx");

add(K, "AddAtom*", 1, (c) => { if (c.n(0) < 0x10000) return c.n(0); const key = c.s(0).toLowerCase(), kept = atoms(c); if (!kept.has(key)) kept.set(key, 0xc000 + kept.size); return kept.get(key); });
add(K, "FindAtom*", 1, (c) => (c.n(0) < 0x10000 ? c.n(0) : atoms(c).get(c.s(0).toLowerCase()) ?? c.fail(2)));
add(K, "GetVolumePathNamesForVolumeName*", 4, (c) => { if (c.n(3)) c.m.put32(c.n(3), 5); if (!c.n(1) || c.d(2) < 5) return c.fail(234); c.m.write(c.n(1), c.m.encode("C:\\\0\0", c.wide).subarray(0, 5 * (c.wide ? 2 : 1))); return 1; });
add(N, "RtlGetInterruptTimePrecise", 1, (c) => { const ticks = BigInt(Math.round(c.m.now() * 10000)); c.m.put64(c.n(0), ticks); return ticks; });
add(K, "WerGetFlags", 2, (c) => { c.m.put32(c.n(1), 0); return 0; });
add(K, "WerSetFlags", 1, () => 0);
returns("userenv.dll", 0, [["EnterCriticalPolicySection", 1]]);
returns("userenv.dll", 1, [["RegisterGPNotification", 2], ["UnregisterGPNotification", 1], ["LeaveCriticalPolicySection", 1]]);
add(N, "EtwEventWriteNoRegistration", 4, steady(0));
const M = "msvcrt.dll", T = "oleaut32.dll", crt = (names, handler) => add(M, names, 0, handler, "c");
crt("_encode_pointer _decode_pointer", (c) => c.n(0));
crt("_encoded_null", () => 0);
crt("__crtGetShowWindowMode", () => 1);
crt("_get_heap_handle", (c) => c.m.processHeap);
crt("_cputs", (c) => { c.pc.print(c.s(0, false)); return 0; });
crt("_cputws", (c) => { c.pc.print(c.s(0, true)); return 0; });
crt("?_set_se_translator@@YAP6AXIPAU_EXCEPTION_POINTERS@@@ZP6AXI0@Z@Z ?_set_se_translator@@YAP6AXIPEAU_EXCEPTION_POINTERS@@@ZP6AXI0@Z@Z", () => 0);
const DAY = 86400000, FIRST_DAY = Date.UTC(1899, 11, 30);
const giveReal = (c, at, value) => { const bytes = new Uint8Array(8); new DataView(bytes.buffer).setFloat64(0, value, true); c.m.write(at, bytes); };
add(T, "SystemTimeToVariantTime", 2, (c) => { const [year, month, , day, hour, minute, second] = Array.from({ length: 7 }, (_, i) => c.m.u16(c.n(0) + i * 2)); giveReal(c, c.n(1), (Date.UTC(year, month - 1, day, hour, minute, second) - FIRST_DAY) / DAY); return 1; });
add(T, "VariantTimeToSystemTime", 3, (c) => { const date = new Date(FIRST_DAY + c.f(0) * DAY); if (Number.isNaN(date.getTime())) return 0; c.m.write(c.n(c.m.is64 ? 1 : 2), systemTime(date)); return 1; });
add("tbs.dll", "Tbsi_GetDeviceInfo", 2, () => 0x8028400f);
add("shell32.dll", "SHRestricted", 1, () => 0);
add("userenv.dll", "GetAllUsersProfileDirectory*", 2, (c) => { const path = "C:\\ProgramData", room = c.m.u32(c.n(1)); c.m.put32(c.n(1), path.length + 1); if (!c.n(0) || room <= path.length) return c.fail(122); c.m.putString(c.n(0), path, c.wide); return 1; });
const PDH = "pdh.dll", PDH_VALUE = 3.5;
add(PDH, "PdhOpenQuery*", 3, (c) => { c.m.putPtr(c.n(2), c.m.open({ kind: "object" })); return 0; });
add(PDH, "PdhAddCounter* PdhAddEnglishCounter*", 4, (c) => { c.m.putPtr(c.n(3), c.m.open({ kind: "object" })); return 0; });
add(PDH, "PdhCollectQueryData PdhCloseQuery PdhRemoveCounter", 1, () => 0);
add(PDH, "PdhGetFormattedCounterValue", 4, (c) => { const { m } = c, at = c.n(3), kind = c.d(1), value = new DataView(new ArrayBuffer(8)); if (c.n(2)) m.put32(c.n(2), 0x10510500); m.write(at, new Uint8Array(16)); if (kind & 0x200) value.setFloat64(0, PDH_VALUE, true); else value.setUint32(0, Math.round(PDH_VALUE), true); m.write(at + 8, new Uint8Array(value.buffer)); return 0; });
add("advpack.dll", "IsNTAdmin", 2, (c) => (c.m.state.admin ?? c.m.world.admin ? 1 : 0));
plain(() => 0, "BufferedPaintUnInit");
add("msvcrt.dll", "__lconv_init", 0, () => 0);
add("advapi32.dll", "LockServiceDatabase", 1, (c) => (c.m.isAdmin ? c.m.open({ kind: "object" }) : c.fail(5)));
add("advapi32.dll", "UnlockServiceDatabase", 1, () => 1);
const TRUE_SYSTEMS = new Set([1, 3, 7, 18, 20, 26]);
add("shlwapi.dll", "IsOS", 1, (c) => TRUE_SYSTEMS.has(c.d(0)) || (c.d(0) === 30 && c.m.word === 4) ? 1 : 0);
add("gdi32.dll", "GetTextExtentExPoint*", 7, (c) => {
  const count = c.d(2), fit = c.n(4), widths = c.n(5);
  if (fit) c.m.put32(fit, Math.min(count, Math.floor(c.d(3) / 7)));
  if (widths) for (let i = 0; i < count; i++) c.m.put32(widths + i * 4, (i + 1) * 7);
  c.m.put32(c.n(6), count * 7); c.m.put32(c.n(6) + 4, 16);
  return 1;
});
add("uxtheme.dll", "GetThemeSysFont", 3, (c) => {
  const at = c.n(2);
  c.m.write(at, new Uint8Array(92));
  c.m.put32(at, -12 >>> 0); c.m.put32(at + 16, 400);
  c.m.write(at + 28, Uint8Array.from("Segoe UI", (l) => l.charCodeAt(0)).reduce((out, code, i) => { out[i * 2] = code; return out; }, new Uint8Array(18)));
  return 0;
});
add(K, "CheckElevationEnabled", 1, (c) => { c.m.put32(c.n(0), 1); return 0; });
add("mdmregistration.dll", "IsDeviceRegisteredWithManagement", 3, (c) => { c.m.put32(c.n(0), 0); return 0; });
add(N, "NtQueryWnfStateData", 6, (c) => { c.m.put32(c.n(3), 0); c.m.put32(c.n(5), 0); return 0; });
add(N, "NtUpdateWnfStateData", 7, () => 0);
add(K, "GetCompressedFileSize*", 2, (c) => {
  const data = c.pc.files.get(c.pc.normalize(c.s(0)).toLowerCase())?.data;
  if (c.n(1)) c.m.put32(c.n(1), 0);
  return data ? data.length : c.fail(2, 0xffffffff);
});
add(K, "GetDllDirectory*", 2, (c) => {
  const folder = c.m.state.libraryFolders?.[0] ?? "";
  if (c.n(1) && c.d(0) > folder.length) c.m.putString(c.n(1), folder, c.wide);
  return folder.length + (c.d(0) > folder.length ? 0 : 1);
});
add(K, "GetProfileInt*", 3, (c) => c.d(2));
add(K, "GetUserDefaultGeoName", 2, (c) => { if (!c.n(0) || c.d(1) < 3) return c.d(1) ? c.fail(122) : 3; c.m.putString(c.n(0), "US", true); return 3; });
add(K, "IsWow64GuestMachineSupported", 2, (c) => { c.m.put32(c.n(1), c.d(0) === 0x14c ? 1 : 0); return 0; });
add("gdi32.dll", "AddFontMemResourceEx", 4, (c) => { if (c.n(3)) c.m.put32(c.n(3), 1); return c.m.open({ kind: "object" }); });
add("netapi32.dll", "NetGetAadJoinInformation", 2, (c) => { c.m.putPtr(c.n(1), 0); return 0; });
add("shlwapi.dll", "PathCommonPrefix*", 3, (c) => {
  const [one, two] = [c.s(0), c.s(1)].map((path) => path.split("\\")), shared = [];
  for (let i = 0; i < one.length && one[i].toLowerCase() === two[i]?.toLowerCase(); i++) shared.push(one[i]);
  const text = shared.length === 1 && /^\w:$/.test(shared[0]) ? `${shared[0]}\\` : shared.join("\\");
  if (c.n(2)) c.m.putString(c.n(2), text, c.wide);
  return text.length;
});
