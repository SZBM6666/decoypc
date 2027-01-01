const REPORT_VERSION = 1;
const ATTACK_VERSION = "20.2";
const ATTACK_NOTICE = "MITRE ATT&CK technique names and IDs: © 2026 The MITRE Corporation. This work is reproduced and distributed with the permission of The MITRE Corporation.";

const TACTICS = {
  "initial-access": "How it gets in",
  "execution": "How it runs",
  "persistence": "How it stays",
  "privilege-escalation": "How it gets more rights",
  "stealth": "How it hides",
  "defense-impairment": "How it weakens protection",
  "defense-evasion": "How it hides",
  "credential-access": "How it steals logins",
  "discovery": "What it checks about the computer",
  "lateral-movement": "How it spreads",
  "collection": "What it collects",
  "command-and-control": "How it talks to its server",
  "exfiltration": "How it sends data out",
  "impact": "What damage it does",
};

const TECHNIQUES = {
  "T1005": ["Data from Local System", "collection"],
  "T1010": ["Application Window Discovery", "discovery"],
  "T1016": ["System Network Configuration Discovery", "discovery"],
  "T1027": ["Obfuscated Files or Information", "stealth"],
  "T1027.001": ["Obfuscated Files or Information: Binary Padding", "stealth"],
  "T1027.009": ["Obfuscated Files or Information: Embedded Payloads", "stealth"],
  "T1027.010": ["Obfuscated Files or Information: Command Obfuscation", "stealth"],
  "T1027.012": ["Obfuscated Files or Information: LNK Icon Smuggling", "stealth"],
  "T1027.013": ["Obfuscated Files or Information: Encrypted/Encoded File", "stealth"],
  "T1033": ["System Owner/User Discovery", "discovery"],
  "T1036.002": ["Masquerading: Right-to-Left Override", "stealth"],
  "T1036.007": ["Masquerading: Double File Extension", "stealth"],
  "T1036.008": ["Masquerading: Masquerade File Type", "stealth"],
  "T1041": ["Exfiltration Over C2 Channel", "exfiltration"],
  "T1047": ["Windows Management Instrumentation", "execution"],
  "T1053.005": ["Scheduled Task/Job: Scheduled Task", "execution", "persistence", "privilege-escalation"],
  "T1055": ["Process Injection", "stealth", "privilege-escalation"],
  "T1055.003": ["Process Injection: Thread Execution Hijacking", "stealth", "privilege-escalation"],
  "T1055.004": ["Process Injection: Asynchronous Procedure Call", "stealth", "privilege-escalation"],
  "T1055.012": ["Process Injection: Process Hollowing", "stealth", "privilege-escalation"],
  "T1056.001": ["Input Capture: Keylogging", "collection", "credential-access"],
  "T1057": ["Process Discovery", "discovery"],
  "T1059.001": ["Command and Scripting Interpreter: PowerShell", "execution"],
  "T1059.003": ["Command and Scripting Interpreter: Windows Command Shell", "execution"],
  "T1059.005": ["Command and Scripting Interpreter: Visual Basic", "execution"],
  "T1070.004": ["Indicator Removal: File Deletion", "stealth"],
  "T1071.001": ["Application Layer Protocol: Web Protocols", "command-and-control"],
  "T1082": ["System Information Discovery", "discovery"],
  "T1083": ["File and Directory Discovery", "discovery"],
  "T1102.001": ["Web Service: Dead Drop Resolver", "command-and-control"],
  "T1105": ["Ingress Tool Transfer", "command-and-control"],
  "T1106": ["Native API", "execution"],
  "T1110.001": ["Brute Force: Password Guessing", "credential-access"],
  "T1112": ["Modify Registry", "defense-impairment", "persistence"],
  "T1113": ["Screen Capture", "collection"],
  "T1115": ["Clipboard Data", "collection"],
  "T1123": ["Audio Capture", "collection"],
  "T1134": ["Access Token Manipulation", "stealth", "privilege-escalation"],
  "T1136.001": ["Create Account: Local Account", "persistence"],
  "T1140": ["Deobfuscate/Decode Files or Information", "stealth"],
  "T1176.001": ["Software Extensions: Browser Extensions", "persistence"],
  "T1195.001": ["Supply Chain Compromise: Compromise Software Dependencies and Development Tools", "initial-access"],
  "T1197": ["BITS Jobs", "stealth", "persistence", "execution"],
  "T1203": ["Exploitation for Client Execution", "execution"],
  "T1204.002": ["User Execution: Malicious File", "execution"],
  "T1204.004": ["User Execution: Malicious Copy and Paste", "execution"],
  "T1218": ["System Binary Proxy Execution", "stealth"],
  "T1218.003": ["System Binary Proxy Execution: CMSTP", "stealth"],
  "T1218.005": ["System Binary Proxy Execution: Mshta", "stealth"],
  "T1218.010": ["System Binary Proxy Execution: Regsvr32", "stealth"],
  "T1218.011": ["System Binary Proxy Execution: Rundll32", "stealth"],
  "T1221": ["Template Injection", "stealth"],
  "T1406": ["Obfuscated Files or Information", "defense-evasion", "mobile"],
  "T1407": ["Download New Code at Runtime", "defense-evasion", "mobile"],
  "T1453": ["Abuse Accessibility Features", "collection", "credential-access", "mobile"],
  "T1480.002": ["Execution Guardrails: Mutual Exclusion", "stealth"],
  "T1486": ["Data Encrypted for Impact", "impact"],
  "T1489": ["Service Stop", "impact"],
  "T1491.001": ["Defacement: Internal Defacement", "impact"],
  "T1497.001": ["Virtualization/Sandbox Evasion: System Checks", "stealth", "discovery"],
  "T1518.001": ["Software Discovery: Security Software Discovery", "discovery"],
  "T1528": ["Steal Application Access Token", "credential-access"],
  "T1529": ["System Shutdown/Reboot", "impact"],
  "T1539": ["Steal Web Session Cookie", "credential-access"],
  "T1543.003": ["Create or Modify System Process: Windows Service", "persistence", "privilege-escalation"],
  "T1547.001": ["Boot or Logon Autostart Execution: Registry Run Keys / Startup Folder", "persistence", "privilege-escalation"],
  "T1547.004": ["Boot or Logon Autostart Execution: Winlogon Helper DLL", "persistence", "privilege-escalation"],
  "T1548.002": ["Abuse Elevation Control Mechanism: Bypass User Account Control", "privilege-escalation"],
  "T1552.004": ["Unsecured Credentials: Private Keys", "credential-access"],
  "T1555.003": ["Credentials from Password Stores: Credentials from Web Browsers", "credential-access"],
  "T1555.004": ["Credentials from Password Stores: Windows Credential Manager", "credential-access"],
  "T1559.002": ["Inter-Process Communication: Dynamic Data Exchange", "execution"],
  "T1564.001": ["Hide Artifacts: Hidden Files and Directories", "stealth"],
  "T1564.003": ["Hide Artifacts: Hidden Window", "stealth"],
  "T1567": ["Exfiltration Over Web Service", "exfiltration"],
  "T1567.002": ["Exfiltration Over Web Service: Exfiltration to Cloud Storage", "exfiltration"],
  "T1567.004": ["Exfiltration Over Web Service: Exfiltration Over Webhook", "exfiltration"],
  "T1571": ["Non-Standard Port", "command-and-control"],
  "T1614.001": ["System Location Discovery: System Language Discovery", "discovery"],
  "T1620": ["Reflective Code Loading", "stealth"],
  "T1622": ["Debugger Evasion", "stealth", "discovery"],
  "T1628.001": ["Hide Artifacts: Suppress Application Icon", "defense-evasion", "mobile"],
  "T1636.004": ["Protected User Data: SMS Messages", "collection", "mobile"],
  "T1655.001": ["Masquerading: Match Legitimate Name or Location", "defense-evasion", "mobile"],
  "T1657": ["Financial Theft", "impact"],
  "T1678": ["Delay Execution", "stealth"],
  "T1685": ["Disable or Modify Tools", "defense-impairment"],
  "T1685.005": ["Disable or Modify Tools: Clear Windows Event Logs", "defense-impairment"],
  "T1686": ["Disable or Modify System Firewall", "defense-impairment"],
};

