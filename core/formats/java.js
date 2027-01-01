import { crackStrings } from "../decoders.js";

const MAX_TEXT = 24 * 1024 * 1024;
const REPOSITORY = /^https?:\/\/(?:[\w.-]+\.)?(?:maven\.org|apache\.org|jitpack\.io|papermc\.io|spongepowered\.org|minecraftforge\.net|neoforged\.net|fabricmc\.net|quiltmc\.org|sonatype\.org|gradle\.org|mojang\.com|minecraft\.net|spigotmc\.org|codemc\.(?:io|org)|jetbrains\.(?:com|space)|kotlinlang\.org|openjdk\.org|oracle\.com|w3\.org|aliyun\.com|essentialx\.net|google\.com|googleapis\.com|maven\.[\w.-]+|repo\d?\.[\w.-]+)(?::\d+)?(?:\/|$)/i;
const SESSION_READER = /^net\/minecraft\/(?:util\/Session|client\/util\/Session|client\/session\/Session|client\/User|class_320)\.(?:getAccessToken|getSessionId|getToken|func_148254_d|func_111286_b|method_1674|method_1675|m_92547_|m_92544_)$/;
const PROTECTORS = [
  ["Allatori", /ALLATORIxDEMO|Obfuscation by Allatori/], ["Zelix KlassMaster", /Zelix KlassMaster|\bZKM\d/], ["Skidfuscator", /skidfuscator/i],
  ["qProtect", /qprotect/i], ["Branchlock", /branchlock/i], ["Bozar", /com\/bozar|bozar obfuscator/i], ["Paramorphism", /paramorphism/i],
  ["Radon", /me\/itzsomebody\/radon/i], ["JNIC", /dev\/jnic|jnic\.(?:dev|io)/i], ["Stringer", /com\/licel\/stringer/i],
];
const HIDES_TEXT = new Set(PROTECTORS.map(([name]) => name));

function readText(bytes, from, to) {
  let out = "";
  for (let i = from; i < to;) {
    const a = bytes[i++];
    if (a < 0x80) out += String.fromCharCode(a);
    else if ((a & 0xe0) === 0xc0) out += String.fromCharCode(((a & 0x1f) << 6) | (bytes[i++] & 0x3f));
    else { out += String.fromCharCode(((a & 0x0f) << 12) | ((bytes[i] & 0x3f) << 6) | (bytes[i + 1] & 0x3f)); i += 2; }
  }
  return out;
}

const isReadable = (text) => /^[\t\n\r\x20-\x7e]+$/.test(text);

function builtStrings(code, integers) {
  const found = [];
  const push = (at) => {
    const op = code[at];
    if (op >= 2 && op <= 8) return { value: op - 3, next: at + 1 };
    if (op === 0x10) return { value: (code[at + 1] << 24) >> 24, next: at + 2 };
    if (op === 0x11) return { value: ((code[at + 1] << 24) >> 16) | code[at + 2], next: at + 3 };
    if (op === 0x12 && integers.has(code[at + 1])) return { value: integers.get(code[at + 1]), next: at + 2 };
    return null;
  };
  for (let i = 0; i < code.length; i++) {
    if (code[i] === 0xbc && (code[i + 1] === 8 || code[i + 1] === 5)) {
      const store = code[i + 1] === 8 ? 0x54 : 0x55;
      const values = [];
      let at = i + 2;
      while (code[at] === 0x59) {
        const slot = push(at + 1);
        const value = slot && push(slot.next);
        if (!value || code[value.next] !== store || slot.value !== values.length) break;
        values.push(value.value & 0xffff);
        at = value.next + 1;
      }
      if (values.length >= 4) {
        found.push(String.fromCharCode(...values.map((v) => (store === 0x54 ? v & 255 : v)).slice(0, 8000)));
        i = at - 1;
      }
      continue;
    }
    if (code[i] !== 0x10) continue;
    const values = [];
    let at = i;
    let call = -1;
    while (values.length < 8000) {
      const value = push(at);
      if (!value || code[value.next] !== 0xb6) break;
      const target = (code[value.next + 1] << 8) | code[value.next + 2];
      if (call >= 0 && call !== target) break;
      call = target;
      values.push(value.value);
      at = value.next + 3;
    }
    if (values.length >= 6 && values.every((v) => v > 8 && v < 127)) {
      found.push(String.fromCharCode(...values));
      i = at - 1;
    }
  }
  return found;
}

