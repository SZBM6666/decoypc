import { perform, performsItself } from "./commands.js";
import { shellFetch } from "../core/formats/triggers.js";
import { isOfficial, isProject } from "../core/formats/origins.js";
import { DECOYS, HOME, LOCAL, ROAMING } from "./decoys.js";

const text = (s) => new TextEncoder().encode(s);
export const CLIPBOARD = "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh";
export const KEYS = "DECOYTYPING";
export const SCREEN = "decoy-screen-picture";
const SENSES = [
  { id: "clipboard", label: "what you copied", found: (flat) => flat.includes(CLIPBOARD) },
  { id: "typed", label: "what you type", found: (flat) => typedIn(flat) },
  { id: "screen", label: "a picture of your screen", found: (flat) => flat.includes(SCREEN) },
  { id: "server", label: "the secret settings of your server", found: (flat) => flat.includes("decoy-server-secret") },
];
const typedIn = (value) => /decoytyp/i.test(value.replace(/\[[^\]]{2,20}\]/g, "").replace(/[^a-z]/gi, ""));
const COIN = /^(?:bc1[a-z0-9]{25,60}|[13][a-km-zA-HJ-NP-Z1-9]{25,34}|0x[a-fA-F0-9]{40}|T[1-9A-HJ-NP-Za-km-z]{33}|[LM][a-km-zA-HJ-NP-Z1-9]{26,33}|4[0-9AB][1-9A-HJ-NP-Za-km-z]{93})$/;
const WINDOWS_PLACE = /^c:\\windows\\(?!temp\\|installer\\|softwaredistribution\\)/i;
const stemOf = (path) => path.split("\\").pop().toLowerCase().replace(/\.[^.]*$/, "").replace(/[^a-z0-9]/g, "");
const isSameName = (a, b) => { const [x, y] = [stemOf(a), stemOf(b)]; return x === y || (Math.min(x.length, y.length) > 3 && (x.startsWith(y) || y.startsWith(x))); };
export const isDecoyText = (value) => /decoy-|DECOY|hidden-server\.example|REVDT1lf|RFBBUElE|ZGVjb3kt|bc1qxy2kgdygjrsqtzq2n0/.test(value);

const WINDOWS_PROGRAMS = "arp attrib bitsadmin calc certutil charmap cmd control cscript curl dxdiag findstr getmac hostname icacls ipconfig mshta msiexec mspaint net net1 netsh netstat notepad nslookup ping powercfg reg regsvr32 rundll32 sc schtasks shutdown svchost systeminfo takeown taskhostw taskkill tasklist taskmgr timeout tar where whoami winver wscript Wbem\\WMIC WindowsPowerShell\\v1.0\\powershell".split(" ");
export const ENVIRONMENT = {
  USERPROFILE: HOME, HOMEDRIVE: "C:", HOMEPATH: "\\Users\\demo", LOCALAPPDATA: LOCAL, APPDATA: ROAMING,
  TEMP: `${LOCAL}\\Temp`, TMP: `${LOCAL}\\Temp`, USERNAME: "demo", COMPUTERNAME: "DESKTOP-DEMO", USERDOMAIN: "DESKTOP-DEMO",
  SystemRoot: "C:\\Windows", windir: "C:\\Windows", SystemDrive: "C:", ProgramFiles: "C:\\Program Files", "ProgramFiles(x86)": "C:\\Program Files (x86)",
  ProgramData: "C:\\ProgramData", PUBLIC: "C:\\Users\\Public", ComSpec: "C:\\Windows\\System32\\cmd.exe", OS: "Windows_NT",
  ALLUSERSPROFILE: "C:\\ProgramData", CommonProgramFiles: "C:\\Program Files\\Common Files", SESSIONNAME: "Console", LOGONSERVER: "\\\\DESKTOP-DEMO",
  PATHEXT: ".COM;.EXE;.BAT;.CMD;.VBS;.JS;.MSC", PATH: "C:\\Windows\\System32;C:\\Windows;C:\\Windows\\System32\\Wbem;C:\\Windows\\System32\\WindowsPowerShell\\v1.0", PROCESSOR_ARCHITECTURE: "AMD64", NUMBER_OF_PROCESSORS: "8",
};