const STATIC_TECHNIQUES = {
  "name-trick": ["T1036.002"], "package-carrier": ["T1027"], "disguised-script": ["T1036.008", "T1027.010"], "double-extension": ["T1036.007"], "locked-program": ["T1027.013"], "hidden-strings": ["T1027.013"], padding: ["T1027.001"], injection: ["T1055"],
  "archive-escape": ["T1547.001"], "install-hook": ["T1195.001", "T1105"], "defender-off": ["T1685"], "download-run": ["T1105"], "hidden-powershell": ["T1059.001", "T1027.010"], startup: ["T1547.001"],
  "chain-c2": ["T1102.001"], "vm-check": ["T1497.001"], "remote-eval": ["T1105"], "hidden-line": ["T1027"], "eval-decoded": ["T1140"], "scanner-off": ["T1685"],
  "media-loader": ["T1027.009", "T1036.008"], "data-loader": ["T1027.009"], "code-in-media": ["T1027.009", "T1036.008"], "text-behind-picture": ["T1027.003"], "hidden-names": ["T1027"], "remote-class": ["T1105"], "hidden-address": ["T1027.013"],
  "java-download-run": ["T1105"], "fake-locks": ["T1027"], "shortcut-padding": ["T1027.012"], "shortcut-disguise": ["T1036.008", "T1204.002"], "shortcut-remote": ["T1204.002", "T1105"],
  "session-sent": ["T1539"], "extension-cookies": ["T1176.001"], "extension-remote-code": ["T1176.001"], "extension-policy-off": ["T1176.001"], "extension-opens-every-page": ["T1176.001"], "hidden-command": ["T1027.010"], "script-program": ["T1027.009"],
  "paste-lure": ["T1204.004"], "macro-remote": ["T1059.005", "T1105"], "macro-runs": ["T1059.005", "T1204.002"], "remote-template": ["T1221"], "remote-object": ["T1203", "T1221"], "document-command": ["T1559.002"],
  "equation-object": ["T1203"], "embedded-program": ["T1027.009"], "pdf-launch": ["T1204.002"], "pdf-opens-file": ["T1204.002"], "image-hidden-program": ["T1564.001"], "install-hidden": ["T1195.001", "T1027"],
  "setup-download-run": ["T1195.001", "T1105"],
  "android-sms-bot": ["T1636.004"], "android-sms-out": ["T1636.004"], "android-fake-name": ["T1655.001"], "android-fake-system": ["T1655.001"], "android-fake-copy": ["T1655.001"], "android-hidden-code": ["T1406"],
  "android-carries-app": ["T1407"], "android-no-icon": ["T1628.001"], "android-borrowed-package": ["T1655.001"], "android-sms-first": ["T1636.004"], "android-hides-icon": ["T1628.001"], "android-control": ["T1453"], "android-loads-code": ["T1407"],
};

