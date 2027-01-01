import { md5, sha1, sha256 } from "./crypto.js";
import { batchText } from "./batch.js";
import { isDetour, perform, performsItself } from "./commands.js";
import { makeZip } from "./downloads.js";
import { conditional, conditionalWords, putCalls, QUIT } from "./jscript.js";
import { Pattern } from "./pattern.js";
import { CLIPBOARD, REPLY } from "./pc.js";
import { powershellText } from "./powershell.js";
import { ENVIRONMENTS, Halt, Session, baseName, base64, decodeEncoded, decodeText, folderName, fromUtf16, latin1, quoteWord, readArchive, splitWords, unbase64, utf8, wildcard } from "./shells.js";
import { visualBasicText } from "./vbscript.js";

const NL = "\r\n";
const WIFI = "decoywifi-7Kq2";
const SECURITY = /^(?:MsMpEng|MpCmdRun|NisSrv|SecurityHealth\w*|smartscreen|WinDefend|WdNisSvc|WdFilter|Sense|wscsvc|mpssvc|SgrmBroker|avast\w*|avg\w*|kaspersky|avp|malwarebytes|mbam\w*|ekrn|egui|bdagent|vsserv)(?:\.exe)?$/i;
export const isSecurity = (name) => SECURITY.test(String(name).trim().replace(/^"|"$/g, ""));
export const weaken = (pc, detail) => pc.log("tamper", "Tried to weaken Windows Defender", detail, 3);
const stillWaiting = (session) => { if (session.naps <= 600) return; if (!session.patient) { session.patient = true; session.pc.log("info", "Kept waiting until the test ended", "It checks something again and again, and nothing changed in the fake PC."); } throw new Halt("waiting", "still waiting"); };
export const waited = (pc, ms) => { const { session } = pc; if (session) { session.offset += Math.max(0, ms); session.naps = (session.naps ?? 0) + 1; stillWaiting(session); } if (ms >= 10000) pc.log("evasion", "Waited before doing more", `${Math.round(ms / 1000)} seconds, skipped here`, 1); };

const PROCESSES = ["System", "Registry", "smss.exe", "csrss.exe", "wininit.exe", "services.exe", "lsass.exe", "svchost.exe", "winlogon.exe", "dwm.exe", "spoolsv.exe", "MsMpEng.exe", "explorer.exe", "RuntimeBroker.exe", "SearchHost.exe", "chrome.exe", "Discord.exe", "steam.exe", "notepad.exe", "powershell.exe", "cmd.exe", "conhost.exe"];
export const processes = () => PROCESSES.map((name, i) => ({ name, id: i ? 400 + i * 212 : 4 }));
const SERVICES = [["WinDefend", "Microsoft Defender Antivirus Service"], ["wuauserv", "Windows Update"], ["Spooler", "Print Spooler"], ["EventLog", "Windows Event Log"], ["mpssvc", "Windows Defender Firewall"], ["Themes", "Themes"], ["Winmgmt", "Windows Management Instrumentation"], ["Schedule", "Task Scheduler"], ["BITS", "Background Intelligent Transfer Service"], ["LanmanServer", "Server"], ["TermService", "Remote Desktop Services"], ["sshd", "OpenSSH Server"]];
export const services = () => SERVICES.map(([name, label]) => ({ name, label, running: name !== "TermService" && name !== "sshd" }));

const MAKER = { Manufacturer: "ASUSTeK COMPUTER INC." };
const WMI = {
  win32_computersystem: () => [{ Name: "DESKTOP-DEMO", ...MAKER, Model: "ROG STRIX B760", TotalPhysicalMemory: 34207268864, UserName: "DESKTOP-DEMO\\demo", Domain: "WORKGROUP", PartOfDomain: false, NumberOfProcessors: 1, NumberOfLogicalProcessors: 8, SystemType: "x64-based PC", HypervisorPresent: false, DomainRole: 0, PCSystemType: 1 }],
  win32_operatingsystem: () => [{ Name: "Microsoft Windows 11 Pro|C:\\Windows|\\Device\\Harddisk0\\Partition3", Manufacturer: "Microsoft Corporation", Status: "OK", CurrentTimeZone: 60, CountryCode: "1", SystemDirectory: "C:\\Windows\\system32", BootDevice: "\\Device\\HarddiskVolume1", Organization: "", ServicePackMajorVersion: 0, NumberOfUsers: 1, Caption: "Microsoft Windows 11 Pro", Version: "10.0.26200", BuildNumber: "26200", OSArchitecture: "64-bit", CSName: "DESKTOP-DEMO", SerialNumber: "00330-80000-00000-AA000", InstallDate: "20250301100000.000000+060", LastBootUpTime: "20260101080000.000000+060", TotalVisibleMemorySize: 33405536, FreePhysicalMemory: 20405536, ProductType: 1, SystemDrive: "C:", WindowsDirectory: "C:\\Windows", RegisteredUser: "demo", Locale: "0409", MUILanguages: ["en-US"], OSLanguage: 1033, OperatingSystemSKU: 48, LocalDateTime: "20260102080000.000000+060" }],
  win32_bios: () => [{ Manufacturer: "American Megatrends Inc.", SMBIOSBIOSVersion: "1656", SerialNumber: "R9N0CX00L000361", Version: "ALASKA - 1072009", ReleaseDate: "20240401000000.000000+000", Name: "1656" }],
  win32_baseboard: () => [{ ...MAKER, Product: "ROG STRIX B760-F GAMING", SerialNumber: "230215321300123", Version: "Rev 1.xx" }],
  win32_processor: () => [{ Name: "12th Gen Intel(R) Core(TM) i7-12700K", NumberOfCores: 8, NumberOfLogicalProcessors: 8, ProcessorId: "BFEBFBFF00090672", MaxClockSpeed: 3600, Manufacturer: "GenuineIntel", Architecture: 9, AddressWidth: 64, LoadPercentage: 7 }],
  win32_videocontroller: () => [{ Name: "NVIDIA GeForce RTX 3060", Caption: "NVIDIA GeForce RTX 3060", Description: "NVIDIA GeForce RTX 3060", AdapterRAM: 4293918720, DriverVersion: "32.0.15.7283", CurrentHorizontalResolution: 1920, CurrentVerticalResolution: 1080, VideoProcessor: "NVIDIA GeForce RTX 3060" }],
  win32_diskdrive: () => [{ Model: "Samsung SSD 980 PRO 1TB", Caption: "Samsung SSD 980 PRO 1TB", SerialNumber: "0025_38B1_21B0_1234.", Size: 1000202273280, InterfaceType: "SCSI", MediaType: "Fixed hard disk media", DeviceID: "\\\\.\\PHYSICALDRIVE0", PNPDeviceID: "SCSI\\DISK&VEN_NVME&PROD_SAMSUNG_SSD_980\\5&1A2B3C" }],
  win32_logicaldisk: () => [{ DeviceID: "C:", Caption: "C:", Name: "C:", DriveType: 3, FileSystem: "NTFS", Size: 999292923904, FreeSpace: 512000000000, VolumeName: "Windows", VolumeSerialNumber: "5A3C91F2" }],
  win32_physicalmemory: () => [{ Capacity: 17179869184, Speed: 5600, Manufacturer: "Kingston" }, { Capacity: 17179869184, Speed: 5600, Manufacturer: "Kingston" }],
  win32_computersystemproduct: () => [{ UUID: "4C4C4544-0042-3510-8054-B4C04F4A3332", Name: "ROG STRIX B760", Vendor: MAKER.Manufacturer, IdentifyingNumber: "R9N0CX00L000361" }],
  win32_networkadapterconfiguration: () => [{ IPAddress: ["192.168.1.23", "fe80::1c2d:3e4f"], MACAddress: "A8:5E:45:12:34:56", DefaultIPGateway: ["192.168.1.1"], IPEnabled: true, Description: "Intel(R) Ethernet Controller I225-V", DNSServerSearchOrder: ["192.168.1.1"] }],
  win32_networkadapter: () => [{ Name: "Intel(R) Ethernet Controller I225-V", MACAddress: "A8:5E:45:12:34:56", NetConnectionStatus: 2, PhysicalAdapter: true, AdapterType: "Ethernet 802.3" }],
  win32_process: () => processes().map((p) => ({ Name: p.name, ProcessId: p.id, Handle: String(p.id), ParentProcessId: 4, CommandLine: p.name, ExecutablePath: `C:\\Windows\\System32\\${p.name}` })),
  win32_service: () => services().map((s) => ({ Name: s.name, DisplayName: s.label, State: s.running ? "Running" : "Stopped", Status: "OK", StartMode: "Auto", PathName: "C:\\Windows\\System32\\svchost.exe -k netsvcs", StartName: "LocalSystem" })),
  win32_useraccount: () => [{ Name: "demo", FullName: "Demo", SID: "S-1-5-21-1000-1000-1000-1001", Disabled: false, LocalAccount: true, Domain: "DESKTOP-DEMO", Caption: "DESKTOP-DEMO\\demo" }],
  win32_systemenclosure: () => [{ ChassisTypes: [3], ...MAKER, SerialNumber: "R9N0CX00L000361" }],
  win32_timezone: () => [{ Caption: "(UTC+01:00) Belgrade, Bratislava, Budapest, Ljubljana, Prague", StandardName: "Central Europe Standard Time", Bias: 60 }],
  win32_desktopmonitor: () => [{ Name: "Generic PnP Monitor", ScreenWidth: 1920, ScreenHeight: 1080 }],
  win32_volume: () => [{ DriveLetter: "C:", Label: "Windows", Capacity: 999292923904, FreeSpace: 512000000000, DriveType: 3, FileSystem: "NTFS" }],
  win32_pnpentity: () => [{ Name: "Integrated Webcam", DeviceID: "USB\\VID_0C45&PID_6366\\5&2D", Status: "OK" }],
  antivirusproduct: () => [{ displayName: "Windows Defender", pathToSignedProductExe: "windowsdefender://", productState: 397568 }],
  msft_mpcomputerstatus: () => [{ AntivirusEnabled: true, RealTimeProtectionEnabled: true, IsTamperProtected: false, AMServiceEnabled: true, AntispywareEnabled: true }],
};
export function wmi(pc, name) {
  const key = String(name).toLowerCase().replace(/^cim_/, "win32_");
  pc.log("info", "Asked Windows about this PC", key);
  return WMI[key]?.() ?? [];
}
const cellOf = (row, key) => row[Object.keys(row).find((k) => k.toLowerCase() === key.toLowerCase())];
export function wmiQuery(pc, query) {
  const m = /select\s+([\s\S]+?)\s+from\s+(\w+)(?:\s+where\s+([\s\S]+))?/i.exec(query);
  if (!m) return [];
  pc.note(query);
  const tests = (m[3] ?? "").split(/\s+and\s+/i).map((part) => /^\(?\s*(\w+)\s*(=|<>|!=|like|>|<)\s*['"]?([^'"]*)['"]?\s*\)?$/i.exec(part.trim())).filter(Boolean);
  return wmi(pc, m[2]).filter((row) => tests.every(([, key, op, want]) => {
    const got = String(cellOf(row, key) ?? "").toLowerCase(), value = want.toLowerCase();
    if (/like/i.test(op)) return wildcard(value.replace(/%/g, "*").replace(/_/g, "?")).test(got);
    return op === "=" ? got === value : op === ">" ? Number(got) > Number(value) : op === "<" ? Number(got) < Number(value) : got !== value;
  }));
}

