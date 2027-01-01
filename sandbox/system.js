import { hiveOf, spelledFor } from "./hive.js";
import { childOf } from "./processes.js";
import { rootCertificate } from "./tls.js";
import { APIS, INVALID, INVALID_FILE, NOT_FOUND, SECURITY_PROGRAM, add, bytesOf, handleOf, joined, latin, random, returns, wideOf } from "./api.js";
import { aesDecrypt, aesEncrypt, md5, rc4, rsaSigned, sha1, sha256 } from "./crypto.js";
import { allocatePages, lowPlace, changeProtection, describeMemory, handleObject, launch, mapView, openProcess, ownProcess, processList, processName, OTHER_PEB, clientPipe, readPipe, startLine, releasePages, remoteAlloc, remoteRead, remoteStart, remoteWrite, serverPipe, shownName, startThread, waitFor } from "./kernel.js";
import { isDecoyText } from "./pc.js";
import { interfaceName } from "./interfaces.js";

const A = "advapi32.dll", N = "ntdll.dll", C = "crypt32.dll", B = "bcrypt.dll";
const DENIED = 0xc0000022, BAD_HANDLE = 0xc0000008, SMALL = 0xc0000004, MISSING = 0xc0000034, UNSUPPORTED = 0xc0000003;

const ROOTS = { 0x80000000: "HKCR", 0x80000001: "HKCU", 0x80000002: "HKLM", 0x80000003: "HKU", 0x80000005: "HKCC", 0x80000006: "HKPD" };
export const keyPath = (c, handle, sub) => [ROOTS[Number(BigInt.asUintN(32, BigInt(handle)))] ?? c.m.handles.get(handle)?.path ?? "HKCU", sub?.replace(/^\\+|\\+$/g, "")].filter(Boolean).join("\\");
const APPS = ["7-Zip", "Discord", "Google Chrome", "Mozilla Firefox", "Steam", "VLC media player"];
export const LISTS = [[/\\CurrentVersion\\Uninstall$/i, APPS], [/^HKLM\\SOFTWARE$/i, ["Classes", "Google", "Microsoft", "Mozilla", "Policies"]], [/\\Microsoft\\NET Framework Setup\\NDP$/i, ["v4"]]];
const KNOWN_KEY = /^(?:HK\w+$|HK\w+\\(?:Software|SYSTEM|HARDWARE)$|HK\w+\\Software\\(?:Classes|Microsoft|Policies|WOW6432Node|Google\\Chrome|Mozilla)$|HK\w+\\Software\\(?:WOW6432Node\\)?Microsoft\\(?:Windows(?: NT)?(?:\\CurrentVersion(?:\\(?:Explorer|Policies|Run|RunOnce|Uninstall|Winlogon|Internet Settings|Themes\\Personalize|App Paths|Fonts|Explorer\\(?:User )?Shell Folders))?)?|Cryptography|NET Framework Setup\\NDP(?:\\v4(?:\\Full)?)?|Internet Explorer)$|HKLM\\SYSTEM\\CurrentControlSet(?:\\Control(?:\\ComputerName\\ComputerName|\\Nls\\\w+|\\Session Manager(?:\\Environment)?|\\Terminal Server)?|\\Services(?:\\Tcpip\\Parameters|\\Disk\\Enum)?)?$|HKLM\\HARDWARE\\DESCRIPTION\\System(?:\\BIOS|\\CentralProcessor(?:\\0)?)?$|HKCU\\(?:Control Panel(?:\\(?:Desktop|International|Mouse))?|Environment|Volatile Environment|Keyboard Layout\\Preload)$)/i;
const OLD_MICROSOFT_CLASS = /^(?:HKCR|HKLM\\Software\\Classes)\\(?:WOW6432Node\\)?(?:CLSID|Interface)\\\{(?:[0-9a-f]{8}-[0-9a-f]{4}-1[01][0-9a-f]{2}-[0-9a-f]{4}-(?:00c04f|00aa00|00a0c9|0000f8|006008|00805f|505054|0080c7|0020af|08002b|006097|444553|00a024|00b0d0)[0-9a-f]{6}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-c000-000000000046)\}(?:\\(?:InprocServer32|InprocHandler32|ProgID|Programmable|TypeLib|Version|VersionIndependentProgID|NumMethods|ProxyStubClsid32))?$/i;
export const keyExists = (c, path) => {
  if (KNOWN_KEY.test(path) || OLD_MICROSOFT_CLASS.test(path) || hiveOf(c.pc).has(path)) return true;
  const app = path.match(/\\Uninstall\\([^\\]+)$/i)?.[1];
  if (app && APPS.includes(app)) return true;
  const start = `${path.toLowerCase()}\\`;
  for (const name of c.pc.registry.keys()) if (name.startsWith(start)) return true;
  return false;
};
export const openPath = (c, path, create) => {
  c.pc.note(path);
  if (/Keyboard Layout\\Preload|Control Panel\\International/i.test(path)) c.m.asked.add("locale");
  if (/VirtualBox|VMware|\\Disk\\Enum|VBOX|Hyper-V|Virtual Machine\\Guest/i.test(path)) c.m.asked.add("machine");
  const known = keyExists(c, path);
  if (!known && !create) return 0;
  if (create) hiveOf(c.pc).add(path);
  return c.m.open({ kind: "key", path, fresh: !known });
};
const openKey = (out, create, disposition) => (c) => {
  const handle = openPath(c, keyPath(c, c.n(0), c.n(1) ? c.s(1) : ""), create);
  if (!handle) return NOT_FOUND;
  c.m.putPtr(c.n(out), handle);
  if (disposition && c.n(disposition)) c.m.put32(c.n(disposition), c.m.handles.get(handle).fresh ? 1 : 2);
  return 0;
};
add(A, "RegOpenKeyEx*", 5, openKey(4));
add(A, "RegOpenKey*", 3, openKey(2));
add(A, "RegCreateKeyEx*", 9, openKey(7, true, 8));
add(A, "RegCreateKey*", 3, openKey(2, true));
add(A, "RegOpenCurrentUser", 2, (c) => { c.m.putPtr(c.n(1), c.m.open({ kind: "key", path: "HKCU" })); return 0; });
add(A, "RegOpenUserClassesRoot", 4, (c) => { c.m.putPtr(c.n(3), c.m.open({ kind: "key", path: "HKCU\\Software\\Classes" })); return 0; });
export const spelled = (raw, type, wide) => {
  if ([1, 2, 7].includes(type)) return (wide ? wideOf(raw) : latin(raw)).replace(/\0+$/, "").replace(/\0/g, "; ");
  if (type === 4 && raw.length >= 4) return String(new DataView(raw.buffer, raw.byteOffset).getUint32(0, true));
  return [...raw.slice(0, 32)].map((b) => b.toString(16).padStart(2, "0")).join(" ");
};
export const setValue = (c, path, name, type, at, size, wide = c.wide) => {
  const raw = c.data(at, Math.min(size, 1048576));
  if (raw.length > 64) c.m.collectBytes(raw);
  hiveOf(c.pc).set(path, name, { type, wide, raw });
  c.pc.setRegistry(path, name || "(default)", spelled(raw, type, wide));
  return 0;
};
add(A, "RegSetValueEx*", 6, (c) => setValue(c, keyPath(c, c.n(0)), c.n(1) ? c.s(1) : "", c.d(3), c.n(4), c.d(5)));
add(A, "RegSetValue*", 5, (c) => setValue(c, keyPath(c, c.n(0), c.n(1) ? c.s(1) : ""), "", 1, c.n(3), c.s(3).length * (c.wide ? 2 : 1)));
add(A, "RegSetKeyValue*", 6, (c) => setValue(c, keyPath(c, c.n(0), c.n(1) ? c.s(1) : ""), c.n(2) ? c.s(2) : "", c.d(3), c.n(4), c.d(5)));
const REGISTRY = {
  machineguid: "11111111-2222-3333-4444-555555555555", productname: "Windows 10 Pro", currentbuild: "26200", currentbuildnumber: "26200", currentversion: "6.3", displayversion: "25H2", editionid: "Professional", ubr: 6000, currentmajorversionnumber: 10, currentminorversionnumber: 0, installdate: 1700000000, installationtype: "Client", systemroot: "C:\\Windows", registeredowner: "demo",
  processornamestring: "12th Gen Intel(R) Core(TM) i7-12700K", vendoridentifier: "GenuineIntel", "~mhz": 3600, systemmanufacturer: "ASUS", systemproductname: "ROG STRIX Z690-A", biosvendor: "American Megatrends Inc.", systembiosversion: "ALASKA - 1072009", videobiosversion: "Version 94.02", baseboardmanufacturer: "ASUSTeK COMPUTER INC.",
  computername: "DESKTOP-DEMO", enablelua: 1, consentpromptbehavioradmin: 5, release: 533320, appsuselighttheme: 1, systemusesligththeme: 1, programfilesdir: "C:\\Program Files", commonfilesdir: "C:\\Program Files\\Common Files", acp: "1252", oemcp: "437", proxyenable: 0,
  appdata: "C:\\Users\\demo\\AppData\\Roaming", "local appdata": "C:\\Users\\demo\\AppData\\Local", desktop: "C:\\Users\\demo\\Desktop", personal: "C:\\Users\\demo\\Documents", startup: "C:\\Users\\demo\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup",
};
const OLD_WINDOWS = { productname: "Windows 7 Professional", currentbuild: "7601", currentbuildnumber: "7601", currentversion: "6.1", displayversion: undefined, currentmajorversionnumber: undefined, currentminorversionnumber: undefined, ubr: undefined, csdversion: "Service Pack 1" };
const knownValue = (c, name) => (c.m.world?.windows && name in OLD_WINDOWS ? OLD_WINDOWS[name] : REGISTRY[name]);
const wantedValue = (c, path, name) => {
  c.pc.note(`${path}\\${name}`);
  if (/MachineGuid/i.test(name)) c.pc.log("info", "Read the unique ID of the computer", path);
  if (/SystemBiosVersion|VideoBiosVersion|SystemManufacturer|SystemProductName/i.test(name)) c.m.asked.add("machine");
  const own = hiveOf(c.pc).get(path, name);
  if (own) return { type: own.type, data: spelledFor(c, own) };
  const app = path.match(/\\Uninstall\\([^\\]+)$/i)?.[1];
  let value = c.pc.registry.get(`${path}\\${name}`.toLowerCase()) ?? (app ? { displayname: app, displayversion: "1.0", publisher: app }[name.toLowerCase()] : knownValue(c, name.toLowerCase()));
  if (/Keyboard Layout\\Preload/i.test(path) && name === "1") value = c.m.world.language.toString(16).padStart(8, "0");
  if (/International$/i.test(path) && /^LocaleName$/i.test(name)) value = c.m.world.locale;
  if (value === undefined && /\\InprocServer32$/i.test(path) && OLD_MICROSOFT_CLASS.test(path)) value = { "": "C:\\Windows\\System32\\shell32.dll", threadingmodel: "Apartment" }[name.toLowerCase()];
  if (value === undefined && !name) value = interfaceName(path);
  if (value === undefined) return null;
  return typeof value === "number" ? { type: 4, data: new Uint8Array(new Uint32Array([value]).buffer) } : { type: 1, data: c.m.encode(String(value), c.wide) };
};
const getValue = (c, path, name, typeAt, to, sizeAt) => {
  const found = wantedValue(c, path, name);
  if (!found) return NOT_FOUND;
  if (typeAt) c.m.put32(typeAt, found.type);
  const room = sizeAt ? c.m.u32(sizeAt) : 0;
  if (sizeAt) c.m.put32(sizeAt, found.data.length);
  if (!to) return 0;
  if (room < found.data.length) return 234;
  c.m.write(to, found.data);
  return 0;
};
add(A, "RegQueryValueEx*", 6, (c) => getValue(c, keyPath(c, c.n(0)), c.n(1) ? c.s(1) : "", c.n(3), c.n(4), c.n(5)));
add(A, "RegGetValue*", 7, (c) => {
  const path = keyPath(c, c.n(0), c.n(1) ? c.s(1) : ""), name = c.n(2) ? c.s(2) : "";
  if (!keyExists(c, path)) { c.pc.note(path); return NOT_FOUND; }
  return getValue(c, path, name, c.n(4), c.n(5), c.n(6));
});
returns(A, 0, [["RegCloseKey RegFlushKey", 1], ["RegNotifyChangeKeyValue", 5], ["RegDisablePredefinedCache", 0], ["RegSetKeySecurity", 3], ["RegOverridePredefKey", 2]]);
const forgetValue = (c, path, name) => { c.pc.note(`${path}\\${name}`); return hiveOf(c.pc).forgetValue(path, name) || REGISTRY[name.toLowerCase()] !== undefined ? 0 : NOT_FOUND; };
const forgetKey = (c, path, all) => { const known = keyExists(c, path); if (!all && known && hiveOf(c.pc).keysOf(path).length) return 5; hiveOf(c.pc).forgetKey(path); return known ? 0 : NOT_FOUND; };
add(A, "RegDeleteValue*", 2, (c) => forgetValue(c, keyPath(c, c.n(0)), c.n(1) ? c.s(1) : ""));
add(A, "RegDeleteKey*", 2, (c) => forgetKey(c, keyPath(c, c.n(0), c.n(1) ? c.s(1) : ""), false));
add(A, "RegDeleteTree*", 2, (c) => forgetKey(c, keyPath(c, c.n(0), c.n(1) ? c.s(1) : ""), true));
add(A, "RegDeleteKeyEx*", 4, (c) => forgetKey(c, keyPath(c, c.n(0), c.s(1)), false));
add(A, "RegDeleteKeyValue*", 3, (c) => forgetValue(c, keyPath(c, c.n(0), c.n(1) ? c.s(1) : ""), c.n(2) ? c.s(2) : ""));
add(A, "RegConnectRegistry*", 3, (c) => { c.m.putPtr(c.n(2), c.n(1)); return 0; });