const TARGET_TECHNIQUES = { discord: "T1528", passwords: "T1555.003", firefox: "T1555.003", cookies: "T1539", wallets: "T1005", roblox: "T1539", minecraft: "T1528", telegram: "T1005", sms: "T1636.004", steam: "T1005" };
const CHANNEL_TECHNIQUES = { webhook: "T1567.004", "telegram-bot": "T1567", "file-drop": "T1567.002" };

const EVENT_TECHNIQUES = [
  [/^Started a program frozen|^Emptied another program/, "T1055.012"],
  [/^Queued code inside/, "T1055.004"],
  [/^Changed what another program will run/, "T1055.003"],
  [/^(?:Wrote code into|Started code inside|Reserved memory inside) another program/, "T1055"],
  [/^Read the memory of another program/, "T1005"],
  [/^Tried to switch off a Windows security|^Tried to weaken Windows/, "T1685"],
  [/^Erased the Windows event log/, "T1685.005"],
  [/^Tried to load its own driver/, "T1543.003"],
  [/^Tried to get administrator rights without/, "T1548.002"],
  [/^Tried to add a hidden user account/, "T1136.001"],
  [/^Asked for the right to look inside/, "T1134"],
  [/^Set itself to start with Windows$/, "T1053.005", /schtasks|scheduled ?task/i],
  [/^Set itself to start with Windows$/, "T1547.004", /\\Winlogon\\/i],
  [/^Set itself to start with Windows$|^Placed a file that starts with Windows/, "T1547.001"],
  [/^Installed a Windows service/, "T1543.003"],
  [/^Swapped the crypto address/, "T1657"],
  [/^Swapped the crypto address|^Replaced what you copied|^Read what you copied|^Read the clipboard/, "T1115"],
  [/^Started recording key|^Kept checking which key|^Saved the keys|^Started watching every key/, "T1056.001"],
  [/^Took a picture of the screen/, "T1113"],
  [/^Started recording from the microphone/, "T1123"],
  [/^Opened a second, invisible desktop/, "T1564.003"],
  [/^Tried a Windows password/, "T1110.001"],
  [/^Unlocked data that Windows protects|^Asked Windows to unlock saved browser/, "T1555.003"],
  [/^Opened your saved Windows passwords/, "T1555.004"],
  [/^Opened (?:saved browser|the key that unlocks|saved Firefox)/, "T1555.003"],
  [/^Opened browser cookies/, "T1539"],
  [/^Opened your (?:Discord|Minecraft) login/, "T1528"],
  [/^Opened your SSH key/, "T1552.004"],
  [/^Opened (?:a crypto wallet|your Telegram session|your Steam session|personal files)/, "T1005"],
  [/^Ran code that it received|^Downloaded a program and started/, "T1105"],
  [/^Ran code that was hidden in a file/, "T1027.009"],
  [/^Unpacked hidden code/, "T1140"],
  [/^Prepared memory for hidden code/, "T1620"],
  [/^Used direct system calls|^Started machine code from a Java/, "T1106"],
  [/^Checked if it is being analyzed/, "T1622"],
  [/^Looked for analysis tools|virtual machine/, "T1497.001"],
  [/^Waited before doing more/, "T1678"],
  [/^Tried to delete itself/, "T1070.004"],
  [/^Hid a (?:file|program)/, "T1564.001"],
  [/^Started a program through a side door/, "T1218"],
  [/^Used a name to avoid running twice/, "T1480.002"],
  [/^Scrambled or deleted/, "T1486"],
  [/^Tried to crash Windows|^Made Windows crash|^Tried to switch off or restart/, "T1529"],
  [/^Closed another program/, "T1489"],
  [/^Changed your desktop picture/, "T1491.001"],
  [/^Changed the registry/, "T1112"],
  [/^Listed running programs/, "T1057"],
  [/^Checked which antivirus/, "T1518.001"],
  [/^Listed the open windows|^Read which window/, "T1010"],
  [/^Read the user name/, "T1033"],
  [/^Read the network card address/, "T1016"],
  [/^Checked which language/, "T1614.001"],
  [/^Read the (?:computer name|unique ID|disk serial)|^Read details about the mainboard|^Asked Windows for details/, "T1082"],
  [/^Listed a folder/, "T1083"],
  [/^Tried to (?:connect|send data)$|^Started an encrypted connection/, "T1571", /:\/\/[^/]*:(?!80\b|443\b|8080\b|8443\b)\d+|^[\w.-]+:(?!80\b|443\b|8080\b|8443\b)\d+/],
  [/^Tried to (?:connect|send data)$/, "T1071.001", /^(?:[A-Z]+ )?https?:/i],
];