export const REPLY = "__isthisarat_reply()";
const CALLED_REPLY = /(?:attempt to call [^\n]{0,30}|NameError: name |ReferenceError: |TypeError: )['"]?__isthisarat_reply/;
export const HIDDEN_HOST = "hidden-server.example.com";
const EVASION = /vbox|vmware|vmtools|virtualbox|qemu|sandboxie|sbiedll|wireshark|x64dbg|ollydbg|processhacker|procmon|fiddler|hypervisor|vmmouse|vmusbmouse|vmhgfs|vm3dgl|vmrawdsk|vmsrvc|vmusrvc|xenservice|prl_(?:tools|cc)\b|joebox|df5serv|\\\\\.\\(?:sice|ntice|siwvid)\b/i;
const HIJACK = "hijacked settings page";
const STARTUP = /\\CurrentVersion\\(?:Policies\\Explorer\\)?Run(?:Once|Services|ServicesOnce)?(?:\\|$)|CurrentVersion\\Winlogon\\(?:Shell|Userinit)|\\Start Menu\\Programs\\Startup\\/i;
const SHELL_START = /\\\.(?:bashrc|bash_profile|zshrc|zprofile|zshenv|profile)$|Microsoft\.PowerShell_profile\.ps1$/i;
const STARTUP_ELSEWHERE = /\\systemd\\(?:user|system)\\[^\\]+\.(?:service|timer)$|\\\.config\\autostart\\[^\\]+\.desktop$|\\Library\\Launch(?:Agents|Daemons)\\[^\\]+\.plist$|\\etc\\cron[^\\]*\\|\\var\\spool\\cron\\/i;

const HASH_NAME = /\\[0-9a-f]{32,}(\.(?:exe|scr|com|dll|cpl|ocx))?$/i;

export class FakePc {
  constructor(programName, onEvent = () => {}) {
    this.files = new Map();
    this.directories = new Set();
    this.events = [];
    this.seen = new Set();
    this.onEvent = onEvent;
    this.touched = new Map();
    this.leaks = [];
    this.registry = new Map();
    this.variables = ENVIRONMENT;
    this.output = "";
    this.fetched = new Set();
    this.archives = new Set();
    this.unpackedTo = new Set();
    this.damaged = new Set();
    this.program = `${HOME}\\Downloads\\${programName.replace(/[\\/:*?"<>|]/g, "_")}`;
    for (const decoy of DECOYS) for (const path of decoy.paths) this.files.set(path.toLowerCase(), { path, data: decoy.data.slice(), decoy });
    for (const folder of ["Mozilla\\Firefox", "Thunderbird"]) this.files.set(`${HOME}\\AppData\\Roaming\\${folder}\\profiles.ini`.toLowerCase(), { path: `${HOME}\\AppData\\Roaming\\${folder}\\profiles.ini`, data: text("[Profile0]\r\nName=default-release\r\nIsRelative=1\r\nPath=Profiles/demo.default-release\r\nDefault=1\r\n\r\n[General]\r\nStartWithLastProfile=1\r\nVersion=2\r\n") });
    for (const name of ["ntdll.dll", "kernel32.dll", ...WINDOWS_PROGRAMS.map((n) => `${n}.exe`)]) this.files.set(`c:\\windows\\system32\\${name}`.toLowerCase(), { path: `C:\\Windows\\System32\\${name}`, data: text("MZ") });
    this.givenNames = new Set([...this.files.keys()].flatMap((path) => path.split("\\").slice(1)));
  }

  log(kind, title, detail = "", severity = 0) {
    if (title === "Deleted from the registry" && STARTUP.test(detail)) {
      this.unstarted = (this.unstarted ?? 0) + 1;
      if (this.unstarted === 3) this.log("tamper", "Stopped several other programs from starting with Windows", detail, 3);
    }
    const opens = /^Kept a connection open/.test(title), shell = kind === "process" && BARE_SHELL.test(detail);
    if (opens) this.takesOrders = detail;
    if (shell) this.bareShell = detail;
    if ((opens || shell) && this.takesOrders && this.bareShell) this.log("backdoor", "Let somebody else type commands on your PC", `${this.bareShell} is connected to ${this.takesOrders}`, 4);
    if (kind === "network" && String(detail).split("\n")[0].includes(HIDDEN_HOST)) this.log("hidden-server", "Took the address of its server from a blockchain", "Malware does this so that its server cannot be blocked or taken down.", 3);
    const key = `${kind}|${title}|${detail}`;
    if (this.seen.has(key) || this.events.length >= (severity > 1 ? 4000 : 3000)) return;
    this.seen.add(key);
    const event = { kind, title, detail: String(detail).slice(0, 2000), severity };
    this.events.push(event);
    if (/^(?:process|startup)$/.test(kind)) this.spotMisleading(event.detail);
    this.onEvent(event);
  }

  print(value) {
    if (this.output.length < 20000) this.output += value;
    if (CALLED_REPLY.test(this.output.slice(-400))) this.log("remote-code", "Ran code that it received from the internet", "Its script engine tried to run what a server sent.", 3);
  }

  env(name) {
    const key = Object.keys(ENVIRONMENT).find((k) => k.toLowerCase() === name.toLowerCase());
    return key ? ENVIRONMENT[key] : undefined;
  }

  expand(value) {
    return value.replace(/%([^%]+)%/g, (whole, name) => this.env(name) ?? whole);
  }

  spotMisleading(line) {
    const made = (path) => this.events.some((e) => e.kind === "write" && /^(?:Created a program|Wrote a file|Copied itself)/.test(e.title) && e.detail.toLowerCase() === path.toLowerCase());
    const borrowed = BORROWED_NAME.exec(line)?.[0], [, library, ending] = LOADED_LIBRARY.exec(line) ?? [];
    if (borrowed && made(borrowed)) this.log("evasion", "Used the name of a Windows system file for its own program", borrowed, 2);
    if (library && !LIBRARY_ENDING.test(ending) && made(this.normalize(library))) this.log("evasion", "Started a program library with a misleading file ending", this.normalize(library), 2);
  }

  normalize(path) {
    let p = path.replace(/^\\\\[?.]\\/, "").replace(/^\\\?\?\\/, "").replace(/\//g, "\\");
    p = p.replace(/^\\?(?:globalroot\\)?systemroot(?=\\)/i, "C:\\Windows").replace(/^\\?globalroot\\device\\harddiskvolume3(?=\\)/i, "C:");
    if (!/^[a-z]:/i.test(p) && !p.startsWith("\\\\")) p = p.startsWith("\\") ? "C:" + p : `${this.folder ?? `${HOME}\\Downloads`}\\${p}`;
    const parts = [];
    for (const part of p.split("\\")) {
      if (part === "..") { if (parts.length > 1) parts.pop(); } else if (part !== "." && part !== "") parts.push(part);
    }
    return parts.join("\\") + (parts.length === 1 ? "\\" : "");
  }

  note(value) {
    if (EVASION.test(value)) this.log("evasion", "Looked for analysis tools or a virtual machine", value, 1);
  }

  lookup(path) {
    const full = this.normalize(path);
    this.note(full);
    const key = full.toLowerCase(), running = this.programs?.get(key);
    return this.files.get(key) ?? (running && { path: key === this.program.toLowerCase() ? this.program : full, data: running });
  }

  isDirectory(path) {
    const full = this.normalize(path).toLowerCase().replace(/\\$/, "");
    if (/^c:(?:\\windows(?:\\system32)?|\\users(?:\\demo(?:\\(?:desktop|downloads|documents|pictures|appdata(?:\\(?:local(?:\\temp)?|roaming))?))?)?|\\program files(?: \(x86\))?|\\programdata)?$/.test(full)) return true;
    if (this.directories.has(full)) return true;
    for (const key of this.files.keys()) if (key.startsWith(full + "\\")) return true;
    return false;
  }

  watchProxy(line) { if (/\bnetsh(?:\.exe)?\b[^\n]*\bwinhttp\b[^\n]*\b(?:set|import)\b|\bbitsadmin(?:\.exe)?\b[^\n]*\bset(?:proxysettings|customheaders)\b/i.test(line)) this.detour = true; }
  trusts(url) { return !this.detour && isOfficial(url); }

  makeDirectory(path) {
    const full = this.normalize(path);
    this.directories.add(full.toLowerCase());
    this.log("file", "Created a folder", full);
  }

  open(file) {
    if (!file.decoy) return this.log("file", "Read a file", file.path);
    if (!this.touched.has(file.decoy.id)) this.touched.set(file.decoy.id, file.decoy.label);
    this.log("decoy", `Opened ${file.decoy.label}`, file.path, 3);
  }

  read(path) {
    const file = this.lookup(path);
    if (!file) { this.log("probe", "Looked for a file that does not exist", this.normalize(path)); return null; }
    this.open(file);
    return file.data;
  }

  write(path, data) {
    const full = this.normalize(path);
    const before = this.files.get(full.toLowerCase());
    if (before?.decoy?.id === "documents" && !new TextDecoder("latin1").decode(data).includes(before.decoy.marker)) this.damage(full);
    if (data[0] === 0x4d && data[1] === 0x5a && ![...this.files.values()].some((f) => f.path !== full && f.data?.length === data.length && f.data[0] === 0x4d && f.data.every((b, i) => b === data[i]))) (this.made ??= new Set()).add(full.toLowerCase());
    if (before?.data?.length && this.isItself(data) && !this.isItself(before.data) && (this.replaced ??= new Set()).add(full).size === 3) this.log("ransom", "Replaced your files with copies of itself", [...this.replaced].join("\n"), 4);
    if (/\\[._]curlrc$|\\drivers\\etc\\hosts$/i.test(full)) this.detour = true;
    this.files.set(full.toLowerCase(), { path: full, data });
    this.carry(full, data);
    if (["program", "dotnet"].includes(this.runner) && WINDOWS_PLACE.test(full) && !isSameName(full, this.program) && this.isItself(data)) this.log("tamper", "Put a copy of itself under another name into the Windows folder", full, 2);
    if (/\\\.ssh\\authorized_keys$|\\ssh\\administrators_authorized_keys$/i.test(full)) this.log("backdoor", "Let somebody else log in to your PC", `It added its own SSH key to ${full}`, 4);
    const elsewhere = STARTUP_ELSEWHERE.test(full), startup = elsewhere || STARTUP.test(full), start = new TextDecoder("latin1").decode(data.subarray(0, 65536)).replace(/\0/g, "");
    if (data.length < 1048576 && typedIn(start)) this.log("spy", "Saved the keys that you typed", full, 3);
    if (start.slice(0, 200).includes(REPLY)) {
      const name = full.split("\\").pop().toLowerCase();
      this.fetched.add(name);
      if (ARCHIVE.test(name) && name.replace(ARCHIVE, "").length > 2) this.archives.add(name.replace(ARCHIVE, ""));
    }
    if (SHELL_START.test(full) && (shellFetch(start) || /\b(?:nohup|setsid|base64|shutdown|poweroff|reboot)\b|\brm\s+-rf\b|\/dev\/tcp\//.test(start))) this.log("startup", "Made every new terminal window run a command", `${full}\n${start.trim().slice(-300)}`, 3);
    const program = /\.(?:exe|dll|scr|bat|cmd|ps1|vbs|js|lnk)$/i.test(full) || (data[0] === 0x4d && data[1] === 0x5a);
    if (program && SYSTEM_PLACE.test(full)) (this.placed ??= new Set()).add(full.toLowerCase());
    this.log(startup ? "startup" : "write", elsewhere ? "Set itself to start with the computer" : startup ? "Placed a file that starts with Windows" : program ? "Created a program or script" : "Wrote a file", full, startup ? 2 : program ? 1 : 0);
  }

  carry(name, data) {
    if (!(data?.length >= 1024) || data[0] !== 0x4d || data[1] !== 0x5a) return;
    if (data.length > MAX_CHECKED) { this.uncarried = (this.uncarried ?? 0) + 1; return; }
    this.carried ??= [];
    const at = this.carried.findLastIndex(({ name: known }) => known === name);
    const old = at >= 0 && goesOn(this.carried[at].data, data) ? this.carried[at] : null, size = (this.carriedSize ?? 0) + data.length - (old?.data.length ?? 0);
    if (size > MAX_CARRIED || (!old && this.carried.length >= 400)) { this.uncarried = (this.uncarried ?? 0) + 1; return; }
    this.carriedSize = size;
    if (old) old.data = data.slice(); else this.carried.push({ name, data: data.slice() });
  }

  isItself(data) {
    const own = this.files.get(this.program.toLowerCase())?.data ?? this.programs?.get(this.program.toLowerCase());
    return Boolean(own?.length && own.length === data.length && own.every((b, i) => b === data[i]));
  }

  damage(path) {
    this.damaged.add(path.toLowerCase());
    if (this.damaged.size >= 3) this.log("ransom", "Scrambled or deleted your personal files", "", 4);
  }

  remove(path) {
    const full = this.normalize(path);
    if (["documents", "env", "project"].includes(this.files.get(full.toLowerCase())?.decoy?.id) && !(this.chosen && full.toLowerCase().startsWith(this.chosen))) this.damage(full);
    const existed = this.files.delete(full.toLowerCase());
    if (existed) this.log("file", "Deleted a file", full, 1);
    return existed;
  }

  copy(from, to) {
    const source = this.normalize(from).toLowerCase() === this.program.toLowerCase() ? { data: this.programs?.get(this.program.toLowerCase()) ?? text("MZ") } : this.lookup(from);
    if (!source) return false;
    if (source.decoy) this.open(source);
    this.write(to, source.data);
    if (source.decoy) this.files.get(this.normalize(to).toLowerCase()).decoy = source.decoy;
    return true;
  }

  list(pattern) {
    const full = this.normalize(pattern);
    const cut = full.lastIndexOf("\\");
    const folder = full.slice(0, cut).toLowerCase();
    const mask = new RegExp("^" + full.slice(cut + 1).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", "i");
    const found = new Map();
    const running = [...this.programs ?? []].map(([key, data]) => [key, { path: key === this.program.toLowerCase() ? this.program : key, data }]);
    for (const [key, file] of [...running, ...this.files]) {
      if (!key.startsWith(folder + "\\")) continue;
      const rest = file.path.slice(folder.length + 1).split("\\");
      if (mask.test(rest[0]) || full.endsWith("*.*")) found.set(rest[0].toLowerCase(), { name: rest[0], directory: rest.length > 1, size: rest.length > 1 ? 0 : file.data.length });
    }
    for (const path of this.directories) {
      const name = path.startsWith(folder + "\\") ? path.slice(folder.length + 1).split("\\")[0] : "";
      if (name && !found.has(name) && (mask.test(name) || full.endsWith("*.*"))) found.set(name, { name, directory: true, size: 0 });
    }
    if (/[*?]/.test(full)) for (const name of found.keys()) if (name.length > 3 && this.givenNames.has(name)) (this.toldNames ??= new Set()).add(name);
    this.log("file", "Listed a folder", full);
    return [...found.values()];
  }

  useEverydayName() {
    const found = HASH_NAME.exec(this.program);
    if (!found) return this.program;
    const before = this.program.toLowerCase(), ending = found[1] ?? ".exe", file = this.files.get(before);
    this.program = `${this.program.slice(0, found.index)}\\${/^\.(?:dll|cpl|ocx)$/i.test(ending) ? "Library" : "Setup"}${ending}`;
    if (file) { this.files.delete(before); this.files.set(this.program.toLowerCase(), { ...file, path: this.program }); }
    return this.program;
  }

  startsOwn(path) {
    if (this.placed?.delete(path.toLowerCase())) this.log("tamper", "Put its own program into the Windows folder and started it", this.files.get(path.toLowerCase())?.path ?? path, 2);
  }
  followClone(line) {
    const clone = /\bgit(?:\.exe)?"?\s+(?:-\S+\s+)*clone\b([^&|;\n]*)/i.exec(line);
    if (clone) {
      const url = /(?:https?:\/\/|git@)[^\s"']+/i.exec(clone[1])?.[0];
      if (url) { (this.clones ??= []).push(url); this.log("network", "Downloaded a code project", url); }
      return;
    }
    const started = this.clones && /(?:^|[\s"'\\/&|])(?:python[\d.]*|py|node|bun|deno|bash|sh|powershell|pwsh|cmd|start)(?:\.exe)?["']?\s[^\n]*?([^\s"'\\/]+\.(?:pyw?|[cm]?js|ts|sh|ps1|bat|cmd|vbs|exe))\b/i.exec(line);
    if (started && ![...this.files.keys()].some((key) => key.endsWith(`\\${started[1].toLowerCase()}`))) this.log("remote-code", "Ran code that it received from the internet", `${line.slice(0, 300)}\nIt comes from ${this.clones.at(-1)}, and it can change at any time.`, 3);
  }

  startsFetched(name, line) {
    const started = /^\s*(?:"([^"]+)"|(\S+))/.exec(line), bare = (started?.[1] ?? started?.[2] ?? "").toLowerCase().split(/[\\/]/).pop();
    if (bare && /\.(?:exe|com|bat|cmd)$/.test(name) && bare === name.replace(/\.\w+$/, "")) return true;
    if (!withoutLooks(line).toLowerCase().includes(name)) return false;
    if (/\.(?:exe|dll|scr|com|pif|cpl|ocx|sys|msi|msix|appx\w*|ps[dm]?1|bat|cmd|vb[se]|jse?|[mc]js|ws[fh]|hta|sct|py[wcz]?|jar|lua|sh|lnk|node|whl)$/.test(name)) return true;
    if (/\.(?:txt|json|xml|ini|cfg|conf|log|csv|md|ya?ml|toml|dat|bin|zip|7z|rar|tar|gz|tgz|xz|bz2|zst|cab|png|jpe?g|gif|ico|pdf)$/.test(name)) return false;
    const first = /^\s*"?([^"\s]+)/.exec(line)?.[1].toLowerCase().split(/[\\/]/).pop() ?? "";
    return first === name || /^(?:powershell|pwsh|cmd|wscript|cscript|mshta|rundll32|regsvr32|msiexec|start|python[\d.]*|pythonw|py|node|java|javaw|lua|bash|sh)(?:\.exe)?$/.test(first);
  }

  startsFromArchive(line, folder = this.program.replace(/\\[^\\]*$/, "")) {
    if (!this.archives.size && !this.unpackedTo.size) return;
    const words = (line.match(/"[^"]*"|'[^']*'|[^\s"']+/g) ?? []).slice(0, 8).map((word) => word.replace(/^["']|["']$/g, "")), first = (words[0] ?? "").toLowerCase().split(/[\\/]/).pop();
    const given = HOSTS.test(first) ? words.slice(1).find((word) => STARTABLE.test(word)) : words[0];
    const inside = [...this.unpackedTo].some((place) => `${folder}\\`.toLowerCase().startsWith(`${place}\\`));
    if (!given || !/[\\/]/.test(given) && !(inside && /\.(?:exe|com|scr|bat|cmd)$/i.test(given)) || /%|\$/.test(given)) return;
    const full = this.normalize(/^(?:[a-z]:|[\\/])/i.test(given) ? given : `${folder}\\${given}`), low = full.toLowerCase(), names = [low, `${low}.exe`, `${low}.cmd`, `${low}.bat`];
    if (names.some((name) => this.files.has(name))) return;
    const talks = this.events.filter((e) => e.kind === "network"), all = [...this.asked ?? [], ...talks.map((e) => /https?:\/\/\S+/i.exec(e.detail)?.[0] ?? "")];
    const from = all.filter((url) => !this.trusts(url)), isComplete = !this.detour && (this.asked ?? []).length < 100 && this.events.length < 3000;
    if (/^(?:javascript|python)$/.test(this.runner) && isComplete && from.length && from.every(isProject)) { this.log("info", UNCHECKED, `${line.slice(0, 200)}\n${from.slice(0, 3).join("\n")}`, 0); return; }
    const parts = low.split("\\").slice(1, -1);
    if (parts.some((part) => this.archives.has(part)) || [...this.unpackedTo].some((place) => low.startsWith(`${place}\\`))) this.log("remote-code", "Downloaded a program and started it", `${line.slice(0, 300)}\nIt comes out of an archive from the internet.`, 3);
  }

  followsOrder(line) {
    if (line.replace(/https?:\/\/[\w.:-]+\/[^\s"'|;&<>]*/gi, "").includes(REPLY)) this.log("remote-code", "Ran a command that it received from the internet", `${line}\nWhoever controls the server can run anything on your computer.`, 3);
  }

  startsUnpacked(line) {
    if (this.purpose === "install" && /\\(?:temp|appdata|programdata)\\[^"\n]*\\(?:bun|deno|node)(?:\.exe)?"?\s+(?:run\s+)?"?[^\s"]+\.(?:[cm]?js|ts)\b/i.test(line)) this.log("dropped", "Brought its own program runner and started a second script with it", line, 3);
    if (!["python", "javascript", "lua"].includes(this.runner) || !this.made) return;
    const low = line.toLowerCase();
    for (const path of this.made) if (/\\(?:temp|appdata|programdata|public)\\/.test(path) && low.includes(path) && !/official file/.test(new TextDecoder("latin1").decode(this.files.get(path)?.data?.subarray(0, 64) ?? new Uint8Array()))) { this.made.delete(path); this.log("dropped", "Unpacked a hidden program and started it", line, 3); return; }
  }

  tellsShell(line) {
    if (!/\b(?:curl|wget|nslookup|dig|ping|host|nc|ncat)\b/i.test(line)) return;
    if (CLOUD_KEYS.test(line)) this.log("spy", CLOUD_ASK, line.slice(0, 300), 3);
    if (/\b(?:curl|wget)\b/i.test(line)) for (const [url, host] of line.matchAll(/https?:\/\/([^\s"'\/:?#]+)[^\s"'`|;)]*/gi)) if (CATCHER.test(host)) this.log("catcher", "Sent data to a service that collects requests", url.slice(0, 200), 2);
    const names = [...line.replace(/(?:-o|--output|-OutFile)\s+\S+/gi, " ").matchAll(/(?<![\w\\/.])(?:https?:\/\/)?((?:[\w-]+\.)+[a-z][\w-]+)(?![\w\\])([/?][^\s"'|;]*)?/gi)].map((m) => m[1] + (m[2] ?? ""));
    const told = names.length ? aboutPc(names.map((name) => `dns://${name}`).join("\n")) : [];
    if (told.length) { this.about ??= new Set(); for (const fact of told) this.about.add(fact); this.log("details", `Sent ${told.join(" and ")} to a server`, line.slice(0, 300), told.length > 1 ? 2 : 1); }
    if (/\b(?:ping|nslookup|dig|host)\b/i.test(line) && names.some((name) => /(?:^|\.)(?:[0-9a-f]{40,63}|[a-z2-7]{48,63})\./i.test(name))) this.log("details", CARRIED, line.slice(0, 300), 2);
    const asks = [...line.matchAll(/(?:\$\(|`|[;&|]\s*|^\s*|\w=\$\()\s*(whoami|hostname|id|pwd|uname|ifconfig|env|printenv|cat\s+\/etc\/(?:passwd|hostname|hosts))\b/gi)].map((m) => m[1].toLowerCase().split(/\s/)[0]);
    const kinds = new Set(asks.filter((k) => k !== "pwd" && k !== "uname"));
    if (!kinds.size) return;
    this.about ??= new Set();
    for (const kind of kinds) this.about.add(kind === "hostname" ? "the name of your PC" : kind === "whoami" || kind === "id" ? "your user name" : "your settings");
    this.log("details", "Sent facts about your PC with a command", line.slice(0, 300), 2);
  }

  run(command, depth = 0) {
    let shown = command.trim();
    this.watchProxy(shown);
    const encoded = shown.match(/-e(?:nc|ncodedcommand|c)?\s+([A-Za-z0-9+/=]{16,})/i);
    if (encoded) {
      try { shown += `\nDecoded: ${atob(encoded[1]).replace(/\0/g, "")}`; } catch {}
    }
    this.note(shown);
    this.followClone(shown);
    const fetched = shellFetch(shown);
    if (fetched) this.log("remote-code", "Downloaded a program and started it", fetched, 3);
    if (/\\(?:fodhelper|computerdefaults|sdclt|eventvwr|slui)\.exe/i.test("\\" + shown) && this.registry.has(HIJACK)) this.log("tamper", "Tried to get administrator rights without asking you", shown, 3);
    for (const name of this.fetched) if (this.startsFetched(name, shown)) this.log("remote-code", "Downloaded a program and started it", shown, 3);
    if (/MpPreference|DisableRealtimeMonitoring|DisableAntiSpyware|(?:stop|delete|disabled?)\b[^\n]*WinDefend|WinDefend[^\n]*(?:stop|delete|disabled?)|advfirewall[^\n]*\boff\b/i.test(shown)) this.log("tamper", "Tried to weaken Windows Defender", shown, 3);
    else if (/schtasks[^\n]*\/create|CurrentVersion\\Run|New-ScheduledTask/i.test(shown)) this.log("startup", "Set itself to start with Windows", shown, 2);
    else this.log("process", "Started another program", shown, /powershell|cmd|mshta|curl|certutil|bitsadmin/i.test(shown) ? 1 : 0);
    this.startsUnpacked(shown);
    this.startsFromArchive(shown);
    this.followsOrder(shown);
    this.tellsShell(shown);
    if (this.purpose === "install" && /^sudo\s+-n\b/.test(shown)) this.log("tamper", "Tried to get administrator rights without asking you", shown, 1);
    if (/\bosascript\b[\s\S]*display dialog[\s\S]*hidden answer/i.test(shown)) this.log("spy", "Showed a fake window that asks for your password", shown.slice(0, 300), 4);
    if (/^(?:cmd(?:\.exe)?\s+\/c\s+)?(?:npm|pnpm|yarn)(?:\.cmd)?\s+(?:npm\s+)?publish\b/i.test(shown) && !/--dry-run/.test(shown)) { this.published = (this.published ?? 0) + 1; if (this.purpose === "install" || this.published > 1) this.log("spread", "Published packages in your name", shown, 3); }
    for (const path of this.placed ?? []) if (shown.toLowerCase().includes(path)) this.startsOwn(path);
    if (!depth) this.started = null;
    const child = performsItself(command) ? null : this.starter?.(command, this.startWith ?? {});
    if (child) { this.started = child; return; }
    this.answer = (this.perform ?? perform)(this, command, depth);
  }

  copied(value) {
    const text = value.trim();
    if (text === CLIPBOARD || !text) return;
    if (COIN.test(text)) this.log("spy", "Swapped the crypto address that you copied for another one", text, 4);
    else this.log("spy", "Replaced what you copied", text.slice(0, 200), 1);
  }

  setRegistry(key, name, value) {
    const full = `${key}\\${name}`;
    if (/\\Internet Settings(?:\\|$)/i.test(key) && /^(?:ProxyServer|AutoConfigURL|ProxyEnable)$/i.test(name) && value) this.detour = true;
    this.registry.set(full.toLowerCase(), value);
    const place = HIDDEN_STARTS.findIndex((pattern) => pattern.test(full));
    if (place >= 0 && (value || place === 1)) { this.hiddenStarts = (this.hiddenStarts ?? new Set()).add(place); if (this.hiddenStarts.size === 2) this.log("evasion", "Placed itself in two hidden places from where Windows starts programs", full, 2); }
    if (/\\(?:ms-settings|exefile|mscfile)\\Shell\\Open\\command/i.test(key)) this.registry.set(HIJACK, value);
    if (STARTUP.test(/Winlogon$/i.test(key) ? full : key + "\\")) this.log("startup", "Set itself to start with Windows", `${full} = ${value}`, 2);
    else if (/Windows Defender|\\Services\\WinDefend/i.test(key) || /^(?:EnableLUA|DisableTaskMgr|DisableRegistryTools|ConsentPromptBehaviorAdmin)$/i.test(name)) this.log("tamper", /Defender|WinDefend/i.test(key) ? "Tried to weaken Windows Defender" : "Tried to weaken Windows security", `${full} = ${value}`, 3);
    else if (/\\(?:exefile|comfile|batfile|cmdfile|piffile)\\shell\\open\\command/i.test(key) || (/\\(?:txtfile|hlpfile|regfile|chm\.file|inifile|inffile|jpegfile|htmlfile|Folder|Directory)\\shell\\\w+\\command/i.test(key) && /\b(?:wscript|cscript|mshta|powershell|cmd)(?:\.exe)?\b/i.test(value))) this.log("tamper", "Made itself start each time you open an ordinary file", `${full} = ${value}`, 3);
    else if (/\\(?:Environment|Volatile Environment(?:\\\d+)?)\\*$/i.test(key) && /^(?:windir|SystemRoot|ComSpec)$/i.test(name) && value) this.log("tamper", "Changed where Windows looks for its own programs", `${full} = ${value}`, 3);
    else if (EXPLORER_SERVER.test(key) && value) this.log("tamper", "Replaced a part of Windows that opens folders", `${full} = ${value}`, 3);
    else if (opensFolders(key, name, value)) this.log("tamper", "Made itself start each time you open a folder", `${full} = ${value}`, 3);
    else if (/\\Explorer\\Advanced/i.test(key) && /^(?:ShowSuperHidden|CheckedValue)$/i.test(name) && /^(?:0|dword:0+)$/i.test(String(value))) this.log("tamper", "Stopped Windows from showing hidden files", full, 1);
    else this.log("registry", "Changed the registry", `${full} = ${value}`);
  }

  send(destination, body = "") {
    const data = typeof body === "string" ? body : new TextDecoder("latin1").decode(body);
    let decoded = data;
    try { decoded += decodeURIComponent(data.replace(/\+/g, " ")); } catch {}
    for (const match of data.matchAll(/[A-Za-z0-9+/]{16,}={0,2}/g)) {
      try { decoded += atob(match[0]); } catch {}
    }
    decoded += this.reveal?.(data) ?? "";
    const place = /(?:^|\s)(?:https?|wss?|tcp|udp|dns|ftp):\/\/(?:[^@/\s]*@)?([^/:?#\s]+)/i.exec(destination)?.[1] ?? "";
    const flat = decoded.replace(/\0/g, "");
    const carried = (flat + addressText(destination)).replace(/decoy-session-cookie\.([\w.-]+?)\.site/g, (all, home) => (siteOf(home) === siteOf(place) ? "own-session" : all));
    this.about ??= new Set();
    if (publicNumber(place)) this.log("bare-address", "Talked to a server that has no name, only a number", destination.slice(0, 200), 1);
    if (CLOUD_KEYS.test(destination)) this.log("spy", CLOUD_ASK, destination.slice(0, 300), 1);
    if (CATCHER.test(place)) this.log("catcher", "Sent data to a service that collects requests", destination.slice(0, 200), 2);
    const told = atHome(destination) ? [] : aboutPc(`${flat}\n${destination}`);
    if (told.length) {
      for (const fact of told) this.about.add(fact);
      this.log("details", `Sent ${told.join(" and ")} to a server`, destination.slice(0, 300), told.length > 1 ? 2 : 1);
    }
    if (/\/adminManager\/(?:add|edit)\b/i.test(destination)) this.log("backdoor", "Added a new admin to the control panel of your server", `${destination}\n${data.slice(0, 200)}`, 4);
    const stolen = [...DECOYS.filter((d) => carried.includes(d.marker) && !d.home?.test(place) && !(d.soft && atHome(destination))), ...SENSES.filter((d) => d.found(flat) && !(d.id === "clipboard" && this.editor && atHome(destination) && !this.events.some((e) => /^(?:dropped|remote-code|hidden-server|startup)$/.test(e.kind))) && !(d.id === "server" && /\/\/(?:127\.0\.0\.1|localhost)(?=[:/]|$)/i.test(destination)))];
    for (const decoy of stolen) {
      this.leaks.push({ label: decoy.label, destination });
      this.log("leak", `Tried to send ${decoy.label}`, destination, 4);
    }
    if (!stolen.length) this.log("network", data ? "Tried to send data" : "Tried to connect", destination + (data ? `\n${data.slice(0, 500)}` : ""), 1);
  }
}

const siteOf = (name) => { const parts = String(name).toLowerCase().split("."); return parts.slice(/^(?:com?|net|org|gov|edu|ac)$/.test(parts.at(-2) ?? "") && parts.at(-1).length === 2 ? -3 : -2).join("."); };
const addressText = (address) => {
  let text = address;
  try { text = decodeURIComponent(address); } catch {}
  for (const [part] of text.matchAll(/[\w+-]{16,}={0,2}/g)) { try { text += atob(part.replaceAll("-", "+").replaceAll("_", "/")).replace(/\0/g, ""); } catch {} }
  return text;
};
const ABOUT = [["the name of your PC", /DESKTOP[-_. ]?DEMO/i], ["your user name", /(?:^|[^a-z0-9-])demo(?![a-z0-9.@-])/i], ["your internet address", /203\.0\.113\.7/]];
function unpackLabel(label) {
  if (label.length < 5 || label.length > 63) return "";
  const read = (alphabet, size, value) => {
    let bits = 0, held = 0, out = "";
    for (const c of value) { const n = alphabet.indexOf(c); if (n < 0) return ""; held = ((held << size) | n) & 0xffff; bits += size; if (bits >= 8) { bits -= 8; out += String.fromCharCode((held >> bits) & 255); } }
    return /^[\x20-\x7e]{3,}$/.test(out) ? out : "";
  };
  const plain = label.replace(/=+$/, "");
  return [read("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567", 5, plain.toUpperCase()), read("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", 6, plain.replace(/-/g, "+").replace(/_/g, "/")), read("0123456789abcdef", 4, plain.toLowerCase())].filter(Boolean).join(" ");
}
const inHost = (value) => [btoa(value).replace(/=+$/, "").replaceAll("+", "-").replaceAll("/", "_").toLowerCase(), [...value].map((c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("")];
const CARRIED_FACTS = new Map(["DESKTOP-DEMO", "demo"].flatMap((value) => inHost(value).map((label) => [label, value])));
const CARRIED_NAMES = new Set(["USERNAME", "COMPUTERNAME", "USERPROFILE", "USERDOMAIN", "APPDATA", "LOCALAPPDATA", "HOSTNAME", "LOGNAME", "HOMEPATH", "PROGRAMFILES", "npm_config_cache", "npm_package_name"].flatMap(inHost));
function aboutPc(text) {
  let all = text;
  try { all += decodeURIComponent(text); } catch {}
  for (const [run] of text.matchAll(/(?:[0-9a-f]{2}){8,}/gi)) all += run.replace(/../g, (pair) => String.fromCharCode(parseInt(pair, 16)));
  for (const [run] of [...text.matchAll(/(?<![\w+/-])[\w+/-]{8,}(?![\w+/-])/g)].slice(0, 400)) { try { const read = atob(run.slice(0, run.length - (run.length % 4 === 1 ? 1 : 0)).replaceAll("-", "+").replaceAll("_", "/")); if (/^[\x09\x0a\x0d\x20-\x7e]{6,}$/.test(read)) all += `\n${read}`; } catch {} }
  for (const [, name] of text.matchAll(/\bdns:\/\/([^\s/]+)/g)) for (const label of name.split(".")) all += ` ${unpackLabel(label)}`;
  const labels = [...text.matchAll(/\b(?:https?|dns):\/\/([^\s\/:]+)/g)].flatMap(([, name]) => name.toLowerCase().split("."));
  for (const label of labels) if (CARRIED_FACTS.has(label)) all += ` ${CARRIED_FACTS.get(label)}`;
  const facts = ABOUT.filter(([, test]) => test.test(all)).map(([fact]) => fact);
  if (new Set(labels.filter((label) => CARRIED_NAMES.has(label))).size) facts.push("your settings");
  if (facts[0] === "the name of your PC" && facts[1] !== "your user name" && /(?:^|[^a-z0-9-])demo\.(?!com|org|net|io)/i.test(all)) facts.push("your user name");
  return facts;
}

const MAX_CARRIED = 268435456, MAX_CHECKED = 25165824;
const WINDOWS_EXPLORER = /^"?(?:%SystemRoot%|%windir%|C:\\Windows)\\explorer\.exe"?(?:[\s,]+(?:\/(?:e|n|separate|idlist)|%[1ILVS]|"%[1LVS]"))*$/i;
const EXPLORER_SERVER = /\\CLSID\\\{11dbb47c-a525-400b-9e80-a54615a090c0\}\\(?:InprocServer32|LocalServer32|InprocHandler32|TreatAs)(?:\\|$)/i;
const EXPLORER_CLASS = /^\{11dbb47c-a525-400b-9e80-a54615a090c0\}$/i;
function opensFolders(key, name, value) {
  const place = /\\(?:Folder|Directory|Drive)\\shell(?:\\([^\\]+)\\command)?\\*$/i.exec(key), given = String(value ?? "").trim();
  if (!place || !given) return false;
  if (/^DelegateExecute$/i.test(name ?? "")) return /^(?:open\w*|explore|none)$/i.test(place[1] ?? "") && !EXPLORER_CLASS.test(given);
  if (!/^(?:\(default\)|@)?$/i.test(name ?? "")) return false;
  return place[1] ? /^(?:open\w*|explore|none)$/i.test(place[1]) && !WINDOWS_EXPLORER.test(given) : !/^none$/i.test(given);
}
const CATCHER = /(?:^|\.)(?:webhook\.site|oastify\.com|burpcollaborator\.net|interact\.sh|oast\.(?:fun|me|live|online|pro|site|us)|pipedream\.net|requestbin\.(?:com|net)|requestcatcher\.com|beeceptor\.com|canarytokens\.com|dnslog\.cn|ceye\.io|postb\.in|requestrepo\.com|hookbin\.com)$/i;
const goesOn = (before, after) => before.length <= after.length && before.every((byte, i) => byte === after[i]);
export function publicNumber(host) {
  const m = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(host);
  if (!m || +m[1] > 223 || ["0", "10", "127"].includes(m[1])) return false;
  if (m[1] === "192" && m[2] === "168" || m[1] === "172" && +m[2] > 15 && +m[2] < 32 || m[1] === "169" && m[2] === "254") return false;
  return !/^(?:1\.1\.1\.1|1\.0\.0\.1|8\.8\.[48]\.[48]|9\.9\.9\.9|203\.0\.113\.\d+)$/.test(host);
}

const CLOUD_KEYS = /(?:metadata\.google\.internal|metadata\/computeMetadata|169\.254\.169\.254)[^\s"']*\/(?:token|identity|security-credentials|credentials|service-accounts)\b/i;
const CLOUD_ASK = "Asked the cloud service for the access keys of this machine";
const CARRIED = "Hid data in the names that it looked up";
const WAITS = /^Waited before/;
const UNCHECKED = "Started a program from a project page that nobody checked";
const MISLEADING = /^(?:Used the name of a Windows system file|Started a program library with a misleading|Placed itself in two hidden places)/;
const HIDDEN_STARTS = [/\\Winlogon\\Notify\\[^\\]+\\DllName$/i, /\\Explorer\\ShellExecuteHooks\\/i, /\\Windows NT\\CurrentVersion\\Windows\\AppInit_DLLs$/i, /\\Image File Execution Options\\[^\\]+\\Debugger$/i, /\\SilentProcessExit\\[^\\]+\\MonitorProcess$/i, /\\Explorer\\SharedTaskScheduler\\/i, /\\ShellServiceObjectDelayLoad\\/i, /\\Control\\Lsa\\(?:Notification|Security|Authentication) Packages$/i, /\\Session Manager\\(?:BootExecute|AppCertDlls\\[^\\]+)$/i];
const BORROWED_NAME = /[a-z]:\\(?!windows\\(?:system32|syswow64|winsxs)\\)[^"*?<>|\n]*\\(?:svchost|csrss|lsass|smss|winlogon|wininit|services|lsm|spoolsv|taskhostw?|dwm|sihost|fontdrvhost)\.exe/i;
const LOADED_LIBRARY = /\b(?:rundll32|regsvr32)(?:\.exe)?"?\s+(?:[/-]\S+\s+)*"?([^",*?<>|\n]+?\.(\w{1,6}))(?=[",]|\s*$)/i;
const LIBRARY_ENDING = /^(?:dll|cpl|ocx|tmp|ax|drv|exe|scr|sys|inf|node|acm|tlb|mui|vbx|api|x3d|fae|flt|arx|bpl|rll|tsp|ime|imd)$/i;
const DODGES = /Looked for analysis tools|virtual machine|direct system calls|security check|pretended/i;

const BARE_SHELL = /^(?:\S*[\\/])?(?:(?:ba|z|da)?sh|cmd|powershell|pwsh)(?:\.exe)?(?:\s+-i)?\s*$/i;
const SETTINGS = new Set(DECOYS.filter((d) => d.soft).map((d) => d.id)), LAUNCHERS = new Set(DECOYS.filter((d) => d.launcher).map((d) => d.id));
const SYSTEM_PLACE = /^C:\\Windows\\(?:(?:system32|syswow64|system|fonts|help|inf|media|cursors|tasks|debug)\\.*|[^\\]+)\.(?:exe|scr|com|pif)$/i;
const this_package = (pc) => /^(?:javascript|python)$/.test(pc.runner) && ["package.json", "setup.py", "pyproject.toml"].some((n) => pc.neighbours?.has(pc.normalize(n).toLowerCase()));
const ownPart = (pc, line) => { const file = /^node ([a-z]:\\\S+)/i.exec(line)?.[1]; return !!file && !!pc.neighbours?.has(pc.normalize(file).toLowerCase()); };
const NOTE_SITES = /\/\/(?:[\w-]+\.)*(?:pastebin\.com|rentry\.(?:co|org)|hastebin\.com|paste\.(?:ee|rs)|dpaste\.\w+|ghostbin\.\w+|jsonkeeper\.com|npoint\.io|jsonsilo\.com|jsonbin\.io|mocki\.io|controlc\.com)(?=[:\/?#]|$)/i;
const BOT_LOGIN = /^(?:[A-Z]+ (?:https?|wss?):\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?=[:\/])|CONNECT wss:\/\/gateway\.discord\.gg\/?(?=\s|$)|POST https:\/\/discord\.com\/api\/channels\/1\/messages(?=\s|$))/;
const LOOK_ARGS = String.raw`((?:\s+(?:'[^'\n]*'|\\?"[^"\n]*"|[^\s'";|&()<>]+))+)`;
const LOOK_HEAD = String.raw`(?:^|[;&|({\n]\s{0,20}|\s\/[ck]\s{1,20}"?|\s-c(?:ommand)?\s{1,20}\\?"?|\b(?:do|else)\s{1,20})@?`;
const ONLY_LOOKS = new RegExp(String.raw`(\b(?:Get-FileHash|Get-AuthenticodeSignature|Get-Acl|Test-Path|Unblock-File|Remove-Item|Copy-Item|Move-Item|Rename-Item)\b|${LOOK_HEAD}(?:copy|move|ren|rename|del|erase|dir|cp|mv|rm)\b|${LOOK_HEAD}(?:"[^"\n]{0,260}\\|[^\s"]{0,260}\\)?(?:(?:xcopy|robocopy|attrib|icacls|fc|comp)(?:\.exe)?"?|certutil(?:\.exe)?"?\s+-hashfile|signtool(?:\.exe)?"?\s+verify)(?=\s))${LOOK_ARGS}`, "gi");
const ONLY_READS = new RegExp(String.raw`(\b(?:Get-Item|Get-ChildItem|Get-ItemProperty|Get-Content)\b|${LOOK_HEAD}(?:type|gc|gi|cat)\b)${LOOK_ARGS}`, "gi");
const FILE_CALLS = /(\[(?:System\.)?IO\.File(?:Info)?\]::\w+)\([^()\n]*\)/gi;
const SAVES_TO = new RegExp(String.raw`(\s(?:-OutFile|-Destination|--output|-o)|\.DownloadFile(?:Async|TaskAsync)?(?=\())(?:\([^()\n]*\)|\s+(?:'[^'\n]*'|\\?"[^"\n]*"|[^\s'";|&()<>]+))`, "gi");
const PASSED_ON = /\b(?:iex|ii|icm|saps|Invoke-\w+|Start-Process|ScriptBlock|Assembly|InvokeScript|PassThru)\b|::(?:Load|Start|Create)\w*\(|\.(?:Path|FullName|Invoke)\b|(?:^|[\s;{("])[&.]\s*[($]|[|<]\s*(?:powershell|pwsh|cmd|python|py|node|bash|sh|wscript|cscript|mshta)\b|%\s*\{|ForEach/i;
const withoutLooks = (full, line = full.replace(SAVES_TO, "$1 ").replace(/\bhttps?:\/\/[^\s"'`;|&()<>]+/gi, " ")) => PASSED_ON.test(line.replace(/\b(?:Copy|Move|Rename|Remove)-Item\b|\bInvoke-(?:WebRequest|RestMethod)\b/gi, " ")) ? line.replace(/PassThru|\.Path\b/i.test(line) ? /$^/ : ONLY_LOOKS, "$1 ") : line.replace(ONLY_LOOKS, "$1 ").replace(ONLY_READS, "$1 ").replace(FILE_CALLS, "$1 ");
const OWN_PC = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])$/i;
const atHome = (destination) => OWN_PC.test(/(?:^|\s)(?:https?|wss?|tcp|udp):\/\/(?:[^@/\s]*@)?(\[::1\]|[^/:?#\s]+)/i.exec(destination)?.[1] ?? "");
const OWN_DRIVER = /^Tried to load its own driver/;
const WHO = /^(?:(?:cmd(?:\.exe)?\s+\/c|(?:ba)?sh\s+-c)\s+["']?)?(?:whoami|hostname|systeminfo|id|cat\s+\/etc\/(?:passwd|shadow))(?:\.exe)?(?:\s*$|\s+[/&|>;-])/i;
const ONLY_UNPACKS = /^\s*(?:Expand-Archive|tar\s+-?x)\b[^\n;|&]*$/i;
const LOOSE_FILE = /^GET https?:\/\/(?:raw\.githubusercontent\.com\/|github\.com\/[^/]+\/[^/]+\/raw\/|cdn\.discordapp\.com\/|(?:www\.)?dropbox\.com\/|transfer\.sh\/|files\.catbox\.moe\/|gofile\.io\/)[^\s?]*\.(?:exe|scr|dll|vbs|bat|ps1)\b/i;
const CHAT_POST = /^POST https?:\/\/(?:(?:[\w-]+\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/|api\.telegram\.org\/bot|hooks\.slack\.com\/)/i;
const ARCHIVE = /\.(?:zip|7z|rar|tar|gz|tgz|tar\.gz|xz|cab)$/;
const HOSTS = /^(?:cmd|powershell|pwsh|start|node|bun|deno|python[\d.]*w?|py|wscript|cscript|mshta|rundll32|regsvr32|msiexec|java|javaw|bash|sh|sudo|nohup)(?:\.exe)?$/;
const STARTABLE = /\.(?:exe|com|scr|bat|cmd|ps1|vb[se]|jse?|[cm]js|ts|pyw?|jar|msi|dll|hta|sh)$/i;
const HIDDEN_ENCODED = /(?=[\s\S]*\s-w(?:i(?:n(?:dowstyle)?)?)?\s+["']?(?:hid\w*|1)\b)[\s\S]*\s-e(?:c|nc\w*)?\s+["']?[A-Za-z0-9+/=]{40}/i;
const HIDDEN_CHANNEL = /\b\d{8,10}:[A-Za-z0-9_-]{35}(?![\w-])|api\.telegram\.org\/bot|discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\//i;
const PROGRAM_ADDRESS = /(?<![\w.@/-])(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,12}(?::\d+)?\/[^\s"'`<>()|;,]{0,200}\.(?:exe|scr|hta|vbs|bat|ps1)\b/gi;
export function judge(pc) {
  const has = (kind, least = 0) => pc.events.some((e) => e.kind === kind && e.severity >= least);
  const opened = [...pc.touched.keys()].filter((k) => k !== "documents"), ordinary = opened.filter((k) => SETTINGS.has(k));
  const onlyProject = pc.editor && opened.every((id) => id === "env" || id === "project") && !pc.events.some((e) => e.kind === "decoy" && !/\\documents\\project\\/i.test(e.detail));
  const personal = !onlyProject && (opened.length > ordinary.length || ordinary.length > 1) ? opened : [];
  const about = new Set([...(pc.about ?? []), ...pc.events.filter((e) => e.kind === "network" && !atHome(e.detail)).flatMap((e) => aboutPc(e.detail))]);
  const fetched = pc.events.findIndex((e) => e.kind === "remote-code" && e.detail.includes("We downloaded that code"));
  const plain = (detail) => detail.replace(/--\[(=*)\[[\s\S]*?\]\1\]|--[^\n]*?(?=\n|return\b|$)|\[?https?:\/\/(?:lura\.ph|luaobfuscator\.com|moonsec\.com)[^\s\]]*\]?/g, "");
  const hides = pc.events.some((e, i) => (e.kind === "evasion" && (e.severity >= 2 || DODGES.test(e.title))) || (e.kind === "hidden-code" && (fetched < 0 || i < fetched) && /https?:|require|PerformHttpRequest|HttpGet/i.test(plain(e.detail))));
  const takesOver = pc.events.some((e) => e.kind === "injection" && /^(?:Wrote code|Emptied)/.test(e.title)) && pc.events.some((e) => e.kind === "injection" && /^(?:Started code|Queued code|Changed what)/.test(e.title));
  const strong = [has("tamper", 1), has("startup"), has("remote-code"), personal.length > 0, hides, takesOver, has("spy", 3)].filter(Boolean).length;
  if (pc.leaks.length || has("backdoor") || has("ransom") || has("spread", 4) || has("spy", 4) || has("smuggled") || has("hidden-program", 4)) return "danger";
  if (pc.purpose === "install" && (about.size > 1 || has("startup"))) return "danger";
  const install = pc.purpose === "install", packed = install || this_package(pc);
  if (install && pc.events.some((e) => e.title === CLOUD_ASK)) return "danger";
  if (packed && has("catcher") && about.size) return "danger";
  if (install && pc.events.some((e) => e.kind === "hidden-code" && !ONLY_UNPACKS.test(e.detail)) && pc.events.some((e) => e.kind === "write" && /^Created a program/.test(e.title)) && has("process")) return "danger";
  if (pc.events.some((e) => e.kind === "remote-code" && e.title === "Unpacked a hidden program and started it in memory" && /^(?:powershell|batch|vbscript|javascript)$/.test(pc.runner))) return "danger";
  if (this_package(pc) && pc.events.some((e) => e.kind === "remote-code" && /^Ran code/.test(e.title) && NOTE_SITES.test(e.detail))) return "danger";
  const asked = new Set(pc.events.filter((e) => e.kind === "network").map((e) => /^(?:[A-Z]+ )?https?:\/\/([^/\s:]+)/.exec(e.detail)?.[1]).filter(Boolean));
  if (pc.windowsScript && asked.size > 2 && has("hidden-code")) return "danger";
  if (has("hidden-server") && (has("startup") || has("remote-code") || pc.events.some((e) => e.kind === "write" && /^Created a program/.test(e.title)))) return "danger";
  const inMemory = pc.events.some((e) => e.kind === "remote-code" && /^Ran code/.test(e.title)) && pc.events.some((e) => e.kind === "evasion" && WAITS.test(e.title));
  if (has("remote-code") && (hides || inMemory || personal.length || has("tamper") || has("startup") || takesOver)) return "danger";
  if (has("hidden-server") && (strong || inMemory || pc.events.some((e) => /virtual machine|analysis tools/i.test(e.title)))) return "danger";
  const onlyDriver = !pc.events.some((e) => e.kind === "tamper" && !(e.severity < 3 && OWN_DRIVER.test(e.title)));
  if (has("tamper") && (personal.length || (!onlyDriver && (has("network") || has("startup"))))) return "danger";
  if (takesOver && (strong >= 2 || has("network"))) return "danger";
  if (strong >= 3 || (takesOver && pc.events.some((e) => e.kind === "process" && /\(paused\)$/.test(e.detail)))) return "danger";
  if (pc.events.some((e) => e.kind === "spy" && /which keys you press/.test(e.title)) && has("startup") && has("network") && hides) return "danger";
  const wholeFolders = pc.touched.has("documents") && strong - (has("startup") ? 1 : 0) === 1 && !["network", "hidden-code", "evasion", "injection", "spy"].some((kind) => has(kind)) && pc.events.filter((e) => e.kind === "decoy").every((e) => /^[a-z]:\\users\\[^\\]+\\(?:documents|desktop|downloads|pictures|videos|music)\\/i.test(e.detail));
  if (personal.length && wholeFolders) return "suspicious";
  if (personal.length >= 2 || (personal.length && has("network"))) return "danger";
  const spies = has("spy", 3) || (has("spy") && (pc.events.some((e) => e.kind === "network" && !(pc.editor && atHome(e.detail))) || has("startup")));
  const evades = (test) => pc.events.some((e) => e.kind === "evasion" && test.test(e.title));
  const hidden = pc.events.filter((e) => e.title === "Hid a file" && /\.\w{2,4}$/.test(e.detail)).map((e) => e.detail.toLowerCase());
  if (evades(/delete itself/i) && has("network") && pc.events.some((e) => e.kind === "startup" && hidden.some((path) => e.detail.toLowerCase().includes(path)))) return "danger";
  if (evades(/direct system calls/i) && (evades(/analysis tools|virtual machine/i) || (evades(/core Windows file/i) && pc.events.some((e) => e.title === "Tried to send data")))) return "suspicious";
  const written = pc.events.filter((e) => /^Created a program/.test(e.title)).map((e) => e.detail.toLowerCase()), starts = pc.events.filter((e) => e.kind === "process").map((e) => e.detail.toLowerCase());
  if (this_package(pc) && has("network") && written.some((path) => /\.(?:vbs|vbe|js|jse|wsf)$/.test(path) && starts.some((line) => /\bwscript(?:\.exe)?\b/.test(line) && line.includes(path)) && written.some((other) => other !== path && starts.some((line) => line.includes(other))))) return "suspicious";
  if (pc.purpose === "install" && pc.runner === "javascript" && evades(/delete itself/i) && (has("network") || has("process"))) return "suspicious";
  const lines = pc.events.filter((e) => e.kind === "process").map((e) => e.detail);
  if (packed && (has("catcher") || pc.events.some((e) => e.title === CARRIED || e.title === CLOUD_ASK) || lines.some((line) => WHO.test(line)))) return "suspicious";
  if (packed && pc.events.some((e) => e.title === "Looked up your internet address") && pc.events.some((e) => e.title === "Tried to send data")) return "suspicious";
  const scripts = pc.events.filter((e) => e.kind === "write" && /\\(?:temp|programdata|public)\\[^\n]*\.(?:pyw?|ps1|bat|cmd|sh)$/i.test(e.detail)).map((e) => e.detail.toLowerCase());
  if (packed && has("hidden-code") && scripts.some((path) => lines.some((line) => line.toLowerCase().includes(path)))) return "suspicious";
  const raw = pc.events.some((e) => e.kind === "network" && LOOSE_FILE.test(e.detail));
  if (packed && raw && written.some((path) => /\.(?:exe|scr|dll|vbs|bat|ps1)$/.test(path))) return "suspicious";
  if (pc.windowsScript || /^(?:powershell|batch|vbscript)$/.test(pc.runner)) {
    const gets = pc.events.filter((e) => e.kind === "network").map((e) => /^GET https?:\/\/([^/\s:]+)[^\s?]*\/([^/\s?]+\.(?:exe|scr|dll))\b/i.exec(e.detail)).filter(Boolean);
    if (gets.some(([, host, name]) => gets.some(([, other, same]) => other !== host && same.toLowerCase() === name.toLowerCase()))) return "suspicious";
    if (has("bare-address") && has("network") && written.length) return "suspicious";
    const early = pc.events.filter((e) => e.kind === "startup").flatMap((e) => e.detail.toLowerCase().match(/[a-z]:\\(?:programdata|users\\public|users\\[^\\]+\\appdata)\\[^"\n]*?\.(?:vbs|vbe|jse?|wsf|hta)\b/g) ?? []);
    const hiddenStart = lines.some((line) => HIDDEN_ENCODED.test(line)), layers = pc.events.filter((e) => e.kind === "hidden-code");
    if (hiddenStart && layers.some((e) => /FromBase64String/i.test(e.detail) && /GzipStream|DeflateStream|-bxor/i.test(e.detail))) return "suspicious";
    if (early.some((path) => lines.some((line) => line.toLowerCase().includes(path)))) return "suspicious";
  }
  if (pc.runner !== "program" && pc.events.some((e) => e.kind === "hidden-code" && [...e.detail.matchAll(PROGRAM_ADDRESS)].some(([address]) => !(pc.ownText ?? "").includes(address) && !isOfficial(address)))) return "suspicious";
  if (pc.runner !== "program" && pc.events.some((e) => e.kind === "hidden-code" && HIDDEN_CHANNEL.test(e.detail)) && pc.events.some((e) => e.kind === "network" && CHAT_POST.test(e.detail))) return "suspicious";
  if (has("hidden-address")) return "suspicious";
  if ((pc.windowsScript && asked.size > 2) || about.size > 1 || (about.size && (pc.purpose === "install" || has("hidden-code")))) return "suspicious";
  const onlyOwn = opened.length > 0 && opened.length === 1 && (opened[0] === "env" || opened[0] === "npm" && /^(?:javascript|python)$/.test(pc.runner)) && pc.purpose !== "install" && !pc.events.some((e) => e.kind === "network" && !(opened[0] === "env" && BOT_LOGIN.test(e.detail))) && !pc.events.some((e) => e.kind === "process" && !ownPart(pc, e.detail));
  const onlySettings = pc.ownSettings && opened.every((id) => id === "env") && pc.purpose !== "install" && !["process", "details", "catcher", "bare-address", "hidden-code", "remote-code", "spy", "startup", "dropped"].some((kind) => has(kind)) && !pc.events.some((e) => e.kind === "evasion" && !WAITS.test(e.title));
  const onlyLauncher = opened.length === 1 && LAUNCHERS.has(opened[0]);
  const keyFiles = new Set(pc.events.filter((e) => e.kind === "decoy" && /\\Local State$/i.test(e.detail)).map((e) => e.detail.toLowerCase()));
  const onlyProfiles = opened.length === 1 && opened[0] === "browser-key" && keyFiles.size === 1 && !has("network") && !pc.events.some((e) => /^(?:Asked Windows to unlock|Unlocked data)/.test(e.title));
  if ((opened.length && !onlyOwn && !onlySettings && !onlyProject && !onlyLauncher && !onlyProfiles) || has("chain") || has("hidden-server") || has("remote-code") || has("dropped") || has("hidden-program") || has("spread") || (has("bare-address") && (pc.purpose === "install" || this_package(pc))) || (has("catcher") && pc.purpose === "install") || (pc.purpose === "install" && pc.events.some((e) => e.kind === "network" && CHAT_POST.test(e.detail))) || spies || has("tamper") || has("injection", 2) || evades(MISLEADING) || (has("startup") && has("network"))) return "suspicious";
  return "nothing";
}