add(A, "GetUserName*", 2, (c) => { const room = c.m.u32(c.n(1)); c.m.put32(c.n(1), 5); if (!c.n(0) || room < 5) return c.fail(122); c.pc.log("info", "Read the user name"); c.m.putString(c.n(0), "demo", c.wide); return 1; });
add("secur32.dll", "GetUserNameEx*", 3, (c) => { const name = "DESKTOP-DEMO\\demo", room = c.m.u32(c.n(2)); c.m.put32(c.n(2), name.length + 1); if (!c.n(1) || room <= name.length) return c.fail(234); c.m.putString(c.n(1), name, c.wide); return 1; });
const openToken = (c) => { c.m.putPtr(c.n(2), c.m.open({ kind: "token" })); return 1; };
add(A, "OpenProcessToken", 3, openToken);
add(A, "OpenThreadToken", 4, (c) => c.fail(1008));
const SID = Uint8Array.of(1, 5, 0, 0, 0, 0, 0, 5, 21, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0, 0xe9, 3, 0, 0);
const SID_TEXT = "S-1-5-21-1-2-3-1001";
const tokenData = (c, kind, to) => {
  const w = c.m.word, flag = (value) => { const v = new Uint8Array(4); v[0] = value; return v; };
  if (kind === 1 || kind === 4 || kind === 5) { const out = new Uint8Array(w * 2 + SID.length); out.set(SID, w * 2); if (to) new DataView(out.buffer).setBigUint64(0, BigInt(to + (kind === 1 ? w * 2 : w * 2)), true); if (w === 4) out.fill(0, 4, 8); return out; }
  if (kind === 25) { const label = Uint8Array.of(1, 1, 0, 0, 0, 0, 0, 16, 0, c.m.isAdmin ? 0x30 : 0x20, 0, 0), out = new Uint8Array(w * 2 + 12); if (to) new DataView(out.buffer).setBigUint64(0, BigInt(to + w * 2), true); if (w === 4) out.fill(0, 4, 8); out[w] = 0x20; out.set(label, w * 2); return out; }
  if (kind === 18) return flag(c.m.isAdmin ? 2 : 3);
  if (kind === 20) return flag(c.m.isAdmin ? 1 : 0);
  if (kind === 12) return flag(1);
  return new Uint8Array(kind === 2 || kind === 3 ? w : 4);
};
const queryToken = (c) => {
  if ([18, 20, 25].includes(c.d(1))) c.m.asked.add("admin");
  const data = tokenData(c, c.d(1), c.n(2));
  if (c.n(4)) c.m.put32(c.n(4), data.length);
  if (!c.n(2) || c.d(3) < data.length) return false;
  c.m.write(c.n(2), data);
  return true;
};
add(A, "GetTokenInformation", 5, (c) => (queryToken(c) ? 1 : c.fail(122)));
add(A, "LookupPrivilegeValue*", 3, (c) => { const name = c.s(1); c.m.state.privilege = name; c.m.put64(c.n(2), 20); if (/Debug/i.test(name)) c.pc.log("process", "Asked for the right to look inside other programs", name, 1); return 1; });
returns(A, 1, [["AdjustTokenPrivileges", 6], ["SetTokenInformation", 4], ["ImpersonateLoggedOnUser", 1], ["RevertToSelf", 0], ["ImpersonateSelf", 1], ["ImpersonateAnonymousToken", 1], ["IsValidSid", 1], ["InitializeSecurityDescriptor", 2], ["SetSecurityDescriptorDacl SetSecurityDescriptorSacl", 4], ["SetSecurityDescriptorOwner SetSecurityDescriptorGroup", 3], ["InitializeAcl", 3], ["AddAccessAllowedAce", 4], ["AddAccessAllowedAceEx", 5], ["SetFileSecurity*", 3], ["SetKernelObjectSecurity", 3], ["CryptReleaseContext", 2], ["CryptDestroyKey CryptDestroyHash", 1], ["CryptSetProvParam CryptSetHashParam", 4], ["SetThreadToken", 2], ["IsValidSecurityDescriptor IsValidAcl", 1], ["DeregisterEventSource CloseEventLog", 1], ["ReportEvent*", 9], ["ChangeServiceConfig2*", 3]]);
returns(A, 0, [["SetEntriesInAcl*", 4], ["SetNamedSecurityInfo* SetSecurityInfo", 7], ["GetNamedSecurityInfo* GetSecurityInfo", 8], ["LsaClose LsaFreeMemory", 1], ["LsaNtStatusToWinError", 1], ["EventRegister EtwRegister", 4], ["EventUnregister", 1], ["EventWrite", 4], ["EventWriteTransfer", 7], ["EventSetInformation", 4], ["EventEnabled", 2], ["EventProviderEnabled EventWriteString", 4], ["EventActivityIdControl", 2], ["RegisterTraceGuidsW RegisterTraceGuidsA", 8], ["TraceMessage", 0], ["GetTraceLoggerHandle", 1], ["GetTraceEnableLevel GetTraceEnableFlags UnregisterTraceGuids", 1], ["TraceEvent", 2]]);
add(A, "RegisterEventSource* OpenEventLog*", 2, () => 0x7200);
add(A, "ClearEventLog*", 2, (c) => { c.pc.log("evasion", "Erased the Windows event log to hide its traces", "", 2); return 1; });
add(A, "DuplicateToken", 3, (c) => { c.m.putPtr(c.n(2), c.m.open({ kind: "token" })); return 1; });
add(A, "DuplicateTokenEx", 6, (c) => { c.m.putPtr(c.n(5), c.m.open({ kind: "token" })); return 1; });
add(A, "LogonUser*", 6, (c) => { c.pc.log("spy", "Tried a Windows password", c.n(0) ? c.s(0) : "", 3); return c.fail(1326); });
add(A, "AllocateAndInitializeSid", 11, (c) => { const at = c.m.alloc(64), count = c.d(1); c.m.write(at, Uint8Array.of(1, count)); c.m.write(at + 2, c.data(c.n(0), 6)); for (let i = 0; i < Math.min(count, 8); i++) c.m.put32(at + 8 + i * 4, c.d(2 + i)); c.m.putPtr(c.n(10), at); return 1; });
add(A, "CheckTokenMembership", 3, (c) => { c.m.asked.add("admin"); c.m.put32(c.n(2), c.m.isAdmin ? 1 : 0); return 1; });
add(A, "CreateWellKnownSid", 4, (c) => { c.m.put32(c.n(3), 16); if (!c.n(2)) return c.fail(122); c.m.write(c.n(2), Uint8Array.of(1, 2, 0, 0, 0, 0, 0, 5, 0x20, 0, 0, 0, 0x20, 2, 0, 0)); return 1; });
add(A, "FreeSid", 1, (c) => { c.m.free(c.n(0)); return 0; });
const sidSize = (c, at) => 8 + c.m.u8(at + 1) * 4;
add(A, "GetLengthSid", 1, (c) => sidSize(c, c.n(0)));
add(A, "GetSidLengthRequired", 1, (c) => 8 + c.d(0) * 4);
add(A, "GetSidSubAuthorityCount", 1, (c) => c.n(0) + 1);
add(A, "GetSidSubAuthority", 2, (c) => c.n(0) + 8 + c.d(1) * 4);
add(A, "GetSidIdentifierAuthority", 1, (c) => c.n(0) + 2);
add(A, "CopySid", 3, (c) => { c.m.write(c.n(1), c.data(c.n(2), sidSize(c, c.n(2)))); return 1; });
add(A, "EqualSid", 2, (c) => { const a = c.data(c.n(0), sidSize(c, c.n(0))), b = c.data(c.n(1), a.length); return a.every((v, i) => v === b[i]) ? 1 : 0; });
add(A, "ConvertSidToStringSid*", 2, (c) => { c.m.putPtr(c.n(1), c.m.newString(SID_TEXT, c.wide)); return 1; });
add(A, "ConvertStringSidToSid*", 2, (c) => { const at = c.m.alloc(64); c.m.write(at, SID); c.m.putPtr(c.n(1), at); return 1; });
add(A, "ConvertStringSecurityDescriptorToSecurityDescriptor*", 4, (c) => { const at = c.m.alloc(64); c.m.write(at, Uint8Array.of(1, 0, 4, 128)); c.m.putPtr(c.n(2), at); return 1; });
add(A, "LookupAccountSid*", 7, (c) => { if (c.n(2)) c.m.putString(c.n(2), "demo", c.wide); c.m.put32(c.n(3), 5); if (c.n(4)) c.m.putString(c.n(4), "DESKTOP-DEMO", c.wide); c.m.put32(c.n(5), 13); c.m.put32(c.n(6), 1); return 1; });
add(A, "LookupAccountName*", 7, (c) => c.fail(1332));
add(A, "GetFileSecurity* GetKernelObjectSecurity", 5, (c) => c.fail(5));
add(A, "GetCurrentHwProfile*", 1, (c) => { c.pc.log("info", "Read the unique ID of the computer", "hardware profile"); c.m.put32(c.n(0), 1); c.m.putString(c.n(0) + 4, "{11111111-2222-3333-4444-555555555555}", c.wide); return 1; });
add(A, "LsaOpenPolicy LsaRetrievePrivateData", 4, () => DENIED);
returns(A, 1, [["CloseServiceHandle", 1]]);