export function parseClass(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 24 || view.getUint32(0) !== 0xcafebabe) return null;
  const count = view.getUint16(8);
  const pool = new Array(count);
  const integers = new Map();
  let at = 10;
  try {
    for (let i = 1; i < count; i++) {
      const tag = bytes[at];
      if (tag === 1) {
        const length = view.getUint16(at + 1);
        if (at + 3 + length > bytes.length) return null;
        pool[i] = { tag, from: at + 3, to: at + 3 + length };
        at += 3 + length;
      } else if (tag === 3) { integers.set(i, view.getInt32(at + 1)); at += 5; }
      else if (tag === 4) at += 5;
      else if (tag === 5 || tag === 6) { at += 9; i++; }
      else if (tag === 7 || tag === 8 || tag === 16 || tag === 19 || tag === 20) { pool[i] = { tag, a: view.getUint16(at + 1) }; at += 3; }
      else if (tag === 15) at += 4;
      else if ((tag >= 9 && tag <= 12) || tag === 17 || tag === 18) { pool[i] = { tag, a: view.getUint16(at + 1), b: view.getUint16(at + 3) }; at += 5; }
      else return null;
    }
    const text = (index) => {
      const entry = pool[index];
      if (entry?.tag !== 1) return "";
      return (entry.text ??= readText(bytes, entry.from, entry.to));
    };
    const className = (index) => (pool[index]?.tag === 7 ? text(pool[index].a) : "");
    const result = { name: className(view.getUint16(at + 2)), strings: [], calls: new Set(), built: [], givesAdmin: false, dynamic: 0 };
    let setOp = -1;
    for (let i = 1; i < count; i++) {
      const entry = pool[i];
      if (entry?.tag === 8) result.strings.push(text(entry.a));
      else if (entry?.tag === 10 || entry?.tag === 11) {
        const method = text(pool[entry.b]?.a);
        if (method === "setOp") setOp = i;
        result.calls.add(`${className(entry.a)}.${method}`);
      } else if (entry?.tag === 18) result.dynamic++;
    }

    at += 6;
    at += 2 + view.getUint16(at) * 2;
    for (let group = 0; group < 2; group++) {
      const members = view.getUint16(at);
      at += 2;
      for (let m = 0; m < members; m++) {
        let attributes = view.getUint16(at + 6);
        at += 8;
        while (attributes--) {
          const length = view.getUint32(at + 2);
          if (group === 1 && text(view.getUint16(at)) === "Code") {
            const size = view.getUint32(at + 10);
            const code = bytes.subarray(at + 14, Math.min(at + 14 + size, bytes.length));
            result.built.push(...builtStrings(code, integers));
            for (let i = 0; setOp > 0 && i + 3 < code.length; i++) {
              if (code[i] === 4 && (code[i + 1] === 0xb9 || code[i + 1] === 0xb6) && ((code[i + 2] << 8) | code[i + 3]) === setOp) result.givesAdmin = true;
            }
          }
          at += 6 + length;
        }
      }
    }
    return result;
  } catch {
    return null;
  }
}

export function readClasses(files) {
  const report = { strings: [], decoded: [], signs: [], session: null, damaged: 0, dynamic: 0, count: 0, protector: null, shortNames: 0 };
  let size = 0;
  for (const file of files) {
    const parsed = parseClass(file.bytes);
    if (!parsed) { report.damaged++; continue; }
    report.count++;
    if (/^(?:[\w$]+\/)*[a-zA-Z]{1,2}$/.test(parsed.name)) report.shortNames++;
    const cracked = crackStrings([...parsed.strings, ...parsed.built]);
    const built = parsed.built.filter(isReadable);
    const hidden = [...built, ...cracked];
    const visible = parsed.strings.filter(Boolean);
    for (const text of visible) {
      if (size > MAX_TEXT) break;
      size += text.length;
      report.strings.push(text);
    }
    if (hidden.length && report.decoded.length < 4000) report.decoded.push(...hidden);
    if (!report.protector) report.protector = PROTECTORS.find(([, pattern]) => pattern.test(parsed.name) || visible.some((s) => s.length < 400 && pattern.test(s)) || [...parsed.calls].some((c) => pattern.test(c)))?.[0] ?? null;
    judgeClass(file.name, parsed, visible, hidden, report);
  }
  report.renamed = report.count >= 10 && report.shortNames > report.count * 0.5;
  report.hidesText = HIDES_TEXT.has(report.protector);
  return report;
}

