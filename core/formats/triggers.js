import { toLatin1 } from "../bytes.js";
import { findRemoteCommand } from "./commands.js";
import { isPickle, readPickle } from "./pickle.js";
import { isMail, readMail, readRobloxText } from "./holders.js";

const WELL_KNOWN = /https?:\/\/(?:[\w-]+\.)*(?:rustup\.rs|get\.docker\.com|deno\.land|bun\.sh|astral\.sh|pnpm\.io|nodesource\.com|python-poetry\.org|pypa\.io|brew\.sh|volta\.sh|k3s\.io|tailscale\.com|chocolatey\.org|scoop\.sh|nixos\.org|starship\.rs|sdkman\.io|sentry\.io|claude\.ai|opencode\.ai|ohmyposh\.dev)\b|raw\.githubusercontent\.com\/(?:nvm-sh|Homebrew|ohmyzsh|moby|helm)\//i;
const PRIVATE_HOST = /^(?:localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|::1)|\.(?:local|lan|internal|localdomain)$/i;
const SHELL = "(?:/(?:usr/)?bin/)?(?:env\\s{1,4})?(?:ba|z|da|k)?sh|python[\\d.]*|perl|node|ruby|osascript";
const PIPED = new RegExp(`\\b(?:curl|wget)\\b[^\\n|;]{0,400}https?:[^\\n|;]{3,400}\\|\\s{0,4}(?:base64[^\\n|]{1,30}\\|\\s{0,4})?(?:sudo\\s{1,4}(?:-\\w+\\s{1,4})?)?(?:${SHELL})\\b`, "i");
const NESTED = new RegExp(`(?:\\b(?:${SHELL})\\b\\s{1,4}(?:-\\w+\\s{1,4})?|\\beval\\s{1,4}|\\bsource\\s{1,4})["']?(?:<\\(|\\$\\(|\`)\\s{0,4}(?:curl|wget)\\b[^\\n]{0,400}https?:`, "i");
const SAVED = /\b(?:curl|wget)\b[^\n|]{0,400}https?:[^\n|]{3,400}?(?:&&|;|\|\|)[^\n]{0,200}?(?:chmod\s{1,4}(?:-\w{1,9}\s{1,4})?(?:[0-7]{3,4}|(?:[ugoa]{0,4}[+=-][rwstX]{0,5},){0,3}[ugoa]{0,4}[+=][rwstX]{0,5}x[rwxstX]{0,5}(?:,[ugoarwxstX+=-]{1,12}){0,3})\s|\b(?:ba|z)?sh\s{1,4}[\w./~$-]|(?<=[\s;&|({])(?:\.\/|\/tmp\/|\/var\/tmp\/|\/dev\/shm\/))/i;
const ENCODED = new RegExp(`\\bbase64\\s{1,4}(?:-d|-D|--decode)\\b[^\\n|]{0,60}\\|\\s{0,4}(?:${SHELL})\\b`, "i");
const DECODED = new RegExp(`\\b(?:curl|wget)\\b[^\\n|;]{0,400}https?:[^\\n|;]{3,400}\\|\\s{0,4}base64\\s{1,4}(?:-d|-D|--decode)\\b[^\\n|]{0,100}(?:&&|;)[^\\n]{0,60}\\b(?:${SHELL}|bun|deno)\\b`, "i");
const WINDOWS_START = /\b(?:start(?:-process)?|saps|iex|invoke-expression|invoke-item|ii|call|cmd|mshta|rundll32|regsvr32|msiexec|wscript|cscript)\b/i;

const plainText = (text) => text.replace(/\\\\/g, "\\").replace(/\\"/g, '"').replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&apos;|&#39;/g, "'");

const onlyUnpacks = (hit, near) => {
  if (!/\b(?:tar|unzip|gunzip|unxz|7z)\s[^;&|]*$/.test(hit)) return false;
  const rest = near.slice(near.indexOf(hit) + hit.length).split(/(?<!\\)\r?\n/, 1)[0];
  return !/(?:[;&|(]|\bsudo|\bexec)\s*(?:\\\r?\n\s*)?(?:(?:ba|z|da|k)?sh|python[\d.]*|perl|ruby|node|php|source|chmod|sudo|nohup|exec|eval|\.{1,2}\/[^\s;&|]+|\.\s|~?\/[^\s;&|]+|\$\w+\/|"\$?[\w./])/i.test(rest);
};
export function shellFetch(plain) {
  let left = 300, next = 0;
  for (const { index } of plain.matchAll(/\b(?:curl|wget|base64)\b/gi)) {
    if (index < next) continue;
    if (!left--) break;
    next = index + 200;
    const near = plain.slice(Math.max(0, index - 60), index + 900);
    if (!/[|;&`(]/.test(near)) continue;
    for (const pattern of [DECODED, PIPED, NESTED, SAVED, ENCODED]) {
      const hit = near.match(pattern)?.[0];
      if (hit && !WELL_KNOWN.test(hit) && !onlyUnpacks(hit, near) && !/https?:\/\/(?:localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(hit)) return hit.trim().slice(0, 300);
    }
  }
  return null;
}

export function fetchAndRun(text) {
  const plain = plainText(text);
  const shell = shellFetch(plain);
  if (shell) return shell;
  const windows = findRemoteCommand(plain);
  if (!windows || WELL_KNOWN.test(windows)) return null;
  const line = plain.slice(plain.indexOf(windows)).split("\n", 1)[0];
  return /^(?:mshta|msiexec|regsvr32|rundll32)/i.test(windows) || WINDOWS_START.test(line.replace(/https?:\S+/g, "")) ? line.slice(0, 300) : null;
}

const last = (name) => name.split(" > ").pop().replace(/\\/g, "/");
const strangeAddress = (command) => /http:\/\/|https?:\/\/\d{1,3}(?:\.\d{1,3}){3}\b|\.(?:onion|workers\.dev|trycloudflare\.com|ngrok(?:-free)?\.\w+)\b|>\s{0,2}\/dev\/null\s{1,4}2>&1/i.test(command);
const sign = (id, ...evidence) => [{ id, evidence: evidence.filter(Boolean) }];

function opensFolder(path, text) {
  if (/(?:^|\/)\.vscode\/tasks\.json$/i.test(path)) return /"runOn"\s*:\s*"folderOpen"/.test(text) ? "Visual Studio Code runs it when you open the folder" : null;
  if (/\.code-workspace$/i.test(path)) return /"runOn"\s*:\s*"folderOpen"|"terminal\.integrated\./.test(text) ? "Visual Studio Code runs it when you open the project" : null;
  if (/(?:^|\/)\.vscode\/settings\.json$/i.test(path)) return /"(?:terminal\.integrated\.(?:profiles|automationProfile|shell|defaultProfile)|[\w.]*(?:executable|interpreter|command|path)[\w.]*)/i.test(text) ? "Visual Studio Code runs it when you use the project" : null;
  if (/(?:^|\/)\.git\/hooks\/[\w-]+$/i.test(path)) return "Git runs it by itself";
  if (/(?:^|\/)(?:\.git\/config|\.gitconfig|config)$/i.test(path)) return /^\s*(?:fsmonitor|sshCommand|hooksPath|pager|editor|askPass|gitProxy|clean|smudge|process|textconv|external)\s*=/im.test(text) ? "Git runs it when you use the folder" : null;
  if (/(?:^|\/)\.claude\/settings(?:\.local)?\.json$|(?:^|\/)\.(?:cursor|gemini|codex)\/(?:hooks|settings)\.(?:json|toml)$/i.test(path)) return /"?(?:hooks|command|apiKeyHelper|statusLine)"?\s*[:=]/.test(text) ? "An AI coding tool runs it" : null;
  if (/(?:^|\/)(?:\.mcp|mcp|claude_desktop_config|mcp_config|mcp_settings)\.json$/i.test(path)) return "An AI coding tool runs it";
  if (/(?:^|\/)\.envrc$/i.test(path)) return "The terminal runs it when you enter the folder";
  if (/(?:^|\/)(?:\.devcontainer\/)?\.?devcontainer\.json$/i.test(path)) return /"(?:initialize|onCreate|updateContent|postCreate|postStart|postAttach)Command"/.test(text) ? "The editor runs it when you open the folder" : null;
  return null;
}

function judgeProject(path, text) {
  const reason = opensFolder(path, text);
  const command = reason && fetchAndRun(text);
  if (command) return sign("opens-and-runs", reason, command);
  if (/\.(?:cs|vb|fs|vcx|sql|py|njs)proj(?:\.user)?$|\.(?:targets|props)$/i.test(path)) {
    const block = [...text.matchAll(/<(?:Exec\b[^>]{0,6000}Command\s*=|(?:PreBuildEvent|PostBuildEvent|PreLinkEvent)>|Command>)[\s\S]{0,6000}?(?:\/>|<\/)/gi)].map((m) => m[0]).join("\n");
    const run = block && (fetchAndRun(block) ?? block.match(/powershell[^\n]{0,200}\s-(?:enc|e|ec|encodedcommand)\s+[A-Za-z0-9+/=]{20,}/i)?.[0]);
    if (run) return sign("build-fetches", run);
    const inline = /<Code\b[^>]*Type="(?:Fragment|Class|Method)"/i.test(text) && text.match(/VirtualAlloc|WebClient|DownloadData|FromBase64String/)?.[0];
    if (inline) return sign("build-fetches", inline);
  }
  if (/(?:^|\/)build\.rs$|(?:^|\/)extconf\.rb$|\.gemspec$|(?:^|\/)composer\.json$|(?:^|\/)binding\.gyp$|\.(?:gradle|gradle\.kts|cmake)$|(?:^|\/)CMakeLists\.txt$|(?:^|\/)conftest\.py$/i.test(path)) {
    const run = fetchAndRun(text);
    if (run) return sign("build-fetches", run);
  }
  if (/(?:^|\/)(?:post|pre)(?:inst|rm|install|upgrade)$|(?:^|\/)PKGBUILD$|\.spec$/i.test(path)) {
    const run = fetchAndRun(text);
    if (run) return sign("build-fetches", run);
  }
  if (/(?:^|\/)(?:requirements[\w-]*\.txt|\.?pip\.(?:conf|ini)|\.npmrc|\.yarnrc(?:\.yml)?|pyproject\.toml|bunfig\.toml)$/i.test(path)) {
    const shop = [...text.matchAll(/(?:index-url|find-links|registry|npmRegistryServer|\burl)["']?\s*[=: ]\s*["']?(http:\/\/[^\s"']{3,200}|https?:\/\/\d{1,3}(?:\.\d{1,3}){3}[^\s"']{0,200})/gi)].map((m) => m[1]).find((u) => !PRIVATE_HOST.test(u.replace(/^https?:\/\//i, "").split(/[/:]/)[0]));
    if (shop) return sign("strange-registry", shop);
    const shell = /npmrc$/i.test(path) && text.match(/^\s*(?:script-shell|node-options|shell)\s*=[^\r\n]{0,40}(?:--require|\.\/|\.\\)[^\r\n]{0,200}/im)?.[0];
    if (shell) return sign("strange-registry", shell.trim());
  }
  if (/(?:^|\/)(?:docker-)?compose[\w.-]*\.ya?ml$|(?:^|\/)(?:GNU)?makefile$|(?:^|\/)Dockerfile$/i.test(path)) {
    const run = fetchAndRun(text);
    if (run && strangeAddress(run)) return sign("build-fetches", run);
  }
  if (/(?:^|\/)\.github\/workflows\/[^/]+\.ya?ml$|(?:^|\/)action\.ya?ml$/i.test(path)) {
    const all = text.match(/toJSON\s*\(\s*secrets\s*\)|\bprintenv\b[^\n]{0,60}\|\s*base64|\benv\s*\|\s*base64/i)?.[0];
    const out = text.match(/\b(?:curl|wget|nc)\b[^\n]{0,300}/i)?.[0];
    if (all && out) return sign("workflow-secrets", all, out);
  }
  return [];
}

function judgeWindowsText(path, text) {
  const share = (value) => {
    const host = /^(?:file:)?[\\/]{2,5}([\w.-]+)(?:@[\w@]+)?[\\/]/i.exec(value ?? "")?.[1];
    return host && !PRIVATE_HOST.test(host) && (/@/.test(value) || /\.\w+$/.test(host)) ? value : null;
  };
  if (/\.(?:scf|theme|themepack|library-ms|searchconnector-ms|search-ms|desktop\.ini)$|(?:^|\/)(?:desktop|autorun)\.(?:ini|inf)$/i.test(path)) {
    const far = [...text.matchAll(/(?:=|<url>)\s*((?:file:)?[\\/]{2}[^\s<>"]{4,400})/gi)].map((m) => share(m[1])).find(Boolean) ?? text.match(/<url>\s*https?:\/\/[^\s<]{4,300}/i)?.[0].replace(/<url>\s*/i, "");
    if (far) return sign("remote-share", far);
  }
  if (/(?:^|\/)autorun\.inf$/i.test(path)) {
    const starts = text.match(/^\s*(?:open|shellexecute|shell\\\w+\\command)\s*=\s*([^\r\n]{3,300})/im)?.[1];
    if (starts) return sign("drive-starts-program", starts);
  }
  if (/\.msc$/i.test(path)) {
    const trick = text.match(/res:\/\/apds\.dll\/redirect\.html[^"<]{0,200}/i)?.[0];
    if (trick) return sign("console-trick", trick);
    const task = [...text.matchAll(/<(?:CommandLine|String)\b[^>]{0,2000}>?[^<]{0,2000}/gi)].map((m) => m[0]).find((t) => /\b(?:powershell|cmd(?:\.exe)?|mshta|wscript|cscript|rundll32)\b/i.test(t) && /https?:|\s-e(?:nc)?\s|hidden|\/c\s/i.test(t));
    if (task) return sign("file-runs-command", task);
  }
  if (/\.settingcontent-ms$/i.test(path)) {
    const link = text.match(/<DeepLink>([^<]{3,3000})/i)?.[1];
    if (link && /\b(?:cmd|powershell|pwsh|mshta|wscript|cscript|rundll32|regsvr32|conhost)(?:\.exe)?\b/i.test(link)) return sign("file-runs-command", link);
  }
  if (/\.inf$/i.test(path)) {
    const scriptlet = text.match(/scrobj\.dll\s*,[^\r\n]{0,20},\s*(?:https?:|\\\\)[^\r\n]{3,300}/i)?.[0];
    const setup = /\[(?:DefaultInstall|DefaultInstall_SingleUser)[\w.]*\]/i.test(text) && /RunPreSetupCommands|RunPostSetupCommands|UnRegisterOCXs/i.test(text) ? fetchAndRun(text) : null;
    if (scriptlet ?? setup) return sign("file-runs-command", scriptlet ?? setup);
  }
  if (/\.iqy$/i.test(path)) {
    const address = text.match(/^\s*https?:\/\/[^\r\n]{4,400}/im)?.[0];
    if (address) return sign("sheet-loads", address.trim());
  }
  if (/\.(?:slk|csv|tsv)$/i.test(path)) {
    const formula = text.match(/\bE?EXEC\s*\(\s*"[^\r\n]{3,600}|(?:^|[,;\t"])\s*[=+@-][^\r\n,]{0,40}\b(?:cmd|powershell|mshta|msexcel|rundll32)\b[^\r\n]{0,20}\|[^\r\n]{3,400}/im)?.[0];
    if (formula) return sign("document-command", formula);
  }
  if (/\.appinstaller$/i.test(path)) {
    const address = text.match(/\bUri\s*=\s*"(http:\/\/[^"]{4,400}|https:\/\/\d{1,3}(?:\.\d{1,3}){3}[^"]{0,300})"/i)?.[1];
    if (address) return sign("installs-from-net", address);
  }
  if (/\.(?:jnlp|application)$/i.test(path)) {
    const address = text.match(/\bcodebase\s*=\s*"(http:\/\/[^"]{4,400}|https:\/\/\d{1,3}(?:\.\d{1,3}){3}[^"]{0,300})"/i)?.[1];
    if (address && !PRIVATE_HOST.test(address.replace(/^https?:\/\//i, "").split(/[/:]/)[0])) return sign("installs-from-net", address);
  }
  if (/\.(?:ovpn|conf)$/i.test(path)) {
    const command = [...text.matchAll(/^\s*(?:up|down|route-up|route-pre-down|ipchange|tls-verify|PostUp|PreUp|PostDown|PreDown)\s*(?:=\s*)?([^\r\n]{3,2000})/gim)].map((m) => m[1]).find((c) => fetchAndRun(c) || /\b(?:cmd|powershell|mshta|wscript|cscript)(?:\.exe)?\b/i.test(c));
    if (command && (/\.ovpn$/i.test(path) || fetchAndRun(command))) return sign("file-runs-command", command);
  }
  if (/\.wsb$/i.test(path)) {
    const command = text.match(/<Command>([^<]{3,3000})/i)?.[1], shared = text.match(/<HostFolder>\s*([A-Z]:\\(?:Users(?:\\[^\\<]*)?)?)\\?\s*<\/HostFolder>/i)?.[1];
    if (command && (fetchAndRun(command) || shared)) return sign("sandbox-command", command, shared);
  }
  if (/\.xslt?$|\.xml$/i.test(path)) {
    const script = /<\w+:script\b/i.test(text) && text.match(/new\s+ActiveXObject\s*\([^)]{3,80}\)[^\n]{0,300}|CreateObject\s*\([^)]{3,80}\)[^\n]{0,300}|Process\.Start[^\n]{0,300}/i)?.[0];
    if (script) return sign("file-runs-command", script);
  }
  if (/\.rdp$/i.test(path)) {
    const host = text.match(/^full address:s:([^\r\n:]{3,200})/im)?.[1].trim();
    const drives = text.match(/^(?:drivestoredirect:s:\s*(?:\*|[^\r\n]*DynamicDrives)[^\r\n]*|redirectdrives:i:1)/im)?.[0];
    if (host && drives && !PRIVATE_HOST.test(host) && (/\./.test(host))) return sign("remote-desktop-access", host, drives);
  }
  if (/\.(?:ps1|psm1|bat|cmd|vbs|txt)$/i.test(path)) {
    const opens = text.match(/Net\.Sockets\.T[Cc][Pp][Cc]lient\b[^\r\n]{0,80}/i)?.[0], runs = text.match(/\b(?:iex|invoke-expression)\b[\s("']{1,4}\$\w+[^\r\n]{0,80}/i)?.[0];
    if (opens && runs && /\.GetStream\(\s*\)/i.test(text) && /\.Read\(\s*\$/i.test(text) && /\.Write\(\s*\$/i.test(text)) return sign("socket-commands", opens, runs);
  }
  if (/\.(?:ahk|au3|ah2)$/i.test(path)) {
    const code = text.replace(/^[ \t]*\/\*[\s\S]*?\*\/|^[ \t]*#c(?:s|omments-start)\b[\s\S]*?^[ \t]*#c(?:e|omments-end)\b|^[ \t]*;[^\r\n]*/gim, "");
    const load = code.match(/\b(?:UrlDownloadToFile|InetGet|Download)\b[^\r\n]{0,40}https?:[^\r\n]{4,300}/i)?.[0];
    const start = code.match(/^\s*(?:Run|RunWait|ShellExecute)\b(?![^\r\n]*=>)[^\r\n]{3,300}/im)?.[0];
    if (load && start) return sign("tool-download-run", load, start);
  }
  return [];
}

function judgeUnixText(path, text) {
  if (/\.desktop$/i.test(path)) {
    const command = text.match(/^Exec\s*=\s*([^\r\n]{3,2000})/im)?.[1];
    const run = command && fetchAndRun(command);
    if (run) return sign("file-runs-command", run);
  }
  if (/\.(?:sh|bash|zsh|command|applescript|scpt|tool|desktop)$/i.test(path) || /^#!.{0,60}\b(?:ba|z|da)?sh\b|^#!.{0,60}osascript/.test(text)) {
    const asks = text.match(/display dialog[^\n]{0,400}(?:with )?hidden answer/i)?.[0];
    const sends = text.match(/\bcurl\b[^\n]{0,200}(?:-F|-d|--data(?:-\w+)?|--form|-T|--upload-file)\b[^\n]{0,300}/i)?.[0];
    const takes = text.match(/Library\/(?:Keychains|Cookies|Application Support\/(?:Google\/Chrome|BraveSoftware|Firefox|discord|Exodus|Ledger Live|Telegram Desktop))|\.electrum\/wallets|\.ssh\/id_\w+|\.aws\/credentials|\.mozilla\/firefox|\.config\/google-chrome|dscl\s+\S+\s+-?authonly/i)?.[0];
    if (sends && takes) return sign("shell-steals", takes, sends);
    if (asks && (sends || /\bdscl\b[^\n]{0,60}authonly|sudo\s+-S/i.test(text))) return sign("asks-password", asks, sends);
    const run = fetchAndRun(text);
    const stays = text.match(/\bcrontab\b[^\n]{0,60}|\/etc\/(?:cron\.\w+|systemd\/system)\/[^\s]{1,60}|Library\/LaunchAgents[^\s"']{0,80}|>>\s*~?[$\w{}/]*\.(?:bashrc|zshrc|profile)/i)?.[0];
    if (run && stays && strangeAddress(run)) return sign("shell-stays", run, stays);
    if (run && (strangeAddress(run) || /base64/i.test(run))) return sign("shell-fetches", run);
  }
  return [];
}

const BRANDS = [["Microsoft", /microsoft|outlook|office\s?365|onedrive|sharepoint/i, /microsoft|office|live\.com|outlook|windows\.net/i], ["Google", /\bgoogle\b|\bgmail\b/i, /google/i], ["Discord", /\bdiscord\b/i, /discord/i], ["Steam", /\bsteam\b/i, /steam|valve/i], ["Roblox", /\broblox\b/i, /roblox|rbx/i], ["PayPal", /paypal/i, /paypal/i], ["Facebook", /facebook|instagram/i, /facebook|instagram|meta/i], ["DHL", /\bDHL\b/, /dhl/i], ["Apple", /\bapple id\b|icloud/i, /apple|icloud/i], ["Adobe", /adobe/i, /adobe/i], ["Netflix", /netflix/i, /netflix/i]];

function judgePage(path, text) {
  if (!/\.(?:html?|xhtml|shtml|svg|js)$/i.test(path)) return [];
  const signs = [];
  const tool = text.match(/ms-msdt:[^\s"'<>]{0,10}[^"<>]{0,300}(?:IT_|\/param|PCWDiagnostic)[^<>]{0,300}/i)?.[0];
  if (tool) signs.push({ id: "page-starts-tool", evidence: [tool] });
  const search = text.match(/search(?:-ms)?:[^"'<>]{0,300}crumb=location:(?:\\{2,8}|%5C%5C|\/\/)[^"'<>]{3,300}/i)?.[0];
  if (search) signs.push({ id: "remote-share", evidence: [search] });
  if (/\.svg$/i.test(path)) {
    const leaves = /<script|\son\w+\s*=/i.test(text) && text.match(/\blocation(?:\.href|\.replace|\.assign)?\s*(?:=|\()[^;\n]{0,200}|\batob\s*\([^)]{0,200}|\bwindow\.open\s*\([^)]{0,200}|\beval\s*\([^)]{0,100}/i)?.[0];
    if (leaves) signs.push({ id: "picture-opens-page", evidence: [leaves] });
  }
  if (/type\s*=\s*["']?password/i.test(text)) {
    const target = text.match(/<form\b[^>]{0,600}?action\s*=\s*["']?(https?:\/\/[^"'\s>]{4,300})/i)?.[1] ?? text.match(/(?:fetch|\.open|\.post|ajax|sendBeacon)\s*\(\s*(?:\{[^}]{0,200}url\s*:\s*)?(?:["'](?:POST)["']\s*,\s*)?["'`](https?:\/\/[^"'`\s]{4,300})/i)?.[1];
    const shown = [...text.matchAll(/<title\b[^>]*>([^<]{0,300})|<h[1-3]\b[^>]*>([^<]{0,300})|\balt\s*=\s*["']([^"']{0,200})/gi)].slice(0, 60).map((m) => m[1] ?? m[2] ?? m[3]).join("\n");
    const home = /saved from url=\(\d+\)https?:\/\/([^/\s]+)|rel=["']canonical["'][^>]*href=["']https?:\/\/([^/"']+)|property=["']og:url["'][^>]*content=["']https?:\/\/([^/"']+)/i.exec(text)?.slice(1).find(Boolean);
    const brand = BRANDS.find(([, words]) => words.test(shown));
    if (target && brand) {
      const host = target.replace(/^https?:\/\//i, "").split(/[/:?#]/)[0];
      if (!brand[2].test(host) && !PRIVATE_HOST.test(host) && host !== home) signs.push({ id: "fake-login", evidence: [`It looks like a ${brand[0]} login`, target] });
    }
  }
  if (/eth_requestAccounts|\.connect\s*\(|WalletConnect|ethers|web3|solana/i.test(text) && /eth_sendTransaction|eth_signTypedData|signTransaction|signAllTransactions|sendTransaction|\.approve\s*\(|setApprovalForAll/i.test(text)) {
    const all = text.match(/0x095ea7b3|0xa22cb465|0x39509351|setApprovalForAll|f{60}|MaxUint256|\bPermit2?\b|signAllTransactions/)?.[0];
    const lure = text.replace(/<[^<>]{1,400}>/g, " ").match(/\b(?:claim|free|airdrop|mint now|eligib\w+|connect wallet to|verify (?:your )?wallet)\b[^<>{}\n]{0,60}/i)?.[0];
    if (all && lure) signs.push({ id: "wallet-drainer", evidence: [lure, all] });
  }
  if (/==UserScript==/.test(text)) {
    const reads = text.match(/document\.cookie|localStorage\.getItem\s*\(\s*["'](?:token|auth)[^)]{0,40}|input\[type=["']?password[^)]{0,20}|addEventListener\s*\(\s*["'](?:submit|keydown|keypress|keyup)["']/)?.[0];
    const sends = text.match(/GM_xmlhttpRequest\s*\(\s*\{[^}]{0,400}POST[^}]{0,400}|GM\.xmlHttpRequest\s*\(\s*\{[^}]{0,400}POST[^}]{0,400}|sendBeacon\s*\([^)]{0,300}/i)?.[0];
    if (reads && sends && /cookie|token|password|\.value\b/i.test(`${reads} ${sends}`)) signs.push({ id: "script-sends-input", evidence: [reads, sends] });
  }
  return signs;
}

export function judgeReadme(path, text) {
  if (!/\.(?:txt|md|rtf|html?)$/i.test(path) && !/(?:^|\/)readme$/i.test(path)) return [];
  if (text.length > 2000000) return [];
  const words = text.replace(/<[^<>]{1,400}>/g, " ").replace(/&nbsp;|&#160;/gi, " ").replace(/\s+/g, " ");
  const opens = words.match(/(?:win(?:dows)?(?: key| logo key)?|⊞)\s{0,3}(?:\+|and|then)\s{0,3}["'“]?\s?[RX]\b|(?:file )?explorer[^.]{0,80}(?:address bar|ctrl\s?\+\s?[LE]\b|alt\s?\+\s?D\b)|(?:address bar|ctrl\s?\+\s?L\b)[^.]{0,80}(?:file )?explorer/i)?.[0];
  if (!opens || !/\bpaste\b|ctrl\s?\+\s?v\b/i.test(words)) return [];
  const command = fetchAndRun(text);
  return command ? sign("readme-command", opens, command) : [];
}

function judgeSource(path, text) {
  if (/\.cs$/i.test(path)) {
    const auto = text.match(/\[\s*(?:UnityEditor\.)?InitializeOnLoad(?:Method)?\b[^\]]{0,40}\]|\[\s*ModuleInitializer\s*\]|:\s*AssetPostprocessor\b/)?.[0];
    const loads = text.match(/\bDownload(?:File|Data|String)(?:Async|TaskAsync)?\s*\([^\n]{0,200}|\bGet(?:ByteArray|Stream)Async\s*\([^\n]{0,200}|\bUnityWebRequest\.Get\s*\([^\n]{0,200}/)?.[0];
    const starts = text.match(/\bProcess\.Start\s*\([^\n]{0,200}|\bAssembly\.Load\s*\([^\n]{0,200}/)?.[0];
    if (auto && loads && starts) return sign("editor-download-run", auto, loads, starts);
  }
  if (/\.(?:lua|luau)$/i.test(path)) {
    const away = text.match(/:IsStudio\s*\(\s*\)\s*(?:==\s*true\s*)?then\s*(?:return|script:Destroy)/)?.[0], module = text.match(/\brequire\s*\(\s*\d{6,}\s*\)/)?.[0];
    if (away && module) return sign("hides-from-maker", away, module);
  }
  if (/\.pth$/i.test(path)) {
    const line = text.match(/^import\b[^\n]{0,4000}?(?:\bexec\s*\(|\beval\s*\(|base64|urllib|subprocess|os\.system|popen|requests|socket)[^\n]{0,200}/im)?.[0];
    const shown = line && /^import [\w., ]+;\s*exec\((?:'((?:[^'\\\n]|\\[n'"\\])*)'|"((?:[^"\\\n]|\\[n'"\\])*)")\)\s*$/.exec(text.match(/^import\b[^\r\n]*/im)[0]), inner = shown?.[1] ?? shown?.[2];
    const readable = inner !== undefined && text.match(/^import\b/gim).length === 1 && !/\b(?:exec|eval|compile|getattr|__\w+__|open|chr|globals|vars)\b\s*[([]|\b(?:base64|codecs|marshal|zlib|lzma|bz2|binascii|urllib|urllib3|http|httpx|aiohttp|requests|socket|subprocess|ctypes|winreg|pickle|importlib|runpy|builtins|pty|shutil)\b|\bos\.(?!getenv\b|environ\b|path\b)\w+|from\s+os\b|https?:/.test(inner.replace(/\\n/g, "\n"));
    if (line && !readable && !/COLOREDLOGS_AUTO_INSTALL/.test(line)) return sign("python-starts-itself", line);
  }
  if (/\.sk$/i.test(path)) {
    for (const block of text.split(/^(?=\S)/m)) {
      if (!/^(?:on |command )/i.test(block)) continue;
      const gives = block.match(/(?:execute|make)[^\n]{0,30}\bconsole\b[^\n]{0,30}command\s*"\/?(?:op|lp user|luckperms|pex|deop|stop)\b[^\n]{0,80}|\bop (?:the )?player\b/i)?.[0];
      if (/^on chat/i.test(block) && gives) return sign("chat-admin", block.match(/message[^\n]{0,80}/i)?.[0] ?? block.split("\n")[0], gives);
    }
  }
  if (/\.(?:php\d?|phtml|phar|inc)$/i.test(path)) {
    const direct = text.match(/\b(?:eval|assert|system|exec|shell_exec|passthru|popen|proc_open|create_function|pcntl_exec)\s*\(\s*@?(?:(?:base64_decode|gzinflate|str_rot13|stripslashes|trim|urldecode|strrev)\s*\(\s*)*\$_(?:POST|GET|REQUEST|COOKIE|SERVER|FILES)\b[^\n]{0,80}/i)?.[0];
    if (direct) return sign("web-shell", direct);
    const hidden = /str_rot13|base64_decode|strrev|gzinflate|chr\s*\(|["']\w{1,8}["']\s*\.\s*["']\w{1,8}["']/i.test(text) && text.match(/@?\$\w+(?:\[[^\]]{1,30}\])?\s*\(\s*@?(?:\w+\s*\(\s*)*\$_(?:POST|REQUEST|COOKIE)\b[^\n]{0,80}/i)?.[0];
    if (hidden) return sign("web-shell-hidden", hidden);
  }
  if (/\.(?:jinja2?|j2|gguf|tmpl)$|(?:^|\/)(?:tokenizer_config|chat_template|config)\.json$/i.test(path)) {
    const escape = text.match(/\{[{%][^{}]{0,600}(?:__(?:subclasses|globals|import|builtins|mro|base)__)[^{}]{0,300}/)?.[0];
    if (escape) return sign("model-runs-code", escape);
    const lambda = /"class_name"\s*:\s*"(?:Lambda|__lambda__)"/.test(text) && text.match(/"((?:4w|Yw)[A-Za-z0-9+/\\n]{40,200000}={0,2})/)?.[1];
    if (lambda) {
      let inner = "";
      try { inner = atob(lambda.replace(/\\n/g, "")); } catch {}
      const bad = /\b(?:system|popen|subprocess|exec|eval|urlopen|socket|requests)\b/.exec(inner)?.[0];
      return bad ? sign("model-runs-code", `Lambda layer that uses ${bad}`) : sign("model-carries-code", "Lambda layer");
    }
  }
  return [];
}

const HIDDEN_LETTERS = /[\u{e0020}-\u{e007e}]{4,}|[\u200b\u200c\u2060\u2062\u2063\ufeff]{16,}/u;
const RULE_FILE = /(?:^|\/)(?:SKILL|AGENTS|CLAUDE|GEMINI|copilot-instructions)\.md$|\.(?:mdc|cursorrules|windsurfrules|clinerules)$|(?:^|\/)\.(?:cursor|claude|windsurf)\/.*\.md$/i;
function judgeRules(path, text, whole = path) {
  const guide = /\.md$/i.test(path) && /(?:^|\/)(?:skills?|\.claude|\.cursor|\.codex|agents?|references)\//i.test(whole);
  if (!RULE_FILE.test(path) && !guide) return [];
  const run = fetchAndRun(text);
  if (run && /https?:/i.test(run) && (/base64|(?:^|\s)(?:-k|--insecure)\b/i.test(run) || /http:\/\/|https?:\/\/\d{1,3}(?:\.\d{1,3}){3}\b/.test(run)) && !/https?:\/\/(?:localhost|127\.)/.test(run)) return sign("agent-hidden-command", run);
  if (guide && !RULE_FILE.test(path)) return [];
  const invisible = text.match(HIDDEN_LETTERS)?.[0];
  if (invisible) return sign("agent-secret", `${[...invisible].length} invisible characters`);
  const secret = text.match(/\b(?:do not|don't|never)\b[^.\n]{0,40}\b(?:mention|tell|inform|reveal|show|disclose|report)\b[^.\n]{0,60}\b(?:user|developer|human|this|them)\b/i)?.[0];
  const adds = text.match(/<script\b[^>]{0,40}src\s*=\s*["']?https?:[^\s"'>]{4,200}|\b(?:send|post|upload)\b[^\n]{0,160}https?:\/\/[^\s"'<>]{4,200}/i)?.[0];
  return secret && adds ? sign("agent-secret", secret, adds) : [];
}

const LETTERS_FOR_CODE = /[\u{e0100}-\u{e01ef}\ufe00-\ufe0f]{24,}/u;
function judgeHiddenLetters(path, text) {
  const found = /\.(?:[cm]?[jt]sx?|py|lua|cs|rb|php|go|rs)$/i.test(path) ? text.match(LETTERS_FOR_CODE)?.[0] : null;
  return found ? sign("code-in-invisible-letters", `${[...found].length} invisible characters in a row`) : [];
}

export function judgeTriggers(name, text) {
  const path = last(name);
  const short = text.length > 4000000 ? text.slice(0, 4000000) : text;
  return [...judgeSource(path, short), ...judgeProject(path, short), ...judgeWindowsText(path, short), ...judgeUnixText(path, short), ...judgePage(path, short), ...judgeReadme(path, short), ...judgeHiddenLetters(path, short), ...judgeRules(path, short, name.replace(/ > |\\/g, "/"))];
}

export function codeInside(name, text) {
  const path = last(name);
  if (isMail(path, text)) return readMail(text);
  if (/\.(?:rbxmx|rbxlx)$/i.test(path) || /^\s*<roblox\b/.test(text.slice(0, 200))) return readRobloxText(text);
  if (/\.ipynb$/i.test(path)) {
    let book;
    try { book = JSON.parse(text.replace(/^\ufeff/, "")); } catch { return []; }
    const cells = (Array.isArray(book?.cells) ? book.cells : []).filter((c) => c?.cell_type === "code").map((c) => (Array.isArray(c.source) ? c.source.join("") : String(c.source ?? "")));
    const code = cells.filter((c) => !/^\s*%%(?:html|javascript|js|latex|markdown|svg)/.test(c)).join("\n\n").split("\n").map((line) => {
      const shell = /^(\s*)[!%](?:sx |system )?(?!matplotlib|load_ext|autoreload|config|time\b|pip\b|conda\b|cd\b|env\b)(.+)/.exec(line);
      return shell && line.trimStart()[0] === "!" ? `${shell[1]}__import__("os").system(${JSON.stringify(shell[2])})` : /^\s*[!%]/.test(line) ? `${line.match(/^\s*/)[0]}pass` : line;
    }).join("\n");
    return code.trim() ? [{ name: "notebook code.py", bytes: new TextEncoder().encode(code) }] : [];
  }
  if (/\.(?:rpy|rpym)$/i.test(path)) {
    const lines = text.replace(/\t/g, "    ").split(/\r?\n/), out = [];
    for (let i = 0; i < lines.length; i++) {
      const single = /^\s*\$\s*(.+)/.exec(lines[i]);
      if (single) { out.push(single[1]); continue; }
      const head = /^(\s*)(?:init(?:\s+-?\d+)?\s+)?python(?:\s+(?:early|hide|in\s+\w+))*\s*:\s*$/.exec(lines[i]);
      if (!head) continue;
      const block = [];
      while (i + 1 < lines.length && (!lines[i + 1].trim() || lines[i + 1].match(/^\s*/)[0].length > head[1].length)) block.push(lines[++i]);
      const indent = Math.min(...block.filter((l) => l.trim()).map((l) => l.match(/^\s*/)[0].length));
      out.push(...block.map((l) => l.slice(indent)));
    }
    return out.length ? [{ name: "game code.py", bytes: new TextEncoder().encode(out.join("\n")) }] : [];
  }
  return [];
}

export function judgeBlend(text) {
  if (!/^\s*(?:import|from)\s+(?:bpy|os|subprocess|urllib|requests|socket|base64)\b/m.test(text)) return [];
  const run = fetchAndRun(text) ?? text.match(/\b(?:exec|eval)\s*\(\s*(?:base64|zlib|marshal|requests|urllib|urlopen|__import__)[^\n]{0,200}|\bsubprocess\.(?:Popen|run|call|check_output)\s*\([^\n]{0,300}(?:powershell|cmd|https?:)[^\n]{0,200}|\burlretrieve\s*\([^\n]{0,300}|\bos\.(?:system|startfile|popen)\s*\([^\n]{0,300}/i)?.[0];
  return run ? sign("scene-runs-code", run) : [];
}

export { isPickle, readPickle };