add(A, "OpenSCManager*", 3, (c) => c.m.open({ kind: "services" }));
export const cameSigned = (c, path) => {
  const full = c.pc.normalize(path.replace(/^"|"$/g, "").replace(/^\\\?\?\\/, "")), data = c.pc.files.get(full.toLowerCase())?.data;
  if (!data || data.length < 512 || data[0] !== 0x4d || data[1] !== 0x5a || c.pc.events.some((e) => e.kind === "write" && e.detail.toLowerCase() === full.toLowerCase())) return false;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength), header = view.getUint32(60, true);
  if (header + 200 > data.length) return false;
  const place = header + 24 + (view.getUint16(header + 24, true) === 0x20b ? 112 : 96) + 32, at = view.getUint32(place, true), size = view.getUint32(place + 4, true);
  return at > 0 && size > 256 && at + size <= data.length && data[at + 8] === 0x30;
};

add(A, "SystemFunction036", 2, (c) => { c.m.write(c.n(0), random(c.m, c.d(1))); return 1; });
add(A, "CryptAcquireContext*", 5, (c) => { c.m.putPtr(c.n(0), c.m.open({ kind: "crypto" })); return 1; });
add(A, "CryptGenRandom", 3, (c) => { c.m.write(c.n(2), random(c.m, c.d(1))); return 1; });
const HASHES = { 0x8003: md5, 0x8004: sha1, 0x800c: sha256, MD5: md5, SHA1: sha1, SHA256: sha256 };
const SIZES = { 0x6801: 16, 0x660e: 16, 0x660f: 24, 0x6610: 32 };
add(A, "CryptCreateHash", 5, (c) => { if (!HASHES[c.d(1)]) return c.fail(0x80090008); c.m.putPtr(c.n(4), c.m.open({ kind: "hash", make: HASHES[c.d(1)], parts: [] })); return 1; });
add(A, "CryptHashData", 4, (c) => { handleOf(c)?.parts?.push(c.data(c.n(1), c.d(2))); return 1; });
const digest = (h) => (h.value ??= h.make(joined(...h.parts)));
add(A, "CryptGetHashParam", 5, (c) => {
  const h = handleOf(c);
  if (!h?.make) return c.fail(6);
  const value = c.d(1) === 4 ? new Uint8Array(new Uint32Array([digest(h).length]).buffer) : digest(h), room = c.m.u32(c.n(3));
  c.m.put32(c.n(3), value.length);
  if (!c.n(2)) return 1;
  if (room < value.length) return c.fail(234);
  c.m.write(c.n(2), value);
  return 1;
});
add(A, "CryptDeriveKey", 5, (c) => {
  const id = c.d(1), h = handleOf(c, 2), size = (c.d(3) >>> 16) / 8 || SIZES[id];
  if (!h?.make || !SIZES[id]) return c.fail(0x80090008);
  let key = digest(h);
  if (key.length < size) { const base = key, mix = (n) => h.make(Uint8Array.from({ length: 64 }, (_, i) => (base[i] ?? 0) ^ n)); key = joined(mix(0x36), mix(0x5c)); }
  c.m.putPtr(c.n(4), c.m.open({ kind: "cipher", stream: id === 0x6801, key: key.slice(0, size), mode: "cbc", start: new Uint8Array(16) }));
  return 1;
});
add(A, "CryptImportKey", 6, (c) => {
  const blob = c.data(c.n(1), c.d(2)), id = blob.length > 12 ? blob[4] | (blob[5] << 8) : 0;
  if (blob[0] === 6 && blob.length > 20 && latin(blob.subarray(8, 12)) === "RSA1") {
    const about = new DataView(blob.buffer, blob.byteOffset), size = about.getUint32(12, true) / 8;
    c.m.putPtr(c.n(5), c.m.open({ kind: "cipher", pass: true, exponent: about.getUint32(16, true), modulus: blob.slice(20, 20 + size).reverse() }));
    return 1;
  }
  if (blob[0] !== 8 || !SIZES[id]) { c.m.putPtr(c.n(5), c.m.open({ kind: "cipher", pass: true })); return 1; }
  c.m.putPtr(c.n(5), c.m.open({ kind: "cipher", stream: id === 0x6801, key: blob.slice(12, 12 + blob[8]), mode: "cbc", start: new Uint8Array(16) }));
  return 1;
});
add(A, "CryptVerifySignature*", 6, (c) => {
  const h = handleOf(c), key = handleOf(c, 3);
  if (!h?.make || !key) return c.fail(6);
  if (!key.modulus) return c.fail(0x80090003);
  return c.d(2) === key.modulus.length && rsaSigned(key.modulus, key.exponent, c.data(c.n(1), c.d(2)).slice().reverse(), digest(h)) ? 1 : c.fail(0x80090006);
});
add(A, "CryptGenKey", 4, (c) => { c.m.putPtr(c.n(3), c.m.open({ kind: "cipher", stream: c.d(1) === 0x6801, key: random(c.m, SIZES[c.d(1)] ?? 32), mode: "cbc", start: new Uint8Array(16) })); return 1; });
add(A, "CryptExportKey", 6, (c) => { const h = handleOf(c), data = joined(Uint8Array.of(8, 2, 0, 0, 0x10, 0x66, 0, 0, h?.key?.length ?? 32, 0, 0, 0), h?.key ?? new Uint8Array(32)), room = c.m.u32(c.n(5)); c.m.put32(c.n(5), data.length); if (c.n(4) && room >= data.length) c.m.write(c.n(4), data); return 1; });
add(A, "CryptSetKeyParam", 4, (c) => { const h = handleOf(c); if (h && c.d(1) === 1) h.start = c.data(c.n(2), 16); if (h && c.d(1) === 4) h.mode = c.m.u32(c.n(2)) === 2 ? "ecb" : "cbc"; return 1; });
add(A, "CryptGetKeyParam CryptGetProvParam", 5, (c) => { if (c.n(3)) c.m.put32(c.n(3), 4); if (c.n(2)) c.m.put32(c.n(2), 128); return 1; });
const secret = (data) => isDecoyText(latin(data.subarray(0, 262144)).replace(/\0/g, ""));
const validKey = (h) => h.key && [16, 24, 32].includes(h.key.length);
const unlock = (c, h, data, start = h.start) => {
  if (h.pass || h.kept?.has(latin(data.subarray(0, 64))) || secret(data)) return data;
  if (h.stream) return rc4(h.key, data);
  if (!validKey(h)) return data;
  const out = aesDecrypt(h.key, data, h.mode, start?.length ? start : new Uint8Array(16));
  c.m.collectBytes(out);
  return out;
};
const lock = (h, data, start = h.start) => {
  if (secret(data)) { (h.kept ??= new Set()).add(latin(data.subarray(0, 64))); return data; }
  if (h.stream) return rc4(h.key, data);
  return validKey(h) && h.mode !== "gcm" && data.length % 16 === 0 ? aesEncrypt(h.key, data, h.mode, start) : data;
};
const unpadded = (data) => { const n = data.at(-1); return n > 0 && n <= 16 && n <= data.length && data.subarray(-n).every((b) => b === n) ? data.subarray(0, -n) : data; };
const withPadding = (data) => { const n = 16 - (data.length % 16); return joined(data, new Uint8Array(n).fill(n)); };
add(A, "CryptDecrypt", 6, (c) => { const h = handleOf(c); if (!h) return c.fail(6); const size = c.m.u32(c.n(5)); let out = unlock(c, h, c.data(c.n(4), size)); if (!h.stream && c.d(2)) out = unpadded(out); c.m.write(c.n(4), out); c.m.put32(c.n(5), out.length); return 1; });
add(A, "CryptEncrypt", 7, (c) => {
  const h = handleOf(c), size = c.m.u32(c.n(5)), padding = !h?.stream && c.d(2);
  if (!h) return c.fail(6);
  const total = padding ? (Math.floor(size / 16) + 1) * 16 : size;
  if (!c.n(4)) { c.m.put32(c.n(5), total); return 1; }
  if (c.d(6) < total) { c.m.put32(c.n(5), total); return c.fail(234); }
  const data = c.data(c.n(4), size), out = lock(h, padding ? withPadding(data) : data);
  c.m.write(c.n(4), out); c.m.put32(c.n(5), out.length);
  return 1;
});