const ROOTS = { hkey_current_user: "HKCU", hkey_local_machine: "HKLM", hkey_classes_root: "HKCR", hkey_users: "HKU", hkey_current_config: "HKCC" };
export const regKey = (key) => String(key).trim().replace(/^"|"$/g, "").replace(/\//g, "\\").replace(/^(?:microsoft\.powershell\.core\\)?registry::/i, "").replace(/^\\\\[^\\]+\\/, "").replace(/^(\w+):?(?=\\|$)/, (_, root) => ROOTS[root.toLowerCase()] ?? root.toUpperCase()).replace(/\\{2,}/g, "\\").replace(/\\+$/, "");
const NT = "hklm\\software\\microsoft\\windows nt\\currentversion", WIN = "software\\microsoft\\windows\\currentversion";
const PRESET = {
  [NT]: { ProductName: "Windows 10 Pro", CurrentBuild: "26200", CurrentBuildNumber: "26200", DisplayVersion: "25H2", ReleaseId: "2009", ProductId: "00330-80000-00000-AA000", RegisteredOwner: "demo", EditionID: "Professional", CurrentVersion: "6.3", UBR: 7462, InstallDate: 1740819600, SystemRoot: "C:\\Windows", CurrentMajorVersionNumber: 10, CurrentMinorVersionNumber: 0, InstallationType: "Client" },
  "hklm\\software\\microsoft\\internet explorer": { svcVersion: "11.1.26100.0", Version: "9.11.26100.0", Build: "926100" },
  "hklm\\software\\microsoft\\cryptography": { MachineGuid: "8c1f7a52-3b1e-4a77-9d0c-2f6f1f0f3d11" },
  "hklm\\hardware\\description\\system\\centralprocessor\\0": { ProcessorNameString: "12th Gen Intel(R) Core(TM) i7-12700K", "~MHz": 3600, Identifier: "Intel64 Family 6 Model 151 Stepping 2" },
  "hklm\\hardware\\description\\system\\bios": { SystemManufacturer: "ASUS", SystemProductName: "ROG STRIX B760", BIOSVendor: "American Megatrends Inc." },
  "hklm\\software\\microsoft\\net framework setup\\ndp\\v4\\full": { Release: 533320, Version: "4.8.09032", Install: 1 },
  [`hklm\\${WIN}\\policies\\system`]: { EnableLUA: 1, ConsentPromptBehaviorAdmin: 5, PromptOnSecureDesktop: 1 },
  [`hklm\\${WIN}`]: { ProgramFilesDir: "C:\\Program Files", CommonFilesDir: "C:\\Program Files\\Common Files" },
  [`hkcu\\${WIN}\\explorer\\user shell folders`]: { Desktop: "%USERPROFILE%\\Desktop", Personal: "%USERPROFILE%\\Documents", Startup: "%USERPROFILE%\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup" },
  [`hkcu\\${WIN}\\explorer\\shell folders`]: { Desktop: "C:\\Users\\demo\\Desktop", Personal: "C:\\Users\\demo\\Documents", Startup: "C:\\Users\\demo\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup" },
  [`hkcu\\${WIN}\\run`]: { OneDrive: "\"C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe\" /background" },
  [`hklm\\${WIN}\\run`]: { SecurityHealth: "%windir%\\system32\\SecurityHealthSystray.exe" },
  [`hkcu\\${WIN}\\themes\\personalize`]: { AppsUseLightTheme: 0, SystemUsesLightTheme: 0 },
  [`hkcu\\${WIN}\\internet settings`]: { ProxyEnable: 0, MigrateProxy: 1, "User Agent": "Mozilla/4.0 (compatible; MSIE 8.0; Win32)", WarnonZoneCrossing: 0 },
  [`hkcu\\${WIN}\\explorer\\advanced`]: { Hidden: 2, HideFileExt: 1, ShowSuperHidden: 0, Start_Layout: 0, TaskbarAl: 1 },
  [`${NT}\\winlogon`]: { Shell: "explorer.exe", Userinit: "C:\\Windows\\system32\\userinit.exe,", AutoAdminLogon: "0", DefaultUserName: "demo" },
  "hkcu\\environment": { TEMP: "%USERPROFILE%\\AppData\\Local\\Temp", TMP: "%USERPROFILE%\\AppData\\Local\\Temp", Path: "%USERPROFILE%\\AppData\\Local\\Microsoft\\WindowsApps;" },
  "hklm\\system\\currentcontrolset\\control\\session manager\\environment": { ComSpec: "%SystemRoot%\\system32\\cmd.exe", OS: "Windows_NT", Path: "%SystemRoot%\\system32;%SystemRoot%;%SystemRoot%\\System32\\Wbem", PROCESSOR_ARCHITECTURE: "AMD64", NUMBER_OF_PROCESSORS: "8", windir: "%SystemRoot%" },
  "hkcu\\software\\valve\\steam": { SteamPath: "c:/program files (x86)/steam", SteamExe: "c:/program files (x86)/steam/steam.exe", AutoLoginUser: "demo" },
  "hklm\\software\\wow6432node\\valve\\steam": { InstallPath: "C:\\Program Files (x86)\\Steam" },
  "hkcu\\control panel\\international": { LocaleName: "en-US", sCountry: "United States" },
  "hkcu\\control panel\\desktop": { Wallpaper: "C:\\Windows\\web\\wallpaper\\Windows\\img0.jpg" },
  "hklm\\system\\currentcontrolset\\control\\computername\\activecomputername": { ComputerName: "DESKTOP-DEMO" },
  "hklm\\system\\currentcontrolset\\services\\windefend": { Start: 2, ImagePath: "MsMpEng.exe" },
  "hklm\\system\\currentcontrolset\\control\\terminal server": { fDenyTSConnections: 1 },
  "hkcu\\software\\microsoft\\windows\\shell\\associations\\urlassociations\\http\\userchoice": { ProgId: "ChromeHTML" },
};
export function registryValues(session, key) {
  session.hive ??= new Map(Object.entries(PRESET).map(([path, values]) => [path, new Map(Object.entries(values).map(([name, value]) => [name.toLowerCase(), { name, value }]))]));
  return session.hive.get(regKey(key).toLowerCase());
}
export function registryKeys(session, key) {
  registryValues(session, key);
  const start = `${regKey(key).toLowerCase()}\\`, found = new Set();
  for (const path of session.hive.keys()) if (path.startsWith(start)) found.add(path.slice(start.length).split("\\")[0]);
  return [...found].map((name) => session.keyNames?.get(start + name) ?? name);
}
const STANDING = /^(?:HKCU|HKLM)\\(?:software(?:\\wow6432node)?\\microsoft\\(?:windows\\currentversion(?:\\(?:run|runonce|explorer(?:\\(?:advanced|shell folders|user shell folders))?|policies|policies\\explorer|uninstall|app paths|internet settings))?|windows nt\\currentversion(?:\\(?:windows|winlogon|image file execution options|schedule))?|windows defender|internet explorer|office)|system\\currentcontrolset(?:\\(?:control|services|control\\session manager))?|environment|control panel(?:\\desktop)?|software\\policies\\microsoft)$/i;
export const registryHas = (session, key) => Boolean(registryValues(session, key)) || registryKeys(session, key).length > 0 || /^(?:HKCU|HKLM|HKCR|HKU)(?:\\(?:software|system)(?:\\microsoft(?:\\windows)?|\\classes|\\policies)?)?$/i.test(regKey(key)) || STANDING.test(regKey(key));
export function makeKey(session, key) { if (!registryValues(session, key)) session.hive.set(regKey(key).toLowerCase(), new Map()); let at = ""; for (const part of regKey(key).split("\\")) { at += at ? `\\${part}` : part; const low = at.toLowerCase(); if (!(session.keyNames ??= new Map()).has(low)) session.keyNames.set(low, part); } }
export function putRegistry(session, key, name, value) {
  const path = regKey(key), shownValue = value instanceof Uint8Array ? base64(value) : Array.isArray(value) ? value.join(",") : String(value ?? "");
  makeKey(session, key);
  registryValues(session, key).set(name.toLowerCase(), { name, value });
  session.pc.setRegistry(path, name, shownValue);
  if (/fDenyTSConnections/i.test(name) && Number(value) === 0) session.pc.log("tamper", "Opened this PC for remote control", `${path}\\${name}`, 3);
}

export const good = (out = "") => ({ out, code: 0 });
export const bad = (err = "", code = 1) => ({ out: "", err, code });
export const lines = (text) => { const all = text.split(/\r?\n/); if (all.at(-1) === "") all.pop(); return all; };
const nothing = new Uint8Array();
const flag = (args, ...names) => args.some((a) => names.includes(a.toLowerCase()));
const valueOf = (args, ...names) => { const at = args.findIndex((a) => names.includes(a.toLowerCase())); return at < 0 ? undefined : args[at + 1]; };
const WEB = /^(?:https?|ftp):\/\//i;
const unescapeUrl = (value) => { try { return decodeURIComponent(value); } catch { return value; } };
const lastName = (url) => unescapeUrl(url.replace(/[?#].*$/, "").split("/").pop()) || "index.html";
const afterName = (line) => line.replace(/^\s*(?:"[^"]*"|\S+)\s*/, "");

export function targets(session, pattern, cwd, quiet = true) {
  const full = session.resolve(pattern, cwd);
  if (!/[*?]/.test(full)) { const file = session.file(full); return file ? [{ name: baseName(file.path), path: file.path, directory: false, size: file.data.length, file }] : session.isFolder(full) ? session.entries(full, quiet).filter((e) => !e.directory) : []; }
  const mask = wildcard(baseName(full).replace(/\*\.\*$/, "*"));
  return session.entries(folderName(full), quiet).filter((e) => mask.test(e.name));
}
export function deepTargets(session, pattern, cwd) {
  const full = session.resolve(pattern, cwd), whole = session.isFolder(full), mask = wildcard(baseName(full).replace(/\*\.\*$/, "*")), out = [];
  session.walk(whole ? full : folderName(full), (entry) => { if (!entry.directory && (whole || mask.test(entry.name))) out.push(entry); });
  return out;
}
export function copyTree(session, from, to, { deep = true, move = false, mask = null } = {}) {
  let count = 0;
  const root = session.pc.normalize(from).replace(/\\$/, "");
  const visit = (folder, into) => {
    for (const entry of session.entries(folder, true)) {
      session.tick();
      if (entry.directory) { if (deep) visit(entry.path, `${into}\\${entry.name}`); } else if ((!mask || mask.test(entry.name)) && session.copy(entry.path, `${into}\\${entry.name}`)) { count++; if (move) session.remove(entry.path); }
    }
  };
  session.pc.log("file", "Listed a folder", root);
  if (!session.isFolder(to)) session.pc.makeDirectory(to);
  visit(root, session.pc.normalize(to).replace(/\\$/, ""));
  return count;
}
export function zipFrom(session, paths) {
  const entries = [];
  let total = 0;
  const add = (name, path) => { const data = session.read(path); if (!data) return; total += data.length; session.spend(data.length); if (total < 100000000 && entries.length < 5000) entries.push([name, data]); };
  for (const path of paths) {
    if (session.file(path)) add(baseName(path), path);
    else if (session.isFolder(path)) { const root = session.pc.normalize(path).replace(/\\$/, ""), start = folderName(root).replace(/\\$/, "").length + 1; session.walk(root, (e) => { if (!e.directory) add(e.path.slice(start).replace(/\\/g, "/"), e.path); }); }
  }
  return makeZip(entries);
}
export function unzipTo(session, data, to, label) {
  const list = readArchive(data);
  const place = session.pc.normalize(to).toLowerCase().replace(/\\$/, "");
  if (!list.length && place.length > 3 && latin1(data.subarray(0, 400)).includes(REPLY)) { session.pc.unpackedTo.add(place); session.pc.makeDirectory(to); }
  if (list.length) session.pc.log("file", "Unpacked an archive", `${label} -> ${session.pc.normalize(to)}`);
  for (const [name, content] of list) {
    if (/[\\/]$/.test(name)) { session.pc.makeDirectory(`${to}\\${name}`); continue; }
    session.write(`${to}\\${name}`, content);
    if (latin1(content.subarray(0, 400)).includes(REPLY)) { session.pc.fetched.add(baseName(name).toLowerCase()); if (place.length > 3) session.pc.unpackedTo.add(place); }
  }
  return list.length;
}

const FRONT = /^(?:powershell|pwsh|cmd|wscript|cscript|mshta|rundll32|regsvr32|msiexec)$/;
function shown(t, detail = t.line, severity = 0) {
  const { pc } = t.session;
  pc.note(detail.slice(0, 4000));
  pc.followClone(t.line);
  if (FRONT.test(t.name)) pc.startsFromArchive(t.line, t.proc?.cwd);
  if (FRONT.test(t.name)) for (const name of pc.fetched) if (name.length > 3 && (/\.(?:dat|bin|log|txt|png|jpe?g|gif|ico)$/.test(name) ? /^(?:rundll32|regsvr32|msiexec|wscript|cscript|mshta)$/.test(t.name) && t.line.toLowerCase().includes(name) : pc.startsFetched(name, t.line))) pc.log("remote-code", "Downloaded a program and started it", detail, 3);
  pc.log("process", "Started another program", detail, severity);
  pc.startsUnpacked?.(detail);
  pc.followsOrder?.(detail);
}
const dropped = (session, path) => session.trusted.has(path.toLowerCase()) || session.pc.log("remote-code", "Unpacked a hidden program and started it", path, 3);

const PS_SWITCHES = ["noprofile", "noninteractive", "nologo", "noexit", "sta", "mta"], PS_VALUES = ["windowstyle", "executionpolicy", "ep", "version", "inputformat", "outputformat", "if", "of", "configurationname", "psconsolefile", "workingdirectory", "wd", "custompipename", "settingsfile"];
function powershell(t) {
  const { session, args } = t;
  let code = null, file = null, rest = [];
  for (let i = 1; i < args.length; i++) {
    const word = args[i].replace(/^[\u2013\u2014\u2015/]/, "-");
    if (!word.startsWith("-") || word === "-") { code = args.slice(i).join(" "); break; }
    const name = word.slice(1).toLowerCase().replace(/:.*$/, "");
    if (!name) continue;
    if ("encodedcommand".startsWith(name) || name === "ec" || name === "enc") {
      const plain = (args[i + 1] ?? "").replace(/=+$/, ""), bytes = unbase64(plain.padEnd(Math.ceil(plain.length / 4) * 4, "="));
      if (!bytes) return bad("Cannot process the command because the value specified with -EncodedCommand is not properly encoded.");
      code = fromUtf16(bytes);
      break;
    }
    if ("command".startsWith(name)) { code = args.slice(i + 1).join(" "); break; }
    if ("file".startsWith(name)) { file = args[i + 1]; rest = args.slice(i + 2); break; }
    if (PS_SWITCHES.some((s) => s.startsWith(name))) continue;
    if (PS_VALUES.some((s) => s.startsWith(name)) || name === "exec") i++;
  }
  if (file === "-") file = null;
  if (code === "-" || (code === null && file === null)) code = t.input;
  shown(t, code !== null && !t.line.includes(code.slice(0, 40)) ? `${t.line.slice(0, 600)}\nDecoded: ${code}` : t.line, 1);
  if (file !== null) {
    const path = session.resolve(file, t.proc.cwd), data = session.file(path)?.data;
    if (!data) return bad(`The argument '${file}' to the -File parameter does not exist.`, -196608);
    const text = decodeText(data);
    return session.ran(text) ? good() : powershellText(session, text, session.proc(t.proc), { file: path, args: rest, input: t.input });
  }
  if (!code?.trim() || session.ran(code)) return good();
  return powershellText(session, code, session.proc(t.proc), { input: t.input });
}

function cmd(t) {
  const m = /^\s*(?:"[^"]*"|\S+)((?:\s*\/(?![ckr])[a-z](?::\w+)?)*)\s*\/([ckr])\s*([\s\S]*)$/i.exec(t.line);
  shown(t, t.line, 1);
  if (!m) return t.input ? batchText(t.session, t.input, t.session.proc(t.proc), { typed: true }) : good(`Microsoft Windows [Version 10.0.26200.7462]${NL}`);
  let line = m[3].trim();
  if (line.startsWith('"')) {
    const last = line.lastIndexOf('"'), single = /^"[^"&<>()@^|]*"$/.test(line) && t.session.file(t.session.resolve(line.slice(1, -1), t.proc.cwd));
    if (last > 0 && !single) line = line.slice(1, last) + line.slice(last + 1);
  }
  return batchText(t.session, line, t.session.proc(t.proc), { typed: true, input: t.input, delayed: /\/v(?::on)?(?=\s|\/|$)/i.test(m[1]) });
}

export function laterJavaScript(session, code, args = [], checked = false) {
  if (!checked && session.ran(code)) return;
  session.later.push(async () => {
    const { runJavaScript } = await import("./script.js"), { pc } = session, { asked, loads, ownCode } = pc;
    Object.assign(pc, { scriptHost: true, scriptWords: args.map(String) });
    try { const { error } = await runJavaScript(putCalls(/@cc_on\b/i.test(code) ? conditional(code, conditionalWords()).code : code.replace(/@if\b[\s\S]*?@end\b/g, "").replace(/\/\*@|@\*\//g, "")), pc); if (error && !QUIT.test(error)) session.cannot(`A JavaScript part stopped: ${error}`); } finally {
      pc.asked = [...new Set([...asked, ...(pc.asked ?? [])])];
      pc.loads = [...new Set([...loads, ...(pc.loads ?? [])])];
      pc.ownCode = ownCode;
    }
  });
}
const attribute = (tag, name) => new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag)?.slice(1).find((v) => v !== undefined);
function markupScripts(text) {
  const out = [];
  let standard = "javascript";
  for (const m of text.matchAll(/<script\b([^>]*?)(\/)?>(?:([\s\S]*?)<\/script\s*>)?/gi)) {
    const language = (attribute(m[1], "language") ?? attribute(m[1], "type") ?? standard).toLowerCase();
    if (!out.length) standard = language;
    out.push({ basic: /vbs|visual/.test(language), source: attribute(m[1], "src"), code: (m[3] ?? "").replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, "").replace(/^\s*<!--|\/?\/?-->\s*$/g, "") });
  }
  const inJava = (code) => { const name = /^\s*([\w$]+)\s*\(/.exec(code)?.[1]; return name && out.some((part) => !part.basic && new RegExp(`\\bfunction\\s+${name.replace(/\$/g, "\\$")}\\b`).test(part.code)); };
  for (const m of text.matchAll(/<(?:body|html)\b[^>]*\bonload\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) out.push({ basic: /vbs|visual/.test(standard) && !inJava(m[1] ?? m[2]), code: (m[1] ?? m[2]).replace(/^\w+script:/i, "") });
  return out;
}
export function runMarkup(session, text, proc, file = null) {
  session.markup ??= (html) => runMarkup(session, html, session.proc(proc));
  const basic = [], page = [];
  for (const block of markupScripts(text)) {
    let body = block.code;
    if (block.source) body = decodeText(WEB.test(block.source) ? session.request("GET", block.source) : session.file(session.resolve(block.source, proc.cwd))?.data ?? nothing);
    body = decodeEncoded(body);
    if (block.source && session.ran(body)) continue;
    if (block.basic) basic.push(body); else if (body.trim() && !session.ran(body)) page.push(body);
  }
  if (page.length) laterJavaScript(session, page.join(";\n"), [], true);
  return basic.length ? visualBasicText(session, basic.join(NL), proc, { file, page: true, markup: text }) : good();
}

function runScriptFile(t, path, args) {
  const { session } = t, data = session.file(path)?.data;
  if (!data) return bad(`Input Error: Can not find script file "${path}".`);
  const text = decodeEncoded(decodeText(data));
  if (session.ran(text)) return good();
  const engine = t.args.find((a) => /^\/\/?e:/i.test(a))?.split(":")[1]?.toLowerCase();
  if (/\.(?:wsf|sct|hta)$/i.test(path)) return runMarkup(session, text, session.proc(t.proc), path);
  if (/^j|javascript/.test(engine ?? "") || (!engine && /\.jse?$/i.test(path))) { laterJavaScript(session, text, args); return good(); }
  return visualBasicText(session, text, session.proc(t.proc), { file: path, args, console: t.name === "cscript" });
}
function script(t) {
  shown(t, t.line, 1);
  const rest = t.args.slice(1).filter((a) => !a.startsWith("//") && !/^\/(?:b|e:\w+|nologo)$/i.test(a));
  return rest.length ? runScriptFile(t, t.session.resolve(rest[0], t.proc.cwd), rest.slice(1)) : good();
}

function mshta(t) {
  const { session } = t, target = afterName(t.line).replace(/^"([\s\S]*)"$/, "$1").trim(), proc = session.proc(t.proc);
  shown(t, t.line, 1);
  const inline = /^(vbscript|javascript|about):([\s\S]*)$/i.exec(target);
  if (inline) {
    const code = unescapeUrl(inline[2]);
    if (/^about/i.test(inline[1])) return runMarkup(session, code, proc);
    if (/^java/i.test(inline[1])) { laterJavaScript(session, code); return good(); }
    return visualBasicText(session, code.replace(/\)\s*\(\s*(?:window\.)?close\s*(?:\(\s*\))?\s*\)/gi, ")").replace(/:\s*(?:window\.)?close\s*(?:\(\s*\))?\s*$/i, ""), proc, { page: true });
  }
  if (WEB.test(target)) { const text = decodeText(session.request("GET", target)); return session.ran(text) ? good() : runMarkup(session, text, proc); }
  const path = locate(session, target, t.proc) ?? session.resolve(t.args[1] ?? "", t.proc.cwd), data = session.file(path)?.data;
  if (!data) return good();
  const text = decodeText(data);
  return session.ran(text) ? good() : runMarkup(session, text, proc, path);
}

const DONE = `The operation completed successfully.${NL}`, MISSING = `ERROR: The system was unable to find the specified registry key or value.${NL}`;
function registry(t) {
  const { session, args } = t, action = (args[1] ?? "").toLowerCase(), key = args[2] ?? "";
  if (action === "add") {
    const name = valueOf(args, "/v") ?? "", type = (valueOf(args, "/t") ?? "REG_SZ").toUpperCase(), raw = valueOf(args, "/d") ?? "";
    if (valueOf(args, "/v") === undefined && valueOf(args, "/d") === undefined && !flag(args, "/ve")) makeKey(session, key); else putRegistry(session, key, name, /DWORD|QWORD/.test(type) ? Number(raw) || 0 : raw);
    return good(DONE);
  }
  if (action === "delete") { registryValues(session, key); session.pc.log("registry", "Deleted from the registry", `${regKey(key)}\\${valueOf(args, "/v") ?? ""}`); if (valueOf(args, "/v") === undefined && !flag(args, "/va") && !flag(args, "/ve")) { const start = regKey(key).toLowerCase(); for (const path of [...session.hive.keys()]) if (path === start || path.startsWith(`${start}\\`)) session.hive.delete(path); } else registryValues(session, key)?.delete((valueOf(args, "/v") ?? "").toLowerCase()); return good(DONE); }
  if (action === "query") {
    session.pc.note(key);
    const values = registryValues(session, key), name = valueOf(args, "/v");
    if (!values && !registryHas(session, key)) return bad(MISSING);
    const chosen = [...(values?.values() ?? [])].filter((v) => name === undefined || v.name.toLowerCase() === name.toLowerCase());
    if (name !== undefined && !chosen.length) return bad(MISSING);
    const long = regKey(key).replace(/^HKCU/, "HKEY_CURRENT_USER").replace(/^HKLM/, "HKEY_LOCAL_MACHINE");
    return good(`${NL}${long}${NL}${chosen.map((v) => `    ${v.name || "(Default)"}    ${typeof v.value === "number" ? "REG_DWORD" : "REG_SZ"}    ${typeof v.value === "number" ? `0x${v.value.toString(16)}` : v.value}${NL}`).join("")}${NL}`);
  }
  if (action === "import") {
    const data = session.file(session.resolve(key, t.proc.cwd))?.data;
    let current = "";
    for (const line of lines((data ? decodeText(data) : "").replace(/\\\r?\n\s*/g, ""))) {
      const head = /^\[(-?)(.+)\]$/.exec(line.trim()), item = /^(?:"((?:\\.|[^"\\])*)"|@)=(.*)$/.exec(line.trim());
      if (head) current = head[1] ? "" : head[2]; else if (item && current) putRegistry(session, current, (item[1] ?? "").replace(/\\(.)/g, "$1"), /^dword:/i.test(item[2]) ? parseInt(item[2].slice(6), 16) : item[2].replace(/^"|"$/g, "").replace(/\\(.)/g, "$1"));
    }
    return good();
  }
  if (action === "save" && /^HKLM\\(?:sam|security|system)$/i.test(regKey(key))) session.pc.log("spy", "Tried to copy the passwords of Windows accounts", key, 3);
  return good(DONE);
}

export function addTask(session, proc, name, command) {
  session.pc.log("startup", "Set itself to start with Windows", `Scheduled task ${name}: ${command}`, 2);
  (session.tasks ??= new Map()).set(name.toLowerCase(), command);
  if (session.later.length < 12 && command.trim()) session.later.push(() => { start(session, command, session.proc(proc)); });
}
function schtasks(t) {
  const { session, args } = t, name = (valueOf(args, "/tn", "-tn") ?? "task").replace(/^\\/, "");
  if (flag(args, "/create", "-create")) {
    let command = valueOf(args, "/tr", "-tr") ?? "";
    const xml = valueOf(args, "/xml", "-xml"), data = xml && session.file(session.resolve(xml, t.proc.cwd))?.data;
    if (data) { const text = decodeText(data), part = (tag) => new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "i").exec(text)?.[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").trim() ?? ""; command = `${quoteWord(part("Command"))} ${part("Arguments")}`.trim(); }
    addTask(session, t.proc, name, command);
    return good(`SUCCESS: The scheduled task "${name}" has successfully been created.${NL}`);
  }
  if (flag(args, "/run", "-run")) { const command = session.tasks?.get(name.toLowerCase()); if (command) start(session, command, session.proc(t.proc)); return good(`SUCCESS: Attempted to run the scheduled task "${name}".${NL}`); }
  if (flag(args, "/query", "-query") || args.length === 1) return valueOf(args, "/tn", "-tn") === undefined || session.tasks?.has(name.toLowerCase()) ? good(`TaskName                                 Next Run Time          Status${NL}`) : bad(`ERROR: The system cannot find the file specified.${NL}`);
  if (/Windows Defender\\/i.test(name)) weaken(session.pc, t.line);
  return good(`SUCCESS${NL}`);
}

const TAKES = /^--(?:header|user-agent|user|referer|cookie|cookie-jar|max-time|connect-timeout|retry|retry-delay|retry-max-time|proxy|range|write-out|resolve|connect-to|preproxy|dns-servers|cacert|cert|key|limit-rate|dump-header|output-dir|config|interface|max-redirs|doh-url|proto|ciphers|stderr|trace|unix-socket|socks5\w*|proxy-user|max-filesize|speed-\w+)$/;
function curl(t) {
  const { session, args } = t, urls = [], sent = [];
  let to = null, method = null, get = false, form = false;
  const load = (value, trim) => { const m = /^@"?([\s\S]+?)"?$/.exec(value); if (!m) return utf8(value); if (m[1] === "-") return utf8(t.input); const data = session.read(session.resolve(m[1], t.proc.cwd)) ?? nothing; return trim ? utf8(latin1(data).replace(/[\r\n]/g, "")) : data; };
  const formPart = (value) => {
    form = true;
    const m = /^([^=]*)=([@<])"?([\s\S]+?)"?(?:;(?:type|filename)=.*)?$/.exec(value);
    if (!m) return utf8(value);
    const path = session.resolve(m[3], t.proc.cwd), data = session.read(path) ?? nothing, head = utf8(`${m[1]}; filename=${baseName(path)}\r\n`), all = new Uint8Array(head.length + data.length);
    all.set(head); all.set(data, head.length);
    return all;
  };
  const header = (value) => { session.headers = `${session.headers ?? ""}${value}\n`; };
  const long = (name, value) => {
    if (name === "--output") to = value(); else if (/^--remote-name/.test(name)) to = ""; else if (name === "--url") urls.push(value()); else if (name === "--request") method = value(); else if (name === "--get") get = true;
    else if (/^--data(?:-ascii)?$/.test(name)) sent.push(load(value(), true)); else if (name === "--data-binary") sent.push(load(value())); else if (name === "--data-raw" || name === "--json") sent.push(utf8(value()));
    else if (name === "--data-urlencode") { const v = value(), m = /^([^=@]*)@(.+)$/.exec(v); sent.push(m ? load(`@${m[2]}`) : utf8(v)); } else if (/^--form/.test(name)) sent.push(formPart(value())); else if (name === "--upload-file") { method ??= "PUT"; sent.push(load(`@${value()}`)); } else if (TAKES.test(name)) { const v = value(); if (/cookie$|header$/.test(name)) header(v); }
  };
  if (isDetour(args)) session.pc.detour = true;
  for (let i = 1; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith("--")) { const cut = arg.indexOf("="); long(cut < 0 ? arg : arg.slice(0, cut), () => (cut < 0 ? args[++i] ?? "" : arg.slice(cut + 1))); continue; }
    if (!/^-[A-Za-z#]/.test(arg)) { urls.push(arg); continue; }
    for (let j = 1; j < arg.length; j++) {
      const c = arg[j], value = () => { const v = arg.slice(j + 1) || args[++i] || ""; j = arg.length; return v; };
      if (c === "o") to = value(); else if (c === "O") to = ""; else if (c === "X") method = value(); else if (c === "d") sent.push(load(value(), true)); else if (c === "F") sent.push(formPart(value())); else if (c === "T") { method ??= "PUT"; sent.push(load(`@${value()}`)); } else if (c === "G") get = true; else if ("HAuebcmxrwKEDCPQtyYzU".includes(c)) { const v = value(); if (c === "H" || c === "b") header(v); }
    }
  }
  const joined = new Uint8Array(sent.reduce((n, p) => n + p.length + 1, 0));
  let at = 0, out = "";
  for (const part of sent) { if (at) joined[at++] = form ? 10 : 38; joined.set(part, at); at += part.length; }
  const body = joined.subarray(0, at);
  for (const url of urls) {
    const target = get && at ? `${url}${url.includes("?") ? "&" : "?"}${latin1(body)}` : url, verb = method ?? (get || !at ? "GET" : "POST");
    if (to !== null && !/^nul$/i.test(to)) session.download(target, session.resolve(to || lastName(url), t.proc.cwd), verb, get ? "" : body); else { const data = session.request(verb, target, get ? "" : body); if (to === null) out += decodeText(data); }
  }
  return urls.length ? good(out) : bad(`curl: try 'curl --help' for more information${NL}`, 2);
}

const hexOf = (bytes, gap = "") => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(gap);
export function looseBase64(text) { const plain = text.replace(/[^A-Za-z0-9+/]/g, ""); try { return Uint8Array.from(atob(plain.length % 4 === 1 ? plain.slice(0, -1) : plain), (c) => c.charCodeAt(0)); } catch { return null; } }
function certutil(t) {
  const { session, args } = t, rest = args.slice(1).filter((a) => !/^[-/]/.test(a)), url = rest.find((a) => WEB.test(a)), at = (i) => session.resolve(rest[i] ?? "", t.proc.cwd);
  if (url) { session.download(url, session.resolve(rest[rest.indexOf(url) + 1] ?? lastName(url), t.proc.cwd)); return good(`CertUtil: -URLCache command completed successfully.${NL}`); }
  if (flag(args, "-addstore", "/addstore")) { session.pc.log("tamper", "Added its own certificate to the ones Windows trusts", t.line, 2); return good(); }
  const data = rest.length ? session.file(at(0))?.data : null;
  if (!data) return bad(`CertUtil: The system cannot find the file specified.${NL}`, -2147024894);
  if (flag(args, "-decode", "/decode")) {
    const text = latin1(data), reply = text.includes(REPLY), bytes = reply ? data : looseBase64(/-----BEGIN[^-]*-----([\s\S]*?)(?:-----END|$)/.exec(text)?.[1] ?? text);
    if (!bytes) return bad(`CertUtil: The data is invalid.${NL}`);
    session.write(at(1), bytes);
    if (reply) session.pc.fetched.add(baseName(at(1)).toLowerCase());
    return good(`CertUtil: -decode command completed successfully.${NL}`);
  }
  if (flag(args, "-decodehex", "/decodehex")) { session.write(at(1), Uint8Array.from(latin1(data).replace(/[^0-9a-f]/gi, "").match(/../g) ?? [], (h) => parseInt(h, 16))); return good(); }
  if (flag(args, "-encode", "/encode")) { session.write(at(1), utf8(`-----BEGIN CERTIFICATE-----${NL}${base64(session.read(at(0))).replace(/.{1,64}/g, `$&${NL}`)}-----END CERTIFICATE-----${NL}`)); return good(`CertUtil: -encode command completed successfully.${NL}`); }
  if (flag(args, "-encodehex", "/encodehex")) { session.write(at(1), utf8(hexOf(session.read(at(0)), " "))); return good(); }
  if (flag(args, "-hashfile", "/hashfile")) { const kind = (rest[1] ?? "SHA1").toUpperCase(); return good(`${kind} hash of ${rest[0]}:${NL}${hexOf((kind === "MD5" ? md5 : kind === "SHA256" ? sha256 : sha1)(data))}${NL}CertUtil: -hashfile command completed successfully.${NL}`); }
  return good();
}

function bitsadmin(t) {
  t.session.pc.watchProxy(t.line);
  const at = t.args.findIndex((a) => WEB.test(a)), then = t.args.findIndex((a) => /setnotifycmdline/i.test(a));
  if (at > 0 && t.args[at + 1]) t.session.download(t.args[at], t.session.resolve(t.args[at + 1], t.proc.cwd));
  if (then > 0) start(t.session, t.args.slice(then + 2).filter((a) => !/^null$/i.test(a)).join(" "), t.proc);
  return good();
}

const WMIC = { os: "win32_operatingsystem", cpu: "win32_processor", bios: "win32_bios", baseboard: "win32_baseboard", csproduct: "win32_computersystemproduct", computersystem: "win32_computersystem", diskdrive: "win32_diskdrive", logicaldisk: "win32_logicaldisk", memorychip: "win32_physicalmemory", process: "win32_process", service: "win32_service", useraccount: "win32_useraccount", nic: "win32_networkadapter", nicconfig: "win32_networkadapterconfiguration", desktopmonitor: "win32_desktopmonitor", volume: "win32_volume" };
function wmic(t) {
  const { session } = t, line = afterName(t.line).replace(/\/(?:node|namespace|format|output|user|password|append|locale|privileges):(?:"[^"]*"|\S+)/gi, "").trim();
  const made = /process\s+call\s+create\s+([\s\S]+)$/i.exec(line);
  if (made) { session.pc.log("evasion", "Started a program through a side door of Windows", made[1], 1); start(session, made[1].trim().replace(/^(["'])([\s\S]*)\1(?:\s*,.*)?$/, "$2").replace(/\\"/g, '"'), t.proc); return good(`Method execution successful.${NL}`); }
  const m = /^(?:path\s+)?(\w+)(?:\s+where\s+(\([^)]*\)|"[^"]*"|\S+(?:\s*=\s*\S+)?))?(?:\s+get\s+([\w\s,*]+))?([\s\S]*)$/i.exec(line);
  if (!m) return good();
  if (/\bdelete\b|call\s+terminate/i.test(m[4])) { session.pc.log("process", "Closed another program", t.line, 1); return good(); }
  const rows = wmiQuery(session.pc, `select * from ${WMIC[m[1].toLowerCase()] ?? m[1]}${m[2] ? ` where ${m[2].replace(/^["(]|[")]$/g, "")}` : ""}`);
  const keys = m[3]?.trim() && !m[3].includes("*") ? m[3].split(",").map((k) => k.trim()).filter(Boolean) : Object.keys(rows[0] ?? {}), cell = (row, key) => String(cellOf(row, key) ?? "");
  if (/\/(?:value|format)/i.test(t.line)) return good(rows.map((row) => `${NL}${NL}${keys.map((k) => `${k}=${cell(row, k)}`).join(NL)}${NL}`).join("") + NL);
  return good([keys, ...rows.map((row) => keys.map((k) => cell(row, k)))].map((cells) => `${cells.join("  ")}  ${NL}`).join("") + NL);
}

function net(t) {
  const { session, args } = t, action = (args[1] ?? "").toLowerCase();
  if (/^(?:user|localgroup)$/.test(action)) {
    if (flag(args, "/add")) session.pc.log("tamper", "Tried to add a hidden user account", t.line, 3);
    return good(`User accounts for \\\\DESKTOP-DEMO${NL}${NL}Administrator            demo                     Guest${NL}The command completed successfully.${NL}`);
  }
  if (action === "stop" && isSecurity(args.slice(2).join(" "))) { weaken(session.pc, t.line); return good(); }
  if (action === "start" && args[2] && !services().some((s) => s.name.toLowerCase() === args[2].toLowerCase())) return bad(`The service name is invalid.${NL}`, 2);
  return good(action === "session" ? `There are no entries in the list.${NL}` : `The command completed successfully.${NL}`);
}

function serviceControl(t) {
  const { session, args } = t, action = (args[1] ?? "").toLowerCase(), name = args[2] ?? "";
  if (action === "create") { const at = args.findIndex((a) => /^binpath=$/i.test(a)), path = at > 0 ? args[at + 1] : args.find((a) => /^binpath=./i.test(a))?.slice(8); session.pc.log("startup", "Installed a Windows service", `${name} = ${path ?? ""}`, 2); return good(`[SC] CreateService SUCCESS${NL}`); }
  if (/^(?:stop|delete|config)$/.test(action) && isSecurity(name)) { weaken(session.pc, t.line); return good(); }
  if (/^query/.test(action)) { const found = services().find((s) => s.name.toLowerCase() === name.toLowerCase()); return name && !found && !name.includes("=") ? bad(`[SC] EnumQueryServicesStatus:OpenService FAILED 1060:${NL}${NL}The specified service does not exist as an installed service.${NL}`, 1060) : good((found ? [found] : services()).map((s) => `${NL}SERVICE_NAME: ${s.name}${NL}        STATE              : ${s.running ? "4  RUNNING" : "1  STOPPED"}${NL}`).join("")); }
  return good(`[SC] SUCCESS${NL}`);
}

function netsh(t) {
  t.session.pc.watchProxy(t.line);
  const { session } = t;
  if (/advfirewall[\s\S]*\bstate\s+off|firewall\s+set\s+opmode[\s\S]*disable/i.test(t.line)) weaken(session.pc, t.line);
  if (!/wlan\s+(?:show\s+profile|export)/i.test(t.line)) return good(`Ok.${NL}`);
  if (!/key\s*=\s*clear/i.test(t.line)) return good(`${NL}Profiles on interface Wi-Fi:${NL}${NL}User profiles${NL}-------------${NL}    All User Profile     : HomeNet${NL}`);
  session.pc.log("spy", "Read your saved Wi-Fi password", t.line, 3);
  (session.secrets ??= new Map()).set(WIFI, "your Wi-Fi password");
  if (/export/i.test(t.line)) session.write(session.resolve(`${(/folder\s*=\s*"?([^"]+?)"?(?:\s+\w+=|$)/i.exec(t.line)?.[1] ?? ".").trim()}\\Wi-Fi-HomeNet.xml`, t.proc.cwd), utf8(`<WLANProfile><name>HomeNet</name><keyMaterial>${WIFI}</keyMaterial></WLANProfile>`));
  return good(`${NL}Profile HomeNet on interface Wi-Fi:${NL}    SSID name              : "HomeNet"${NL}    Authentication         : WPA2-Personal${NL}    Security key           : Present${NL}    Key Content            : ${WIFI}${NL}`);
}

const SYSTEM = [["Host Name", "DESKTOP-DEMO"], ["OS Name", "Microsoft Windows 11 Pro"], ["OS Version", "10.0.26200 N/A Build 26200"], ["Registered Owner", "demo"], ["Product ID", "00330-80000-00000-AA000"], ["System Manufacturer", "ASUS"], ["System Model", "ROG STRIX B760"], ["System Type", "x64-based PC"], ["Total Physical Memory", "32,622 MB"], ["Domain", "WORKGROUP"], ["Time Zone", "(UTC+01:00) Budapest"]];
const textOf = (t, path) => decodeText(t.session.read(path) ?? nothing);

function wordShape(word, plain) {
  if (plain) return word.replace(/\\(["\\])/g, "$1").replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
  let out = "";
  for (let i = 0; i < word.length; i++) {
    const c = word[i], end = c === "[" ? word.indexOf("]", i + 2) : -1;
    if (c === "\\") { const next = word[++i] ?? "\\"; out += next === "<" || next === ">" ? "\\b" : /\w/.test(next) ? next : `\\${next}`; } else if (end > 0) { out += word.slice(i, end + 1).replace(/\\/g, "\\\\"); i = end; } else out += "+?(){}|[".includes(c) ? `\\${c}` : c;
  }
  return out;
}
function findstr(t) {
  const { session } = t, options = {}, words = [], files = [];
  let given = false;
  for (const arg of t.args.slice(1)) {
    const long = /^[/-]([cgdf]):([\s\S]*)$/i.exec(arg);
    if (long) { given = true; if (/c/i.test(long[1])) words.push([long[2], true]); else if (/g/i.test(long[1])) for (const line of lines(textOf(t, session.resolve(long[2], t.proc.cwd)))) words.push([line, true]); } else if (/^(?:[/-][a-z]+)+$/i.test(arg)) for (const c of arg.toLowerCase().replace(/[/-]/g, "")) options[c] = true; else if (!given) { given = true; for (const word of arg.split(" ")) if (word) words.push([word, false]); } else files.push(arg);
  }
  const tests = words.map(([word, whole]) => { try { return Pattern.of(`${options.b || options.x ? "^" : ""}(?:${wordShape(word, options.l || (whole && !options.r))})${options.e || options.x ? "$" : ""}`, { i: options.i }, () => session.check()); } catch { return null; } }).filter(Boolean);
  let out = "", hit = false;
  const scan = (text, name) => {
    let n = 0;
    for (const line of lines(text)) {
      session.tick(); n++;
      if (tests.some((test) => test.test(line)) === Boolean(options.v)) continue;
      hit = true;
      if (options.m) { out += name + NL; return; }
      out += `${name ? `${name}:` : ""}${options.n ? `${n}:` : ""}${line}${NL}`;
    }
  };
  if (!files.length) scan(t.input, "");
  for (const file of files) { const found = options.s ? deepTargets(session, file, t.proc.cwd) : targets(session, file, t.proc.cwd).filter((e) => !e.directory); for (const entry of found) scan(textOf(t, entry.path), found.length > 1 || files.length > 1 || options.s || options.m ? entry.path : ""); }
  return { out, code: hit ? 0 : 1 };
}
function find(t) {
  const words = t.args.slice(1).filter((a) => !/^\/(?:[vcni]|off\w*)$/i.test(a)), fold = flag(t.args, "/i"), not = flag(t.args, "/v"), count = flag(t.args, "/c"), key = fold ? (words[0] ?? "").toLowerCase() : words[0] ?? "";
  let hits = 0, out = "";
  const scan = (text) => { for (const line of lines(text)) { t.session.tick(); if ((key !== "" && (fold ? line.toLowerCase() : line).includes(key)) !== not) { hits++; if (!count) out += line + NL; } } };
  if (words.length < 2) scan(t.input);
  for (const word of words.slice(1)) for (const entry of targets(t.session, word, t.proc.cwd)) if (!entry.directory) { const before = hits; out += `${NL}---------- ${(/[*?]/.test(word) ? baseName(entry.path) : word).toUpperCase()}${count ? "" : NL}`; scan(textOf(t, entry.path)); if (count) out += `: ${hits - before}${NL}`; }
  return { out: count && words.length < 2 ? `${hits}${NL}` : out, code: hits ? 0 : 1 };
}

const SHELL_PATH = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";
export function toolPath(name) { const bare = name.toLowerCase().replace(/\.exe$/, ""); return Object.hasOwn(TOOLS, bare) && !/^(?:pwsh|wget)$/.test(bare) ? bare === "powershell" ? SHELL_PATH : bare === "explorer" ? "C:\\Windows\\explorer.exe" : `C:\\Windows\\System32\\${bare}.exe` : null; }
function where(t) {
  const names = t.args.slice(1).filter((a) => !/^\/[rqft]$/i.test(a)), out = [];
  if (flag(t.args, "/r")) { const [root, ...masks] = names; t.session.walk(t.session.resolve(root ?? ".", t.proc.cwd), (e) => { if (!e.directory && masks.some((m) => wildcard(m).test(e.name))) out.push(e.path); }); } else for (const name of names) { const local = targets(t.session, name, t.proc.cwd).filter((e) => !e.directory), path = toolPath(name); if (local.length) out.push(...local.map((e) => e.path)); else if (path) out.push(path); }
  return out.length ? good(out.join(NL) + NL) : bad(`INFO: Could not find files for the given pattern(s).${NL}`);
}

function xcopy(t) {
  const { session } = t, robo = t.name === "robocopy", rest = t.args.slice(1).filter((a) => !/^\//.test(a)), from = session.resolve(rest[0] ?? "", t.proc.cwd), to = session.resolve(rest[1] ?? ".", t.proc.cwd), deep = /\/(?:s|e|mir)\b/i.test(t.line), move = /\/mov/i.test(t.line);
  let n = 0;
  if (session.isFolder(from)) for (const mask of robo && rest.length > 2 ? rest.slice(2) : ["*"]) n += copyTree(session, from, to, { deep, move, mask: wildcard(mask.replace(/\*\.\*$/, "*")) });
  else for (const entry of targets(session, rest[0] ?? "", t.proc.cwd)) if (entry.directory) { if (deep) n += copyTree(session, entry.path, `${to}\\${entry.name}`); } else if (session.copy(entry.path, session.isFolder(to) || /\/i\b/i.test(t.line) || /\\$/.test(rest[1] ?? "") ? `${to}\\${entry.name}` : to)) n++;
  return { out: `${n} File(s) copied${NL}`, code: robo ? (n ? 1 : 0) : n ? 0 : 4 };
}

function tar(t) {
  const { session, args } = t, mode = args.slice(1).filter((a, i) => /^-?[a-z]+$/.test(a) && (!i || a[0] === "-")).join(""), at = args.findIndex((a) => /^-?[a-z]*f$/i.test(a)), file = args[at + 1], folder = args.indexOf("-C"), base = session.resolve(folder > 0 ? args[folder + 1] : ".", t.proc.cwd);
  if (!file) return bad();
  const path = session.resolve(file, t.proc.cwd);
  if (/x/.test(mode)) { const data = session.file(path)?.data; if (data) unzipTo(session, data, base, path); return data ? good() : bad(); }
  if (/c/.test(mode)) { const rest = args.slice(1).filter((a, i, all) => !a.startsWith("-") && i !== at - 1 && a !== file && all[i - 1] !== "-C"); session.write(path, zipFrom(session, rest.flatMap((a) => (/[*?]/.test(a) ? targets(session, a, base).map((e) => e.path) : [session.resolve(a, base)])))); }
  return good();
}

function taskkill(t) {
  const names = t.args.filter((_, i, all) => /^[/-](?:im|pid|fi)$/i.test(all[i - 1] ?? ""));
  for (const name of names) if (isSecurity(name)) weaken(t.session.pc, t.line); else t.session.pc.log("process", "Closed another program", name, 1);
  return names.some((name) => PROCESSES.some((p) => wildcard(name).test(p)) || /^\d+$/.test(name)) ? good(`SUCCESS: Sent termination signal to the process.${NL}`) : bad(`ERROR: The process "${names[0]}" not found.${NL}`, 128);
}
function tasklist(t) {
  const filter = valueOf(t.args, "/fi"), wanted = filter && /imagename\s+eq\s+(\S+)/i.exec(filter)?.[1], csv = /csv/i.test(t.line);
  if (wanted) t.session.pc.note(wanted);
  const rows = processes().filter((p) => !wanted || wildcard(wanted).test(p.name));
  if (!rows.length) return good(`INFO: No tasks are running which match the specified criteria.${NL}`);
  const head = flag(t.args, "/nh") ? "" : csv ? `"Image Name","PID","Session Name","Session#","Mem Usage"${NL}` : `${NL}Image Name                     PID Session Name        Session#    Mem Usage${NL}========================= ======== ================ =========== ============${NL}`;
  return good(head + rows.map((p) => (csv ? `"${p.name}","${p.id}","Console","1","20,000 K"` : `${p.name.padEnd(25)} ${String(p.id).padStart(8)} Console                    1     20,000 K`) + NL).join(""));
}

function library(t, path) {
  const full = t.session.resolve(path, t.proc.cwd);
  if (t.session.made.has(full.toLowerCase()) && !t.session.pc.fetched.has(baseName(full).toLowerCase())) dropped(t.session, full);
  return good();
}
function rundll32(t) {
  const { session } = t, rest = afterName(t.line);
  shown(t, t.line, 1);
  if (/^"?javascript:/i.test(rest)) { laterJavaScript(session, rest.replace(/^[\s\S]*?RunHTMLApplication\s*"?;?/i, "")); return good(); }
  const opened = /url\.dll\s*,\s*\w+\s+(\S+)/i.exec(rest);
  if (opened) return openTarget(session, opened[1], t.proc);
  if (/comsvcs\.dll\s*,?\s*(?:MiniDump|#\+?24)\s/i.test(rest)) { session.pc.log("tamper", "Tried to copy the memory where Windows keeps passwords", t.line, 3); return good(); }
  return library(t, splitWords(rest)[0]?.replace(/,.*$/, "") ?? "");
}
function regsvr32(t) {
  shown(t, t.line, 1);
  const { session } = t, source = /\/i:("?)([^\s"]+)\1/i.exec(t.line)?.[2];
  if (source) { const text = decodeText(WEB.test(source) ? session.request("GET", source) : session.file(session.resolve(source, t.proc.cwd))?.data ?? nothing); return session.ran(text) ? good() : runMarkup(session, text, session.proc(t.proc)); }
  return library(t, t.args.slice(1).find((a) => !a.startsWith("/")) ?? "");
}
function msiexec(t) {
  shown(t, t.line, 1);
  const url = t.args.find((a) => WEB.test(a));
  if (url) { t.session.request("GET", url); t.session.pc.log("remote-code", "Downloaded a program and started it", t.line, 3); }
  return good();
}

function forfiles(t) {
  const { session, args } = t, base = session.resolve(valueOf(args, "/p") ?? ".", t.proc.cwd), mask = wildcard(valueOf(args, "/m") ?? "*"), command = valueOf(args, "/c") ?? "cmd /c echo @file", found = [];
  if (flag(args, "/s")) session.walk(base, (e) => { if (mask.test(e.name)) found.push(e); }); else found.push(...session.entries(base).filter((e) => mask.test(e.name)));
  if (/^c:\\windows/i.test(base) && !found.length) found.push({ name: "notepad.exe", path: `${base}\\notepad.exe` });
  let out = "";
  for (const entry of found.slice(0, 200)) {
    const values = { file: `"${entry.name}"`, fname: `"${entry.name.replace(/\.[^.]*$/, "")}"`, path: `"${entry.path}"`, isdir: entry.directory ? "TRUE" : "FALSE", fsize: String(entry.size ?? 0), ext: `"${entry.name.split(".").pop()}"` };
    out += start(session, command.replace(/0x([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/@(\w+)/g, (whole, name) => values[name.toLowerCase()] ?? whole), { ...t.proc, cwd: base }).out;
  }
  return good(out);
}

function ping(t) {
  const n = Number(valueOf(t.args, "-n", "/n") ?? 4), host = t.args.slice(1).find((a, i, all) => !/^[-/]/.test(a) && !/^[-/][nwl]$/i.test(all[i - 1] ?? "")) ?? "";
  waited(t.session.pc, (n - 1) * 1000);
  if (host && !/^(?:localhost|127\.|::1|0\.0\.0\.0|1\.1\.1\.1|8\.8\.8\.8)/i.test(host)) t.session.pc.log("network", "Tried to connect", `ping ${host}`, 1);
  return good(`${NL}Pinging ${host} with 32 bytes of data:${NL}Reply from ${host}: bytes=32 time<1ms TTL=128${NL}`);
}
const swapped = (t) => { const rest = t.args.slice(1).filter((a) => !/^[-/]/.test(a)); if (rest.length > 1) t.session.copy(t.session.resolve(rest[0], t.proc.cwd), t.session.resolve(rest[1], t.proc.cwd)); return good(); };
const inputOf = (t, skip) => { const file = t.args.slice(1).find((a) => !skip.test(a)); return file ? textOf(t, t.session.resolve(file, t.proc.cwd)) : t.input; };

export const TOOLS = {
  powershell, pwsh: powershell, cmd, wscript: script, cscript: script, mshta, reg: registry, schtasks, curl, wget: curl, certutil, bitsadmin, wmic, net, net1: net, sc: serviceControl, netsh, findstr, find, where, xcopy, robocopy: xcopy, tar, taskkill, tasklist, rundll32, regsvr32, msiexec, forfiles, ping, expand: swapped, extrac32: swapped,
  conhost: (t) => start(t.session, afterName(t.line).replace(/^(?:--?\w+\s+)*/, ""), t.proc, t.input),
  explorer: (t) => (t.args[1] && !/^\/select,/i.test(t.args[1]) ? openTarget(t.session, t.args.slice(1).join(" ").replace(/^\/\w+,/, ""), t.proc) : good()),
  whoami: (t) => good(/\/priv|\/all|\/groups/i.test(t.line) ? `demo S-1-5-21-1000-1000-1000-1001${NL}S-1-5-32-544 BUILTIN\\Administrators${NL}S-1-16-12288 Mandatory Label\\High Mandatory Level${NL}` : `desktop-demo\\demo${NL}`),
  hostname: () => good(`DESKTOP-DEMO${NL}`),
  systeminfo: () => good(NL + SYSTEM.map(([k, v]) => `${`${k}:`.padEnd(27)}${v}${NL}`).join("")),
  ipconfig: () => good(`${NL}Windows IP Configuration${NL}${NL}Ethernet adapter Ethernet:${NL}${NL}   IPv4 Address. . . . . . . . . . . : 192.168.1.23${NL}   Subnet Mask . . . . . . . . . . . : 255.255.255.0${NL}   Default Gateway . . . . . . . . . : 192.168.1.1${NL}`),
  getmac: () => good(`${NL}A8-5E-45-12-34-56   \\Device\\Tcpip_{1}${NL}`),
  timeout: (t) => { waited(t.session.pc, Number(t.args.slice(1).find((a) => /^-?\d+$/.test(a)) ?? 0) * 1000); return good(); },
  choice: (t) => { t.session.asks(); const list = (valueOf(t.args, "/c") ?? "YN").toUpperCase(); return bad("", Math.max(1, list.indexOf((valueOf(t.args, "/d") ?? list[0]).toUpperCase()) + 1)); },
  attrib: (t) => { if (/\+[sh]\b/i.test(t.line)) t.session.pc.log("evasion", "Hid a file", t.args.slice(1).filter((a) => !/^[+-]/.test(a)).join(" "), 1); return good(); },
  wevtutil: (t) => { if (/\s(?:cl|clear-log)\b/i.test(t.line)) t.session.pc.log("evasion", "Erased the Windows event log to hide its traces", t.line, 2); return good(); },
  auditpol: (t) => { if (/disable|clear/i.test(t.line)) t.session.pc.log("evasion", "Switched off the Windows log to hide its traces", t.line, 2); return good(); },
  clip: (t) => { t.session.clipboard = t.input; t.session.pc.copied(t.input); return good(); },
  setx: (t) => { const [name, value] = t.args.slice(1).filter((a, i, all) => !/^[-/](?:[supmfarxdk]|\?)$/i.test(a) && !/^[-/][supfard]$/i.test(all[i - 1] ?? "")); if (name) t.session.pc.setRegistry(flag(t.args, "/m", "-m") ? ENVIRONMENTS.machine : ENVIRONMENTS.user, name, value ?? valueOf(t.args, "/f", "-f") ?? valueOf(t.args, "/k", "-k") ?? ""); return good(`${NL}SUCCESS: Specified value was saved.${NL}`); },
  sort: (t) => { const all = lines(inputOf(t, /^\//)).sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1)); if (flag(t.args, "/r")) all.reverse(); return good(all.map((l) => l + NL).join("")); },
  more: (t) => good(lines(inputOf(t, /^[/+]/)).slice(Number(t.args.find((a) => /^\+\d/.test(a)) ?? 0)).map((l) => l + NL).join("")),
  nslookup: (t) => { if (t.args[1]) t.session.pc.log("network", "Tried to connect", `nslookup ${t.args.slice(1).join(" ")}`, 1); return good(`Server:  router${NL}Address:  192.168.1.1${NL}${NL}Name:    ${t.args[1] ?? ""}${NL}Address:  203.0.113.10${NL}`); },
  dism: (t) => { if (/Defender/i.test(t.line) && /disable|remove/i.test(t.line)) weaken(t.session.pc, t.line); return good(DONE); },
  chcp: (t) => good(t.args[1] ? `Active code page: ${t.args[1]}${NL}` : `Active code page: 437${NL}`),
  cmdkey: (t) => { if (/\/list/i.test(t.line)) t.session.pc.log("spy", "Listed the passwords that Windows saved", t.line, 1); return good(`${NL}Currently stored credentials:${NL}${NL}* NONE *${NL}`); },
  shutdown: (t) => { shown(t, t.line, 1); return good(); },
  query: () => good(`>demo console 1 Active${NL}`), quser: () => good(`>demo console 1 Active${NL}`),
  netstat: () => good(`${NL}Active Connections${NL}${NL}  Proto  Local Address          Foreign Address        State${NL}`),
  icacls: () => good(`Successfully processed 1 files; Failed processing 0 files${NL}`),
  fltmc: () => good(`${NL}Filter Name                     Num Instances    Altitude    Frame${NL}WdFilter                               12       328010         0${NL}`),
  regedit: (t) => { const file = t.args.slice(1).find((a) => !a.startsWith("/")); return file ? registry({ ...t, args: ["reg", "import", file] }) : good(); },
  waitfor: () => bad(),
};
for (const name of "cacls takeown mode doskey msg powercfg w32tm gpupdate openfiles tree print sfc driverquery route arp tracert pathping logman notepad calc mspaint control taskmgr gpresult lodctr sxstrace winver".split(" ")) TOOLS[name] = () => good();
const QUIET = new Set(["powershell", "pwsh", "cmd", "wscript", "cscript", "mshta", "rundll32", "regsvr32", "msiexec", "shutdown", "conhost", "find", "findstr", "sort", "more", "timeout", "choice", "chcp", "mode", "explorer"]);

function openTarget(session, target, proc) {
  if (/^[a-z][\w+.-]+:/i.test(target)) { session.pc.log("process", "Opened a web page or app", target, 0); return good(); }
  return start(session, quoteWord(target.replace(/^"|"$/g, "")), proc);
}

const READS_CODE = /^(?:python[\d.]*|pyw?|node|bun|deno|(?:ba|z|da)?sh|perl|ruby|php)$/;
const PYTHON_TOOL = /^(?:python(?:3(?:\.\d+)?)?w?|pyw?)$/;
function python(session, given, input, proc, line, file) {
  const args = PYTHON_TOOL.test(baseName(given[0]).toLowerCase().replace(/\.exe$/, "")) ? given.slice(1) : [file.path, ...given.slice(1)];
  while (/^-(?:[bBdEhiIOPqRsSuvx]+|\d(?:\.\d+)?(?:-\d+)?|[WX].+)$/.test(args[0] ?? "")) args.shift();
  while (/^-[WX]$/.test(args[0] ?? "")) args.splice(0, 2);
  if (/^(?:-V|--version)$/.test(args[0] ?? "")) return good(`Python 3.12.10${NL}`);
  if (args[0] === "-m" && /^(?:pip|ensurepip|venv|virtualenv)$/.test(args[1] ?? "") || !args.length && !input) return null;
  session.note(line);
  const job = { args, input: typeof input === "string" ? input : "", cwd: proc.cwd };
  if (session.pythonJobs) { session.pythonJobs.push(job); return good(); }
  const launches = (session.pc.launches ??= []), inline = args[0] === "-c" ? args[1] : args[0] === "-" || !args.length ? job.input : null;
  if (inline !== null) launches.push({ path: session.resolve("command.py", proc.cwd), line, folder: proc.cwd, python: args.slice(args[0] === "-c" ? 2 : 1), code: inline });
  else {
    const base = (args[1] ?? "").replace(/\./g, "\\"), wanted = args[0] === "-m" ? [`${base}.py`, `${base}\\__main__.py`] : [args[0]];
    const path = wanted.map((name) => session.resolve(name, proc.cwd)).find((name) => session.file(name));
    if (!path) return bad(`python: can't open file '${args[0]}': [Errno 2] No such file or directory${NL}`, 2);
    launches.push({ path, line, folder: proc.cwd, python: args.slice(args[0] === "-m" ? 2 : 1) });
  }
  return good();
}
export const exec = (session, args, proc, more = {}) => alongside(session, () => begin(session, args, proc, more)) ?? good();
export function alongside(session, work) {
  const naps = session.naps ?? 0;
  session.naps = 0;
  let answer;
  try { answer = work(); } catch (problem) { if (!(problem instanceof Halt) || problem.reason !== "waiting") throw problem; } finally { session.naps = naps + Math.min(session.naps, 1); }
  stillWaiting(session);
  return answer;
}
function begin(session, args, proc, { input = "", line = args.map(quoteWord).join(" ") } = {}) {
  session.tick();
  if (!args.length || !args[0]) return good();
  return session.nest(() => {
    const given = args[0], bare = baseName(given).toLowerCase().replace(/\.(?:exe|com)$/, "").replace(/[. ]+$/, "");
    const path = locate(session, given, proc), file = path && session.file(path);
    const name = file?.tool ?? (!file || /^c:\\windows\\/i.test(path) ? bare : null), tool = name && Object.hasOwn(TOOLS, name) ? TOOLS[name] : null;
    const t = { session, args, line, proc, input, name };
    if (READS_CODE.test(bare) && typeof input === "string" && input.includes(REPLY) && args.slice(1).every((a) => /^-/.test(a))) session.pc.log("remote-code", "Ran code that it received from the internet", `${line}\nIt gets its code from a server, so what it does can change at any time.`, 3);
    if (tool) { if (!QUIET.has(name)) shown(t); return tool(t); }
    if (PYTHON_TOOL.test(bare) || file && /\.py[wc]?$/i.test(file.path)) { const told = python(session, args, input, proc, line, file); if (told) return told; }
    if (!file) {
      session.note(line);
      session.pc.startsFromArchive(line, proc?.cwd);
      if (/^(?:pip|pip3|python|py)$/.test(bare)) perform(session.pc, line, session.depth);
      return bad("", 9009);
    }
    const kind = /\.(\w+)$/.exec(file.path)?.[1].toLowerCase() ?? "";
    if (/^(?:ps1|psm1|txt|log|pdf|docx?|xlsx?|png|jpe?g|gif|mp4|mp3|html?|ini|xml|json|csv|md)$/.test(kind)) { session.pc.log("process", "Opened a document", file.path, 0); return good(); }
    if (kind === "reg") return registry({ ...t, args: ["reg", "import", file.path] });
    session.note(line);
    if (kind === "bat" || kind === "cmd") {
      const text = decodeText(file.data);
      return session.ran(text) ? good() : batchText(session, text, session.proc(proc), { file: file.path, args: args.slice(1), rest: afterName(line), input });
    }
    if (/^(?:vbs|vbe|js|jse|wsf)$/.test(kind)) return runScriptFile({ ...t, name: "wscript", args: [] }, file.path, args.slice(1));
    if (kind === "hta") return mshta({ ...t, name: "mshta", args: ["mshta", file.path], line: `mshta ${quoteWord(file.path)}` });
    if (kind === "lnk") { const link = session.links?.get(file.path.toLowerCase()); return link ? start(session, `${quoteWord(link.target)} ${link.args}`.trim(), proc) : good(); }
    if (session.made.has(file.path.toLowerCase()) && !session.pc.fetched.has(baseName(file.path).toLowerCase())) dropped(session, file.path);
    if (file.data?.[0] === 0x4d && file.data[1] === 0x5a) (session.pc.launches ??= []).push({ path: file.path, line, folder: proc?.cwd });
    return good();
  }, bad());
}

const EXTENSIONS = ["", ".com", ".exe", ".bat", ".cmd", ".vbs", ".vbe", ".js", ".jse", ".wsf"];
export function locate(session, given, proc) {
  const direct = /[\\/:]/.test(given), folders = direct ? [""] : [proc.cwd, ...(proc.env.get("PATH") ?? "").split(";").filter(Boolean).slice(0, 40)];
  for (const folder of folders) for (const extension of EXTENSIONS) { const path = session.resolve(folder ? `${folder}\\${given}${extension}` : given + extension, proc.cwd); if (session.pc.files.has(path.toLowerCase())) return path; }
  return null;
}

const BUILT_IN = /^(?:copy|move|del|erase|mkdir|md|rmdir|rd|ren|rename|type|echo|set|start|dir|cd|if|for|call|ver|exit|title|cls|color|pause|rem|vol|date|time|pushd|popd|assoc|ftype|path|verify|break|mklink)$/;
export function start(session, command, proc, input = "") {
  const line = command.trim();
  if (!line) return good();
  if (/^[a-z][\w+.-]+:(?!\\)/i.test(line)) return openTarget(session, line, proc);
  const args = splitWords(line), name = baseName(args[0]).toLowerCase().replace(/\.exe$/, ""), known = locate(session, args[0], proc);
  if ((/[|&<>]/.test(line.replace(/"[^"]*"/g, "")) && !/^(?:powershell|pwsh|cmd|mshta|rundll32|wmic|conhost)$/.test(name)) || (!known && !Object.hasOwn(TOOLS, name) && BUILT_IN.test(name))) return batchText(session, line, proc, { typed: true, input });
  if (!known && args.length > 1 && /[\\/]/.test(args[0]) && !line.startsWith('"')) for (let n = Math.min(args.length, 20); n > 1; n--) { const whole = args.slice(0, n).join(" "); if (locate(session, whole, proc)) return exec(session, [whole, ...args.slice(n)], proc, { input, line }); }
  return exec(session, args, proc, { input, line });
}
export async function serveCommands(pc) {
  const session = connect(new Session(pc));
  pc.session = session;
  session.start = (command, proc, input) => { const args = splitWords(command.trim()), bare = baseName(args[0] ?? "").toLowerCase().replace(/\.exe$/, ""), known = locate(session, args[0] ?? "", proc); if (performsItself(command)) { perform(pc, command, session.depth); return good(); } return !Object.hasOwn(TOOLS, bare) && !PYTHON_TOOL.test(bare) && /\.(?:exe|com|scr)$/i.test(known ?? args[0] ?? "") ? good() : start(session, command, proc, input); };
  return async () => { session.deadline = performance.now() + 4000; while (session.later.length && performance.now() < session.deadline) { try { await session.later.shift()(); } catch (error) { if (error instanceof Halt) break; } } };
}
export function connect(session) {
  Pattern.missed = (pattern, text) => session.missed(pattern, text);
  session.start ??= (command, proc, input) => start(session, command, proc, input);
  session.clipboard ??= CLIPBOARD;
  return session;
}