const COMMAND_TECHNIQUES = [
  [/\bpowershell(?:\.exe)?\b|\bpwsh\b/i, "T1059.001"], [/-e(?:nc|ncodedcommand|c)?\s+[A-Za-z0-9+/=]{16,}/i, "T1027.010"], [/-w(?:in|indowstyle)?\s+h(?:id|idden)?\b/i, "T1564.003"], [/\bcmd(?:\.exe)?\s+\/[ckr]/i, "T1059.003"],
  [/\bmshta(?:\.exe)?\b/i, "T1218.005"], [/\brundll32(?:\.exe)?\b/i, "T1218.011"], [/\bregsvr32(?:\.exe)?\b/i, "T1218.010"], [/\bcmstp(?:\.exe)?\b/i, "T1218.003"], [/\bbitsadmin(?:\.exe)?\b|Start-BitsTransfer/i, "T1197"], [/\bwmic(?:\.exe)?\b/i, "T1047"],
  [/(?:curl|wget|certutil|bitsadmin|iwr|irm|Invoke-WebRequest|DownloadFile|DownloadString)[^\n]*https?:/i, "T1105"], [/\bschtasks(?:\.exe)?[^\n]*\/create|New-ScheduledTask/i, "T1053.005"], [/\bnet1?(?:\.exe)?\s+user\b[^\n]*\/add/i, "T1136.001"], [/wevtutil[^\n]*\bcl\b|Clear-EventLog/i, "T1685.005"], [/advfirewall[^\n]*\boff\b|Set-NetFirewallProfile[^\n]*False/i, "T1686"],
  [/\battrib(?:\.exe)?\s+[^\n]*\+h/i, "T1564.001"], [/\breg(?:\.exe)?\s+add\b/i, "T1112"], [/\btasklist\b|Get-Process\b/i, "T1057"], [/\bwhoami\b/i, "T1033"], [/\bipconfig\b/i, "T1016"], [/\bsysteminfo\b/i, "T1082"], [/\btaskkill(?:\.exe)?\b/i, "T1489"], [/\bping(?:\.exe)?\s+[^\n]*-n\s+\d+/i, "T1678"],
];

const COMMON = new Set(["T1082", "T1033", "T1016", "T1057", "T1083", "T1010", "T1614.001", "T1518.001", "T1480.002", "T1112", "T1071.001", "T1622", "T1497.001", "T1678", "T1106", "T1027.013", "T1059.003", "T1059.001", "T1140", "T1055", "T1134", "T1005", "T1564.001", "T1547.001", "T1529", "T1489", "T1543.003", "T1218.011", "T1620", "T1453", "T1407", "T1628.001", "T1176.001", "T1571"]);

const cutPath = (path) => path.replace(/[\\/]+$/, "");
const baseName = (path) => cutPath(path).split(/[\\/]/).pop();
const isIp = (host) => /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host) && host.split(".").every((part) => Number(part) < 256);
const isLocalIp = (host) => /^(?:0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|2(?:2[4-9]|[345]\d)\.)/.test(host);

const SHARED_HOSTS = /(?:^|\.)(?:discord(?:app)?\.com|discord\.gg|telegram\.org|t\.me|github\.com|githubusercontent\.com|github\.io|gitlab\.com|pastebin\.com|google\.com|googleapis\.com|gstatic\.com|youtube\.com|microsoft\.com|windows\.com|windowsupdate\.com|live\.com|msftconnecttest\.com|digicert\.com|sectigo\.com|globalsign\.com|letsencrypt\.org|verisign\.com|w3\.org|xmlsoap\.org|openxmlformats\.org|adobe\.com|apple\.com|mozilla\.org|mozilla\.com|cloudflare\.com|jsdelivr\.net|unpkg\.com|cdnjs\.com|npmjs\.(?:org|com)|pypi\.org|python\.org|nodejs\.org|jquery\.com|roblox\.com|rbxcdn\.com|cfx\.re|fivem\.net|steampowered\.com|steamcommunity\.com|minecraft\.net|mojang\.com|minecraftservices\.com|dropbox\.com|amazonaws\.com|azureedge\.net|ipify\.org|ip-api\.com|ipinfo\.io|catbox\.moe|gofile\.io|file\.io|facebook\.com|twitter\.com|x\.com|wikipedia\.org|stackoverflow\.com|mitre\.org|oasis-open\.org|gnu\.org|apache\.org|localhost)$/i;