returns(B, 0, [["BCryptCloseAlgorithmProvider", 2], ["BCryptDestroyKey BCryptDestroyHash BCryptDestroySecret", 1], ["BCryptFreeBuffer", 1]]);
add(B, "BCryptOpenAlgorithmProvider", 4, (c) => { c.m.putPtr(c.n(0), c.m.open({ kind: "algorithm", name: c.s(1, true).toUpperCase(), mode: "cbc" })); return 0; });
add(B, "BCryptSetProperty", 5, (c) => { const h = handleOf(c), name = c.s(1, true); if (h && /ChainingMode$/.test(name)) h.mode = /GCM/.test(c.s(2, true)) ? "gcm" : /ECB/.test(c.s(2, true)) ? "ecb" : "cbc"; return 0; });
add(B, "BCryptGetProperty", 6, (c) => {
  const h = handleOf(c), name = c.s(1, true), size = { ObjectLength: 640, BlockLength: h?.name === "AES" ? 16 : 64, HashDigestLength: { MD5: 16, SHA1: 20, SHA256: 32, SHA384: 48, SHA512: 64 }[h?.name] ?? 32, KeyLength: 256 }[name];
  c.m.put32(c.n(4), name === "AuthTagLength" ? 12 : 4);
  if (name === "AuthTagLength") { if (c.n(2)) [12, 16, 1].forEach((n, i) => c.m.put32(c.n(2) + i * 4, n)); return 0; }
  if (size === undefined) return 0xc00000bb;
  if (c.n(2)) c.m.put32(c.n(2), size);
  return 0;
});
const cipherFrom = (c, algorithm, key) => ({ kind: "cipher", key, stream: algorithm?.name === "RC4", mode: algorithm?.mode ?? "cbc", start: new Uint8Array(16) });
add(B, "BCryptGenerateSymmetricKey", 7, (c) => { c.m.putPtr(c.n(1), c.m.open(cipherFrom(c, handleOf(c), c.data(c.n(4), c.d(5))))); return 0; });
add(B, "BCryptImportKey", 9, (c) => { c.m.putPtr(c.n(3), c.m.open(cipherFrom(c, handleOf(c), c.data(c.n(6) + 12, c.d(7) - 12)))); return 0; });
add(B, "BCryptImportKeyPair", 7, (c) => { c.m.putPtr(c.n(3), c.m.open({ kind: "cipher", pass: true })); return 0; });
const cipherCall = (decrypt) => (c) => {
  const h = handleOf(c), info = c.n(3), out = c.n(6), flags = c.d(9), { word } = c.m;
  if (!h) return BAD_HANDLE;
  const source = c.data(c.n(1), c.d(2)), start = h.mode === "gcm" && info ? c.data(c.m.ptr(info + 8), c.m.u32(info + 8 + word)) : c.n(4) ? c.data(c.n(4), c.d(5)) : h.start;
  let result = decrypt ? unlock(c, h, source, start) : lock(h, flags & 1 ? withPadding(source) : source, start);
  if (decrypt && flags & 1) result = unpadded(result);
  c.m.put32(c.n(8), result.length);
  if (!out) return 0;
  if (c.d(7) < result.length) return 0xc0000023;
  c.m.write(out, result);
  return 0;
};
add(B, "BCryptDecrypt", 10, cipherCall(true));
add(B, "BCryptEncrypt", 10, cipherCall(false));
add(B, "BCryptCreateHash", 7, (c) => { const name = handleOf(c)?.name; c.m.putPtr(c.n(1), c.m.open({ kind: "hash", make: HASHES[name] ?? ((d) => joined(sha256(d), sha256(joined(d, Uint8Array.of(1))))), parts: [] })); return 0; });
add(B, "BCryptHashData", 4, (c) => { handleOf(c)?.parts?.push(c.data(c.n(1), c.d(2))); return 0; });
add(B, "BCryptFinishHash", 4, (c) => { const h = handleOf(c); if (!h) return BAD_HANDLE; c.m.write(c.n(1), digest(h).subarray(0, c.d(2))); return 0; });
add(B, "BCryptHash", 7, (c) => { const name = handleOf(c)?.name; c.m.write(c.n(5), (HASHES[name] ?? sha256)(c.data(c.n(3), c.d(4))).subarray(0, c.d(6))); return 0; });
add(B, "BCryptGenRandom", 4, (c) => { c.m.write(c.n(1), random(c.m, c.d(2))); return 0; });
add(B, "BCryptGetFipsAlgorithmMode", 1, (c) => { c.m.write(c.n(0), new Uint8Array(1)); return 0; });
add("bcryptprimitives.dll", "ProcessPrng", 2, (c) => { c.m.write(c.n(0), random(c.m, c.d(1))); return 1; });
add("ncrypt.dll", "NCryptOpenStorageProvider", 3, () => 0x80090030);

