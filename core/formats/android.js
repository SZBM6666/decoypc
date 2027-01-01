import { extractStrings, toUtf8 } from "../bytes.js";
import { crackStrings } from "../decoders.js";
import { dexFiles, isDex } from "./android-dex.js";
import { FAMILIES, findBrand, findPacker, isLibraryClass, isOfficialName, ownHomes, TEST_KEYS } from "./android-known.js";
import { openPackage, readSigner } from "./android-package.js";
import { childrenOf, parseXml, ResourceTable } from "./android-resources.js";

const MAX_CODE = 220 * 1024 * 1024;
const MAX_SPLITS = 60;
const MAX_TIME = 40000;
const TOKEN = /(?<!\d)\d{8,10}:[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])/;
const WEBHOOK = /https?:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d{5,}\/[\w-]{10,}/i;
const SMS_ADDRESS = /^content:\/\/(?:sms|mms-sms)(?:\/|$)/;
const COMMON_SITE = /^https?:\/\/(?:[\w.-]+\.)?(?:android\.com|google\.com|googleapis\.com|gstatic\.com|github\.com|githubusercontent\.com|gitlab\.com|codeberg\.org|f-droid\.org|w3\.org|xmlpull\.org|apache\.org|mozilla\.org|wikipedia\.org|openstreetmap\.org|telegram\.org|t\.me|matrix\.to|cloudflare-dns\.com|one\.one\.one\.one|dns\.google|(?:dns|dns9|dns10|dns11)\.quad9\.net|doh\.opendns\.com|example\.(?:com|org|net)|schemas\.[\w.-]+|localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i;

const KEYLESS_BOT = /https?:\/\/api\.telegram\.org\/bot(?!\d{6,}(?::|%3A))[\w:%{}$-]*/gi;
const withoutKeyless = (text) => text.replace(KEYLESS_BOT, "https://api.telegram.org/");

const SMS_READ = 1, SMS_SEND = 2, NOTES_READ = 4, PRESS = 8, HIDE_ICON = 16, LOAD_CODE = 32, INSTALL = 64, ABORT = 128, NETWORK = 256, BOT = 512, ADDRESS = 1024;
const CALLS = new Map([
  ["Landroid/telephony/SmsMessage;", [["getMessageBody", "getDisplayMessageBody", "createFromPdu"], SMS_READ]],
  ["Landroid/provider/Telephony$Sms$Intents;", [["getMessagesFromIntent"], SMS_READ]],
  ["Landroid/telephony/SmsManager;", [["sendTextMessage", "sendMultipartTextMessage"], SMS_SEND]],
  ["Landroid/service/notification/StatusBarNotification;", [["getNotification"], NOTES_READ]],
  ["Landroid/view/accessibility/AccessibilityNodeInfo;", [["performAction"], PRESS]],
  ["Landroid/accessibilityservice/AccessibilityService;", [["dispatchGesture", "performGlobalAction"], PRESS]],
  ["Landroid/content/pm/PackageManager;", [["setComponentEnabledSetting"], HIDE_ICON]],
  ["Ldalvik/system/DexClassLoader;", [["<init>"], LOAD_CODE]],
  ["Ldalvik/system/InMemoryDexClassLoader;", [["<init>"], LOAD_CODE]],
  ["Ldalvik/system/DexFile;", [["loadDex"], LOAD_CODE]],
  ["Landroid/content/pm/PackageInstaller$Session;", [["commit"], INSTALL]],
  ["Ljava/net/URL;", [["openConnection", "openStream"], NETWORK]],
  ["Ljava/net/HttpURLConnection;", [["connect", "getInputStream", "getResponseCode", "getOutputStream"], NETWORK]],
  ["Lokhttp3/OkHttpClient;", [["newCall", "<init>"], NETWORK]],
  ["Ljava/net/Socket;", [["<init>"], NETWORK]],
]);
const ANY_OWNER = new Map([["abortBroadcast", ABORT], ["performGlobalAction", PRESS], ["dispatchGesture", PRESS]]);

const ABILITIES = [
  [["READ_SMS", "RECEIVE_SMS"], "Read your text messages"], [["SEND_SMS"], "Send text messages, which can cost money"],
  [["READ_CONTACTS"], "See your contacts"], [["READ_CALL_LOG", "PROCESS_OUTGOING_CALLS"], "See who you called"], [["CALL_PHONE"], "Make phone calls"],
  [["RECORD_AUDIO"], "Use the microphone"], [["CAMERA"], "Use the camera"], [["ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"], "See where you are"],
  [["READ_EXTERNAL_STORAGE", "MANAGE_EXTERNAL_STORAGE", "READ_MEDIA_IMAGES", "READ_MEDIA_VIDEO"], "Open your photos and files"],
  [["SYSTEM_ALERT_WINDOW"], "Draw over other apps"], [["REQUEST_INSTALL_PACKAGES", "INSTALL_PACKAGES"], "Ask you to install other apps"],
  [["GET_ACCOUNTS"], "See the accounts on the phone"], [["QUERY_ALL_PACKAGES"], "See which apps you have"], [["PACKAGE_USAGE_STATS"], "See which apps you use"],
  [["RECEIVE_BOOT_COMPLETED"], "Start by itself when the phone starts"], [["INTERNET"], "Use the internet"],
];

export const ANDROID_ADVICE = {
  danger: [
    "Don't install it. Delete the file and block the sender.",
    "If you already installed it, switch on airplane mode and uninstall the app. If it won't let you, restart the phone in safe mode and try again.",
    "Call your bank if you use a banking app on that phone, or if you typed in a card number.",
    "From a different device, change your passwords, starting with email.",
  ],
  suspicious: [
    "Don't install it until you know why these signs are there.",
    "Ask where the file came from. A message from a friend is not proof, because hacked accounts send malware.",
    "Look for the same app in Google Play and install it from there.",
    "Never switch on accessibility for an app that came in a message.",
  ],
  unreadable: [
    "Treat the file as unchecked.",
    "Look for the same app in Google Play and install it from there.",
  ],
  nothing: [
    "Only install it if you trust where it came from. Google Play is safer than a file in a message.",
    "Refuse any permission that the app doesn't need for its job.",
  ],
};

export function isAndroid(bytes) {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
  try {
    const archive = openPackage(bytes);
    if (!archive) return false;
    if (archive.has("AndroidManifest.xml")) return archive.names().some((name) => /^(?:classes\d*\.dex|resources\.arsc)$/.test(name)) || !archive.has("classes.jar") && !archive.has("META-INF/MANIFEST.MF") && archive.entries.size < 5;
    const apps = archive.names().filter((name) => /\.apk$/i.test(name));
    return apps.length > 0 && (archive.has("toc.pb") || archive.has("info.json") && apps.includes("base.apk") || archive.has("manifest.json") && apps.every((name) => !name.includes("/")) || apps.includes("base.apk") || apps.some((name) => /^(?:splits\/base-|config\.)/.test(name)));
  } catch { return false; }
}

export async function openApp(bytes) {
  const outer = openPackage(bytes);
  if (!outer) return null;
  if (outer.has("AndroidManifest.xml")) return { archives: [outer], bundle: false };
  const names = outer.names().filter((name) => /\.apk$/i.test(name)).slice(0, MAX_SPLITS);
  const archives = [];
  for (const name of names) {
    const content = await outer.read(name);
    const archive = content && openPackage(content);
    if (archive?.has("AndroidManifest.xml")) { archive.label = name; archives.push(archive); }
  }
  for (const archive of archives) {
    const tree = parseXml(await archive.read("AndroidManifest.xml", 16 * 1024 * 1024) ?? new Uint8Array());
    archive.split = Boolean(childrenOf(tree?.root, "manifest")[0]?.attributes.get("split"));
  }
  archives.sort((a, b) => a.split - b.split);
  return archives.length ? { archives, bundle: true } : null;
}

const fullName = (name, packageName) => (typeof name !== "string" || !name ? "" : name.startsWith(".") ? packageName + name : name.includes(".") ? name : `${packageName}.${name}`);
const descriptor = (name) => `L${name.replaceAll(".", "/")};`;
const actionsOf = (component) => childrenOf(component, "intent-filter").flatMap((filter) => childrenOf(filter, "action").map((action) => action.attributes.get("name")));

function settingOf(node, table) {
  const resource = node.attributes.get("resource"), value = node.attributes.get("value");
  if (resource?.reference) return resource.reference | 0;
  return value?.reference ? table?.values(value.reference)[0]?.value ?? "" : value ?? "";
}

export function readManifest(tree, table) {
  const manifest = childrenOf(tree?.root, "manifest")[0];
  if (!manifest) return null;
  const packageName = String(manifest.attributes.get("package") ?? "");
  const application = childrenOf(manifest, "application")[0];
  const text = (value) => (table ? table.text(value) : typeof value === "string" ? value : "");
  const components = [];
  for (const node of application?.children ?? []) {
    if (!["activity", "activity-alias", "service", "receiver", "provider"].includes(node.name)) continue;
    const filters = childrenOf(node, "intent-filter").map((filter) => ({
      priority: Number(filter.attributes.get("priority")) || 0,
      actions: childrenOf(filter, "action").map((a) => text(a.attributes.get("name"))), categories: childrenOf(filter, "category").map((c) => text(c.attributes.get("name"))),
    }));
    components.push({
      kind: node.name, name: fullName(text(node.attributes.get("name")), packageName), target: fullName(text(node.attributes.get("targetActivity")), packageName), label: text(node.attributes.get("label")),
      permission: text(node.attributes.get("permission")), enabled: node.attributes.get("enabled") !== false, filters,
      meta: childrenOf(node, "meta-data").map((m) => ({ name: text(m.attributes.get("name")), resource: m.attributes.get("resource"), value: m.attributes.get("value") })),
    });
  }
  const permissions = new Set(manifest.children.filter((c) => c.name.startsWith("uses-permission")).map((c) => text(c.attributes.get("name"))).filter((n) => n.startsWith("android.permission.")).map((n) => n.slice(19)));
  const opens = (component, ...categories) => component.filters.some((f) => f.actions.includes("android.intent.action.MAIN") && f.categories.some((c) => categories.includes(c)));
  const launcher = components.find((c) => /^activity/.test(c.kind) && c.enabled && opens(c, "android.intent.category.LAUNCHER", "android.intent.category.LEANBACK_LAUNCHER"));
  return {
    packageName, components, permissions, launcher, version: { code: Number(manifest.attributes.get("versionCode")) | 0, name: text(manifest.attributes.get("versionName")) },
    meta: childrenOf(application, "meta-data").map((m) => ({ name: text(m.attributes.get("name")), value: settingOf(m, table) })), split: text(manifest.attributes.get("split")),
    home: components.some((c) => opens(c, "android.intent.category.HOME")),
    label: text(application?.attributes.get("label")) || launcher?.label || "", hasApplication: Boolean(application),
    application: application?.attributes.has("name") ? fullName(text(application.attributes.get("name")), packageName) : "",
    hasCode: application?.attributes.get("hasCode") !== false, needsSplits: manifest.attributes.get("isSplitRequired") === true || application?.attributes.get("isSplitRequired") === true,
  };
}

class CodeMap {
  constructor(dexes, deadline, homes = []) {
    this.homes = homes;
    this.deadline = deadline;
    this.dexes = dexes;
    this.classes = new Map();
    this.marked = new Map();
    this.ownStrings = new Set();
    this.damaged = false;
    for (const dex of dexes) this.scan(dex);
  }

  scan(dex) {
    const calls = new Uint16Array(dex.methodIds.count);
    for (let i = 0; i < calls.length; i++) {
      const at = dex.methodIds.from + i * 8;
      const name = dex.string(dex.view.getUint32(at + 4, true));
      const rule = CALLS.get(dex.type(dex.view.getUint16(at, true)));
      calls[i] = (rule?.[0].includes(name) ? rule[1] : 0) | (ANY_OWNER.get(name) ?? 0);
    }
    const strings = new Uint16Array(dex.stringIds.count);
    for (let i = 0; i < strings.length; i++) {
      const text = dex.string(i);
      if (text.length < 12) continue;
      if (text.length < 4000 && (TOKEN.test(text) || WEBHOOK.test(text))) strings[i] = BOT;
      else if (SMS_ADDRESS.test(text)) strings[i] = SMS_READ;
      else if (text === "application/vnd.android.package-archive") strings[i] = INSTALL;
      else if (/^https?:\/\/[^\s/]+\.[^\s/]/i.test(text) && !COMMON_SITE.test(text)) strings[i] = ADDRESS;
    }
    const fields = new Uint8Array(dex.fieldIds.count);
    for (let i = 0; i < fields.length; i++) {
      const field = dex.field(i);
      if (field.name === "CONTENT_URI" && /^Landroid\/provider\/Telephony\$(?:Sms|MmsSms)/.test(field.owner)) fields[i] = SMS_READ;
    }
    for (let i = 0; i < dex.classDefs.count; i++) {
      let info;
      if (i % 64 === 0 && performance.now() > this.deadline) { this.late = true; break; }
      try { info = dex.classInfo(i); } catch { this.damaged = true; continue; }
      if (this.classes.has(info.name)) continue;
      const own = !isLibraryClass(info.name, this.homes);
      const mark = { dex, info, mask: 0, evidence: new Set(), own };
      this.classes.set(info.name, mark);
      if (!own) continue;
      const useString = (id) => {
        this.ownStrings.add(dex.string(id));
        if (strings[id]) { mark.mask |= strings[id]; if (strings[id] & (BOT | ADDRESS) && mark.evidence.size < 6) mark.evidence.add(dex.string(id)); }
      };
      try {
        for (const value of dex.staticValues(info.valuesOffset)) if (value.kind === 0x17) useString(value.value);
        this.each(mark, (op, at) => {
          if (op >= 0x6e && op <= 0x78 && op !== 0x73) mark.mask |= calls[dex.view.getUint16(at + 2, true)] ?? 0;
          else if (op === 0x1a) useString(dex.view.getUint16(at + 2, true));
          else if (op === 0x1b) useString(dex.view.getUint32(at + 2, true));
          else if (op >= 0x60 && op <= 0x66) mark.mask |= fields[dex.view.getUint16(at + 2, true)] ?? 0;
        });
      } catch { this.damaged = true; }
      if (mark.mask) this.marked.set(info.name, mark);
    }
    if (dex.damaged) this.damaged = true;
  }

  each({ dex, info }, visit) {
    const { direct, virtual } = dex.members(info.dataOffset);
    for (const { code } of [...direct, ...virtual]) if (code && performance.now() < this.deadline) dex.walk(code, visit);
  }

  neighbours(mark) {
    const names = new Set();
    const { dex } = mark;
    try {
      this.each(mark, (op, at) => {
        if (op >= 0x6e && op <= 0x78 && op !== 0x73) names.add(dex.type(dex.view.getUint16(dex.methodIds.from + dex.view.getUint16(at + 2, true) * 8, true)));
        else if (op >= 0x60 && op <= 0x6d) names.add(dex.type(dex.view.getUint16(dex.fieldIds.from + dex.view.getUint16(at + 2, true) * 8, true)));
      });
    } catch {}
    return names;
  }

  reach(start, steps) {
    const seen = new Map([[start.info.name, start]]);
    let edge = [start];
    for (let i = 0; i < steps && edge.length; i++) {
      const next = [];
      for (const mark of edge) {
        for (const name of this.neighbours(mark)) {
          const other = this.classes.get(name);
          if (!other?.own || seen.has(name) || seen.size > 300) continue;
          seen.set(name, other);
          next.push(other);
        }
      }
      edge = next;
    }
    return [...seen.values()];
  }

  having(bits) { return [...this.marked.values()].filter((mark) => mark.mask & bits); }
  can(bits) { return this.having(bits).length > 0; }
}

const readableName = (name) => name.replace(/^L|;$/g, "").replaceAll("/", ".");

async function findNested(archive, code) {
  const files = [];
  const names = archive.names().filter((name) => !/^(?:lib|META-INF|kotlin|okhttp3|res\/(?!raw))\//.test(name) && !/^(?:classes\d*\.dex|resources\.arsc|AndroidManifest\.xml)$/.test(name) && archive.entries.get(name).size > 200);
  for (const name of names.slice(0, 5000)) {
    if (/\.(?:png|jpe?g|webp|gif|mp3|ogg|ttf|otf|html?|css|json|txt|svg|xml|properties|version|kotlin_builtins|kotlin_module)$/i.test(name) && !/^assets\//.test(name)) continue;
    const head = await archive.start(name, 8);
    const zip = head[0] === 0x50 && head[1] === 0x4b && head[2] === 3;
    const dex = head[0] === 0x64 && head[1] === 0x65 && head[2] === 0x78 && head[3] === 0x0a;
    const elf = head[0] === 0x7f && head[1] === 0x45 && head[2] === 0x4c;
    if (!zip && !dex && !elf || files.length >= 40) continue;
    const bytes = await archive.read(name, 64 * 1024 * 1024);
    if (!bytes) continue;
    if (dex) { code.push(...dexFiles(bytes)); files.push({ name, bytes, kind: "code" }); continue; }
    if (elf) { files.push({ name, bytes, kind: "library" }); continue; }
    const inner = openPackage(bytes);
    if (inner?.has("AndroidManifest.xml") && inner.has("classes.dex")) files.push({ name, bytes, kind: "app" });
    else if (inner?.has("classes.dex")) {
      const content = await inner.read("classes.dex");
      if (isDex(content)) { code.push(...dexFiles(content)); files.push({ name, bytes, kind: "code" }); }
    } else files.push({ name, bytes, kind: "archive" });
  }
  return files;
}

async function readAccessibility(manifest, archives, table) {
  const service = manifest.components.find((c) => c.kind === "service" && (c.permission === "android.permission.BIND_ACCESSIBILITY_SERVICE" || c.filters.some((f) => f.actions.includes("android.accessibilityservice.AccessibilityService"))));
  if (!service) return null;
  const result = { name: service.name, sees: false, presses: false };
  const link = service.meta.find((m) => m.name === "android.accessibilityservice")?.resource;
  for (const path of table?.texts(link) ?? []) {
    for (const archive of archives) {
      const file = archive.has(path) ? await archive.read(path, 1024 * 1024) : null;
      const settings = file && parseXml(file)?.root.children[0]?.attributes;
      if (!settings) continue;
      result.sees ||= settings.get("canRetrieveWindowContent") === true;
      result.presses ||= settings.get("canPerformGestures") === true;
    }
  }
  if (!link) result.sees = true;
  return result;
}

function findFamily(code) {
  for (const { name, classes, need, count } of FAMILIES) {
    const found = classes.flatMap((prefix) => need.map((part) => `L${prefix}${part};`)).filter((c) => code.classes.has(c));
    if (found.length >= count) return { name, evidence: found.map(readableName) };
  }
  return null;
}

const SCRIPT_FILE = /^assets\/(?:index\.android\.bundle|www\/.*\.(?:js|html)|public\/.*\.(?:js|html))$/;

async function readScripts(archives) {
  const texts = [];
  let room = 48 * 1024 * 1024;
  for (const archive of archives) {
    const names = archive.names();
    const compiled = names.find((n) => /^lib\/arm64-v8a\/libapp\.so$/.test(n)) ?? names.find((n) => /^lib\/[^/]+\/libapp\.so$/.test(n));
    for (const name of [...names.filter((n) => SCRIPT_FILE.test(n)).slice(0, 200), ...(compiled ? [compiled] : [])]) {
      const size = archive.entries.get(name).size;
      if (size > room) continue;
      const bytes = await archive.read(name, room);
      if (!bytes) continue;
      room -= bytes.length;
      texts.push({ source: name, text: bytes.subarray(0, 4096).includes(0) ? extractStrings(bytes, 6).join("\n") : toUtf8(bytes) });
    }
  }
  return texts;
}

export async function readAndroid(name, bytes, { room = MAX_CODE } = {}) {
  const app = await openApp(bytes);
  if (!app) return null;
  const [base] = app.archives;
  const result = { signs: [], targets: [], facts: [], limits: [], texts: [], files: [], decoded: [], family: null, advice: ANDROID_ADVICE, checked: 0, unpacked: 0 };
  const sign = (id, evidence = [], source) => result.signs.push({ id, evidence, source });

  const manifestBytes = await base.read("AndroidManifest.xml", 16 * 1024 * 1024);
  const tableBytes = base.has("resources.arsc") ? await base.read("resources.arsc", 64 * 1024 * 1024) : null;
  const table = tableBytes ? new ResourceTable(tableBytes) : null;
  const tree = manifestBytes ? parseXml(manifestBytes) : null;
  const manifest = readManifest(tree, table);
  if (!manifest) result.limits.push(`The settings of ${name} are damaged, so this check doesn't know what the app may do.`);
  const damage = [...app.archives.flatMap((archive) => archive.tricks()), ...(tree?.oddities ?? [])];
  if (damage.length) sign("android-broken", damage.slice(0, 5));

  const dexes = [];
  let size = 0;
  for (const archive of app.archives) {
    for (const file of archive.names().filter((n) => /^classes\d*\.dex$/.test(n)).sort((a, b) => a.length - b.length || (a < b ? -1 : 1))) {
      const entry = archive.entries.get(file);
      if (size + entry.size > Math.min(room, MAX_CODE)) { result.limits.push(`${name} has too much code, so a part of it was skipped.`); break; }
      const content = await archive.read(file, MAX_CODE);
      if (!isDex(content)) { result.limits.push(`Some code inside ${name} could not be read.`); continue; }
      size += content.length;
      dexes.push(...dexFiles(content));
    }
  }
  const shipped = dexes.length;
  const nested = [];
  for (const archive of app.archives) nested.push(...await findNested(archive, dexes));
  const code = new CodeMap(dexes, performance.now() + MAX_TIME, ownHomes(manifest));
  result.checked = shipped + 1 + nested.length;
  if (code.late) result.limits.push(`${name} has too much code, so a part of it was skipped.`);
  if (code.damaged) result.limits.push(`Some code inside ${name} could not be read.`);

  const signer = await readSigner(base);
  const label = [...(manifest?.label.replace(/\p{C}/gu, "").trim() ?? "")].slice(0, 60).join("");
  const partOnly = manifest && !app.bundle && (manifest.split || !manifest.hasCode || !manifest.hasApplication) && !shipped;
  const permissions = manifest?.permissions ?? new Set();
  const components = manifest?.components ?? [];
  const accessibility = manifest ? await readAccessibility(manifest, app.archives, table) : null;
  const listener = components.some((c) => c.permission === "android.permission.BIND_NOTIFICATION_LISTENER_SERVICE");
  const admin = components.some((c) => c.permission === "android.permission.BIND_DEVICE_ADMIN");
  const vpn = components.some((c) => c.permission === "android.permission.BIND_VPN_SERVICE");

  const abilities = [];
  if (accessibility?.sees || accessibility?.presses) abilities.push("See your screen and press buttons for you, if you turn on accessibility for it");
  if (listener) abilities.push("Read your notifications, if you allow it");
  if (admin) abilities.push("Lock the phone, if you make it a device admin");
  if (vpn) abilities.push("Route your internet traffic, if you allow a VPN");
  for (const [names, text] of ABILITIES) if (names.some((n) => permissions.has(n))) abilities.push(text);
  if (manifest && !partOnly) {
    result.facts.push({ name, kind: `Android app${label ? `: ${label}` : ""}${manifest.packageName ? ` (${manifest.packageName.slice(0, 120)})` : ""}`, abilities });
    if (!permissions.has("INTERNET")) result.facts.push({ name, kind: "The app can't use the internet by itself" });
  }
  if (signer) result.facts.push({ name, kind: `Signed by ${signer.name || signer.organization || "an unnamed key"}`.slice(0, 160), signer: signer.sha256 });
  else if (manifest) result.facts.push({ name, kind: "The app has no signature, so a phone refuses to install it" });
  if (partOnly && !name.includes(" > ")) result.limits.push(`${name} is only a part of an app and has no code of its own. Check the main file too.`);

  const packer = findPacker(app.archives.flatMap((archive) => archive.names()));
  const wanted = [...new Set([manifest?.application, ...components.filter((c) => c.kind !== "activity-alias").map((c) => c.name)].filter(Boolean))];
  const own = wanted.filter((n) => !isLibraryClass(descriptor(n), code.homes));
  const missing = own.filter((n) => !code.classes.has(descriptor(n)));
  const mainName = manifest?.launcher?.target || manifest?.launcher?.name;
  const gone = !partOnly && own.length > 0 && (missing.length >= Math.max(3, own.length * 0.5) || missing.length === own.length || missing.includes(mainName) || missing.includes(manifest.application));
  if (packer) {
    result.facts.push({ name, kind: `Protected with ${packer.name}`, protector: packer.name });
    if (gone) result.limits.push(`${name} is protected with ${packer.name}. App makers do this to stop copying, so it is not a bad sign by itself, but this check can't read the hidden code.`);
  } else if (gone && manifest.needsSplits && !app.bundle) result.limits.push(`${name} is only a part of an app, so some of its code is missing here.`);
  else if (gone) sign("android-hidden-code", missing.slice(0, 5));
  if (!shipped && !partOnly && manifest?.hasCode && !gone) result.limits.push(`${name} contains no code that this check can read.`);

  result.family = findFamily(code);
  judge({ sign, result, code, manifest, label, signer, permissions, components, accessibility, listener, admin, nested, gone, packer, damage, partOnly, scripts: await readScripts(app.archives) });

  const strings = [];
  for (const dex of dexes) for (let i = 0; i < dex.stringIds.count; i++) { const text = dex.string(i); if (text.length > 5 && text.length < 20000 && /[./]/.test(text) && !/^\(?[[L][\w/$[;]+;$/.test(text)) strings.push(text); }
  result.texts.push({ source: name, text: withoutKeyless(strings.join("\n")) });
  const hidden = crackStrings([...code.ownStrings].slice(0, 60000));
  if (hidden.length) result.decoded.push({ source: `${name} (decoded: hidden text)`, text: hidden.join("\n") });
  for (const file of nested) if (file.kind === "app" || file.kind === "library" || file.kind === "archive" && /\.(?:apk|jar|zip)$/i.test(file.name)) result.files.push({ name: file.kind === "app" && !/\.apk$/i.test(file.name) ? `${file.name}.apk` : file.name, bytes: file.bytes });
  result.unpacked = app.archives.reduce((sum, archive) => sum + archive.unpacked, 0);
  if (app.archives.some((archive) => archive.damaged || archive.unread)) result.limits.push(`Some files inside ${name} could not be read.`);
  return result;
}

function judge({ sign, result, code, manifest, label, signer, permissions, components, accessibility, listener, admin, nested, gone, packer, damage, partOnly, scripts }) {
  if (!manifest || partOnly) return;
  const online = permissions.has("INTERNET");
  const mayReadSms = permissions.has("READ_SMS") || permissions.has("RECEIVE_SMS");
  const controls = Boolean(accessibility && (accessibility.sees || accessibility.presses) && (accessibility.presses || code.can(PRESS) || gone));
  const lies = [];
  let deceives = Boolean(damage.length || gone && !packer);
  const strong = (id, evidence, value = 1, source) => { sign(id, evidence, source); lies.push(value); };

  const brand = findBrand(label, manifest.packageName);
  const testKey = signer && TEST_KEYS.has(signer.sha256);
  const debugKey = signer && !testKey && signer.name === "Android Debug";
  if (brand && !brand.genuine) deceives = true;
  if (brand && !brand.genuine) strong(brand.system ? "android-fake-system" : "android-fake-name", [`${label} (${manifest.packageName})`]);
  if (isOfficialName(manifest.packageName) && (testKey || debugKey)) { deceives = true; strong("android-fake-copy", [`${manifest.packageName}, signed by ${signer.name || "a public key"}`]); }
  if (testKey) { sign("android-test-key", ["Android test key"]); lies.push(0.5); }
  else if (debugKey) sign("android-debug-key", [signer.name]);
  const official = signer && !testKey && !debugKey && /google|android|samsung|lineage|graphene/i.test(`${signer.name} ${signer.organization}`);
  if (/^(?:com\.google|com\.android|google|android)\./.test(manifest.packageName) && !official && ["SEND_SMS", "RECEIVE_SMS", "READ_SMS", "INSTALL_PACKAGES", "REQUEST_INSTALL_PACKAGES", "DELETE_PACKAGES", "SYSTEM_ALERT_WINDOW", "RECORD_AUDIO", "READ_CONTACTS", "RECEIVE_BOOT_COMPLETED"].some((p) => permissions.has(p))) strong("android-borrowed-package", [manifest.packageName, signer ? `signed by ${signer.name || signer.organization || "an unnamed key"}` : ""].filter(Boolean));
  const actions = new Set(components.flatMap((c) => c.filters.flatMap((f) => [...f.actions])));
  if (permissions.has("RECEIVE_SMS") && !actions.has("android.provider.Telephony.SMS_DELIVER") && components.some((c) => c.filters.some((f) => f.priority >= 999 && f.actions.includes("android.provider.Telephony.SMS_RECEIVED")))) sign("android-sms-first", ["android.provider.Telephony.SMS_RECEIVED"]);
  if (damage.length) lies.push(1);
  if (gone && !packer) lies.push(1);

  const carried = nested.filter((file) => file.kind === "app");
  const installs = permissions.has("REQUEST_INSTALL_PACKAGES") && (code.can(INSTALL) || gone);
  if (carried.length && installs) strong("android-carries-app", carried.map((f) => f.name));
  const loaders = code.having(LOAD_CODE);
  if (loaders.length) { sign("android-loads-code", loaders.slice(0, 3).map((m) => readableName(m.info.name))); lies.push(0.5); }

  const sensitive = mayReadSms || controls || listener || admin || installs;
  if (!manifest.launcher && !manifest.home && sensitive) strong("android-no-icon", [manifest.packageName]);
  const hiders = code.having(HIDE_ICON);
  if (hiders.length && sensitive) { sign("android-hides-icon", hiders.slice(0, 3).map((m) => readableName(m.info.name))); lies.push(0.5); }
  if (controls) sign("android-control", [accessibility.name]);

  const chat = (evidence) => [...evidence].map((t) => t.match(WEBHOOK)?.[0] ?? t.match(TOKEN)?.[0]).filter(Boolean).map((t) => `${t.slice(0, 60)}…`);
  const bots = code.having(BOT);
  const scriptBots = scripts.map(({ source, text }) => ({ source, evidence: [text.match(WEBHOOK)?.[0] ?? text.match(TOKEN)?.[0]].filter(Boolean) })).filter((s) => s.evidence.length);
  let reported = false;
  if (online && (mayReadSms || listener)) {
    const readers = code.having((mayReadSms ? SMS_READ : 0) | (listener ? NOTES_READ : 0));
    for (const reader of readers.slice(0, 40)) {
      const near = code.reach(reader, 2);
      const bot = near.find((mark) => mark.mask & BOT);
      if (bot) {
        sign("android-sms-bot", [readableName(reader.info.name), ...chat(bot.evidence)]);
        reported = true;
        break;
      }
    }
    if (!reported && mayReadSms) {
      for (const reader of readers.filter((mark) => mark.mask & SMS_READ).slice(0, 40)) {
        const near = code.reach(reader, 1);
        const address = near.find((mark) => mark.mask & ADDRESS);
        if (!address || !near.some((mark) => mark.mask & NETWORK)) continue;
        strong("android-sms-out", [readableName(reader.info.name), ...[...address.evidence].filter((t) => /^https?:/i.test(t)).slice(0, 2)]);
        break;
      }
    }
  }
  if (!reported && (bots.length || scriptBots.length) && (mayReadSms || listener || controls)) strong("android-bot-inside", bots.length ? chat(bots[0].evidence) : chat(scriptBots[0].evidence));
  for (const { source, text } of scripts) result.texts.push({ source, text: withoutKeyless(text) });

  if (mayReadSms && online && code.can(SMS_READ) && (reported || lies.some((value) => value >= 1))) result.targets.push({ id: "sms", evidence: [readableName(code.having(SMS_READ)[0].info.name)] });
  const powers = [controls, mayReadSms && online && (code.can(SMS_READ) || gone), listener && online, carried.length > 0 && installs].filter(Boolean).length;
  const total = lies.reduce((sum, value) => sum + value, 0);
  if (powers && total >= 2 && deceives) sign("android-together", []);
}

