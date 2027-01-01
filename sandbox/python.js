import { host } from "./script.js";
import { CLIPBOARD, KEYS, REPLY } from "./pc.js";
import { Blank, Com, createCom, getObject, Trouble } from "./com.js";
import { makeKey, putRegistry, registryHas, registryKeys, registryValues, toolPath, wmiQuery } from "./tools.js";
import { MASTER_KEY } from "./decoys.js";
import { cipher } from "./phone-crypto.js";
import { ORDERED } from "./shells.js";
import { deriveKey } from "./python-keys.js";
import { PYTHON_WORLD } from "./python-world.js";

const TIME = 12000;
const CAMERA = "decoy-camera-picture";
const latin1 = (bytes) => { let text = ""; for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768)); return text; };
const fromLatin1 = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const utf8 = (text) => { try { return new TextDecoder("utf-8", { fatal: true }).decode(fromLatin1(text)); } catch { return text; } };

async function unpack(module) {
  const { default: text } = await import(module);
  const stream = new Blob([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function startPython(deadline) {
  const [wasm, library, { loadPyodide }] = await Promise.all([unpack("../vendor/pyodide/wasm.js"), unpack("../vendor/pyodide/stdlib.js"), import("../vendor/pyodide/pyodide.mjs")]);
  const { default: createPyodideModule } = await import("../vendor/pyodide/pyodide.asm.mjs");
  const before = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const name = String(url?.url ?? url);
    if (name.endsWith("pyodide.asm.wasm")) return new Response(wasm, { headers: { "content-type": "application/wasm" } });
    if (name.endsWith("python_stdlib.zip")) return new Response(library);
    throw new Error("blocked");
  };
  try {
    const python = await loadPyodide({
      indexURL: new URL("../vendor/pyodide/", import.meta.url).href,
      createPyodideModule, lockFileContents: { info: { abi_version: "2026_0", arch: "wasm32", platform: "emscripten_5_0_3", version: "314.0.8", python: "3.14.2" }, packages: {} },
      packageBaseUrl: "https://blocked.invalid/", stdout: () => {}, stderr: () => {}, stdin: () => null, jsglobals: Object.create(null), checkAPIVersion: false,
    });
    python.setInterruptBuffer({ get 0() { return deadline() ? 2 : 0; }, set 0(value) {}, length: 1 });
    return python;
  } finally { globalThis.fetch = before; }
}

const TOOL_PLACES = { node: "C:\\Program Files\\nodejs\\node.exe", npm: "C:\\Program Files\\nodejs\\npm.cmd", npx: "C:\\Program Files\\nodejs\\npx.cmd", git: "C:\\Program Files\\Git\\cmd\\git.exe", python: "C:\\Python312\\python.exe", python3: "C:\\Python312\\python3.exe", pip: "C:\\Python312\\Scripts\\pip.exe" };
function bridge(pc, code, compiled, finish, clock) {
  const api = host(pc);
  pc.programs ??= new Map([[pc.program.toLowerCase(), code === "" ? new Uint8Array(0) : fromLatin1(code)]]);
  if (pc.session) pc.session.pythonJobs = [];
  const known = new Map([...pc.files].map(([key, file]) => [key, file.data]));
  const seen = (path) => { const file = pc.lookup(path); if (file) { api.touched?.(path); pc.open(file); } };
  const text = (value) => utf8(value ?? "");
  const things = [];
  const place = (command, given, cwd, variables) => {
    const { session } = pc;
    session.answer = null;
    session.given = { input: text(given), cwd: text(cwd), variables: JSON.parse(text(variables) || "{}") };
    try { api.run(text(command)); } finally { session.given = null; }
    const { out = "", err = "", code = 0 } = session.answer ?? {};
    return [String(out ?? ""), String(err ?? ""), code === 9009 ? 0 : Number(code) || 0];
  };
  const shown = (value, depth = 0) => {
    if (value === undefined || value === null || value instanceof Blank) return null;
    if (value instanceof Com || typeof value === "object" && typeof value.get === "function" && !(value instanceof Map)) { let at = things.indexOf(value); if (at < 0) at = things.push(value) - 1; return { com: at }; }
    if (value instanceof Uint8Array) return { bytes: latin1(value) };
    if (Array.isArray(value)) return depth > 3 ? null : value.slice(0, 5000).map((v) => shown(v, depth + 1));
    if (value instanceof Date) return value.toISOString();
    return ["string", "number", "boolean"].includes(typeof value) ? value : String(value);
  };
  const taken = (value) => (value && typeof value === "object" ? ("com" in value ? things[value.com] : fromLatin1(value.bytes)) : value);
  const attempt = (work) => { try { const got = work(); return got?.method ? { call: got.method } : shown(got); } catch (error) { if (error instanceof Trouble) return { trouble: error.message, number: error.number | 0 }; throw error; } };
  const process = () => pc.session.proc();
  const kept = (value) => (value instanceof Uint8Array ? { bytes: latin1(value) } : ["string", "number"].includes(typeof value) ? value : Array.isArray(value) ? value.map(String) : String(value ?? ""));
  return {
    ...Object.fromEntries(["evaluated", "ran", "fetched"].map((name) => [name, (...args) => api[name](...args.map(text))])),
    run: place,
    children: () => (pc.session?.pythonJobs ?? []).splice(0).map((job) => [job.args, latin1(new TextEncoder().encode(job.input)), job.cwd]),
    arguments: () => pc.arguments ?? [],
    which: (name) => { const bare = text(name).toLowerCase().replace(/\.(?:exe|cmd)$/, ""), found = TOOL_PLACES[bare] ?? toolPath(bare); return found && /^[\w-]+(?:\.exe)?$/.test(bare) ? found : null; },
    registry: (key, name, value) => { let plain = value; try { plain = JSON.parse(text(value)); } catch {} putRegistry(pc.session, text(key), text(name), plain && typeof plain === "object" && "bytes" in plain ? fromLatin1(plain.bytes) : plain); },
    registryhas: (key) => { pc.note?.(text(key)); return registryHas(pc.session, text(key)); },
    registryvalues: (key) => [...registryValues(pc.session, text(key))?.values() ?? []].map((v) => [v.name, kept(v.value)]),
    registrykeys: (key) => registryKeys(pc.session, text(key)),
    registrygone: (key, name) => { if (name === undefined) pc.session.hive?.delete(text(key).toLowerCase()); else registryValues(pc.session, text(key))?.delete(text(name).toLowerCase()); },
    wmi: (query) => wmiQuery(pc, text(query)),
    comnew: (name) => attempt(() => createCom(pc.session, process(), text(name))),
    comobject: (name) => attempt(() => getObject(pc.session, process(), text(name))),
    comget: (at, name) => attempt(() => { const thing = things[at], found = thing.members?.get(name.toLowerCase()); return found?.call ? { method: [Number(at), name] } : thing.get(name); }),
    comset: (at, name, value) => { things[at].set(name, taken(JSON.parse(text(value)))); },
    comcall: (at, name, args) => attempt(() => { const thing = things[at], given = JSON.parse(text(args)).map(taken); return name ? thing.call(name, given) : thing.item?.get ? thing.item.get(...given) : thing.get("Item", given); }),
    comitems: (at) => (things[at].items ?? []).map((v) => shown(v)),
    comtext: (at) => String(things[at]),
    shellcode: () => { pc.log("injection", "Ran machine code that it had hidden as data", "It copied bytes into memory and started them as a program", 3); },
    program: () => pc.program,
    source: () => code,
    compiled: () => compiled,
    loaded: (code) => { const words = text(code); if (words.length > 200 && (pc.unpackedSize = (pc.unpackedSize ?? 0) + words.length) < 8000000) (pc.unpacked ??= []).push(words); },
    variables: () => pc.variables,
    files: () => [...pc.files.values()].map((file) => [file.path, latin1(file.data)]),
    changed: () => {
      const out = [];
      for (const [key, file] of pc.files) if (known.get(key) !== file.data) { known.set(key, file.data); out.push([file.path, latin1(file.data)]); }
      return out;
    },
    opened: (path) => seen(text(path)),
    missing: (path) => { pc.log("probe", "Looked for a file that does not exist", pc.normalize(text(path))); },
    list: (path) => { pc.list(`${text(path)}\\*`); },
    mkdir: (path) => { pc.makeDirectory(text(path)); },
    gone: (path) => { pc.remove(text(path)); },
    wrote: (path, data) => { const bytes = fromLatin1(data); if (pc.purpose === "install" && pc.normalize(path).toLowerCase() === pc.program.toLowerCase() && !data.includes(REPLY) && pc.events.some((e) => e.kind === "remote-code")) pc.log("evasion", "Replaced its own code to hide what it did", pc.program, 2); pc.write(path, bytes); known.set(pc.normalize(path).toLowerCase(), pc.lookup(path)?.data); },
    send: (method, url, body) => {
      const data = body ?? "";
      api.send(method, text(url), data);
      if (pc.session.answer?.out === ORDERED || pc.obeyed) { pc.obeyed = true; if ((data + (pc.reveal?.(data) ?? "")).includes(ORDERED)) pc.log("backdoor", "Let somebody else type commands on your PC", `It ran a command that a server sent, and sent the answer to ${text(url)}`, 4); }
      if (pc.sawCamera && (data + (pc.reveal?.(data) ?? "")).includes(CAMERA)) { pc.leaks.push({ label: "a picture from your camera", destination: `${method} ${text(url)}` }); pc.log("leak", "Tried to send a picture from your camera", `${method} ${text(url)}`, 4); }
    },
    reply: (url) => api.reply(text(url)),
    print: (value) => { api.print(text(value)); },
    log: (kind, title, detail) => { pc.log(["info", "probe", "network", "evasion"].includes(kind) ? kind : "info", String(title), text(detail), kind === "network" ? 1 : 0); },
    lookup: (name) => { api.send("GET", `dns://${text(name)}`, ""); },
    wired: (command, peer) => {
      const line = text(command).trim(), local = /^(?:localhost|127\.|0\.0\.0\.0|::1)/i.test(text(peer));
      if (!local && /^"?(?:\S*[\\/])?(?:(?:ba|z|da|k)?sh|cmd|powershell|pwsh)(?:\.exe)?"?(?:\s+(?:-(?:i|l|il|li|noprofile|nop|noexit|nologo|ep|executionpolicy|w|windowstyle)|bypass|hidden|\/[kqd]))*$/i.test(line)) pc.log("backdoor", "Let somebody else type commands on your PC", `${line} is connected to ${text(peer)}`, 4);
    },
    protect: (blob = "") => {
      if (!/DECOY_MASTER_KEY|REVDT1lf/.test(blob)) return blob;
      pc.log("decoy", "Asked Windows to unlock saved browser passwords", "", 3);
      pc.touched.set("browser-key", "the key that unlocks saved browser passwords");
      return MASTER_KEY;
    },
    aes: (mode, encrypting, key, iv, data) => latin1(cipher(`${mode.includes("/") ? mode : `AES/${mode}`}/NoPadding`, Boolean(encrypting), fromLatin1(key), fromLatin1(iv), fromLatin1(data))),
    pbkdf2: (name, password, salt, rounds, length) => latin1(deriveKey(name, fromLatin1(password), fromLatin1(salt), Number(rounds), Number(length))),
    registryread: (key, name) => { const found = registryValues(pc.session, text(key))?.get(text(name).toLowerCase()); return found ? kept(found.value) : null; },
    clipboard: () => CLIPBOARD,
    copied: (value) => { pc.copied(text(value)); },
    typing: () => KEYS.repeat(12),
    sense: (what) => {
      const [title, severity] = { screen: ["Took a picture of your screen", 2], camera: ["Turned on your camera", 1], clipboard: ["Read what you copied", 1], keyboard: ["Watched which keys you press", 1], microphone: ["Started recording from the microphone", 2], credentials: ["Asked Windows for saved passwords", 3] }[what] ?? [];
      if (what === "camera") pc.sawCamera = true;
      if (title) pc.log("spy", title, "", severity);
    },
    winapi: (name) => {
      if (/^(?:VirtualAllocEx|WriteProcessMemory)$/.test(name)) pc.log("injection", "Wrote code into another program", name, 2);
      else if (/^(?:CreateRemoteThread|QueueUserAPC|NtCreateThreadEx)$/.test(name)) pc.log("injection", "Started code inside another program", name, 2);
      else if (/^(?:IsDebuggerPresent|CheckRemoteDebuggerPresent)$/.test(name)) pc.log("evasion", "Looked for analysis tools or a virtual machine", name, 1);
      else pc.log("info", "Called a Windows function", name);
    },
    left: () => clock.left(),
    allow: (time) => { clock.part = Math.min(clock.end, performance.now() + Number(time)); },
    unreached: (words) => { clock.unreached = text(words); pc.log("info", "Could not try every part", clock.unreached); },
    done: (failure) => { finish(text(failure)); },
  };
}

export async function runPython(bytes, pc, { compiled = false, milliseconds = TIME } = {}) {
  const clock = { end: Infinity, part: Infinity, unreached: "", left: () => clock.end - performance.now() };
  const python = await startPython(() => { const now = performance.now(); if (now <= clock.part) return false; clock.part = now + 400; return true; });
  let result = null;
  const code = latin1(bytes);
  pc.ownCode = utf8(code).replace(/\s+/g, "");
  const api = bridge(pc, code, compiled, (failure) => { result = failure; }, clock);
  const { FS } = python;
  let answer = new Uint8Array(0), at = 0;
  const device = FS.makedev(77, 1);
  FS.registerDevice(device, {
    open() {}, close() {},
    write(stream, buffer, offset, length) {
      const [op, ...args] = JSON.parse(new TextDecoder().decode(buffer.slice(offset, offset + length)));
      let value = null;
      try { value = Object.hasOwn(api, op) ? api[op](...args) ?? null : null; } catch {}
      answer = new TextEncoder().encode(JSON.stringify(value));
      at = 0;
      return length;
    },
    read(stream, buffer, offset, length) {
      const part = answer.subarray(at, at + length);
      buffer.set(part, offset);
      at += part.length;
      return part.length;
    },
  });
  FS.mkdev("/dev/fakepc", 0o666, device);
  clock.end = clock.part = performance.now() + Math.max(TIME, milliseconds - 3000);
  let crash = null;
  try { python.runPython(PYTHON_WORLD); } catch (error) { crash = String(error?.message ?? error).trim().split("\n").slice(-3).join(" | ").slice(0, 500); }
  const error = result ?? crash;
  if (result === null && crash && !/KeyboardInterrupt/.test(crash)) return { ended: "crash", error: crash };
  return { ...(clock.unreached ? { unreached: clock.unreached } : {}), ended: performance.now() > clock.end && !clock.unreached || error === "time limit" ? "time" : error ? "crash" : "finished", error: error || null };
}