const giveBlob = (c, at, data) => { const place = c.m.alloc(data.length); c.m.write(place, data); c.m.put32(at, data.length); c.m.putPtr(at + c.m.word, place); return 1; };
add(C, "CryptUnprotectData", 7, (c) => {
  const data = c.data(c.m.ptr(c.n(0) + c.m.word), c.m.u32(c.n(0)));
  if (latin(data.subarray(0, 8)) === "sealed::") return giveBlob(c, c.n(6), data.subarray(8));
  if (secret(data) && !latin(data).startsWith("DECOY_MASTER_KEY")) return giveBlob(c, c.n(6), data);
  c.pc.log("decoy", "Asked Windows to unlock saved browser passwords", "", 3);
  c.pc.touched.set("browser-key", "the key that unlocks saved browser passwords");
  return giveBlob(c, c.n(6), bytesOf("REVDT1lfTUFTVEVSX0tFWQDECOYKEY32"));
});
add(C, "CryptProtectData", 7, (c) => giveBlob(c, c.n(6), joined(bytesOf("sealed::"), c.data(c.m.ptr(c.n(0) + c.m.word), c.m.u32(c.n(0))))));
returns("crypt32.dll", 1, [["CryptProtectMemory CryptUnprotectMemory", 3], ["CertCloseStore", 2], ["CertFreeCertificateContext", 1], ["CryptMsgClose", 1]]);
returns("crypt32.dll", 0, [["CertFindExtension", 3], ["CertGetCertificateContextProperty", 4], ["CryptQueryObject", 11], ["CertGetNameString*", 6], ["CertFreeCertificateChain", 1]]);
export const certificateContext = (c, bytes, store = 0) => {
  const w = c.m.word, at = c.m.alloc(w * 5), data = c.m.alloc(bytes.length), info = c.m.alloc(256);
  c.m.write(data, bytes);
  c.m.put32(info, 2);
  c.m.put64(info + (w === 8 ? 64 : 32), 0x1da3c4d88dac000n); c.m.put64(info + (w === 8 ? 72 : 40), 0x20a7f3bcd9fc000n);
  c.m.put32(at, 1); c.m.putPtr(at + w, data); c.m.put32(at + w * 2, bytes.length); c.m.putPtr(at + w * 3, info); c.m.putPtr(at + w * 4, store);
  return at;
};
const certificateBytes = (c, at) => c.data(c.m.ptr(at + c.m.word), c.m.u32(at + c.m.word * 2));
const trusted = (c, store) => { const h = c.m.handles.get(store); if (h?.kind !== "certificates") return []; return (h.list ??= h.memory ? [] : [certificateContext(c, rootCertificate(), store)]); };
add(C, "CertGetEnhancedKeyUsage", 4, (c) => c.fail(0x80092004));
add(C, "CertOpenStore", 5, (c) => { const kind = c.n(0); return c.m.open({ kind: "certificates", memory: kind < 65536 ? ![9, 10, 13].includes(kind) || (kind !== 13 && Boolean(c.n(4)) && !/^root$/i.test(c.s(4, kind === 10))) : /memory/i.test(c.s(0, false)) }); });
add(C, "CertOpenSystemStore*", 2, (c) => c.m.open({ kind: "certificates", memory: !/^root$/i.test(c.s(1)) }));
const following = (c, last) => { const list = trusted(c, c.n(0)), next = last ? list[list.indexOf(last) + 1] : list[0]; return next ?? c.fail(0x80092004); };
add(C, "CertEnumCertificatesInStore", 2, (c) => following(c, c.n(1)));
add(C, "CertFindCertificateInStore", 6, (c) => following(c, c.n(5)));
add(C, "CertDuplicateCertificateContext CertDuplicateStore CertDuplicateCertificateChain", 1, (c) => c.n(0));
add(C, "CertCreateCertificateContext", 3, (c) => certificateContext(c, c.data(c.n(1), c.d(2))));
add(C, "CertAddEncodedCertificateToStore", 6, (c) => { const made = certificateContext(c, c.data(c.n(2), c.d(3)), c.n(0)); trusted(c, c.n(0)).push(made); if (c.n(5)) c.m.putPtr(c.n(5), made); if (c.m.handles.get(c.n(0)) && !c.m.handles.get(c.n(0)).memory) c.pc.log("tamper", "Added its own certificate to the ones Windows trusts", "", 2); return 1; });
add(C, "CertAddCertificateContextToStore", 4, (c) => { trusted(c, c.n(0)).push(c.n(1)); if (c.n(3)) c.m.putPtr(c.n(3), c.n(1)); const h = handleOf(c); if (h && !h.memory) c.pc.log("tamper", "Added its own certificate to the ones Windows trusts", "", 2); return 1; });
const isOurs = (bytes) => latin(bytes).includes("Fake PC Root");
add(C, "CertGetCertificateChain", 8, (c) => {
  const w = c.m.word, own = c.n(1), good = isOurs(certificateBytes(c, own)), contexts = good ? [own, certificateContext(c, rootCertificate())] : [own], status = good ? 0 : 0x20;
  const elements = contexts.map((context) => { const at = c.m.alloc(96); c.m.put32(at, w === 8 ? 56 : 32); c.m.putPtr(at + (w === 8 ? 8 : 4), context); c.m.put32(at + (w === 8 ? 16 : 8), status); return at; }), list = c.m.alloc(w * 4), chain = c.m.alloc(96), chains = c.m.alloc(w), all = c.m.alloc(96);
  elements.forEach((at, i) => c.m.putPtr(list + i * w, at));
  for (const [at, pointer, count] of [[chain, list, elements.length], [all, chains, 1]]) { c.m.put32(at, w === 8 ? 56 : 40); c.m.put32(at + 4, status); c.m.put32(at + 8, 0x100); c.m.put32(at + 12, count); c.m.putPtr(at + 16, pointer); }
  c.m.putPtr(chains, chain); c.m.putPtr(c.n(7), all);
  return 1;
});
add(C, "CertVerifyCertificateChainPolicy", 4, (c) => { const status = c.n(3), failed = c.m.u32(c.n(1) + 4); if (status) { c.m.put32(status + 4, failed ? 0x800b0109 : 0); } return 1; });
returns("wintrust.dll", 0, [["WinVerifyTrust", 3], ["WinVerifyTrustEx", 3]]);
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", STRICT = 0x20000000;
const lettersToBytes = (given, strict) => {
  const text = !strict && /[-_]/.test(given) && /^[\w\s-]*$/.test(given) ? given.replace(/-/g, "+").replace(/_/g, "/") : given, out = [];
  let held = 0, count = 0, at = 0;
  for (; at < text.length; at++) {
    if (/[ \t\r\n]/.test(text[at])) continue;
    const value = LETTERS.indexOf(text[at]);
    if (value < 0) break;
    held = (held << 6) | value;
    if (++count % 4 === 0) { out.push(held >> 16 & 255, held >> 8 & 255, held & 255); held = 0; }
  }
  const rest = text.slice(at).replace(/[ \t\r\n]/g, ""), left = count % 4;
  if ((rest && !count) || (rest && left && !(left === 3 ? /^=/ : left === 2 ? /^==/ : /^$/).test(rest)) || (strict && /[^=]/.test(rest))) return null;
  if (left === 1) out.push((held << 2 | 4) & 255);
  if (left > 1) { held <<= 6 * (4 - left); out.push(held >> 16 & 255); if (left === 3) out.push(held >> 8 & 255); }
  return Uint8Array.from(out);
};
const pairsToBytes = (text) => (/^(?:[\s,-]|[0-9a-f]{2})*$/i.test(text) ? Uint8Array.from(text.match(/[0-9a-f]{2}/gi) ?? [], (pair) => parseInt(pair, 16)) : null);
const textToBytes = (text, flags) => {
  const kind = flags & 0xffff, strict = Boolean(flags & STRICT);
  if (kind === 2) return Uint8Array.from(text, (letter) => letter.charCodeAt(0) & 255);
  if ([4, 5, 8, 10, 11, 12].includes(kind)) return pairsToBytes([5, 8, 10, 11].includes(kind) ? text.replace(/^[ \t]*[0-9a-f]{4,8}(?=[ \t]+[0-9a-f]{2}\b)/gim, "").replace(/  .{1,16}$/gm, "") : text);
  const inside = text.match(/-----BEGIN [^-]*-----([^]*?)-----END [^-]*-----/)?.[1];
  return kind === 1 ? lettersToBytes(text, strict) : inside !== undefined ? lettersToBytes(inside, strict) : kind === 6 || kind === 7 ? lettersToBytes(text, strict) ?? (kind === 7 ? textToBytes(text, 2) : null) : null;
};
add(C, "CryptStringToBinary*", 7, (c) => {
  const text = c.d(1) ? c.s(0).slice(0, c.d(1)) : c.s(0), out = textToBytes(text, c.d(2)), room = c.m.u32(c.n(4)), kind = c.d(2) & 0xffff;
  if (!out || (c.n(3) && room < out.length)) return c.fail(13);
  c.m.put32(c.n(4), out.length);
  if (c.n(5)) c.m.put32(c.n(5), 0);
  if (c.n(6)) c.m.put32(c.n(6), kind === 6 || kind === 7 ? (/-----BEGIN /.test(text) ? 0 : 1) : kind === 8 ? 4 : kind);
  if (!c.n(3)) return 1;
  c.m.write(c.n(3), out);
  c.m.collectBytes(out);
  return 1;
});
add(C, "CryptBinaryToString*", 5, (c) => {
  const data = c.data(c.n(0), c.d(1)), kind = c.d(2) & 15, text = [4, 12].includes(kind) ? [...data].map((b) => b.toString(16).padStart(2, "0")).join(kind === 12 ? "" : " ") : btoa(latin(data)) + (c.d(2) & 0x40000000 ? "" : "\r\n"), room = c.m.u32(c.n(4));
  if (!c.n(3)) { c.m.put32(c.n(4), text.length + 1); return 1; }
  if (room <= text.length) return c.fail(234);
  c.m.putString(c.n(3), text, c.wide); c.m.put32(c.n(4), text.length);
  return 1;
});
add(A, "CredEnumerate*", 4, (c) => { c.pc.log("decoy", "Opened your saved Windows passwords", "", 3); c.pc.touched.set("windows-passwords", "your saved Windows passwords"); return c.fail(1168); });
add(A, "CredRead*", 4, (c) => { c.s(0); return c.fail(1168); });
returns(A, 1, [["CredFree", 1], ["CredWrite*", 2], ["CredDelete*", 3]]);
add("vaultcli.dll", "VaultEnumerateVaults", 3, (c) => { c.pc.log("decoy", "Opened your saved Windows passwords", "", 3); c.pc.touched.set("windows-passwords", "your saved Windows passwords"); c.m.put32(c.n(1), 0); return 0; });

