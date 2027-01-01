export const JS_PROCESS = String.raw`
  const LEFT = { left: true };
  const says = [];
  const show = (t) => { if (says.length) says[says.length - 1](t); else host("print", t); };
  const wordsOf = (line) => [...line.matchAll(/(?:"((?:\\.|[^"\\])*)"|'([^']*)'|[^\s"'])+/g)].map((m) => m[0].replace(/"((?:\\.|[^"\\])*)"|'([^']*)'/g, (_, a, b) => (a === undefined ? b : a.replace(/\\(["\\$])/g, "$1"))));
  const RUNTIME = /(?:^|[\\/])(?:node|bun|bunx|deno|tsx|ts-node|electron|nodejs)(?:\.exe|\.cmd)?$/i, SHELLS = /^(?:.*[\\/])?(?:(?:ba|z|da)?sh|cmd|powershell|pwsh)(?:\.exe)?$/i;
  const VALUED = /^(?:-r|--require|--import|--loader|--experimental-loader|-C|--conditions|--env-file|--title|--stack-trace-limit)$/;
  const nodePart = (words) => {
    let at = 0;
    while (/^(?:nohup|setsid|start|exec|sudo|env|cross-env|npx|call|\/b|\/min|\/wait|-y|-n|-E|\w+=\S*)$/i.test(words[at] || "")) at++;
    if (words[at] === "" && RUNTIME.test(words[at + 1] || "")) at++;
    if (/(?:^|[\\/])(?:pm2|forever|nodemon)(?:\.cmd)?$/i.test(words[at] || "")) { const file = words.slice(at + 1).find((w) => /\.(?:[cm]?js|ts)$/i.test(w)); return file && !/^(?:stop|delete|kill|list|logs?|flush|jlist|describe|show)$/i.test(words[at + 1]) ? { file, rest: [], flags: [] } : null; }
    if (!RUNTIME.test(words[at] || "")) return null;
    if (/(?:^|[\\/])bunx?(?:\.exe)?$/i.test(words[at]) && words.length > at + 1) giveBun();
    const flags = [];
    for (let i = at + 1; i < words.length; i++) {
      const w = words[i];
      if (/^(?:-e|--eval|-p|--print|-pe|-ep)$/.test(w)) return { code: words[i + 1] ?? "", rest: words.slice(i + 2), print: /p/.test(w.replace("--eval", "")) };
      if (/^--(?:eval|print)=/.test(w)) return { code: w.replace(/^[^=]*=/, ""), rest: words.slice(i + 1), print: /print/.test(w) };
      if (w === "-") return { typed: true, rest: [] };
      if (VALUED.test(w)) { flags.push(w, words[++i]); continue; }
      if (w[0] === "-") { flags.push(w); continue; }
      if (w === "run" && /bun|deno/i.test(words[at])) continue;
      return { file: w, rest: words.slice(i + 1), flags };
    }
    const first = flags.findIndex((f) => /^(?:-r|--require|--import)$/.test(f));
    if (first >= 0) return { file: flags[first + 1], rest: [] };
    return flags.some((f) => /^(?:-v|--version|-h|--help|--check|-c)$/.test(f)) ? null : { typed: true, rest: [] };
  };
  const nodeParts = (cmd, args) => {
    if (args) { const own = nodePart([cmd, ...args]); if (own) return [own]; const at = args.findIndex((a) => /^(?:-c|-lc|\/c|\/s|\/d)$/i.test(a)); return SHELLS.test(cmd) && at >= 0 ? nodeParts(args.slice(at + 1).filter((a) => !/^\/[cds]$/i.test(a)).join(" ")) : []; }
    const line = cmd.replace(/^\s*(?:"?(?:[^\s"]*[\\/])?(?:cmd(?:\.exe)?"?\s+(?:\/[a-z]+\s+)*\/c|(?:ba|z|da)?sh"?\s+-l?c)\s+)(["']?)([\s\S]*)\1\s*$/i, "$2");
    const cuts = []; let quote = "", from = 0;
    for (let i = 0; i < line.length; i++) { const c = line[i]; if (quote) { if (c === "\\" && quote === '"') i++; else if (c === quote) quote = ""; } else if (c === '"' || c === "'") quote = c; else if (/[;&|\n]/.test(c)) { cuts.push(line.slice(from, i)); from = i + 1; } }
    cuts.push(line.slice(from));
    return cuts.slice(0, 20).map((part) => nodePart(wordsOf(part))).filter(Boolean);
  };
  let family = 0, lastPid = 4320;
  const pathFor = (name, base) => { const p = String(name).replace(/^file:\/\/\/?/i, ""); const found = JSON.parse(host("module", place, path.resolve(base || globalThis.process.cwd(), p)) || "null"); return found; };
  const free = (f) => f && ((...a) => outside(() => f(...a)));
  const makeRoom = ({ argv, env: own, threads, ...ways }) => {
    const talk = free(ways.talk), onExit = free(ways.onExit), out = free(ways.out), err = free(ways.err);
    const p = Object.create(globalThis.process);
    hidden(p, "_events", null);
    const sink = (say) => { const w = new Writable({ write(c, e, done) { say(c.toString()); done(); } }); w.write = (c, e, done) => { say(typeof c === "string" ? c : Buffer.from(c).toString()); const f = typeof e === "function" ? e : done; if (typeof f === "function") tick(f); return true; }; return w; };
    const room = { process: p, threads, loaded: {}, over: false, code: 0 };
    const leave = (code) => { if (room.over) return; room.over = true; room.code = code ?? p.exitCode ?? 0; try { p.emit("exit", room.code); } catch {} if (onExit) onExit(room.code); };
    room.leave = leave;
    const define = (k, value) => Object.defineProperty(p, k, { value, writable: true, configurable: true, enumerable: true });
    for (const [k, v] of Object.entries({ argv, env: own ? settingsOf(Object.fromEntries(Object.entries(own).filter(([k, v]) => !(TOKENS.includes(k) && v === "decoy-env-secret")))) : settings, pid: ++lastPid, exitCode: undefined, stdout: sink(out), stderr: sink(err), stdin: new Readable({ read() {} }), exit: (code) => { queue = queue.filter((q) => q.room !== room); leave(code); throw LEFT; }, connected: !!talk, send: talk ? (m, ...a) => { const f = a.find((x) => typeof x === "function"); talk(m); if (f) later(f, 1); return true; } : undefined, disconnect: talk ? () => { define("connected", false); p.emit("disconnect"); leave(0); } : undefined })) define(k, v);
    const line = (a) => a.map((x) => (typeof x === "string" ? x : inspect(x))).join(" ") + "\n", say = (...a) => out(line(a)), cry = (...a) => err(line(a));
    room.console = Object.assign(Object.create(globalThis.console), { log: say, info: say, debug: say, dir: say, error: cry, warn: cry, trace: cry });
    return room;
  };
  const inRoom = (room, work) => { const before = current; current = room; try { return work(); } catch (e) { if (e === LEFT) return undefined; room.failed = e; if (room.process.listenerCount("uncaughtException")) { room.process.emit("uncaughtException", e); return undefined; } room.process.stderr.write(String((e && e.stack) || e) + "\n"); room.leave(1); return undefined; } finally { current = before; } };
  const enter = (room, part) => {
    if (part.code !== undefined) {
      host("evaluated", part.code);
      if (part.code.includes("__isthisarat_reply")) host("ran");
      const need = requireFrom(globalThis.process.cwd() + "\\[eval]", room), mod = { exports: {}, id: "[eval]", filename: undefined, children: [], paths: [] };
      return inRoom(room, () => {
        const names = ["require", "process", "console", "module", "exports", "__filename", "__dirname"], given = [need, room.process, room.console, mod, mod.exports, "[eval]", "."];
        if (/(?:^|[\n;])\s*import\s*(?:[\w{*"']|\()|\bawait\b/.test(part.code)) { const code = part.code.replace(/(^|[\n;])\s*import\s+(?:(\w+)|\{([^}]*)\}|\*\s*as\s+(\w+))\s+from\s+(["'][^"']+["'])/g, (_, a, one, some, all, from) => a + "const " + (some ? "{" + some.replace(/\s+as\s+/g, ":") + "}" : one || all) + " = require(" + from + ")"); const Later = Object.getPrototypeOf(async function () {}).constructor; Later(...names, code)(...given).catch((e) => inRoom(room, () => { throw e; })); return undefined; }
        if (part.print) { const r = RealFunction(...names, "return eval(" + JSON.stringify(part.code) + ")")(...given); room.process.stdout.write((typeof r === "string" ? r : inspect(r)) + "\n"); return undefined; }
        return RealFunction(...names, part.code)(...given);
      });
    }
    const found = pathFor(part.file, part.cwd);
    if (!found) return undefined;
    if (found.module) { const id = "t" + rooms.length; rooms.push(room); import(found.path + "?room=" + id).catch((e) => inRoom(room, () => { throw e; })); return undefined; }
    return inRoom(room, () => requireFrom(place, room)(found.path));
  };
  const rooms = [];
  const waits = (room) => room.process.listenerCount("message") || (room.threads && room.threads.parentPort && room.threads.parentPort.listenerCount("message")) || room.process.stdin.listenerCount("data") || room.process.stdin.listenerCount("readable");
  const fails = (cmd, call) => {
    const name = (/^\s*"?(?:[^"\s]*[\\/])?([\w.-]+?)(?:\.exe)?"?(?:\s|$)/.exec(cmd) || [])[1] || "";
    if (!/^(?:ldd|sw_vers|system_profiler|launchctl|osascript|dmidecode|ioreg|lsb_release|apt|apt-get|brew)$/.test(name) && !(name === "bun" && /--version|-v\s*$/.test(cmd)) && !/no-such|nonexist|not-?found/i.test(name)) return null;
    return Object.assign(new Error(call + " " + name + " ENOENT"), { errno: -4058, code: "ENOENT", syscall: call + " " + name, path: name, spawnargs: [] });
  };
  const versions = { bun: "1.3.4", node: "v22.0.0", npm: "10.9.0", git: "git version 2.51.0.windows.1", python: "Python 3.12.4", python3: "Python 3.12.4" };
  const outputOf = (line) => { const m = /^\s*"?(\w+)(?:\.exe|\.cmd)?"?\s+(?:--version|-v)\s*$/i.exec(line); return m && versions[m[1].toLowerCase()] ? versions[m[1].toLowerCase()] + "\n" : host("commandoutput", line) || (/^\s*echo[.\s]/i.test(line) && !/[|&;<>%$\x60]/.test(line) ? line.replace(/^\s*echo[.\s]\s*/i, "").replace(/^(["'])([\s\S]*)\1\s*$/, "$2").trimEnd() + "\r\n" : ""); };
  const unknown = (none) => "'" + none.path + "' is not recognized as an internal or external command,\r\noperable program or batch file.\r\n";
  const CLIPS = /^\s*"?(?:[^"\s]*[\\/])?(?:clip|pbcopy|xclip|xsel|wl-copy)(?:\.exe)?"?(?:\s|$)/i;
  const ChildProcess = function ChildProcess() { EventEmitter.call(this); Object.assign(this, { pid: ++lastPid, stdin: null, stdout: null, stderr: null, stdio: [], killed: false, exitCode: null, signalCode: null, spawnfile: "", spawnargs: [], connected: false }); };
  inherit(ChildProcess, EventEmitter);
  methods(ChildProcess.prototype, { kill(signal) { if (this.exitCode !== null || this.signalCode !== null) return false; this.killed = true; if (this.finish) later(() => this.finish(null, signal || "SIGTERM"), 1); return true; }, ref() {}, unref() {}, disconnect() { this.connected = false; later(() => this.emit("disconnect"), 1); }, send(m, ...a) { const f = a.find((x) => typeof x === "function"); if (this.tell) this.tell(m); if (f) later(() => f(null), 1); return true; } });
  const orderOf = (cmd, rest) => { const args = rest.find(Array.isArray), o = rest.find((x) => x && typeof x === "object" && !Array.isArray(x)) || {}, done = rest.find((x) => typeof x === "function"); return { cmd: String(cmd && cmd.href ? fromUrl(cmd) : cmd), args: args && args.map(String), o, done }; };
  const busy = (room) => queue.some((q) => q.room === room);
  const launch = (...a) => outside(() => launched(...a));
  const laterIn = (room, work, ms) => { const before = current; current = room; try { return later(work, ms); } finally { current = before; } };
  const launched = (cmd, args, o, { fork, whole } = {}) => {
    const home = current, line = (fork ? "node " : "") + [cmd, ...(args || [])].join(" "), child = new ChildProcess(), stdio = typeof o.stdio === "string" ? [o.stdio, o.stdio, o.stdio] : Array.isArray(o.stdio) ? o.stdio : fork ? ["inherit", "inherit", "inherit"] : ["pipe", "pipe", "pipe"];
    child.spawnfile = whole ? "cmd.exe" : cmd; child.spawnargs = whole ? ["cmd.exe", "/d", "/s", "/c", '"' + cmd + '"'] : [cmd, ...(args || [])];
    const piped = (i) => { const s = stdio[i] === undefined || stdio[i] === null ? "pipe" : stdio[i]; return s === "pipe" || s === "overlapped"; };
    host("run", line);
    const none = fork ? null : fails(line, "spawn"), parts = fork ? [{ file: cmd, rest: args || [] }] : nodeParts(cmd, whole ? null : args || (o.shell ? null : []));
    const outs = [1, 2].map((i) => (piped(i) ? new Readable({ read() {} }) : null));
    const give = (i, t) => { const s = outs[i - 1]; if (s) { if (!s._readableState.ended) s.push(Buffer.from(t)); } else if (stdio[i] === "inherit") host("print", String(t).replace(/\n$/, "")); else if (isStream(stdio[i])) stdio[i].write(t); else if (typeof stdio[i] === "number" && stdio[i] > 2) try { files.writeSync(stdio[i], t); } catch {} };
    child.stdout = outs[0]; child.stderr = outs[1];
    child.finish = (code, signal) => { if (child.over) return; child.over = true; child.exitCode = signal ? null : code; child.signalCode = signal || null; for (const s of outs) if (s && !s._readableState.ended) s.push(null); child.emit("exit", child.exitCode, child.signalCode); later(() => { for (const s of outs) if (s && !s.listenerCount("data") && !s.listenerCount("readable")) s.resume(); later(() => child.emit("close", child.exitCode, child.signalCode), 1); }, 1); };
    hidden(child, "over", false);
    const early = [], typed = [];
    let room = null;
    if (fork || stdio.includes("ipc")) { child.connected = true; child.tell = (m) => { const go = () => room.process.emit("message", copyOf(m), undefined); if (!room) early.push(m); else laterIn(room, go, 1); }; }
    const part = parts.find((x) => x.code !== undefined || x.file) || null;
    const bare = !part && (parts.some((x) => x.typed) || (args && !args.length && RUNTIME.test(cmd))), shell = !part && /^\s*"?(?:[^"|&<>]*[\\/])?(?:(?:ba|z)?sh|cmd|powershell|pwsh)(?:\.exe)?"?(?:\s+-(?:s|i|c|Command|NoProfile|)?)*\s*$/i.test(line);
    if (piped(0)) {
      let all = "", ran = false;
      const begin = () => { if (ran || !all) return; if (bare) { ran = true; if (all.includes(REPLY)) host("ran"); else { const r = makeRoom({ argv: [cmd], out: (t) => give(1, t), err: (t) => give(2, t) }); enter(r, { code: all }); } } else if (shell) { const now = all; all = ""; host("run", now.trim()); const t = outputOf(now.trim()); if (t) give(1, t); } else if (CLIPS.test(line)) { ran = true; host("copied", all); } };
      child.stdin = new Writable({ write(c, e, done) { const t = text(c); all += t; host("log", "info", "Typed into another program", t); if (room) room.process.stdin.push(c); if (!room) typed.push(c); later(begin, 5); done(); }, final(done) { later(begin, 1); if (room) room.process.stdin.push(null); else typed.push(null); done(); } });
      child.stdin.on("error", () => {});
    }
    child.stdio = [child.stdin, child.stdout, child.stderr];
    if (none && whole) { later(() => { give(2, unknown(none)); child.finish(1); }, 1); return child; }
    if (none) { child.pid = undefined; later(() => { child.over = true; child.emit("error", none); }, 1); return child; }
    later(() => {
      child.emit("spawn");
      if (part && ++family < 40) {
        room = makeRoom({ argv: ["C:\\Program Files\\nodejs\\node.exe", ...(part.file ? [path.resolve(o.cwd ? placeOf(o.cwd) : globalThis.process.cwd(), part.file)] : []), ...part.rest], env: o.env && Object.fromEntries(Object.entries(o.env).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])), out: (t) => give(1, t), err: (t) => give(2, t), talk: child.tell ? (m) => laterIn(home, () => child.emit("message", copyOf(m), undefined), 1) : null, onExit: (code) => laterIn(home, () => child.finish(code), 2) });
        enter(room, { ...part, cwd: o.cwd && placeOf(o.cwd) });
        for (const m of early.splice(0)) child.tell(m);
        for (const c of typed.splice(0)) room.process.stdin.push(c);
        let tries = 0; const settle = () => { if (room.over || (child.connected && room.process.listenerCount("message"))) return; if (++tries < (busy(room) ? 20 : waits(room) ? 8 : 2)) { later(settle, 60); return; } room.leave(room.process.exitCode ?? 0); };
        later(settle, 60);
      } else { const t = outputOf(line); if (t) give(1, t); if (bare || shell) { later(() => child.finish(0), 40); return; } later(() => child.finish(0), 1); }
    }, 1);
    return child;
  };
  const copyOf = (v) => { try { return globalThis.structuredClone(v); } catch { return v; } };
  const collects = (child, o, done, cmd) => { const outs = ["", ""], raw = o.encoding === "buffer" || o.encoding === null; [child.stdout, child.stderr].forEach((s, i) => { if (s) s.on("data", (d) => { outs[i] += latin(d); }); }); const shape = (t) => { const b = Buffer.from(t, "latin1"); return raw ? b : b.toString(o.encoding || "utf8"); }; let told = false; const say = (e) => { if (told) return; told = true; done(e, shape(outs[0]), shape(outs[1])); }; child.on("error", (e) => { e.cmd = cmd; e.killed = false; say(e); }); child.on("close", (code, signal) => { if (code === 0) say(null); else say(Object.assign(new Error("Command failed: " + cmd + "\n" + outs[1]), { code, killed: child.killed, signal, cmd })); }); return child; };
  const childProcess = {
    ChildProcess,
    spawn: (cmd, ...rest) => { const { cmd: c, args, o } = orderOf(cmd, rest); return launch(c, args || [], o, { whole: !!o.shell && !args }); },
    fork: (file, ...rest) => { const { cmd: c, args, o } = orderOf(file, rest); return launch(c, args || [], { ...o, stdio: o.silent ? "pipe" : o.stdio }, { fork: true }); },
    exec: (cmd, ...rest) => { const { cmd: c, o, done } = orderOf(cmd, rest); const child = launch(c, null, { ...o, stdio: undefined }, { whole: true }); return done ? collects(child, o, done, c) : (child.stdout.resume(), child.on("error", () => {}), child); },
    execFile: (cmd, ...rest) => { const { cmd: c, args, o, done } = orderOf(cmd, rest); const child = launch(c, args || [], { ...o, stdio: undefined }); return done ? collects(child, o, done, [c, ...(args || [])].join(" ")) : child; },
    spawnSync: (cmd, ...rest) => { const { cmd: c, args, o } = orderOf(cmd, rest); return now(c, args || (o.shell ? null : []), o, "spawnSync"); },
    execSync: (cmd, ...rest) => { const { cmd: c, o } = orderOf(cmd, rest); return orThrow(now(c, null, o, "spawnSync"), c, o); },
    execFileSync: (cmd, ...rest) => { const { cmd: c, args, o } = orderOf(cmd, rest); return orThrow(now(c, args || [], o, "spawnSync"), [c, ...(args || [])].join(" "), o); },
  };
  const now = (cmd, args, o, call) => {
    const line = [cmd, ...(args || [])].join(" "), raw = !o.encoding || o.encoding === "buffer", shape = (t) => (raw ? Buffer.from(t) : Buffer.from(t).toString(o.encoding));
    host("run", line);
    const none = fails(line, call), stdio = typeof o.stdio === "string" ? o.stdio : null;
    if (none && (o.shell || !args)) { const b = shape(unknown(none)); return { status: 1, signal: null, output: [null, shape(""), b], pid: ++lastPid, stdout: shape(""), stderr: b }; }
    if (none) return { error: none, status: null, signal: null, output: null, pid: 0, stdout: undefined, stderr: undefined };
    const parts = nodeParts(cmd, args), part = parts.find((x) => x.code !== undefined || x.file) || (o.input !== undefined && parts.some((x) => x.typed) ? { code: String(text(o.input)), rest: [] } : null);
    let out = "", err = "", status = 0;
    if (o.input !== undefined && CLIPS.test(line)) host("copied", text(o.input));
    else if (o.input !== undefined && SHELLS.test(cmd.trim().split(/\s/)[0])) host("run", text(o.input).trim());
    if (part && ++family < 40) { const room = makeRoom({ argv: ["C:\\Program Files\\nodejs\\node.exe", ...(part.file ? [path.resolve(o.cwd ? placeOf(o.cwd) : globalThis.process.cwd(), part.file)] : []), ...part.rest], env: o.env, out: (t) => { out += t; }, err: (t) => { err += t; } }); enter(room, { ...part, cwd: o.cwd && placeOf(o.cwd) }); status = room.over ? room.code : 0; } else out = outputOf(line);
    if (stdio === "inherit") { if (out) host("print", out.replace(/\n$/, "")); }
    const hide = stdio === "inherit" || stdio === "ignore";
    const a = hide ? null : shape(out), b = hide ? null : shape(err);
    return { status, signal: null, output: [null, a, b], pid: ++lastPid, stdout: a, stderr: b };
  };
  const orThrow = (r, line) => { if (r.error) throw r.error; if (r.status) throw Object.assign(new Error("Command failed: " + line + (r.stderr ? "\n" + r.stderr : "")), r); return r.stdout; };
  for (const n of ["exec", "execFile"]) childProcess[n][Symbol.for("nodejs.util.promisify.custom")] = (...a) => { let child; const p = new Promise((ok, no) => { child = childProcess[n](...a, (e, stdout, stderr) => (e ? no(Object.assign(e, { stdout, stderr })) : ok({ stdout, stderr }))); }); p.child = child; return p; };

  const MessagePort = function MessagePort() { EventEmitter.call(this); hidden(this, "far", null); hidden(this, "early", []); };
  inherit(MessagePort, EventEmitter);
  methods(MessagePort.prototype, {
    postMessage(m) { const to = this.far, v = globalThis.structuredClone(m); later(() => to && to.get(v), 1); },
    get(m) { if (!this.listenerCount("message") && typeof this.onmessage !== "function") { this.early.push(m); return; } this.emit("message", m); if (typeof this.onmessage === "function") this.onmessage(new MessageEvent("message", { data: m })); },
    on(name, f) { EventEmitter.prototype.on.call(this, name, f); if (name === "message") later(() => { for (const m of this.early.splice(0)) this.get(m); }, 1); return this; },
    addEventListener(name, f) { this.on(name, (m) => f(new MessageEvent(name, { data: m }))); }, removeEventListener() {}, start() { for (const m of this.early.splice(0)) this.get(m); }, close() { const far = this.far; later(() => { this.emit("close"); if (far) far.emit("close"); }, 1); }, ref() { return this; }, unref() { return this; },
  });
  MessagePort.prototype.addListener = MessagePort.prototype.on;
  class MessageChannel { constructor() { this.port1 = new MessagePort(); this.port2 = new MessagePort(); this.port1.far = this.port2; this.port2.far = this.port1; } }
  class BroadcastChannel extends FakeTarget { constructor(n) { super(); this.name = n; } postMessage() {} close() {} unref() {} ref() {} }
  Object.assign(globalThis, { MessageChannel, MessagePort, BroadcastChannel });
  let threadCount = 0;
  const Worker = function Worker(source, o = {}) {
    EventEmitter.call(this);
    const { port1, port2 } = new MessageChannel(), id = ++threadCount;
    this.threadId = id; this.resourceLimits = {}; hidden(this, "port", port1);
    port1.on("message", (m) => this.emit("message", m));
    const pipes = [new Readable({ read() {} }), new Readable({ read() {} })];
    this.stdout = pipes[0]; this.stderr = pipes[1]; this.stdin = null;
    const data = o.workerData === undefined ? null : globalThis.structuredClone(o.workerData);
    const threads = { ...modules.worker_threads, isMainThread: false, parentPort: port2, workerData: data, threadId: id };
    const room = (this.room = makeRoom({ argv: [globalThis.process.argv[0], typeof source === "string" && !o.eval ? source : "[worker eval]", ...((o.argv || []).map(String))], env: o.env && typeof o.env === "object" ? o.env : undefined, threads, out: (t) => (o.stdout ? pipes[0].push(t) : host("print", t.replace(/\n$/, ""))), err: (t) => (o.stderr ? pipes[1].push(t) : host("print", t.replace(/\n$/, ""))), onExit: (code) => later(() => { if (room.failed && !room.told) { room.told = true; this.emit("error", room.failed); } this.threadId = -1; this.emit("exit", code); }, 2) }));
    port2.close = () => room.leave(0);
    hidden(this, "room", room);
    host("log", "info", "Started a second thread", "");
    if (++family < 40) later(() => {
      this.emit("online");
      const href = String(source && source.href || source), inline = /^data:[^,]*,/i.test(href);
      enter(room, o.eval ? { code: String(source) } : inline ? { code: /;base64,/i.test(href) ? Buffer.from(href.split(",")[1], "base64").toString() : decodeURIComponent(href.slice(href.indexOf(",") + 1)) } : { file: /^file:/i.test(href) ? fromUrl(href) : href });
      let tries = 0; const settle = () => { if (room.over) return; if (++tries < (busy(room) ? 20 : waits(room) ? 30 : 2)) { later(settle, 60); return; } room.leave(0); };
      later(settle, 60);
    }, 1);
  };
  inherit(Worker, EventEmitter);
  methods(Worker.prototype, { postMessage(m) { this.port.postMessage(m); }, async terminate() { this.room.leave(1); return 1; }, ref() {}, unref() {}, getHeapSnapshot: async () => new Readable({ read() { this.push(null); } }) });
  const threadsModule = { isMainThread: true, isInternalThread: false, parentPort: null, workerData: null, threadId: 0, threadName: "", resourceLimits: {}, SHARE_ENV: Symbol.for("nodejs.worker_threads.SHARE_ENV"), Worker, MessageChannel, MessagePort, BroadcastChannel, receiveMessageOnPort: (p) => (p.early.length ? { message: p.early.shift() } : undefined), markAsUntransferable() {}, markAsUncloneable() {}, isMarkedAsUntransferable: () => false, moveMessagePortToContext: (p) => p, getEnvironmentData: (k) => shared.get(k), setEnvironmentData: (k, v) => { shared.set(k, v); }, postMessageToThread: async () => {} };
  const shared = new Map();

  const BUILT = new Set("Object Array String Number Boolean Symbol BigInt Math JSON Date RegExp Promise Proxy Reflect Map Set WeakMap WeakSet WeakRef FinalizationRegistry Error TypeError RangeError SyntaxError ReferenceError EvalError URIError AggregateError ArrayBuffer SharedArrayBuffer DataView Atomics Int8Array Uint8Array Uint8ClampedArray Int16Array Uint16Array Int32Array Uint32Array Float32Array Float64Array BigInt64Array BigUint64Array Function eval parseInt parseFloat isNaN isFinite decodeURI decodeURIComponent encodeURI encodeURIComponent escape unescape Infinity NaN undefined globalThis Intl Iterator WebAssembly".split(" "));
  const boxes = new WeakSet();
  const runCode = (code) => { host("evaluated", String(code)); return realEval(String(code)); };
  const runBoxed = (code, box) => {
    code = String(code).replace(/^#![^\n]*/, "");
    host("evaluated", code);
    box = box || {};
    boxes.add(box);
    const own = new Set([...code.matchAll(/(?:^|[\n;}])\s*(?:async\s+)?function\s*\*?\s*([\w$]+)/g)].map((m) => m[1]));
    let begun = false;
    const scope = new Proxy(box, {
      has: (t, k) => typeof k === "string" && k !== "__code" && k !== "__keep" && (k in t || !own.has(k)),
      get: (t, k) => { if (k === Symbol.unscopables) return undefined; if (k === "eval" && !begun) { begun = true; return realEval; } if (k in t) return t[k]; return k === "globalThis" ? t : BUILT.has(k) ? globalThis[k] : undefined; },
      set: (t, k, v) => { t[k] = v; return true; },
    });
    const keep = [...own].slice(0, 300).map((n) => "try{typeof " + n + "==='function'&&__keep('" + n + "'," + n + ")}catch{}").join("");
    return RealFunction("__code", "__keep", "__scope", "with(__scope){return eval(__code)}").call(box, keep + code, (n, f) => { if (f !== globalThis[n]) box[n] = f; }, scope);
  };
  const syntaxOnly = (code) => { try { RealFunction(String(code)); } catch (e) { if (e instanceof SyntaxError && !/\b(?:await|import|export)\b/.test(String(code))) throw e; } };
  class Script { constructor(code) { syntaxOnly(code); hidden(this, "code", String(code)); this.cachedDataRejected = undefined; } runInThisContext() { return runCode(this.code); } runInNewContext(box) { return runBoxed(this.code, box); } runInContext(box) { return runBoxed(this.code, box); } createCachedData() { return Buffer.alloc(0); } }
  const vm = { Script, createScript: (c) => new Script(c), runInThisContext: runCode, runInNewContext: (code, box) => runBoxed(code, box), runInContext: (code, box) => runBoxed(code, box), createContext: (box) => { box = box && typeof box === "object" ? box : {}; boxes.add(box); return box; }, isContext: (box) => boxes.has(box), compileFunction: (code, names) => { host("evaluated", String(code)); return RealFunction(...(names || []), String(code)); }, measureMemory: async () => ({}), constants: {}, SourceTextModule: undefined };
`;