function addressOf(text) {
  const line = String(text).split("\n")[0].trim();
  const found = line.match(/\b((?:https?|wss?|ftp):\/\/)(\[[0-9a-f:]+\]|[^\s/:"'<>?#]+)(?::(\d+))?([^\s"'<>]*)/i);
  if (found) return { host: found[2].toLowerCase(), port: found[3] ? Number(found[3]) : /^(?:https|wss)/i.test(found[1]) ? 443 : /^ftp/i.test(found[1]) ? 21 : 80, url: found[0] };
  const plain = line.match(/^(?:[a-z]+ )?((?:\d{1,3}\.){3}\d{1,3}|(?:[a-z0-9_-]+\.)+[a-z][a-z0-9-]+|localhost)(?::(\d{1,5}))?(?:\s|$)/i);
  return plain ? { host: plain[1].toLowerCase(), port: plain[2] ? Number(plain[2]) : null, url: null } : null;
}

const defang = (text) => text.replace(/^http/i, "hxxp").replace(/\.(?=[^./]+(?:[:/]|$))/, "[.]");

function splitCommand(command) {
  const steps = [];
  let rest = command.split("\nDecoded: ")[0].trim();
  for (let depth = 0; depth < 4 && rest; depth++) {
    const shell = rest.match(/^("?)([^"]*?\b(?:cmd|cmd\.exe))\1\s+(?:\/[a-z]+(?::\w+)?\s+)*\/[ckr]\s*([\s\S]+)$/i);
    if (!shell) break;
    steps.push({ image: baseName(shell[2]), command: rest });
    rest = shell[3].trim().replace(/^"([\s\S]*)"$/, "$1").trim();
    const started = rest.match(/^start\s+(?:"[^"]*"\s+)?(?:\/\w+\s+)*([\s\S]+)$/i);
    if (started) rest = started[1];
  }
  const image = rest.match(/^"([^"]+)"|^([^\s]+)/);
  if (rest) steps.push({ image: baseName(image?.[1] ?? image?.[2] ?? rest), command: rest });
  return steps;
}

function processTree(name, events) {
  const root = { image: baseName(name), command: "", children: [], notes: [] };
  const place = (parent, step) => {
    let child = parent.children.find((node) => node.command === step.command && node.image.toLowerCase() === step.image.toLowerCase());
    if (!child) { child = { image: step.image, command: step.command, children: [], notes: [] }; parent.children.push(child); }
    return child;
  };
  for (const event of events) {
    const starts = /^(?:Started another program|Started itself again|Downloaded a program and started it|Asked for administrator rights|Started a program (?:frozen|through))/.test(event.title) || (/^(?:tamper|startup)$/.test(event.kind) && /^"?[^\n=]*\b(?:cmd|powershell|schtasks|reg|net|netsh|sc|wmic)(?:\.exe)?"?\s/i.test(event.detail));
    if (starts && event.detail) {
      const last = splitCommand(event.detail).reduce(place, root);
      if (event.title !== "Started another program") last.notes.push(event.title);
      const decoded = event.detail.split("\nDecoded: ")[1];
      if (decoded) last.notes.push(`Decoded: ${decoded}`);
    } else if (event.kind === "injection") {
      const victim = root.children.find((node) => event.detail && (node.command === event.detail || node.image.toLowerCase() === baseName(event.detail.split(/\s/)[0]).toLowerCase()));
      if (victim) { if (!victim.notes.includes(event.title)) victim.notes.push(event.title); }
      else if (event.detail) { const child = place(root, { image: baseName(event.detail), command: "" }); child.outside = true; if (!child.notes.includes(event.title)) child.notes.push(event.title); }
    }
  }
  return root;
}

function fileActivity(events) {
  const files = new Map();
  const add = (path, action, extra = {}) => {
    if (!/^(?:[a-z]:\\|\\\\)/i.test(path)) return;
    const key = path.toLowerCase();
    if (!files.has(key)) files.set(key, { path, actions: [] });
    const file = files.get(key);
    if (!file.actions.includes(action)) file.actions.push(action);
    Object.assign(file, extra);
  };
  for (const event of events) {
    const path = event.detail.split("\n")[0];
    if (event.kind === "write" || event.title === "Placed a file that starts with Windows") add(path, "written", event.title === "Created a program or script" ? { program: true } : event.kind === "startup" ? { startsWithWindows: true } : {});
    else if (event.title === "Deleted a file") add(path, "deleted");
    else if (event.title === "Read a file") add(path, "read");
    else if (event.kind === "decoy") add(path, "read", { personal: event.title.replace(/^Opened /, "") });
    else if (event.title === "Hid a file") add(path, "hidden");
    else if (event.title === "Made a shortcut") add(path.split(" -> ")[0], "written");
    else if (event.title === "Created a folder") add(path, "folder created");
  }
  return [...files.values()];
}

function registryActivity(events) {
  const values = [];
  for (const event of events) {
    const found = event.detail.match(/^((?:HK[A-Z_]+|HKEY_[A-Z_]+)\\[^\n=]*?) = ([\s\S]*)$/i);
    if (found) values.push({ key: found[1].slice(0, found[1].lastIndexOf("\\")), name: found[1].slice(found[1].lastIndexOf("\\") + 1), value: found[2], startsWithWindows: event.kind === "startup" });
  }
  return values;
}

function networkActivity(events, asked) {
  const contacts = new Map();
  const add = (text, action, extra = {}) => {
    const address = addressOf(text);
    if (!address || address.host === "localhost" || (isIp(address.host) && isLocalIp(address.host))) return;
    const key = address.url ?? `${address.host}:${address.port ?? ""}`;
    if (!contacts.has(key)) contacts.set(key, { ...address, actions: [], stolen: [] });
    const contact = contacts.get(key);
    if (!contact.actions.includes(action)) contact.actions.push(action);
    if (extra.stolen && !contact.stolen.includes(extra.stolen)) contact.stolen.push(extra.stolen);
  };
  for (const event of events) {
    if (event.kind === "leak") add(event.detail, "sent data", { stolen: event.title.replace(/^Tried to send /, "") });
    else if (event.kind === "network") add(event.detail, event.title === "Looked up a server" ? "looked up" : event.title === "Tried to send data" ? "sent data" : "connected");
    else if (event.kind === "remote-code") add(event.detail.replace(/^.*?(?=https?:)/s, "").replace(/\. (?:We|What)[\s\S]*$/, ""), "got code from");
  }
  for (const entry of asked) add(typeof entry === "string" ? entry : entry?.url ?? "", "connected");
  return [...contacts.values()];
}

function collectTechniques(report, runs) {
  const used = new Map();
  const add = (id, seen, evidence, weight, unusual) => {
    const known = TECHNIQUES[id];
    if (!known) return;
    if (!used.has(id)) used.set(id, { id, name: known[0], tactics: known.slice(1).filter((t) => t !== "mobile"), matrix: known.includes("mobile") ? "mobile" : "enterprise", url: `https://attack.mitre.org/techniques/${id.replace(".", "/")}/`, seen: [], evidence: [], unusual: false, weight: 0 });
    const technique = used.get(id);
    if (!technique.seen.includes(seen)) technique.seen.push(seen);
    if (technique.evidence.length < 5 && !technique.evidence.includes(evidence)) technique.evidence.push(evidence);
    technique.weight = Math.max(technique.weight, weight);
    technique.unusual ||= unusual;
  };
  for (const finding of report?.findings ?? []) for (const id of STATIC_TECHNIQUES[finding.id] ?? []) add(id, "code", finding.title, finding.weight, finding.weight >= 30);
  for (const target of report?.targets ?? []) add(TARGET_TECHNIQUES[target.id], "code", `Looks for: ${target.label}`, 40, true);
  for (const channel of report?.channels ?? []) add(CHANNEL_TECHNIQUES[channel.id], "code", `Can send data to: ${channel.label}`, 30, Boolean(report.targets?.length));
  for (const { result } of runs) {
    for (const event of result.events ?? []) {
      const evidence = event.detail ? `${event.title}: ${event.detail.split("\n")[0].slice(0, 160)}` : event.title;
      const weight = event.severity * 25;
      for (const [title, id, detail] of EVENT_TECHNIQUES) {
        if (!title.test(event.title) || (detail && !detail.test(event.detail))) continue;
        add(id, "run", evidence, weight, event.severity >= 2 || (event.severity > 0 && !COMMON.has(id)));
        if (id !== "T1657") break;
      }
      if (event.kind === "leak") add(/discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks/i.test(event.detail) ? "T1567.004" : /api\.telegram\.org|gofile|catbox|file\.io|dropbox/i.test(event.detail) ? "T1567" : "T1041", "run", evidence, 100, true);
      if (["process", "tamper", "startup", "remote-code", "evasion"].includes(event.kind)) for (const [pattern, id] of COMMAND_TECHNIQUES) if (pattern.test(event.detail)) add(id, "run", evidence, Math.max(weight, 10), event.severity >= 2 || !COMMON.has(id));
    }
  }
  return [...used.values()].sort((a, b) => b.unusual - a.unusual || b.seen.includes("run") - a.seen.includes("run") || b.weight - a.weight || (a.id < b.id ? -1 : 1));
}

function collectIndicators(name, report, runs, network, files, registry, verdict) {
  const list = [];
  const seen = new Set();
  const bad = verdict === "danger" || verdict === "suspicious";
  const add = (type, value, role, block = false, extra = {}) => {
    const key = `${type}|${String(value).toLowerCase()}`;
    if (!value || seen.has(key)) return;
    seen.add(key);
    list.push({ type, value, role, block: bad && block, ...(/^(?:url|domain|ip)$/.test(type) ? { shown: defang(value) } : {}), ...extra });
  };
  const known = new Map((report?.files ?? []).map((file) => [file.path, file]));
  if (report?.sha256) add("sha256", report.sha256, "The file you checked", verdict === "danger", { name });
  for (const file of report?.files ?? []) if (file.sha256 && (file.verdict === "danger" || file.verdict === "suspicious")) add("sha256", file.sha256, "A file inside with bad signs", file.verdict === "danger", { name: file.path });
  for (const run of runs) {
    const file = known.get(run.path ?? run.name);
    if (file?.sha256 && run.result.verdict && run.result.verdict !== "nothing") add("sha256", file.sha256, "It behaved badly in the fake PC", run.result.verdict === "danger", { name: file.path });
  }
  for (const contact of network) {
    const own = !SHARED_HOSTS.test(contact.host);
    const serious = contact.stolen.length > 0 || contact.actions.includes("got code from");
    const role = contact.stolen.length ? `It tried to send ${contact.stolen.join(", ")} here` : contact.actions.includes("got code from") ? "It got code from here" : "It tried to connect here";
    if (contact.url) add("url", contact.url, role, serious || own && verdict === "danger");
    add(isIp(contact.host) ? "ip" : "domain", contact.host, own ? role : "A public service that it used", own && (serious || verdict === "danger"));
  }
  for (const channel of report?.channels ?? []) for (const text of channel.evidence ?? []) if (/^https?:\/\//.test(text) && !/…$/.test(text)) add("url", text, `The code contains a ${channel.label}`, Boolean(report.targets?.length));
  for (const file of files) if ((file.program || file.startsWithWindows) && file.actions.includes("written")) add("path", file.path, file.startsWithWindows ? "A file it placed to start with Windows" : "A program it created");
  for (const value of registry) if (value.startsWithWindows) add("registry", `${value.key}\\${value.name}`, "It starts itself from here");
  for (const { result } of runs) for (const event of result.events ?? []) if (/^Used a name to avoid running twice/.test(event.title)) add("mutex", event.detail, "It uses this name to avoid running twice");
  return list;
}

const WORSE = ["nothing", "unreadable", "suspicious", "danger"];
const worst = (verdicts) => verdicts.reduce((a, b) => (WORSE.indexOf(b) > WORSE.indexOf(a) ? b : a), "nothing");

export function buildReport({ report = null, runs = [], tree = null, verdict = null, name = report?.name ?? runs[0]?.name ?? "file", time = new Date() } = {}) {
  const done = runs.filter((run) => run.result?.supported !== false);
  const decided = verdict ?? worst([report?.verdict ?? "nothing", ...done.map((run) => run.result.verdict ?? "nothing")]);
  const events = done.flatMap((run) => run.result.events ?? []);
  const files = fileActivity(events), registry = registryActivity(events);
  const network = networkActivity(events, done.flatMap((run) => run.result.asked ?? []));
  const techniques = collectTechniques(report, done);
  return {
    format: "decoypc-report", version: REPORT_VERSION, created: time.toISOString(), attackVersion: ATTACK_VERSION, attackNotice: ATTACK_NOTICE,
    file: { name, type: report?.type ?? null, size: report?.size ?? null, sha256: report?.sha256 ?? null },
    verdict: decided, techniques,
    findings: (report?.findings ?? []).map(({ id, title, detail, weight, sources, evidence }) => ({ id, title, detail, weight, sources, evidence })),
    looksFor: (report?.targets ?? []).map((target) => target.label), sendsTo: (report?.channels ?? []).map((channel) => channel.label),
    processes: done.map((run) => ({ file: run.path ?? run.name, ...processTree(run.name, run.result.events ?? []) })),
    files, registry, network, indicators: collectIndicators(name, report, done, network, files, registry, decided),
    limits: report?.limits ?? [], contents: tree ? slimTree(tree) : (report?.files ?? []).map(({ path, type, size, sha256, verdict: own, reasons }) => ({ path, type, size, sha256, verdict: own, reasons })),
    notRun: runs.filter((run) => run.result?.supported === false).map((run) => ({ file: run.path ?? run.name, reason: run.result.reason })),
  };
}

const slimTree = ({ path, name, type, size, sha256, verdict, reasons, children }) => ({ path, name, type, size, sha256, verdict, reasons, ...(children?.length ? { children: children.map(slimTree) } : {}) });

export const reportToJson = (built) => JSON.stringify(built, null, 2);

export function tacticGroups(built) {
  const groups = new Map();
  for (const technique of built.techniques) {
    const id = technique.tactics[0];
    if (!groups.has(id)) groups.set(id, { id, label: TACTICS[id] ?? id, techniques: [] });
    groups.get(id).techniques.push(technique);
  }
  return Object.keys(TACTICS).filter((id) => groups.has(id)).map((id) => groups.get(id));
}

const STIX_SPACE = "00abedb4-aa42-466c-9c01-fed23315a9b7";
const OWN_SPACE = "7c3f2f0e-4b0a-5d0e-9a53-1f6f5a0c2b77";

async function nameId(space, text) {
  const prefix = Uint8Array.from(space.replace(/-/g, "").match(/../g), (pair) => parseInt(pair, 16));
  const body = new TextEncoder().encode(text);
  const joined = new Uint8Array(prefix.length + body.length);
  joined.set(prefix); joined.set(body, prefix.length);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-1", joined)).slice(0, 16);
  hash[6] = (hash[6] & 0x0f) | 0x50; hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = [...hash].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const LASTING = new Set(["identity", "attack-pattern"]);
const FIRST_DAY = "2026-01-01T00:00:00.000Z";
const sorted = (value) => (Array.isArray(value) ? value.map(sorted) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value);
const quoted = (text) => `'${String(text).replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
const HIVES = { HKCU: "HKEY_CURRENT_USER", HKLM: "HKEY_LOCAL_MACHINE", HKCR: "HKEY_CLASSES_ROOT", HKU: "HKEY_USERS", HKCC: "HKEY_CURRENT_CONFIG" };
const fullKey = (key) => key.replace(/^(HK[A-Z]+)(?=\\|$)/i, (hive) => HIVES[hive.toUpperCase()] ?? hive);

export async function reportToStix(built) {
  const objects = new Map();
  const time = built.created;
  const observable = async (type, key, rest = {}) => {
    const id = `${type}--${await nameId(STIX_SPACE, JSON.stringify(sorted(key)))}`;
    if (!objects.has(id)) objects.set(id, { type, spec_version: "2.1", id, ...key, ...rest });
    return id;
  };
  const own = async (type, key, rest) => {
    const id = `${type}--${await nameId(OWN_SPACE, `${type}|${key}`)}`;
    if (!objects.has(id)) objects.set(id, { type, spec_version: "2.1", id, created: LASTING.has(type) ? FIRST_DAY : time, modified: LASTING.has(type) ? FIRST_DAY : time, ...(type === "identity" ? {} : { created_by_ref: author }), ...rest });
    return id;
  };
  let author = null;
  const mark = `${built.file.sha256 ?? built.file.name}|${time}`;
  author = await own("identity", "decoypc", { name: "decoypc", identity_class: "system" });
  const sampleKey = { ...(built.file.sha256 ? { hashes: { "SHA-256": built.file.sha256 } } : {}), name: baseName(built.file.name) || "file" };
  const sample = await observable("file", sampleKey, built.file.size === null ? {} : { size: built.file.size });
  const found = [];
  for (const contact of built.network) {
    if (contact.url) found.push(await observable("url", { value: contact.url }));
    if (!contact.host.startsWith("[")) found.push(await observable(isIp(contact.host) ? "ipv4-addr" : "domain-name", { value: contact.host }));
  }
  for (const file of built.files.filter((entry) => entry.actions.includes("written")).slice(0, 200)) {
    const folder = file.path.slice(0, Math.max(3, file.path.lastIndexOf("\\")));
    const parent = await observable("directory", { path: folder });
    found.push(parent, await observable("file", { name: baseName(file.path), parent_directory_ref: parent }));
  }
  for (const value of built.registry.slice(0, 200)) found.push(await observable("windows-registry-key", { key: fullKey(value.key), values: [{ name: value.name, data: value.value, data_type: "REG_SZ" }] }));
  for (const indicator of built.indicators) if (indicator.type === "mutex") found.push(await observable("mutex", { name: indicator.value }));
  let count = 0;
  const processId = async (node, parent) => {
    const id = `process--${crypto.randomUUID()}`;
    count++;
    objects.set(id, { type: "process", spec_version: "2.1", id, command_line: node.command || node.image, ...(parent ? { parent_ref: parent } : {}) });
    found.push(id);
    for (const child of node.children) if (!child.outside && count < 200) await processId(child, id);
  };
  for (const process of built.processes) await processId(process, null);

  const result = { danger: "malicious", suspicious: "suspicious" }[built.verdict] ?? "unknown";
  await own("malware-analysis", mark, { product: "decoypc", analysis_started: time, analysis_ended: time, result, sample_ref: sample, ...(found.length ? { analysis_sco_refs: [...new Set(found)] } : {}) });
  const analysis = [...objects.values()].find((object) => object.type === "malware-analysis").id;
  const relate = (from, type, to) => own("relationship", `${from}|${type}|${to}`, { relationship_type: type, source_ref: from, target_ref: to });
  let malware = null;
  if (built.verdict === "danger") {
    malware = await own("malware", mark, { name: baseName(built.file.name) || "file", is_family: false, sample_refs: [sample] });
    await relate(analysis, "characterizes", malware);
  }
  for (const technique of built.techniques) {
    const pattern = await own("attack-pattern", technique.id, { name: technique.name.split(": ").pop(), external_references: [{ source_name: technique.matrix === "mobile" ? "mitre-mobile-attack" : "mitre-attack", external_id: technique.id, url: technique.url }], kill_chain_phases: technique.tactics.map((tactic) => ({ kill_chain_name: technique.matrix === "mobile" ? "mitre-mobile-attack" : "mitre-attack", phase_name: tactic })) });
    await relate(malware ?? analysis, malware ? "uses" : "related-to", pattern);
  }
  const PATTERNS = { sha256: (v) => `[file:hashes.'SHA-256' = ${quoted(v)}]`, url: (v) => `[url:value = ${quoted(v)}]`, domain: (v) => `[domain-name:value = ${quoted(v)}]`, ip: (v) => `[ipv4-addr:value = ${quoted(v)}]` };
  for (const indicator of built.indicators) {
    if (!indicator.block || !PATTERNS[indicator.type]) continue;
    const id = await own("indicator", `${mark}|${indicator.type}|${indicator.value}`, { name: indicator.value.slice(0, 200), description: indicator.role, indicator_types: [built.verdict === "danger" ? "malicious-activity" : "anomalous-activity"], pattern: PATTERNS[indicator.type](indicator.value), pattern_type: "stix", valid_from: time });
    if (malware) await relate(id, "indicates", malware);
  }
  return { type: "bundle", id: `bundle--${await nameId(OWN_SPACE, `bundle|${mark}`)}`, objects: [...objects.values()] };
}