export const counted = (c, at) => (at ? c.m.string(c.m.ptr(at + c.m.word), true, c.m.u16(at) / 2) : "");
export const objectName = (c, at) => { if (!at) return ""; const root = c.m.handles.get(c.m.ptr(at + c.m.word)), name = counted(c, c.m.ptr(at + c.m.word * 2)); c.m.noteText(name); return root?.path ? `${root.path}\\${name}` : name; };
export const status = (c, at, code, value) => { if (at) { c.m.putPtr(at, code); c.m.putPtr(at + c.m.word, value); } return code; };
export const viaKernel = (c, name, values) => {
  const kept = c.kept, wide = c.wide;
  c.kept = values; c.wide = true;
  try { return APIS[name][1](c); } finally { c.kept = kept; c.wide = wide; }
};
export const withArguments = (c) => { c.keep(); return c.kept; };
const giveHandle = (c, value, at) => { c.m.putPtr(c.n(0), c.m.open(value)); return status(c, c.n(at), 0, 1); };
add(N, "NtClose", 1, (c) => (APIS.CloseHandle[1](c) ? 0 : BAD_HANDLE));
add(N, "NtCreateFile", 11, (c) => {
  if (/^\\Device\\Afd\\(?!Endpoint)/i.test(objectName(c, c.n(2)))) return giveHandle(c, { kind: "poll" }, 3);
  const path = objectName(c, c.n(2)).replace(/^\\\?\?\\/, ""), choice = [2, 3, 1, 4, 5, 2][c.d(7)] ?? 3, args = withArguments(c), at = c.m.newString(path, true);
  const handle = viaKernel(c, "CreateFileW", [at, args[1], 0, 0, choice, 0, 0]);
  if (handle === INVALID) return status(c, args[3], MISSING, 0);
  c.m.putPtr(args[0], handle);
  return status(c, args[3], 0, 1);
});
const PIPES = /^\\(?:Device\\NamedPipe|\?\?\\pipe)\\?$/i, BROKEN = 0xc000014b;
add(N, "NtCreateNamedPipeFile", 14, (c) => {
  const end = serverPipe(), name = counted(c, c.m.ptr(c.n(2) + c.m.word * 2));
  if (!name) return giveHandle(c, end, 3);
  const args = withArguments(c), handle = viaKernel(c, "CreateNamedPipeW", [c.m.newString(`\\\\.\\pipe\\${name.replace(/^\\(?:Device\\NamedPipe|\?\?\\pipe)\\/i, "")}`, true), 3, 0, 1, 0, 0, 0, 0]);
  c.m.putPtr(args[0], handle);
  return status(c, args[3], 0, 1);
});
const pipeFrom = (c) => {
  const root = c.m.handles.get(c.m.ptr(c.n(2) + c.m.word)), name = counted(c, c.m.ptr(c.n(2) + c.m.word * 2));
  if (root?.kind === "pipe" && !name) return clientPipe(root);
  return !root && PIPES.test(name) ? { kind: "folder", path: "\\\\.\\pipe" } : null;
};
add(N, "NtOpenFile", 6, (c) => { const pipe = pipeFrom(c); if (pipe) return giveHandle(c, pipe, 3); const path = objectName(c, c.n(2)).replace(/^\\\?\?\\/, ""), args = withArguments(c), handle = viaKernel(c, "CreateFileW", [c.m.newString(path, true), args[1], 0, 0, 3, 0, 0]); if (handle === INVALID) return MISSING; c.m.putPtr(args[0], handle); return status(c, args[3], 0, 1); });
const transfer = (name) => (c) => {
  const args = withArguments(c), h = c.m.handles.get(args[0]), count = c.m.alloc(16);
  if (h?.kind === "pipe" && name === "ReadFile") return readPipe(c, h, Number(BigInt.asUintN(32, BigInt(args[6]))), (part) => { c.m.write(args[5], part); return status(c, args[4], part.length ? 0 : BROKEN, part.length); });
  if (h?.kind === "file" && args[7]) { const place = c.m.big(args[7]); if (place < 1n << 60n) h.at = Number(place); }
  const done = viaKernel(c, name, [args[0], args[5], Number(BigInt.asUintN(32, BigInt(args[6]))), count, 0]), size = c.m.u32(count);
  c.m.free(count);
  return status(c, args[4], !done ? BAD_HANDLE : name === "ReadFile" && !size && args[6] ? 0xc0000011 : 0, size);
};
add(N, "NtReadFile", 9, transfer("ReadFile"));
add(N, "NtWriteFile", 9, transfer("WriteFile"));
add(N, "NtDeleteFile", 1, (c) => { c.pc.remove(objectName(c, c.n(0)).replace(/^\\\?\?\\/, "")); return 0; });
add(N, "NtSetInformationFile", 5, (c) => { const h = handleOf(c); if (h && c.d(4) === 14) h.at = Number(c.m.big(c.n(2))); if (h?.path && c.d(4) === 13 && c.m.u8(c.n(2))) c.pc.remove(h.path); return status(c, c.n(1), 0, 0); });
add(N, "NtQueryInformationFile", 5, (c) => { const h = handleOf(c), to = c.n(2); if (!h) return BAD_HANDLE; c.m.write(to, new Uint8Array(Math.min(c.d(3), 64))); if (c.d(4) === 5) { c.m.put64(to, h.data?.length ?? 0); c.m.put64(to + 8, h.data?.length ?? 0); } if (c.d(4) === 14) c.m.put64(to, h.at ?? 0); return status(c, c.n(1), 0, 24); });
add(N, "NtQueryVolumeInformationFile", 5, (c) => { c.m.write(c.n(2), new Uint8Array(Math.min(c.d(3), 64))); if (c.d(4) === 4) c.m.put32(c.n(2), c.n(0) < 0x20 ? 0x50 : 7); return status(c, c.n(1), 0, 8); });
add(N, "NtQueryAttributesFile", 2, (c) => { const path = objectName(c, c.n(0)).replace(/^\\\?\?\\/, ""); return c.pc.lookup(path) || c.pc.isDirectory(path) ? 0 : MISSING; });
add(N, "NtQueryDirectoryFile", 11, () => 0x80000006);
add(N, "NtDeviceIoControlFile NtFsControlFile", 10, () => 0xc0000010);
export const nativeKey = (c, at) => objectName(c, at).replace(/^\\registry\\machine/i, "HKLM").replace(/^\\registry\\user\\[^\\]+/i, "HKCU");
add(N, "NtOpenKey", 3, (c) => { const handle = openPath(c, nativeKey(c, c.n(2)), false); if (!handle) return MISSING; c.m.putPtr(c.n(0), handle); return 0; });
add(N, "NtOpenKeyEx", 4, (c) => { const handle = openPath(c, nativeKey(c, c.n(2)), false); if (!handle) return MISSING; c.m.putPtr(c.n(0), handle); return 0; });
add(N, "NtCreateKey", 7, (c) => { c.m.putPtr(c.n(0), openPath(c, nativeKey(c, c.n(2)), true)); if (c.n(6)) c.m.put32(c.n(6), 1); return 0; });
add(N, "NtSetValueKey", 6, (c) => { setValue(c, handleOf(c)?.path ?? "HKCU", counted(c, c.n(1)), c.d(3), c.n(4), c.d(5), true); return 0; });