function judgeClass(source, { calls, givesAdmin }, visible, hidden, report) {
  const has = (...names) => names.some((name) => calls.has(name));
  const everything = [...visible, ...hidden];
  const isUrl = (s) => /^https?:\/\/[^\s]{4,}/i.test(s);
  const hiddenUrl = hidden.find((s) => isUrl(s) && !REPOSITORY.test(s));
  const url = hiddenUrl ?? visible.find((s) => isUrl(s) && !REPOSITORY.test(s) && !/^https?:\/\/(?:[\w.-]+\.)?(?:github\.com|githubusercontent\.com)\//i.test(s));
  const loadsClasses = has("java/net/URLClassLoader.<init>", "java/net/URLClassLoader.newInstance") || everything.includes("java.net.URLClassLoader") || [...calls].some((c) => c.endsWith(".defineClass"));
  const starts = has("java/lang/Runtime.exec", "java/lang/ProcessBuilder.<init>") || hidden.some((s) => s === "java.lang.Runtime" || s === "java.lang.ProcessBuilder");
  const downloads = has("java/net/URL.openStream", "java/net/URL.openConnection", "java/net/http/HttpClient.send", "java/nio/channels/FileChannel.transferFrom", "java/nio/file/Files.copy");
  const add = (id, evidence) => report.signs.push({ id, source, evidence });

  if (loadsClasses && url) add("remote-class", [url]);
  if (hiddenUrl && (loadsClasses || starts)) add("hidden-address", [hiddenUrl]);
  const program = everything.find((s) => /\.(?:exe|scr|bat|vbs|ps1)$/i.test(s) && s.length < 200);
  if (url && starts && downloads && program) add("java-download-run", [url, program]);
  if (givesAdmin && [...calls].some((c) => /(?:AsyncPlayerChatEvent|AsyncChatEvent|PlayerChatEvent)\.(?:getMessage|message)$/.test(c))) add("chat-admin", ["setOp(true)"]);

  const reader = [...calls].find((c) => SESSION_READER.test(c));
  if (reader) {
    report.session ??= { source, evidence: [reader.replaceAll("/", ".")] };
    const receiver = everything.find((s) => /discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d{5,}|api\.telegram\.org\/bot\d/i.test(s));
    if (receiver) add("session-sent", [reader.replaceAll("/", "."), receiver]);
  }
}

export function describeJar(files) {
  const text = (name) => {
    const file = files.find((f) => f.name === name && f.bytes);
    return file ? new TextDecoder().decode(file.bytes.subarray(0, 200000)) : "";
  };
  const label = (value) => (value ?? "").replace(/[^\p{L}\p{N} ._'()&+-]/gu, "").trim().slice(0, 60);
  const named = (kind, value) => (label(value) ? `${kind}: ${label(value)}` : kind);
  const fabric = text("fabric.mod.json") || text("quilt.mod.json");
  if (fabric) return named("Minecraft mod (Fabric)", fabric.match(/"name"\s*:\s*"([^"\n]{1,80})"/)?.[1]);
  const forge = text("META-INF/mods.toml") || text("META-INF/neoforge.mods.toml");
  if (forge) return named("Minecraft mod (Forge)", forge.match(/displayName\s*=\s*"([^"\n]{1,80})"/)?.[1]);
  const oldForge = text("mcmod.info");
  if (oldForge) return named("Minecraft mod (Forge)", oldForge.match(/"name"\s*:\s*"([^"\n]{1,80})"/)?.[1]);
  const plugin = text("plugin.yml") || text("paper-plugin.yml") || text("bungee.yml") || text("velocity-plugin.json");
  if (plugin) return named("Minecraft server plugin", plugin.match(/^[ \t]{0,20}"?name"?[ \t]{0,20}:[ \t]{0,20}["']?([^"'\r\n#]{1,80})/m)?.[1]);
  return "Java program";
}
