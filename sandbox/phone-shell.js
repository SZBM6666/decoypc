import { JObject } from "./phone-vm.js";
import { concat, decode, encode, inputStream, make, outputStream } from "./phone-java.js";

const PROCESS = "Ljava/lang/Process;", MAX_OUTPUT = 200000, MAX_LINES = 200;
const SHELL = /^(?:\/\S*\/)?(?:sh|bash|su|toybox sh)(?:\s+(?:-|--?[a-z-]+|0|root))*$/;
const PROPERTIES = new Map(Object.entries({
  "ro.product.model": "Pixel 7", "ro.product.manufacturer": "Google", "ro.product.brand": "google", "ro.product.device": "panther", "ro.product.name": "panther", "ro.hardware": "panther", "ro.debuggable": "0", "ro.secure": "1", "ro.kernel.qemu": "",
  "ro.build.version.release": "14", "ro.build.version.sdk": "34", "ro.build.tags": "release-keys", "ro.build.type": "user", "ro.boot.verifiedbootstate": "green", "ro.serialno": "", "persist.sys.timezone": "Europe/Berlin", "gsm.operator.alpha": "Carrier",
}));

function words(line) {
  const found = [];
  for (const [, double, single, plain] of line.matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'|((?:[^\s"'\\]|\\.)+)/g)) found.push(double ?? single ?? plain);
  return found;
}

class Shell {
  constructor(vm, root) { Object.assign(this, { vm, phone: vm.world.phone, root, code: 0, ended: false, folder: "/", lines: 0 }); }

  one(line) {
    const { phone, vm } = this, [first = "", ...given] = words(line.replaceAll("$?", String(this.code))), name = first.split("/").pop();
    const plain = given.filter((word) => word[0] !== "-");
    this.code = 0;
    if (/^\w+=/.test(first) || name === "" || first[0] === "#") return "";
    if (name === "echo") return `${given.filter((word, i) => i || word !== "-n").join(" ")}${given[0] === "-n" ? "" : "\n"}`;
    if (name === "exit") { this.code = Number(given[0]) || 0; this.ended = true; return ""; }
    if (name === "id" || name === "whoami") { const user = this.root ? ["0", "root"] : ["10234", "u0_a234"]; return name === "id" && !given.includes("-u") ? `uid=${user[0]}(${user[1]}) gid=${user[0]}(${user[1]}) groups=${user[0]}(${user[1]})\n` : `${given.includes("-u") ? user[0] : user[1]}\n`; }
    if (name === "getprop") return plain.length ? `${PROPERTIES.get(plain[0]) ?? ""}\n` : [...PROPERTIES].map(([key, value]) => `[${key}]: [${value}]\n`).join("");
    if (name === "pwd") return `${this.folder}\n`;
    if (name === "cd") { this.folder = plain[0] ?? "/"; return ""; }
    if (name === "uname") return "Linux localhost 5.10.157-android13 aarch64\n";
    if (name === "date") return `${Math.trunc((vm.world.startTime ?? 1766620800000) / 1000)}\n`;
    if (name === "cat" && plain.length) { try { return decode(phone.readFile(vm, plain[0])).slice(0, MAX_OUTPUT); } catch { this.code = 1; return ""; } }
    if (name === "ls") { const names = phone.list(plain[0] ?? this.folder); if (!names) this.code = 1; return names ? `${names.join("\n")}\n` : ""; }
    if (/^(?:true|sleep|chmod|chown|mkdir|sync|setenforce|export|set|umask|mount|trap|exec|unset|readlink|input|am|pm|cmd|settings|svc|cp|mv|dd|touch|kill|killall|pkill|su|sh)$/.test(name)) return "";
    this.code = name === "which" || name === "command" ? 1 : 127;
    return "";
  }

  run(text) {
    let output = "";
    for (const line of text.split(/\n|;|&&|\|\|/)) {
      if (this.ended || this.lines++ > MAX_LINES) break;
      const [command, target] = line.trim().split(/\s*\d?>>?\s*(?!&)/);
      const made = this.one(command.replace(/\d?>&\d?/g, "").split("|")[0].trim());
      if (!target) output += made;
    }
    return output;
  }
}

export function startProcess(vm, command) {
  const { phone } = vm.world, text = String(command ?? "").trim();
  phone.run(text);
  const inner = text.match(/^(?:\/\S*\/)?(su|sh)\b.*?\s-c\s+["']?([\s\S]+?)["']?$/), root = /^(?:\/\S*\/)?su\b/.test(text);
  const shell = new Shell(vm, root), open = SHELL.test(text);
  const first = open ? "" : shell.run(inner ? inner[2] : text);
  const state = { shell, stream: inputStream(encode(first)), open, held: "" };
  state.stream.feeder = state;
  state.input = outputStream((bytes) => {
    const given = decode(bytes);
    for (const line of given.split("\n")) if (line.trim()) phone.run(line.trim());
    if (!open) return;
    state.held += given;
    const end = state.held.lastIndexOf("\n");
    if (end < 0) return;
    feed(state, shell.run(state.held.slice(0, end)));
    state.held = state.held.slice(end + 1);
  });
  state.input.n.close = () => { if (state.held) feed(state, shell.run(state.held)); state.held = ""; state.open = false; };
  return make(PROCESS, "process", state);
}

function feed(state, text) {
  if (!text) return;
  if (state.reader) { state.reader.n.text = state.reader.n.text.slice(state.reader.n.at) + text; state.reader.n.at = 0; } else { const { n } = state.stream; n.data = concat([n.data.subarray(n.at), encode(text)]); n.at = 0; }
}

export function follow(reader, source) {
  if (!(source instanceof JObject) || !source.feeder) return;
  reader.feeder = source.feeder;
  if (reader.kind === "reader") reader.feeder.reader = reader;
}

export const PROCESS_KIND = new Map(Object.entries({
  getInputStream: (s) => s.n.stream, getErrorStream: () => inputStream(new Uint8Array()), getOutputStream: (s) => s.n.input, destroy: (s) => { s.n.open = false; }, destroyForcibly: (s) => { s.n.open = false; return s; }, isAlive: (s) => s.n.open && !s.n.shell.ended,
  waitFor: (s, a) => { s.n.open = false; return a.length ? true : s.n.shell.code; },
  exitValue: (s, a, vm) => { if (s.n.open && !s.n.shell.ended) throw vm.error("Ljava/lang/IllegalThreadStateException;", "process hasn't exited"); return s.n.shell.code; },
}));