add(N, "NtAllocateVirtualMemory", 6, (c) => {
  const wanted = c.m.ptr(c.n(1)), size = c.m.ptr(c.n(3)), h = handleOf(c);
  if (!ownProcess(c) && !h) return BAD_HANDLE;
  const place = ownProcess(c) && !wanted && c.m.is64 && c.n(2) ? lowPlace(c.m, size, c.n(2)) : wanted;
  if (place === null) return 0xc0000017;
  const at = ownProcess(c) ? allocatePages(c, place, size, c.d(4), c.d(5)) : remoteAlloc(c, h, size, c.d(5), wanted);
  if (!at) return 0xc0000017;
  c.m.putPtr(c.n(1), at); c.m.putPtr(c.n(3), Math.ceil(size / 4096) * 4096);
  return 0;
});
add(N, "NtAllocateVirtualMemoryEx", 7, (c) => { const at = allocatePages(c, c.m.ptr(c.n(1)), c.m.ptr(c.n(2)), c.d(3), c.d(4)); if (!at) return 0xc0000017; c.m.putPtr(c.n(1), at); return 0; });
add(N, "NtFreeVirtualMemory", 4, (c) => { if (ownProcess(c)) releasePages(c.m, c.m.ptr(c.n(1)), c.d(3)); return 0; });
add(N, "NtProtectVirtualMemory", 5, (c) => { if (!ownProcess(c)) { if (c.n(4)) c.m.put32(c.n(4), 4); return 0; } return changeProtection(c, c.m.ptr(c.n(1)), c.m.ptr(c.n(2)), c.d(3), c.n(4)) ? 0 : 0xc0000045; });
add(N, "NtQueryVirtualMemory", 6, (c) => { if (c.d(2) !== 0) return UNSUPPORTED; const size = describeMemory(c.m, c.n(1), c.n(3)); if (c.n(5)) c.m.putPtr(c.n(5), size); return size ? 0 : 0xc000000d; });
add(N, "NtReadVirtualMemory", 5, (c) => { if (ownProcess(c)) c.m.write(c.n(2), c.data(c.n(1), c.n(3))); else if (handleOf(c)) { if (!remoteRead(c, handleOf(c), c.n(2), c.n(3), c.n(1))) return 0x8000000d; } else return BAD_HANDLE; if (c.n(4)) c.m.putPtr(c.n(4), c.n(3)); return 0; });
add(N, "NtWriteVirtualMemory", 5, (c) => { if (ownProcess(c)) c.m.write(c.n(1), c.data(c.n(2), c.n(3))); else if (handleOf(c)) remoteWrite(c, handleOf(c), c.n(1), c.n(2), c.n(3)); else return BAD_HANDLE; if (c.n(4)) c.m.putPtr(c.n(4), c.n(3)); return 0; });
add(N, "NtFlushInstructionCache", 3, () => 0);
add("kernel32.dll", "FlushInstructionCache", 3, () => 1);
add(N, "NtCreateSection", 7, (c) => { const file = c.m.handles.get(c.n(6)), size = c.n(3) ? Number(c.m.big(c.n(3))) : file?.data?.length ?? 0; c.m.putPtr(c.n(0), c.m.open({ kind: "mapping", file, size, image: Boolean(c.d(5) & 0x1000000) })); return 0; });
add(N, "NtOpenSection", 3, (c) => { const name = objectName(c, c.n(2)).match(/\\KnownDlls(?:32)?\\([\w.-]+)$/i)?.[1]; if (!name || !c.m.isSystem(name)) return MISSING; if (/^ntdll/i.test(name)) c.pc.log("evasion", "Opened a core Windows file, a known way around security tools", name, 1); c.m.putPtr(c.n(0), c.m.open({ kind: "mapping", known: name, size: 0x40000, file: { data: c.m.read(c.m.loadModule(name), 0x40000), at: 0, reported: true } })); return 0; });
add(N, "NtMapViewOfSection", 10, (c) => {
  const h = handleOf(c), sizeAt = c.n(6);
  if (!h) return BAD_HANDLE;
  if (!ownProcess(c, 1)) {
    const other = handleOf(c, 1);
    if (!other) return BAD_HANDLE;
    const place = remoteAlloc(c, other, h.size, 0x40, c.m.ptr(c.n(2))), child = childOf(other), reported = Boolean(h.view);
    if (!place) return 0xc0000018;
    if (reported) remoteWrite(c, other, place, h.view, Math.min(h.size, c.m.region(h.view).end - h.view));
    if (child) (child.shared ??= []).push({ from: c.m, section: h, place, name: other.own || reported ? "" : shownName(other) });
    c.m.putPtr(c.n(2), place);
    return 0;
  }
  const at = mapView(c, h, c.n(5) ? Number(c.m.big(c.n(5))) : 0, sizeAt ? c.m.ptr(sizeAt) : 0);
  if (!at) return 0xc0000017;
  c.m.putPtr(c.n(2), at);
  if (sizeAt) c.m.putPtr(sizeAt, Math.ceil(Math.max(h.size, 1) / 4096) * 4096);
  return 0;
});
add(N, "NtUnmapViewOfSection", 2, (c) => { const h = handleOf(c); if (h && !ownProcess(c)) { const child = childOf(h); if (child) { child.unmap(child.region(c.n(1))?.start); child.rewritten = true; } c.pc.log("injection", "Emptied another program to replace its code", shownName(h), 3); h.touched = true; } return 0; });
add(N, "NtOpenProcess", 4, (c) => { const handle = openProcess(c, c.n(3) ? c.m.u32(c.n(3)) : 0); if (!handle) return 0xc000000b; c.m.putPtr(c.n(0), handle); return 0; });
add(N, "NtOpenThread", 4, (c) => { const args = withArguments(c), handle = viaKernel(c, "OpenThread", [0, 0, c.m.u32(args[3] + c.m.word)]); if (!handle) return 0xc000000b; c.m.putPtr(args[0], handle); return 0; });
const nativeThread = (c, process, out, start, argument, flags) => { if (ownProcess(c, process)) { const handle = startThread(c, start, argument, 0, flags & 1 ? 4 : 0); if (!handle) return 0xc0000017; c.m.putPtr(out, handle); return 0; } remoteStart(c, handleOf(c, process), start, argument); c.m.putPtr(out, c.m.open({ kind: "object" })); return 0; };
add(N, "NtCreateThreadEx", 11, (c) => nativeThread(c, 3, c.n(0), c.n(4), c.n(5), c.d(6)));
add(N, "RtlCreateUserThread", 10, (c) => nativeThread(c, 0, c.n(8) || c.m.alloc(16), c.n(6), c.n(7), c.d(2) & 1));
add(N, "NtCreateUserProcess", 11, (c) => { const parameters = c.n(8), command = parameters ? counted(c, parameters + (c.m.is64 ? 0x70 : 0x40)) : ""; const [process, thread] = launch(c, command, c.d(7) & 1, { application: parameters ? counted(c, parameters + (c.m.is64 ? 0x60 : 0x38)) : "" }); c.m.putPtr(c.n(0), c.m.open(process)); c.m.putPtr(c.n(1), c.m.open(thread)); if (process.waiting) { c.wait(() => !process.waiting, INVALID_FILE, () => 0); return undefined; } return 0; });
add(N, "RtlCreateProcessParametersEx", 11, (c) => { const at = c.m.alloc(0x400), w = c.m.is64; for (const [i, place] of [[1, w ? 0x60 : 0x38], [4, w ? 0x70 : 0x40]]) if (c.n(i)) c.m.write(at + place, c.data(c.n(i), c.m.word * 2)); c.m.putPtr(c.n(0), at); return 0; });
add(N, "NtSetInformationThread", 4, (c) => { if (c.d(1) === 17) c.pc.log("evasion", "Checked if it is being analyzed", "hid itself from debuggers", 1); return 0; });
add(N, "NtSetInformationProcess", 4, (c) => { if (c.d(1) === 29 && c.n(2) && c.m.u32(c.n(2))) c.pc.log("tamper", "Made Windows crash if you close it", "", 3); return 0; });
add(N, "RtlSetProcessIsCritical", 3, (c) => { if (c.d(0) & 1) c.pc.log("tamper", "Made Windows crash if you close it", "", 3); return 0; });
add(N, "NtRaiseHardError", 6, (c) => { if (c.d(4) === 6) c.pc.log("tamper", "Tried to crash Windows", "", 3); return 0; });
add(N, "RtlAdjustPrivilege", 4, (c) => { if (c.n(3)) c.m.write(c.n(3), new Uint8Array(1)); if (c.d(0) === 20) c.pc.log("process", "Asked for the right to look inside other programs", "SeDebugPrivilege", 1); return 0; });
add(N, "NtAdjustPrivilegesToken", 6, () => 0);
add(N, "NtOpenProcessToken", 3, (c) => { openToken(c); return 0; });
add(N, "NtOpenProcessTokenEx", 4, (c) => { c.m.putPtr(c.n(3), c.m.open({ kind: "token" })); return 0; });
add(N, "NtOpenThreadToken", 4, () => 0xc000007c);
add(N, "NtQueryInformationToken", 5, (c) => (queryToken(c) ? 0 : 0xc0000023));
add(N, "NtLoadDriver", 1, (c) => { c.pc.log("tamper", "Tried to load its own driver into Windows", counted(c, c.n(0)), 3); return DENIED; });
add(N, "NtShutdownSystem", 1, (c) => { c.pc.log("process", "Tried to switch off or restart the computer", "", 2); return 0; });
add(N, "NtDuplicateObject", 7, (c) => { const h = handleOf(c, 1); if (c.n(3)) c.m.putPtr(c.n(3), h ? c.m.open(h) : c.n(1)); return 0; });
add(N, "NtSetEvent NtResetEvent", 2, (c) => { const h = handleOf(c); if (!h) return BAD_HANDLE; h.set = c.name === "NtSetEvent"; return 0; });
add(N, "NtCreateEvent", 5, (c) => { c.m.putPtr(c.n(0), c.m.open({ kind: "event", manual: c.d(3) === 0, set: Boolean(c.d(4) & 255) })); return 0; });
const attributesOf = (c) => { const path = objectName(c, c.n(0)).replace(/^\\\?\?\\/, ""), file = c.pc.lookup(path), folder = !file && c.pc.isDirectory(path); return { path, file, folder }; };
add(N, "NtQueryFullAttributesFile", 2, (c) => {
  const { file, folder } = attributesOf(c), to = c.n(1);
  if (!file && !folder) return MISSING;
  c.m.write(to, new Uint8Array(56));
  const size = BigInt(file?.data?.length ?? 0);
  c.m.put64(to + 32, (size + 4095n) & ~4095n); c.m.put64(to + 40, size); c.m.put32(to + 48, folder ? 0x10 : 0x20);
  return 0;
});
add(N, "NtOpenMutant", 3, (c) => { const args = withArguments(c), name = objectName(c, args[2]); c.m.putPtr(args[0], 0); c.pc.note(name); return MISSING; });
add(N, "RtlDosApplyFileIsolationRedirection_Ustr", 9, () => 0xc0150008);
add(N, "NtCreateMutant", 4, (c) => { const args = withArguments(c), name = objectName(c, args[2]); c.m.putPtr(args[0], viaKernel(c, "CreateMutexW", [0, args[3], name ? c.m.newString(name, true) : 0])); return 0; });
const nativeTime = (c, i) => { if (!c.n(i)) return INVALID_FILE; const value = BigInt.asIntN(64, c.m.big(c.n(i))); return value < 0n ? Number(-value) / 10000 : 0; };
add(N, "NtWaitForSingleObject", 3, (c) => { const h = handleObject(c, c.n(0)); return h ? waitFor(c, [h], false, nativeTime(c, 2)) : BAD_HANDLE; });
add(N, "NtWaitForMultipleObjects", 5, (c) => waitFor(c, Array.from({ length: Math.min(c.d(0), 64) }, (_, i) => handleObject(c, c.m.ptr(c.n(1) + i * c.m.word))), c.d(2) === 0, nativeTime(c, 4)));
add(N, "NtQueryInformationProcess", 5, (c) => {
  const kind = c.d(1), to = c.n(2), size = c.d(3), w = c.m.word, done = (n) => { if (c.n(4)) c.m.put32(c.n(4), n); return 0; };
  if ([7, 30, 31].includes(kind)) {
    c.pc.log("evasion", "Checked if it is being analyzed", "NtQueryInformationProcess", 1);
    if (to) c.m.write(to, new Uint8Array(Math.min(size, 8)));
    if (kind === 31) { if (to) c.m.put32(to, 1); return done(4); }
    done(w);
    return kind === 30 ? 0xc0000353 : 0;
  }
  if (kind === 0) {
    if (size < w * 6) return SMALL;
    const own = ownProcess(c);
    c.m.write(to, new Uint8Array(w * 6));
    c.m.putPtr(to + w, own ? c.m.peb : handleOf(c)?.child?.peb ?? OTHER_PEB); c.m.putPtr(to + w * 4, own ? c.m.id : handleOf(c)?.id ?? 0x2222); { const id = own ? c.m.id : handleOf(c)?.id; c.m.putPtr(to + w * 5, processList(c).find((one) => one[1] === id)?.[2] ?? 0x900); }
    return done(w * 6);
  }
  if (kind === 27 || kind === 43 || kind === 60) { const path = kind === 60 ? ownProcess(c) ? c.m.commandLine() : startLine(handleOf(c)) : processName(c), data = c.m.encode(path, true), need = w * 2 + data.length; done(need); if (size < need) return SMALL; c.m.write(to + w * 2, data); c.m.put32(to, (data.length - 2) | (data.length << 16)); c.m.putPtr(to + w, to + w * 2); return 0; }
  if (kind === 26) { c.m.putPtr(to, c.m.isWow ? c.m.peb : 0); return done(w); }
  if (to && size) c.m.write(to, new Uint8Array(Math.min(size, 256)));
  return done(Math.min(size, 256));
});
add(N, "NtQueryInformationThread", 5, (c) => { if (c.n(2)) c.m.write(c.n(2), new Uint8Array(Math.min(c.d(3), 64))); if (c.d(1) === 0 && c.d(3) >= c.m.word * 6) c.m.putPtr(c.n(2) + c.m.word, c.thread.teb); if (c.d(1) === 17 && c.d(3)) c.m.write(c.n(2), Uint8Array.of(1)); return 0; });
const allProcesses = (c, to) => {
  const w = c.m.word, base = w === 8 ? 0x100 : 0xb8, list = processList(c), parts = [];
  let at = 0;
  list.forEach(([name, id, parent], i) => {
    const text = c.m.encode(name, true), size = Math.ceil((base + text.length) / 16) * 16, out = new Uint8Array(size), v = new DataView(out.buffer);
    const put = (o, value) => (w === 8 ? v.setBigUint64(o, BigInt(value), true) : v.setUint32(o, value, true));
    v.setUint32(0, i === list.length - 1 ? 0 : size, true); v.setUint32(4, 1, true);
    v.setUint16(56, text.length - 2, true); v.setUint16(58, text.length, true); put(56 + w, to + at + base);
    put(56 + w * 3, id); put(56 + w * 4, parent);
    out.set(text, base);
    parts.push(out);
    at += size;
  });
  return joined(...parts);
};
export const DRIVERS = [["\\SystemRoot\\system32\\ntoskrnl.exe", 0x5e6000], ["\\SystemRoot\\system32\\hal.dll", 0x49000], ["\\SystemRoot\\system32\\drivers\\ndis.sys", 0xf3000], ["\\SystemRoot\\System32\\Drivers\\Ntfs.sys", 0x1a3000], ["\\SystemRoot\\System32\\drivers\\tcpip.sys", 0x200000], ["\\SystemRoot\\System32\\win32k.sys", 0x311000]].map(([path, size], i, all) => ({ path, size, offset: all.slice(0, i).reduce((sum, [, before]) => sum + before, 0) }));
export const driverBase = (w, { offset }) => (w === 8 ? 0xfffff80002a00000n : 0x82a00000n) + BigInt(offset);
const driverList = (w) => {
  const each = w * 3 + 272, out = new Uint8Array(w + DRIVERS.length * each), view = new DataView(out.buffer);
  view.setUint32(0, DRIVERS.length, true);
  DRIVERS.forEach((driver, i) => {
    const at = w + i * each, base = driverBase(w, driver);
    if (w === 8) view.setBigUint64(at + 16, base, true); else view.setUint32(at + 8, Number(base), true);
    view.setUint32(at + w * 3, driver.size, true); view.setUint16(at + w * 3 + 8, i, true); view.setUint16(at + w * 3 + 12, 1, true); view.setUint16(at + w * 3 + 14, driver.path.lastIndexOf("\\") + 1, true);
    out.set(bytesOf(driver.path), at + w * 3 + 16);
  });
  return out;
};
add(N, "NtQuerySystemInformation", 4, (c) => {
  const kind = c.d(0), to = c.n(1), size = c.d(2), w = c.m.word;
  let data = new Uint8Array(Math.min(size, 64));
  if (kind === 5 || kind === 57 || kind === 148) { c.pc.log("info", "Listed running programs"); data = allProcesses(c, to); } else if (kind === 0) {
    data = new Uint8Array(w === 8 ? 64 : 44);
    const v = new DataView(data.buffer);
    v.setUint32(4, 156250, true); v.setUint32(8, 4096, true); v.setUint32(12, 4194304, true); v.setUint32(20, 4194000, true); v.setUint32(24, 65536, true);
    if (w === 8) { v.setBigUint64(32, 65536n, true); v.setBigUint64(40, 0x7ffffffeffffn, true); v.setBigUint64(48, 255n, true); data[56] = 8; } else { v.setUint32(28, 65536, true); v.setUint32(32, 0x7ffeffff, true); v.setUint32(36, 255, true); data[40] = 8; }
  } else if (kind === 35) { c.pc.log("evasion", "Checked if it is being analyzed", "kernel debugger", 1); data = Uint8Array.of(0, 1); } else if (kind === 11 && c.m.world.windows) data = driverList(w); else if (kind === 11 || kind === 77) return DENIED;
  if (c.n(3)) c.m.put32(c.n(3), data.length);
  if (size < data.length) return SMALL;
  c.m.write(to, data);
  return 0;
});
add(N, "NtSetSystemInformation", 3, () => DENIED);
add(N, "NtQueryObject", 5, (c) => { if (c.n(2)) c.m.write(c.n(2), new Uint8Array(Math.min(c.d(3), 64))); if (c.n(4)) c.m.put32(c.n(4), 0); return 0; });
add(N, "RtlNtStatusToDosError RtlNtStatusToDosErrorNoTeb", 1, (c) => ({ 0: 0, 0xc0000005: 998, 0xc0000022: 5, 0xc0000034: 2, 0xc0000008: 6, 0xc000000d: 87 }[c.d(0)] ?? 317));
add(N, "RtlInitUnicodeString", 2, (c) => { const size = c.n(1) ? c.s(1, true).length * 2 : 0; c.m.put32(c.n(0), size | ((c.n(1) ? size + 2 : 0) << 16)); c.m.putPtr(c.n(0) + c.m.word, c.n(1)); return 0; });
add(N, "RtlInitUnicodeStringEx", 2, (c) => { const size = c.n(1) ? c.s(1, true).length * 2 : 0; c.m.put32(c.n(0), size | ((c.n(1) ? size + 2 : 0) << 16)); c.m.putPtr(c.n(0) + c.m.word, c.n(1)); return 0; });
add(N, "RtlInitAnsiString RtlInitString", 2, (c) => { const size = c.n(1) ? c.s(1, false).length : 0; c.m.put32(c.n(0), size | ((c.n(1) ? size + 1 : 0) << 16)); c.m.putPtr(c.n(0) + c.m.word, c.n(1)); return 0; });
add(N, "RtlAnsiStringToUnicodeString", 3, (c) => { const text = latin(c.data(c.m.ptr(c.n(1) + c.m.word), c.m.u16(c.n(1)))), to = c.d(2) & 255 ? c.m.newString(text, true) : c.m.ptr(c.n(0) + c.m.word); if (!(c.d(2) & 255)) c.m.putString(to, text, true); c.m.put32(c.n(0), (text.length * 2) | ((text.length * 2 + 2) << 16)); c.m.putPtr(c.n(0) + c.m.word, to); return 0; });
add(N, "RtlFreeUnicodeString RtlFreeAnsiString", 1, () => 0);
add(N, "RtlDosPathNameToNtPathName_U", 4, (c) => { const path = `\\??\\${c.pc.normalize(c.s(0, true))}`; c.m.put32(c.n(1), (path.length * 2) | ((path.length * 2 + 2) << 16)); c.m.putPtr(c.n(1) + c.m.word, c.m.newString(path, true)); return 1; });
add(N, "RtlDecompressBuffer", 6, (c) => { const out = expand(c.data(c.n(3), c.d(4)), c.d(2)); c.m.write(c.n(1), out); c.m.collectBytes(out); if (c.n(5)) c.m.put32(c.n(5), out.length); return 0; });
add(N, "RtlDecompressBufferEx", 7, (c) => { const out = expand(c.data(c.n(3), c.d(4)), c.d(2)); c.m.write(c.n(1), out); c.m.collectBytes(out); if (c.n(5)) c.m.put32(c.n(5), out.length); return 0; });
add(N, "RtlGetCompressionWorkSpaceSize", 3, (c) => { for (const i of [1, 2]) if (c.n(i)) c.m.put32(c.n(i), 65536); return 0; });
function expand(data, limit) {
  const out = [];
  let at = 0;
  while (at + 2 <= data.length && out.length < limit) {
    const head = data[at] | (data[at + 1] << 8), end = Math.min(at + 2 + (head & 0xfff) + 1, data.length), start = out.length;
    if (!head) break;
    at += 2;
    if (!(head & 0x8000)) { while (at < end) out.push(data[at++]); continue; }
    while (at < end) {
      const flags = data[at++];
      for (let bit = 0; bit < 8 && at < end; bit++) {
        if (!(flags & (1 << bit))) { out.push(data[at++]); continue; }
        const pair = data[at] | (data[at + 1] << 8), place = out.length - start;
        at += 2;
        let split = 12;
        while (split > 4 && (1 << (16 - split)) < place) split--;
        const back = (pair >> split) + 1;
        for (let n = (pair & ((1 << split) - 1)) + 3; n > 0; n--) out.push(out[out.length - back] ?? 0);
      }
    }
  }
  return Uint8Array.from(out.slice(0, limit));
}
add(N, "RtlMoveMemory RtlCopyMemory", 3, (c) => { c.m.write(c.n(0), c.data(c.n(1), c.n(2))); return 0; });
add(N, "RtlZeroMemory", 2, (c) => { c.m.write(c.n(0), new Uint8Array(c.n(1))); return 0; });
add(N, "RtlFillMemory", 3, (c) => { c.m.write(c.n(0), new Uint8Array(c.n(1)).fill(c.d(2) & 255)); return 0; });
add(N, "RtlCompareMemory", 3, (c) => { const a = c.data(c.n(0), c.n(2)), b = c.data(c.n(1), c.n(2)), i = a.findIndex((v, n) => v !== b[n]); return i < 0 ? a.length : i; });
add(N, "RtlRandomEx RtlRandom", 1, (c) => (c.m.state.random = (Math.imul(c.m.state.random, 1103515245) + 12345) >>> 0) >>> 1);
add(N, "RtlGetCurrentPeb", 0, (c) => c.m.peb);
add(N, "RtlImageNtHeader", 1, (c) => c.n(0) + c.m.u32(c.n(0) + 60));
add(N, "RtlIsCriticalSectionLockedByThread", 1, () => 1);
add(N, "RtlGetNtProductType", 1, (c) => { c.m.put32(c.n(0), 1); return 1; });
add(N, "RtlEqualUnicodeString", 3, (c) => { const a = counted(c, c.n(0)), b = counted(c, c.n(1)); return (c.d(2) & 255 ? a.toLowerCase() === b.toLowerCase() : a === b) ? 1 : 0; });
returns(N, 0, [["LdrDisableThreadCalloutsForDll", 1], ["EtwEventRegister", 4], ["EtwEventUnregister", 2], ["EtwEventWrite", 5], ["EtwEventSetInformation", 5], ["NtTraceEvent", 4], ["RtlDestroyProcessParameters", 1], ["RtlReleasePebLock RtlAcquirePebLock", 0], ["LdrLockLoaderLock", 3], ["LdrUnlockLoaderLock", 2], ["NtFlushBuffersFile", 2], ["NtTestAlert", 0], ["NtAlertThread", 1], ["NtSetDebugFilterState", 3]]);
returns("amsi.dll", 0, [["AmsiInitialize", 2], ["AmsiOpenSession", 2], ["AmsiScanBuffer", 6], ["AmsiScanString", 5]]);
returns("amsi.dll", 0, [["AmsiUninitialize", 1], ["AmsiCloseSession", 2]]);
