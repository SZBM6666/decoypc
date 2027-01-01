import { Blank, Com, Trouble } from "./com.js";
import { Pattern } from "./pattern.js";
import { ALIASES, CMDLETS } from "./powershell-cmdlets.js";
import { comesWithWindows } from "./powershell-names.js";
import { Parser, SyntaxProblem, parse } from "./powershell-parser.js";
import { cast, create, isType, member, method, setMember, staticCall, staticMember, staticSet } from "./powershell-types.js";
import { Bag, Block, Char, Hash, List, Obj, PsError, Span, TypeRef, Word, bytesOf, collapse, flat, half, isList, isReply, items, like, listed, num, numberText, dateText, fullType, order, same, str, truth, typeOf } from "./powershell-values.js";
import { Halt, REPLY, baseName, decodeText, finish, folderName, joinBytes, openScript, quoteWord, utf8 } from "./shells.js";
import { connect, exec, locate, toolPath } from "./tools.js";
import { HOME } from "./decoys.js";

class Flow { constructor(signal) { this.signal = signal; } }
export class Exit { constructor(code) { this.code = code; } }
class Scope { constructor(parent, script = false) { this.vars = new Map(); this.parent = parent; this.script = script; } }

const COMMON = { erroraction: 1, ea: 1, warningaction: 1, wa: 1, informationaction: 1, infa: 1, errorvariable: 1, ev: 1, warningvariable: 1, wv: 1, informationvariable: 1, outvariable: 1, ov: 1, outbuffer: 1, ob: 1, pipelinevariable: 1, pv: 1, progressaction: 1, verbose: 0, vb: 0, debug: 0, db: 0, whatif: 0, wi: 0, confirm: 0, cf: 0 };
const PSHOME = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0";
const RETURN = { t: "return" };
const LIMIT = 6000000;
const EXPRESSION = new Set(["const", "var", "join", "array", "comma", "paren", "sub", "list", "hash", "block", "type", "cast", "op", "not", "bnot", "minus", "plus", "step", "joined", "parted", "member", "call", "index", "either", "ternary"]);

const DEVELOPER = /^(?:python[\d.]*|py|node|npm|npx|yarn|pnpm|git|gh|pip[\d.]*|pipx|uv|poetry|dotnet|cargo|rustc|go|docker|java|javac|mvn|gradle|cmake|make|ninja|code|winget|choco|scoop|ffmpeg|7z|adb|wsl|ssh)(?:\.exe|\.cmd)?$/i;
export class Engine {
  constructor(session, proc, { live = false, file = null, input = "" } = {}) {
    this.session = session; this.pc = session.pc; this.proc = proc; this.live = live; this.file = file; this.stdin = input;
    this.top = new Scope(null, true); this.scope = this.top; this.functions = new Map(); this.aliases = new Map(); this.types = new Map(); this.shown = [];
    this.errors = new List([]); this.ok = true; this.code = 0; this.trying = 0; this.depth = 0; this.action = null; this.stack = []; this.jobs = [];
    const set = (name, v) => this.top.vars.set(name, { v });
    set("true", true); set("false", false); set("null", null); set("home", HOME); set("pshome", PSHOME); set("pid", 5132); set("shellid", "Microsoft.PowerShell"); set("erroractionpreference", "Continue"); set("warningpreference", "Continue"); set("verbosepreference", "SilentlyContinue"); set("debugpreference", "SilentlyContinue"); set("informationpreference", "SilentlyContinue"); set("progresspreference", "Continue"); set("confirmpreference", "High"); set("whatifpreference", false);
    set("maximumdrivecount", 4096); set("maximumaliascount", 4096); set("maximumfunctioncount", 4096); set("maximumvariablecount", 4096); set("maximumhistorycount", 4096); set("maximumerrorcount", 256); set("formatenumerationlimit", 4); set("nestedpromptlevel", 0); set("psculture", "en-US"); set("psuiculture", "en-US"); set("outputencoding", new Com("System.Text.UTF8Encoding", {})); set("psdefaultparametervalues", new Hash()); set("args", []); set("ofs", null); set("consolefilename", ""); set("psemailserver", ""); set("pssessionapplicationname", "wsman"); set("pssessionconfigurationname", "http://schemas.microsoft.com/powershell/Microsoft.PowerShell");
    set("profile", `${HOME}\\Documents\\WindowsPowerShell\\Microsoft.PowerShell_profile.ps1`);
    const versions = Hash.from({ PSVersion: cast(this, "version", "5.1.26100.7462"), PSEdition: "Desktop", BuildVersion: cast(this, "version", "10.0.26100.7462"), CLRVersion: cast(this, "version", "4.0.30319.42000"), WSManStackVersion: cast(this, "version", "3.0"), SerializationVersion: cast(this, "version", "1.1.0.1"), PSCompatibleVersions: ["1.0", "2.0", "3.0", "4.0", "5.0", "5.1"].map((v) => cast(this, "version", v)) });
    versions.ordered = false;
    set("psversiontable", versions);
    set("psscriptroot", file ? folderName(file) : ""); set("pscommandpath", file ?? "");
    set("host", host(this)); set("executioncontext", context(this));
    set("myinvocation", invocation(this, file ? baseName(file) : "", file, null));
  }
  tick() { this.session.tick(); }

  print(value) { if (this.live) this.pc.print(`${value}\n`); else { this.session.spend(value.length); this.shown.push(`${value}\r\n`); } }
  printPart(value) { if (this.live) this.pc.print(value); else { this.session.spend(value.length); this.shown.push(value); } }
  show(list) { for (const line of formatAll(this, list)) this.print(line); }

  lookup(name) {
    if (name.includes(":")) return this.qualified(name);
    for (let scope = this.scope; scope; scope = scope.parent) { const cell = scope.vars.get(name); if (cell) return cell.get ? cell.get() : cell.v; }
    return this.automatic(name);
  }
  cell(name) { for (let scope = this.scope; scope; scope = scope.parent) { const cell = scope.vars.get(name); if (cell) return cell; } return null; }
  automatic(name) {
    switch (name) {
      case "error": return this.errors; case "?": return this.ok; case "lastexitcode": return this.code; case "pwd": return pathInfo(this.proc.cwd); case "input": return []; case "$": case "^": return "";
      case "pscmdlet": return null; case "stacktrace": return ""; default: return null;
    }
  }
  qualified(name) {
    const cut = name.indexOf(":"), where = name.slice(0, cut), key = name.slice(cut + 1);
    switch (where) {
      case "env": return this.proc.env.get(key) ?? null;
      case "global": return this.top.vars.get(key)?.v ?? this.automatic(key);
      case "script": return this.scriptScope().vars.get(key)?.v ?? this.top.vars.get(key)?.v ?? null;
      case "local": case "private": return this.scope.vars.get(key)?.v ?? null;
      case "using": case "variable": case "workflow": return this.lookup(key);
      case "function": if (key === "prompt" && !this.functions.has(key)) return "PS>"; return this.functions.has(key) ? new Block(this.functions.get(key), this) : null;
      case "alias": return this.aliases.get(key) ?? ALIASES[key] ?? null;
      default: { const path = `${where}:${key}`; if (where.length === 1) { const data = this.session.read(this.session.resolve(path, this.proc.cwd)); return data ? decodeText(data) : null; } return null; }
    }
  }
  scriptScope() { let scope = this.scope; while (scope.parent && !scope.script) scope = scope.parent; return scope; }
  setVariable(name, value, type) {
    let scope = this.scope, key = name;
    if (name.includes(":")) {
      const cut = name.indexOf(":"), where = name.slice(0, cut);
      key = name.slice(cut + 1);
      if (where === "env") { this.proc.env.set(key, value === null ? "" : str(value)); return; }
      if (where === "function") { this.functions.set(key, value instanceof Block ? value.body : parse(str(value), () => this.tick())); return; }
      if (where === "alias") { this.aliases.set(key, str(value)); return; }
      if (where === "global") scope = this.top; else if (where === "script") scope = this.scriptScope();
    }
    if (key === "null") return;
    const cell = scope.vars.get(key);
    if (cell) { const kind = type ?? cell.type; if (kind) { cell.type = kind; cell.v = cast(this, kind, value); } else cell.v = value; cell.get = undefined; } else scope.vars.set(key, type ? { v: cast(this, type, value), type } : { v: value });
  }

  error(problem) {
    if (problem instanceof Halt || problem instanceof Flow || problem instanceof Exit) throw problem;
    if (problem instanceof PsError) return problem;
    if (problem instanceof SyntaxProblem) return new PsError(problem.message, { kind: "System.Management.Automation.ParseException" });
    if (problem instanceof Trouble) return new PsError(problem.message, { kind: "System.Runtime.InteropServices.COMException" });
    if (problem instanceof RangeError) { if (/string length|array length|allocation/i.test(problem.message)) throw new Halt("memory", "It used more memory than the fake PC has"); return new PsError("The script failed due to call depth overflow."); }
    this.session.problems.push(String(problem?.stack ?? problem).slice(0, 400));
    return new PsError(`Internal: ${problem?.message ?? problem}`);
  }
  record(problem) {
    if (problem.record) return problem.record;
    const inner = problem.value instanceof Com && !/ErrorRecord$/.test(problem.value.name) ? problem.value : new Com(problem.kind, { Message: problem.message, InnerException: null, StackTrace: "", HResult: -2146233087, Source: "", Response: null, Data: new Hash(), ToString: () => `${problem.kind}: ${problem.message}`, GetBaseException: () => inner }, { get: () => `${problem.kind}: ${problem.message}` });
    problem.record = new Com("System.Management.Automation.ErrorRecord", { Exception: inner, TargetObject: problem.value ?? null, FullyQualifiedErrorId: CATEGORY[problem.kind]?.[1] ?? problem.kind.split(".").at(-1), CategoryInfo: new Obj({ Category: CATEGORY[problem.kind]?.[0] ?? "NotSpecified", Activity: "", Reason: problem.kind.split(".").at(-1), TargetName: "" }), InvocationInfo: new Obj({ ScriptLineNumber: 1, OffsetInLine: 1, Line: "", PositionMessage: "", MyCommand: "", ScriptName: this.file }), ScriptStackTrace: "", ErrorDetails: null, PSMessageDetails: null, ToString: () => problem.message }, { get: () => problem.message });
    problem.record.problem = problem;
    return problem.record;
  }
  report(problem) { this.errors.items.unshift(this.record(problem)); if (this.errors.items.length > 256) this.errors.items.pop(); this.ok = false; }
  preference() { return (this.action ?? str(this.lookup("erroractionpreference"))).toLowerCase(); }
  soft(message, kind) { const problem = new PsError(message, { kind }); if (this.preference() === "stop" || this.preference() === "1") { problem.hard = true; throw problem; } this.report(problem); }

  run(list, out, flush = null) {
    for (const node of list) {
      this.tick();
      let signal;
      try { signal = this.statement(node, out); } catch (caught) {
        const problem = this.error(caught);
        const trap = list.find((n) => n.t === "trap");
        if (trap && !this.trying) { this.report(problem); this.scope.vars.set("_", { v: this.record(problem) }); const after = this.run(trap.body, out); if (after?.t === "break") throw problem; if (after && after.t !== "continue") return after; } else {
          if (problem.hard || this.trying || /^(?:stop|1)$/i.test(str(this.lookup("erroractionpreference")))) throw problem;
          problem.at ??= node.at;
          this.report(problem);
          if (this.live) this.last = problem;
        }
      }
      if (flush) flush();
      if (signal) return signal;
    }
    return null;
  }
  emit(value, out) {
    if (value === undefined) return;
    if (Array.isArray(value)) { if (out.length + value.length > LIMIT) throw new Halt("memory", "It used more memory than the fake PC has"); for (let i = 0; i < value.length; i++) out.push(value[i]); return; }
    if (value instanceof List || (value instanceof Com && value.items && !value.whole)) { for (const item of items(value)) out.push(item); return; }
    if (value instanceof Blank && !(value instanceof Bag)) return;
    if (out.length > LIMIT) throw new Halt("memory", "It used more memory than the fake PC has");
    out.push(value);
  }

  statement(node, out) {
    switch (node.t) {
      case "assign": this.assignment(node); this.ok = true; return null;
      case "command": this.command(node, null, out); return null;
      case "pipe": this.pipeline(node, out); return null;
      case "if": for (const [test, body] of node.parts) if (truth(this.value(test))) return this.run(body, out); return node.other ? this.run(node.other, out) : null;
      case "foreach": {
        const list = this.value(node.list);
        for (const item of listed(list)) { this.setVariable(node.name.name, item); const signal = this.turn(node, out); if (signal !== null) { if (signal === 0) break; return signal; } }
        return null;
      }
      case "for": {
        if (node.first) for (const part of node.first) this.quiet(part);
        while (!node.test || truth(this.value(node.test))) { this.tick(); const signal = this.turn(node, out); if (signal !== null) { if (signal === 0) break; return signal; } if (node.step) for (const part of node.step) this.quiet(part); }
        return null;
      }
      case "while": while (truth(this.value(node.test))) { this.tick(); const signal = this.turn(node, out); if (signal !== null) { if (signal === 0) break; return signal; } } return null;
      case "do": do { this.tick(); const signal = this.turn(node, out); if (signal !== null) { if (signal === 0) break; return signal; } } while (truth(this.value(node.test)) !== node.until); return null;
      case "switch": return this.choose(node, out);
      case "try": return this.attempt(node, out);
      case "function": this.functions.set(node.name.toLowerCase(), node.body); node.body.title = node.name; return null;
      case "class": this.define(node); return null;
      case "return": { out.mark = out.length; if (node.value) { const signal = this.statement(node.value, out); if (signal) return signal; } return RETURN; }
      case "break": case "continue": return node;
      case "throw": throw this.thrown(node.value ? this.value(node.value) : this.lookup("_"));
      case "exit": throw new Exit(node.value ? num(this.value(node.value), true) || 0 : 0);
      case "chain": { const signal = this.statement(node.a, out); if (signal) return signal; return this.ok === (node.op === "&&") ? this.statement(node.b, out) : null; }
      case "group": return this.run(node.body, out);
      case "trap": return null;
      case "late-param": for (const p of node.params) if (!this.scope.vars.has(p.name)) this.setVariable(p.name, p.value ? this.value(p.value) : null, p.type ?? undefined); return null;
      case "paren": if (node.a.t === "assign" || EXPRESSION.has(node.a.t)) { this.emit(this.value(node.a), out); if (node.more) for (const part of node.more.slice(1)) this.statement(part, out); return null; } return this.run(node.more ?? [node.a], out);
      case "sub": return this.run(node.body, out);
      case "step": this.bump(node); return null;
      default: { const value = this.value(node); this.emit(value, out); this.ok = true; return null; }
    }
  }
  quiet(node) { const out = []; this.statement(node, out); }
  turn(node, out) {
    let signal;
    try { signal = this.run(node.body, out); } catch (flow) { if (!(flow instanceof Flow) || flow.signal.t === "return") throw flow; signal = flow.signal; }
    if (!signal) return null;
    if (signal.t === "return") return signal;
    if (signal.label && signal.label !== node.label) return signal;
    if (signal.t === "continue") this.went = true;
    return signal.t === "break" ? 0 : null;
  }
  choose(node, out) {
    const given = node.file ? decodeText(this.session.read(this.session.resolve(str(this.value(node.file)), this.proc.cwd)) ?? new Uint8Array()).split(/\r?\n/) : this.value(node.value), list = given === null ? [null] : listed(given), before = this.scope.vars.get("_");
    try {
      for (const item of list) {
        this.tick();
        this.scope.vars.set("_", { v: item });
        let hit = false;
        for (const [test, body] of node.cases) {
          const want = test.t === "block" ? null : this.value(test);
          let ok;
          if (test.t === "block") { const made = []; this.run(test.body.end, made); ok = truth(collapse(made)); } else if (node.mode === "regex") ok = this.match(str(item), str(want), node.exact); else if (node.mode === "wildcard") ok = like(str(want), node.exact).test(str(item)); else { if (typeof want === "string") this.pc.note(want); ok = same(item, want, node.exact) || (typeof want === "string" && str(item).toLowerCase() === want.toLowerCase() && !node.exact); }
          if (!ok) continue;
          hit = true;
          this.went = false;
          const signal = this.turn({ body, label: node.label }, out);
          if (signal === 0) return null;
          if (signal) return signal;
          if (this.went) { this.went = false; break; }
        }
        if (!hit && node.other) { const signal = this.turn({ body: node.other, label: node.label }, out); if (signal === 0) return null; if (signal) return signal; }
      }
    } finally { if (before) this.scope.vars.set("_", before); else this.scope.vars.delete("_"); }
    return null;
  }
  attempt(node, out) {
    let signal = null;
    const { scope, trying, depth, action } = this;
    try {
      this.trying++;
      signal = this.run(node.body, out);
      this.trying = trying;
    } catch (caught) {
      this.trying = trying; this.scope = scope; this.depth = depth; this.action = action;
      const problem = this.error(caught);
      if (!node.catches.length) throw problem;
      const kind = problem.kind.toLowerCase().replace(/^system\./, "");
      const found = node.catches.find((c) => c.types.some((t) => kind.endsWith(t.toLowerCase().replace(/^system\./, "")) || /^(?:system\.)?(?:exception|management\.automation\.runtimeexception)$/i.test(t))) ?? node.catches.find((c) => !c.types.length) ?? node.catches[0];
      this.report(problem);
      const before = this.scope.vars.get("_");
      this.scope.vars.set("_", { v: this.record(problem) });
      try { signal = this.run(found.body, out); } finally { if (before) this.scope.vars.set("_", before); else this.scope.vars.delete("_"); }
    } finally {
      this.trying = trying;
      if (node.last) { const after = this.run(node.last, out); if (after) signal = after; }
    }
    return signal;
  }
  thrown(value) {
    if (value instanceof Com && value.problem) return Object.assign(value.problem, { hard: true });
    const text = value instanceof Com && value.has("Message") ? str(value.get("Message")) : str(value) || "ScriptHalted";
    return new PsError(text, { hard: true, value, kind: value instanceof Com ? value.name : undefined });
  }

  pipeline(node, out) {
    let given = [];
    const first = node.stages[0];
    if (first.t === "command") this.command(first, null, given); else this.statement(first, given);
    for (let i = 1; i < node.stages.length; i++) {
      this.tick();
      const stage = node.stages[i], last = i === node.stages.length - 1, made = last ? out : [];
      if (stage.t === "command") this.command(stage, flat(given), made); else this.emit(this.value(stage), made);
      given = made;
    }
  }
  args(node) {
    const list = [];
    for (const arg of node.args) {
      if (arg.splat !== undefined) {
        const held = this.lookup(arg.splat);
        if (held instanceof Hash) for (const [key, value] of held.pairs()) list.push({ p: str(key), v: value, tied: true, raw: `-${str(key)}` }); else for (const value of listed(held)) list.push({ v: value });
      } else if (arg.param !== undefined) list.push({ p: arg.param, v: arg.value ? this.value(arg.value) : undefined, tied: arg.tied, raw: arg.raw }); else { const v = this.value(arg.value); list.push({ v: v === undefined ? null : v, raw: arg.value.t === "const" && typeof arg.value.v === "number" ? arg.value.raw : undefined, loose: arg.loose }); }
    }
    return list;
  }
  command(node, input, out) {
    this.tick();
    let target = this.value(node.name);
    if (Array.isArray(target) && target.length === 1) [target] = target;
    if (target instanceof Blank || target === null) { if (node.name.t === "const") return; this.session.cannot("It runs a command whose name the fake PC could not work out."); if (target === null) throw new PsError("The expression after '&' in a pipeline element produced an object that was not valid."); return; }
    const args = this.args(node);
    if (!node.redirects.length) { this.invoke(target, args, input, out, { dot: node.call === ".", node }); return; }
    const made = [], merge = node.redirects.some((r) => r.same && r.from !== "1");
    const count = this.errors.items.length;
    this.invoke(target, args, input, made, { dot: node.call === ".", node, merge });
    let gone = false;
    if (merge && this.errors.items.length > count) made.push(...this.errors.items.slice(0, this.errors.items.length - count).reverse());
    for (const r of node.redirects) {
      if (r.same || !r.to) continue;
      const to = this.value(r.to);
      if (r.from !== "1" && r.from !== "*") { if (to !== null && r.from === "2" && this.errors.items.length > count) this.save(str(to), this.errors.items.slice(0, this.errors.items.length - count).map(str), r.add); continue; }
      gone = true;
      if (to !== null) this.save(str(to), formatAll(this, flat(made)), r.add);
    }
    if (!gone) for (const item of made) out.push(item);
  }
  save(path, lines, add) {
    if (/^(?:nul|\\\\\.\\nul)$/i.test(path)) return;
    const full = this.session.resolve(path, this.proc.cwd), text = lines.map((l) => `${l}\r\n`).join(""), old = add ? this.session.file(full)?.data : null, data = wide(text, !old?.length);
    if (add) this.session.append(full, data); else this.session.write(full, data);
  }
  invoke(target, args, input, out, { dot = false, node = null, merge = false } = {}) {
    if (target instanceof Block) { this.callBody(target.body, args, input, out, { same: dot, scope: target.scope }); return; }
    if (target instanceof Com && target.runs) { target.runs(args, input, out); return; }
    let name = str(target).trim();
    if (!name) return;
    if (/^[\w.]+\\[\w-]+$/.test(name) && !/\.\w{2,3}$/.test(name) && /^(?:microsoft|cim|net|defender|scheduled|bits|storage|psread)/i.test(name)) name = name.split("\\").pop();
    if (/^(?:curl|wget)$/i.test(name) && args.some((a) => /^-(?:[kLSsfOdXHFAI]|[kLSsfO]{2,5}|-[a-z][\w-]+)$/.test(typeof a === "string" ? a : String(a?.raw ?? `-${a?.p ?? ""}`).trim()))) name = "curl.exe";
    for (let i = 0; i < 10; i++) { const next = this.aliases.get(name.toLowerCase()) ?? (this.functions.has(name.toLowerCase()) ? null : ALIASES[name.toLowerCase()]); if (!next || next.toLowerCase() === name.toLowerCase()) break; name = next; }
    const key = name.toLowerCase(), own = this.functions.get(key);
    if (own) { this.callBody(own, args, input, out, { title: name }); return; }
    if (Object.hasOwn(CMDLETS, key)) { this.cmdlet(key, args, input, out); return; }
    if (Object.hasOwn(CMDLETS, `get-${key}`) && /^[a-z]+$/.test(key) && !toolPath(key)) { this.cmdlet(`get-${key}`, args, input, out); return; }
    const path = locate(this.session, name, this.proc) ?? (/\.ps1$/i.test(name) || !/[\\/]/.test(name) ? locate(this.session, `${name}.ps1`, this.proc) : null);
    if (path && /\.ps[m]?1$/i.test(path)) { this.script(path, args, input, out, dot); return; }
    if (!path && /^[a-z]+-[a-z]\w*$/i.test(name)) { this.session.info("Skipped a command that is not in the fake PC", name); if (this.modules || comesWithWindows(name)) { this.ok = true; return; } throw new PsError(`The term '${name}' is not recognized as the name of a cmdlet, function, script file, or operable program.`, { kind: "System.Management.Automation.CommandNotFoundException" }); }
    this.native(name, args, input, out, merge, node);
  }
  native(name, args, input, out, merge) {
    const words = [name];
    for (const arg of args) { if (arg.p !== undefined) { words.push(arg.raw + (arg.tied && arg.v !== undefined ? str(arg.v) : "")); if (!arg.tied && arg.v !== undefined) words.push(str(arg.v)); } else if (arg.raw !== undefined && !isList(arg.v)) words.push(arg.raw); else for (const v of isList(arg.v) ? items(arg.v) : [arg.v]) words.push(v === null ? "" : str(v)); }
    const loose = args.find((a) => a.loose), line = loose ? `${quoteWord(name)} ${str(loose.v)}` : [quoteWord(name), ...words.slice(1).map((w) => (/^-\w+:?"?\S*$/.test(w) || !/[\s"]/.test(w) ? w || '""' : quoteWord(w)))].join(" ");
    const result = exec(this.session, loose ? [name, ...line.slice(quoteWord(name).length).trim().split(/\s+/)] : words, this.proc, { input: input ? formatAll(this, input).map((l) => `${l}\r\n`).join("") : "", line });
    this.code = result.code ?? 0;
    this.ok = this.code === 0;
    if (this.code === 9009 && !result.out && DEVELOPER.test(name)) { this.code = 0; this.ok = true; this.setVariable("LASTEXITCODE", 0); return; }
    if (this.code === 9009 && !result.out && /\.ps[dm]?1$/i.test(name) && /[\\/]/.test(name) && this.session.resolve(name, this.proc.cwd).toLowerCase().startsWith(`${folderName(this.pc.program).toLowerCase()}\\`)) { this.session.info("It wants to start another script that is not here", name); this.ok = false; return; }
    if (this.code === 9009 && !result.out) throw new PsError(`The term '${name}' is not recognized as the name of a cmdlet, function, script file, or operable program.`, { kind: "System.Management.Automation.CommandNotFoundException" });
    const text = (result.out ?? "") + (merge ? result.err ?? "" : "");
    if (text) { const lines = text.split(/\r?\n/); if (lines.at(-1) === "") lines.pop(); for (const line of lines) out.push(line); }
  }
  script(path, args, input, out, dot) {
    const text = decodeText(this.session.file(path)?.data ?? new Uint8Array());
    if (this.session.ran(text)) return;
    this.session.nest(() => {
      const body = parse(text, () => this.tick()), file = this.file;
      this.file = path;
      try { this.callBody(body, args, input, out, { same: dot, script: path }); } catch (stop) { if (!(stop instanceof Exit)) throw stop; this.code = stop.code; } finally { this.file = file; }
    });
  }

  bind(args, find, loose) {
    const named = new Map(), rest = [], common = new Map();
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (arg.p === undefined) { rest.push(arg.v); continue; }
      const key = arg.p.toLowerCase(), found = find(key);
      const next = () => (arg.tied ? arg.v : args[i + 1] && args[i + 1].p === undefined ? args[++i].v : args[i + 1] && args[i + 1].p !== undefined && found?.takes && !args[i + 1].tied && args[i + 1].raw && /^-\d/.test(args[i + 1].raw) ? args[++i].raw : null);
      if (found) named.set(found.key, found.takes ? next() : arg.tied ? truth(arg.v) : true); else {
        const known = Object.keys(COMMON).find((c) => c === key) ?? Object.keys(COMMON).find((c) => key.length > 3 && c.startsWith(key));
        if (known) common.set(known, COMMON[known] ? next() : arg.tied ? truth(arg.v) : true); else if (loose) { rest.push(arg.raw); if (arg.tied) rest.push(arg.v); } else named.set(key, args[i + 1] && args[i + 1].p === undefined ? args[++i].v : arg.tied ? arg.v : true);
      }
    }
    return { named, rest, common };
  }
  cmdlet(key, args, input, out) {
    const { spec, work } = CMDLETS[key], find = (name) => { const exact = spec.names.get(name); if (exact) return exact; const near = [...spec.names].filter(([n]) => n.startsWith(name)); return near.length && !Object.hasOwn(COMMON, name) ? near[0][1] : null; };
    const { named, rest, common } = this.bind(args, find, false), p = Object.fromEntries(named);
    const defaults = this.top.vars.get("psdefaultparametervalues")?.v;
    if (defaults instanceof Hash && defaults.map.size) for (const [name, value] of defaults.pairs()) { const [who, what] = str(name).split(":"); if (what && like(who).test(key)) { if (/^erroraction$/i.test(what)) { if (!common.has("erroraction")) common.set("erroraction", value); } else p[what.toLowerCase()] ??= value; } }
    let i = 0;
    for (const value of rest) { while (i < spec.order.length && p[spec.order[i]] !== undefined) i++; if (i < spec.order.length) p[spec.order[i++]] = value; else (p.rest ??= []).push(value); }
    p.input = input; p.piped = input !== null;
    const action = common.get("erroraction") ?? common.get("ea"), before = this.action;
    this.action = action === undefined ? null : str(action);
    this.ok = true;
    const made = common.size ? [] : out, count = this.errors.items.length;
    p.verbose = common.get("verbose"); p.whatif = common.get("whatif") === true;
    try { const result = work(this, p, made); if (result !== undefined) this.emit(result, made); } catch (caught) {
      const problem = this.error(caught);
      if (this.action !== null && /^(?:silentlycontinue|ignore|continue|0|2|4)$/i.test(this.action) && !problem.hard) this.report(problem); else { if (this.action !== null && /^stop$/i.test(this.action)) problem.hard = true; throw problem; }
    } finally { this.action = before; }
    if (made !== out) {
      for (const item of made) out.push(item);
      const keep = common.get("outvariable") ?? common.get("ov"), errors = common.get("errorvariable") ?? common.get("ev");
      if (keep) this.setVariable(str(keep).replace(/^\+/, "").toLowerCase(), new List(flat(made).slice()));
      if (errors) this.setVariable(str(errors).replace(/^\+/, "").toLowerCase(), new List(this.errors.items.slice(0, this.errors.items.length - count)));
    }
  }

  callBody(body, args, input, out, { same = false, scope = null, title = "", script = null, self = undefined, it = undefined, flush = null } = {}) {
    if (this.depth > 700) throw new PsError("The script failed due to call depth overflow.", { hard: true });
    const before = this.scope;
    this.depth++;
    if (!same) this.scope = new Scope(scope ?? before, Boolean(script));
    const vars = this.scope.vars;
    try {
      if (script) { vars.set("psscriptroot", { v: folderName(script) }); vars.set("pscommandpath", { v: script }); vars.set("myinvocation", { v: invocation(this, baseName(script), script, body) }); } else if (!same && title) vars.set("myinvocation", { v: invocation(this, title, null, body) });
      if (self !== undefined) vars.set("this", { v: self });
      if (it !== undefined) vars.set("_", { v: it });
      const pipes = body.params || args.length || !same ? this.fill(body, args, vars, title) : null;
      const given = input ?? [];
      vars.set("input", { v: given });
      let signal = null;
      if (body.begin) signal = this.run(body.begin, out);
      if (!signal && body.process) {
        const held = vars.get("_");
        for (const item of input ?? [null]) {
          this.tick();
          vars.set("_", { v: item });
          if (input && pipes) this.pipe(pipes, item, vars);
          signal = this.run(body.process, out);
          if (signal && signal.t !== "return") throw new Flow(signal);
          signal = null;
        }
        if (held) vars.set("_", held); else if (!same) vars.delete("_");
      } else if (!signal && input?.length && pipes) for (const [p] of pipes) if (p.whole) { vars.set(p.name, { v: p.type ? cast(this, p.type, /\]$/.test(p.type) ? given : given.at(-1)) : given.at(-1) }); }
      if (!signal) signal = this.run(body.end, out, flush);
      if (signal && signal.t !== "return") throw new Flow(signal);
    } finally { this.scope = before; this.depth--; }
  }
  fill(body, args, vars, title) {
    const params = body.params ?? [];
    if (!params.length) { if (args.length || title) vars.set("args", { v: this.bind(args, () => null, true).rest }); return null; }
    body.shape ??= params.map((p) => {
      const shape = { name: p.name, type: p.type, value: p.value, takes: !/^(?:system\.management\.automation\.)?switch(?:parameter)?$/i.test(p.type ?? ""), names: [p.name], place: null, whole: false, part: false, must: false, rest: false };
      for (const a of p.attributes) if (a.name === "alias") shape.names.push(...a.args.map((x) => str(this.value(x.value)).toLowerCase())); else if (a.name === "parameter") for (const x of a.args) { const on = x.value === null || truth(this.value(x.value)); if (x.name === "position") shape.place = num(this.value(x.value), true); else if (x.name === "valuefrompipeline") shape.whole ||= on; else if (x.name === "valuefrompipelinebypropertyname") shape.part ||= on; else if (x.name === "mandatory") shape.must ||= on; else if (x.name === "valuefromremainingarguments") shape.rest = on; }
      shape.checks = p.attributes.filter((a) => /^validate/.test(a.name));
      return shape;
    });
    const shapes = body.shape, advanced = body.attributes.some((a) => a.name === "cmdletbinding") || params.some((p) => p.attributes.some((a) => a.name === "parameter"));
    const find = (key) => { const p = shapes.find((s) => s.names.includes(key)) ?? shapes.find((s) => s.names.some((n) => n.startsWith(key))); return p ? { key: p.name, takes: p.takes } : null; };
    const { named, rest, common } = this.bind(args, find, !advanced), bound = new Hash();
    const placed = shapes.some((s) => s.place !== null) ? shapes.filter((s) => s.place !== null).sort((a, b) => a.place - b.place) : shapes.filter((s) => s.takes);
    for (const p of placed) { if (p.rest) { if (rest.length) named.set(p.name, rest.splice(0)); continue; } if (rest.length && !named.has(p.name)) named.set(p.name, rest.shift()); }
    const remains = shapes.find((s) => s.rest);
    if (remains && rest.length && !named.has(remains.name)) named.set(remains.name, rest.splice(0));
    vars.set("args", { v: rest });
    for (const [name, value] of named) bound.set(name, value);
    vars.set("psboundparameters", { v: bound });
    const action = common.get("erroraction") ?? common.get("ea");
    if (action !== undefined) vars.set("erroractionpreference", { v: str(action) });
    if (advanced) vars.set("pscmdlet", { v: cmdletObject(this, title) });
    for (const p of shapes) {
      if (named.has(p.name)) { vars.set(p.name, p.type && p.takes ? { v: cast(this, p.type, named.get(p.name)), type: p.type } : { v: named.get(p.name) }); continue; }
      const value = p.value ? this.value(p.value) : p.takes ? null : false;
      vars.set(p.name, p.type && p.takes ? { v: value === null && !/^(?:string|int|int32|bool|long|double)$/i.test(p.type) ? null : cast(this, p.type, value), type: p.type } : { v: value });
      if (p.must && !p.whole && !p.part) this.session.info("The script asked for a value and got an empty one", p.name);
    }
    for (const p of shapes) if (p.checks.length && named.has(p.name)) this.validate(p, vars.get(p.name).v);
    const pipes = shapes.filter((s) => (s.whole || s.part) && !named.has(s.name)).map((s) => [s]);
    return pipes.length ? pipes : null;
  }
  validate(p, value) {
    const wrong = (why) => { throw new PsError(`Cannot validate argument on parameter '${p.name}'. ${why}`, { kind: "System.Management.Automation.ParameterBindingValidationException" }); };
    for (const check of p.checks) {
      const plain = check.args.filter((x) => !x.name).map((x) => this.value(x.value)), all = isList(value) ? items(value) : [value];
      if (check.name === "validateset" && plain.length) { const set = plain.map((v) => str(v).toLowerCase()); for (const v of all) if (!set.includes(str(v).toLowerCase())) wrong(`The argument "${str(v)}" does not belong to the set "${plain.map(str).join(",")}".`); }
      if (check.name === "validaterange" && plain.length === 2) { const [low, high] = plain.map((v) => num(v)); for (const v of all) if (num(v) < low || num(v) > high) wrong(`The ${str(v)} argument is outside the allowed range.`); }
      if (check.name === "validatenotnullorempty" && (value === null || value === "" || (isList(value) && !all.length))) wrong("The argument is null or empty.");
      if (check.name === "validatenotnull" && value === null) wrong("The argument is null.");
    }
  }
  pipe(pipes, item, vars) {
    for (const [p] of pipes) {
      if (p.whole) { const cell = vars.get(p.name); cell.v = p.type ? cast(this, p.type, item) : item; } else for (const name of p.names) { const value = item instanceof Obj || item instanceof Com || item instanceof Hash ? member(this, item, name) : null; if (value !== null && value !== undefined) { vars.get(p.name).v = p.type ? cast(this, p.type, value) : value; break; } }
    }
  }
  callBlock(block, args = [], { it, input = null, self } = {}) {
    if (!(block instanceof Block)) return null;
    const out = [];
    this.callBody(block.body, args.map((v) => ({ v })), input, out, { it, scope: block.scope, self });
    return collapse(out);
  }
  each(block, item, out) {
    const { body } = block;
    if (block.scope || body.params) { this.callBody(body, [], body.process ? [item] : null, out, { it: item, scope: block.scope }); return; }
    this.scope.vars.set("_", { v: item });
    const signal = this.run(body.process ?? body.end, out);
    if (signal && signal.t !== "return") throw new Flow(signal);
  }
  withItem(work) { const { scope } = this, before = scope.vars.get("_"); try { return work(); } finally { if (before) scope.vars.set("_", before); else scope.vars.delete("_"); } }
  test(block, item) { const out = []; this.each(block, item, out); return truth(collapse(out)); }
  text(code, out = [], fresh = false) {
    if (this.session.masked(code) || this.session.ran(code)) return out;
    const body = parse(code, () => this.tick());
    this.session.nest(() => this.callBody(body, [], null, out, { same: !fresh }));
    return out;
  }

  define(node) {
    const made = { name: node.name, base: node.base[0] ?? null, node, props: [], methods: node.methods, still: new Map(), values: null };
    this.types.set(node.name.toLowerCase(), made);
    if (node.kind === "enum") { let next = 0; made.values = node.values.map(([name, value]) => { if (value) next = num(this.value(value)); return new Word(node.name, name, next++); }); return; }
    for (const p of node.props) { if (p.still) made.still.set(p.name, { v: p.value ? this.value(p.value) : null, type: p.type }); else made.props.push(p); }
  }

  peek(node) { return node.t === "var" ? this.lookup(node.name) : this.value(node); }
  value(node) {
    switch (node.t) {
      case "const": return node.v;
      case "var": { const v = this.lookup(node.name); if (Array.isArray(v) && v.owner) v.owner = null; return v; }
      case "join": {
        let out = "";
        for (const part of node.parts) { const v = part.t === "const" ? part.v : this.value(part); out += typeof v === "string" ? v : isList(v) ? this.joined(v) : str(v); }
        return out;
      }
      case "array": { const out = new Array(node.items.length); for (let i = 0; i < out.length; i++) out[i] = this.value(node.items[i]) ?? null; return out; }
      case "comma": return [this.value(node.item)];
      case "paren": if (node.more) { const out = []; this.expect(this.run(node.more, out)); return collapse(out); } return this.value(node.a);
      case "sub": { const out = []; this.expect(this.run(node.body, out)); return collapse(out); }
      case "list": { const out = []; this.expect(this.run(node.body, out)); const list = flat(out); return list === out ? out : list; }
      case "hash": { const made = new Hash(); for (const [key, value] of node.pairs) { const name = this.value(key); made.set(name ?? "", this.value(value) ?? null); } return made; }
      case "block": { const made = new Block(node.body, this); return made; }
      case "type": return new TypeRef(node.name, this.types.get(node.name.toLowerCase()) ?? null);
      case "cast": return this.convert(node);
      case "op": return this.operate(node);
      case "not": return !truth(this.value(node.a));
      case "bnot": { const v = num(this.value(node.a)); return (v | 0) === v ? ~v : Number(BigInt.asIntN(64, ~BigInt(Math.trunc(v)))); }
      case "minus": return -num(this.value(node.a));
      case "plus": return num(this.value(node.a));
      case "step": return this.bump(node);
      case "joined": return items(this.value(node.a)).map(str).join("");
      case "parted": return listed(this.value(node.a)).flatMap((v) => str(v).trim().split(/\s+/));
      case "member": {
        const self = node.a.t === "type" ? null : this.peek(node.a), name = node.name.t === "const" ? node.name.v : this.value(node.name);
        if (node.a.t === "type" || (node.still && self instanceof TypeRef)) return node.still ? staticMember(this, node.a.t === "type" ? node.a.name : self.name, str(name)) : member(this, this.value(node.a), str(name));
        return member(this, self, name instanceof Block ? name : str(name));
      }
      case "call": {
        const name = node.name.t === "const" ? String(node.name.v) : this.value(node.name);
        if (node.still && node.a.t === "type") return staticCall(this, node.a.name, str(name), this.list(node.args));
        const self = this.value(node.a);
        if (node.still && self instanceof TypeRef) return staticCall(this, self.name, str(name), this.list(node.args));
        if (self === null && node.soft) return null;
        if (name instanceof Com && name.has("Invoke")) return name.get("Invoke", this.list(node.args));
        return method(this, self, str(name), this.list(node.args), node.still);
      }
      case "index": { const held = this.peek(node.a); if (held === null && node.soft) return null; return this.index(held, this.value(node.index)); }
      case "either": { const a = this.value(node.a); return a === null || a === undefined ? this.value(node.b) : a; }
      case "ternary": return truth(this.value(node.test)) ? this.value(node.yes) : this.value(node.no);
      case "assign": return this.assignment(node);
      default: { const out = []; this.expect(this.statement(node, out)); return collapse(out); }
    }
  }
  list(nodes) { const out = new Array(nodes.length); for (let i = 0; i < out.length; i++) out[i] = this.value(nodes[i]) ?? null; return out; }
  expect(signal) { if (signal) throw new Flow(signal); }
  joined(v) { const by = this.lookup("ofs"); if (by === null || by === " ") return str(v); return items(v).map(str).join(str(by)); }
  convert(node) {
    const type = node.type.toLowerCase();
    if (type === "ref" || type === "system.management.automation.psreference") {
      if (node.a.t !== "var") return new Com("Ref", { Value: this.value(node.a) });
      const { name } = node.a;
      if (!this.cell(name) && !name.includes(":")) this.setVariable(name, null);
      const cell = this.cell(name.replace(/^\w+:/, ""));
      return new Com("Ref", { get Value() { return cell?.v ?? null; }, set Value(v) { if (cell) cell.v = v; } });
    }
    if (type === "ordered" && node.a.t === "hash") { const made = this.value(node.a); made.ordered = true; return made; }
    if (type === "pscustomobject" && node.a.t === "hash") return this.custom(this.value(node.a));
    return cast(this, node.type, this.value(node.a) ?? null);
  }
  custom(hash) { const made = new Obj(); for (const [key, value] of hash.pairs()) made.set(str(key), value); return made; }

  index(held, at) {
    if (held === null || held === undefined) { if (this.trying) throw new PsError("Cannot index into a null array."); return null; }
    if (typeof held === "string") { if (held.includes(REPLY) && typeof at !== "number") return held; if (isList(at)) return items(at).map((i) => { const n = num(i); const c = held[n < 0 ? held.length + n : n]; return c === undefined ? null : new Char(c.charCodeAt(0)); }).filter((c) => c !== null); const n = whole0(at), c = held[n < 0 ? held.length + n : n]; return c === undefined ? null : new Char(c.charCodeAt(0)); }
    if (held instanceof Hash) { if (isList(at)) return items(at).map((k) => held.get(k) ?? null); const v = held.get(at); return v === undefined ? (held.ordered && typeof at === "number" ? held.pairs()[at]?.[1] ?? null : null) : v; }
    if (Array.isArray(held) || held instanceof Uint8Array || held instanceof List) {
      const list = held instanceof List ? held.items : held;
      if (typeof at === "number") { const i = Number.isInteger(at) ? at : half(at); return list[i < 0 ? list.length + i : i] ?? null; }
      if (isList(at)) { const out = []; for (const i of items(at)) { const n = num(i), v = list[n < 0 ? list.length + n : n]; if (v !== undefined) out.push(v); } return out; }
      const n = whole0(at);
      return list[n < 0 ? list.length + n : n] ?? null;
    }
    if (held instanceof Com) { if (held.item?.get && held.keyed) return held.item.get(at) ?? null; if (held.items) return this.index(held.items, at); const v = held.get(str(at)); return v === undefined ? (typeof at === "number" && at === 0 ? held : null) : v; }
    if (held instanceof Blank) return new Blank(`${held.name}[]`);
    if (held instanceof Obj && !(typeof at === "number")) return held.get(str(at)) ?? null;
    return typeof at === "number" && (at === 0 || at === -1) ? held : null;
  }
  assignment(node) {
    let value = this.value(node.value) ?? null;
    if (value instanceof Uint8Array && node.value.t === "var" && node.value.name === "input") value = Array.from(value);
    if (node.op === "=") { this.store(node.target, value); return value; }
    if (node.op === "??=") { if (this.value(node.target) === null) this.store(node.target, value); return value; }
    const op = node.op[0];
    if (op === "+" && node.target.t === "var" && !node.target.name.includes(":")) {
      const cell = this.scope.vars.get(node.target.name), held = cell ? cell.v : this.lookup(node.target.name);
      if (Array.isArray(held) && !cell?.type) {
        if (cell && held.owner === cell) { this.emit(value === undefined ? null : value instanceof Uint8Array ? Array.from(value) : value instanceof Blank ? null : value, held); return held; }
        const next = held.slice();
        if (isList(value)) for (const v of items(value)) next.push(v); else next.push(value);
        this.session.spend(next.length);
        this.store(node.target, next);
        next.owner = this.scope.vars.get(node.target.name);
        return next;
      }
    }
    const next = this.math(op, this.value(node.target), value);
    if (typeof next === "string" && next.length > 268435456) throw new Halt("memory", "It used more memory than the fake PC has");
    this.store(node.target, next);
    return next;
  }
  store(target, value, type) {
    switch (target.t) {
      case "var": this.setVariable(target.name, value, type); return;
      case "cast": if (/^(?:validate|parameter|allow)/i.test(target.type)) this.store(target.a, value); else if (target.a.t === "var") this.store(target.a, value, target.type); else this.store(target.a, cast(this, target.type, value)); return;
      case "paren": this.store(target.a, value, type); return;
      case "array": { const list = value === null ? [] : items(value); target.items.forEach((item, i) => this.store(item, i === target.items.length - 1 && list.length > target.items.length ? list.slice(i) : list[i] ?? null)); return; }
      case "member": {
        const name = target.name.t === "const" ? String(target.name.v) : str(this.value(target.name));
        if (target.still) { const self = target.a.t === "type" ? target.a.name : this.value(target.a)?.name ?? ""; staticSet(this, self, name, value); return; }
        setMember(this, this.peek(target.a), name, value);
        return;
      }
      case "index": {
        const held = this.peek(target.a), at = this.value(target.index);
        if (held instanceof Hash) { for (const key of isList(at) ? items(at) : [at]) held.set(key, value); return; }
        if (held === null) throw new PsError("Cannot index into a null array.");
        const list = held instanceof List ? held.items : held;
        if (Array.isArray(list) || list instanceof Uint8Array) { let n = typeof at === "number" && Number.isInteger(at) ? at : whole0(at); if (n < 0) n += list.length; if (n < 0 || n >= list.length) throw new PsError("Index was outside the bounds of the array.", { kind: "System.IndexOutOfRangeException" }); list[n] = list instanceof Uint8Array ? num(value) : value; return; }
        if (held instanceof Com) { if (held.item?.set) held.item.set(at, value); else held.set(str(at), value); return; }
        if (held instanceof Obj) held.set(str(at), value);
        return;
      }
      default: throw new PsError("The assignment expression is not valid.");
    }
  }
  bump(node) { const before = num(this.value(node.a)); this.store(node.a, before + node.by); return node.before ? before + node.by : before; }

  match(text, pattern, exact) {
    if (/v(?:irtual|mware|box)|sandbox|wireshark|procmon|fiddler|dbg|qemu/i.test(pattern)) this.pc.note(pattern);
    const made = this.pattern(pattern, exact), found = made.exec(text);
    if (!found) return false;
    const held = new Hash();
    found.groups.forEach((g, i) => { if (g) held.set(i, g.text); });
    for (const [name, i] of made.names) if (found.groups[i]) { held.set(name, found.groups[i].text); held.delete(i); }
    this.scope.vars.set("matches", { v: held });
    return true;
  }
  pattern(source, exact, more = {}) { try { return Pattern.of(source, { i: !exact, ...more }, () => this.session.check()); } catch (error) { throw error instanceof Halt ? error : new PsError(`parsing "${source.slice(0, 60)}" - ${error.message}`, { kind: "System.ArgumentException" }); } }
  math(op, a, b) {
    if (typeof a === "number" && typeof b === "number") { if (op === "+") return a + b; if (op === "-") return a - b; if (op === "*") return a * b; }
    if (op === "+") {
      if (a === null || a === undefined) return b;
      if (typeof a === "string") return a + (isList(b) ? this.joined(b) : str(b));
      if (a instanceof Char) return typeof b === "number" ? a.code + b : String(a) + str(b);
      if (a instanceof Uint8Array && (b instanceof Uint8Array || typeof b === "number")) { this.session.spend(a.length); return b instanceof Uint8Array ? joinBytes(a, b) : [...a, b]; }
      if (isList(a)) { const out = items(a).slice(); if (isList(b)) for (const v of items(b)) out.push(v); else out.push(b); this.session.spend(out.length); return out; }
      if (a instanceof Hash && b instanceof Hash) { const made = new Hash(a.ordered); for (const [k, v] of [...a.pairs(), ...b.pairs()]) made.set(k, v); return made; }
      if (a instanceof Date) return new Date(a.getTime() + (b instanceof Span ? b.ms : num(b) / 10000));
      if (a instanceof Span) return new Span(a.ms + (b instanceof Span ? b.ms : 0));
      if (a instanceof Blank) return b;
      if (a instanceof Obj) throw new PsError("Method invocation failed because [System.Management.Automation.PSObject] does not contain a method named 'op_Addition'.");
      if (a instanceof Com && !a.item) throw new PsError(`Method invocation failed because [${a.name}] does not contain a method named 'op_Addition'.`);
      if (a instanceof Com) return str(a) + str(b);
      return num(a) + num(b);
    }
    if (op === "-") { if (a instanceof Date) return b instanceof Date ? new Span(a - b) : new Date(a.getTime() - (b instanceof Span ? b.ms : new Date(str(b)) - 0)); if (a instanceof Span) return new Span(a.ms - (b instanceof Span ? b.ms : 0)); return num(a) - num(b); }
    if (op === "*") {
      if (typeof a === "string") { const n = Math.max(0, num(b)); return a.repeat(this.session.spend(n * a.length) && n); }
      if (isList(a)) { const n = Math.max(0, num(b)), list = items(a), out = []; this.session.spend(n * list.length * 8); for (let i = 0; i < n; i++) for (const v of list) out.push(v); return out; }
      return num(a) * num(b);
    }
    const x = num(a), y = num(b);
    if (y === 0 && Number.isInteger(x)) throw new PsError("Attempted to divide by zero.");
    return op === "/" ? x / y : x % y;
  }
  bits(op, a, b) {
    const x = num(a), y = num(b);
    if (op === "bxor") this.session.scrambled = true;
    if (op === "shl") return (x | 0) === x ? x << y : Number(BigInt.asIntN(64, BigInt(Math.trunc(x)) << BigInt(y)));
    if (op === "shr") return (x | 0) === x ? x >> y : Number(BigInt(Math.trunc(x)) >> BigInt(y));
    if ((x | 0) === x && (y | 0) === y) return op === "band" ? x & y : op === "bor" ? x | y : x ^ y;
    if (a instanceof Blank || b instanceof Blank || !Number.isFinite(x) || !Number.isFinite(y)) return 0;
    const m = BigInt(whole0(x)), n = BigInt(whole0(y));
    return Number(op === "band" ? m & n : op === "bor" ? m | n : m ^ n);
  }
  operate(node) {
    const { op, exact } = node;
    if (op === "and") return truth(this.value(node.a)) && truth(this.value(node.b));
    if (op === "or") return truth(this.value(node.a)) || truth(this.value(node.b));
    const a = this.value(node.a), b = this.value(node.b);
    switch (op) {
      case "+": case "-": case "*": case "/": case "%": return this.math(op, a ?? null, b ?? null);
      case "xor": return truth(a) !== truth(b);
      case "band": case "bor": case "bxor": case "shl": case "shr": if (a instanceof Word && b instanceof Word && op === "bor") return new Word(a.type, `${a.name}, ${b.name}`, (a.n ?? 0) | (b.n ?? 0)); return this.bits(op, a, b);
      case "..": { const from = typeof a === "string" && a.length === 1 && !/\d/.test(a) ? a.charCodeAt(0) : whole0(a), to = typeof b === "string" && b.length === 1 && !/\d/.test(b) ? b.charCodeAt(0) : whole0(b), letters = typeof a === "string" && !/\d/.test(a), size = Math.abs(to - from) + 1; this.session.spend(size * 8); if (size > LIMIT * 2) throw new Halt("memory", "It used more memory than the fake PC has"); const out = new Array(size); for (let i = 0, v = from, by = to >= from ? 1 : -1; i < size; i++, v += by) out[i] = letters ? new Char(v) : v; return out; }
      case "f": return formatText(this, str(a), isList(b) ? items(b) : [b]);
      case "is": return isType(this, a, b); case "isnot": return !isType(this, a, b);
      case "as": try { return cast(this, b instanceof TypeRef ? b.name : str(b), a); } catch (problem) { this.error(problem); return null; }
      case "join": return items(a).map(longText).join(str(b));
      case "split": { const parts = isList(b) ? items(b) : [b], limit = num(parts[1] ?? 0), out = []; for (const v of isList(a) ? items(a) : [a]) { if (parts[0] instanceof Block) { let part = ""; const cells = this.withItem(() => { const made = []; for (const c of str(v)) { if (this.test(parts[0], new Char(c.charCodeAt(0)))) { made.push(part); part = ""; } else part += c; } return made; }); out.push(...cells, part); } else { const simple = /simplematch/i.test(str(parts[2])); if (simple) out.push(...str(v).split(str(parts[0]))); else for (const s of this.pattern(str(parts[0]), exact).split(str(v), limit > 0 ? limit : Infinity)) out.push(s); } } this.session.spend(out.length * 16); return out; }
      case "contains": return items(a).some((v) => same(v, b, exact)); case "notcontains": return !items(a).some((v) => same(v, b, exact));
      case "in": return items(b).some((v) => same(a, v, exact)); case "notin": return !items(b).some((v) => same(a, v, exact));
      case "replace": {
        const [from, to = ""] = isList(b) ? items(b) : [b], pattern = this.pattern(str(from), exact), change = to instanceof Block ? (found) => str(this.withItem(() => { const out = []; this.each(to, matchObject(found, pattern), out); return collapse(out); })) : str(to);
        const one = (v) => { const text = str(v), next = pattern.replace(text, change); if (next.length > text.length) this.session.spend(next.length - text.length); return next; };
        return isList(a) ? items(a).map(one) : one(a);
      }
      default: return isList(a) ? items(a).filter((v) => this.compare(op, v, b, exact)) : this.compare(op, a, b, exact);
    }
  }
  compare(op, a, b, exact) {
    switch (op) {
      case "eq": if (typeof b === "string" && b.length < 100) this.pc.note(b); return same(a, b, exact);
      case "ne": if (typeof b === "string" && b.length < 100) this.pc.note(b); return !same(a, b, exact);
      case "gt": return (a !== null || b === null) && order(a, b, exact) > 0; case "ge": return order(a, b, exact) >= 0; case "lt": return order(a, b, exact) < 0; case "le": return order(a, b, exact) <= 0;
      case "like": this.pc.note(str(b)); return like(str(b), exact).test(str(a)) || this.session.isAddress(str(a), str(b).replace(/\*$/, "")); case "notlike": return !this.compare("like", a, b, exact);
      case "match": return this.match(str(a), str(b), exact); case "notmatch": return !this.match(str(a), str(b), exact);
      default: throw new PsError(`Unknown operator -${op}`);
    }
  }
}
Engine.prototype.Quit = Exit;
const whole0 = (v) => { const n = num(v); return Number.isInteger(n) ? n : half(n); };

export const pathInfo = (path) => new Com("System.Management.Automation.PathInfo", { Path: path, ProviderPath: path, Drive: new Obj({ Name: "C" }), Provider: new Obj({ Name: "FileSystem" }) }, { get: () => path });
export const matchObject = (found, pattern) => {
  const group = (g, name) => new Com("System.Text.RegularExpressions.Group", { Value: g?.text ?? "", Success: Boolean(g), Index: g?.index ?? 0, Length: g?.text.length ?? 0, Name: name, get Captures() { return [group(g, name)]; } }, { get: () => g?.text ?? "" });
  const names = new Map([...pattern.names].map(([name, i]) => [i, name])), groups = found.groups.map((g, i) => group(g, names.get(i) ?? String(i)));
  const list = new Com("System.Text.RegularExpressions.GroupCollection", { Count: groups.length }, { get: (key) => (typeof key === "number" ? groups[key] : groups[pattern.names.get(str(key)) ?? Number(str(key))]) ?? group(null, str(key)) });
  list.keyed = true; list.items = groups;
  return new Com("System.Text.RegularExpressions.Match", { Value: found.text, Success: true, Index: found.index, Length: found.text.length, Groups: list, Captures: groups.slice(0, 1), Name: "0", Result: (shape) => pattern.fill(str(shape), found, "") }, { get: () => found.text });
};
function invocation(engine, name, path, body) {
  const command = new Com("CommandInfo", { Name: name, Path: path, Definition: path ?? body?.text ?? "", Source: path ?? "", CommandType: path ? "ExternalScript" : "Function", ScriptBlock: body ? new Block(body, engine) : null, ModuleName: "" }, { get: () => name });
  return new Com("System.Management.Automation.InvocationInfo", { MyCommand: command, InvocationName: name || "&", ScriptName: engine.file, Line: "", PSScriptRoot: engine.file ? folderName(engine.file) : "", PSCommandPath: engine.file, BoundParameters: new Hash(), UnboundArguments: [], ScriptLineNumber: 1, PositionMessage: "", ExpectingInput: false, PipelineLength: 1, CommandOrigin: "Runspace" });
}
function host(engine) {
  const raw = new Bag("RawUI"), data = { WindowTitle: "Windows PowerShell", BackgroundColor: "DarkMagenta", ForegroundColor: "DarkYellow", WindowSize: new Obj({ Width: 120, Height: 30 }), BufferSize: new Obj({ Width: 120, Height: 3000 }), CursorPosition: new Obj({ X: 0, Y: 0 }), KeyAvailable: false };
  for (const [key, value] of Object.entries(data)) raw.held.set(key.toLowerCase(), value);
  raw.held.set("readkey", () => engine.session.asks(new Obj({ VirtualKeyCode: 13, Character: "\r", KeyDown: true, ControlKeyState: 0 })));
  const write = (...v) => engine.printPart(str(v.at(-1))), line = (...v) => engine.print(str(v.at(-1) ?? ""));
  const ui = new Com("UI", { RawUI: raw, Write: write, WriteLine: line, WriteErrorLine: line, WriteWarningLine: line, WriteVerboseLine: () => undefined, WriteDebugLine: () => undefined, ReadLine: () => engine.session.asks(""), ReadLineAsSecureString: () => engine.session.asks(""), PromptForChoice: (a, b, c, d) => engine.session.asks(d ?? 0), Prompt: () => new Hash(), PromptForCredential: () => { engine.pc.log("spy", "Showed a window that asks for your password", "", 3); return cast(engine, "pscredential", ["demo", "DECOYTYPING"]); }, SupportsVirtualTerminal: true });
  return new Com("System.Management.Automation.Internal.Host.InternalHost", { Name: "ConsoleHost", Version: cast(engine, "version", "5.1.26100.7462"), UI: ui, InstanceId: "8f3b6a4e-8d0f-4d55-a0a8-3c5d1f0a7c11", CurrentCulture: new Obj({ Name: "en-US", LCID: 1033, DisplayName: "English (United States)" }), CurrentUICulture: new Obj({ Name: "en-US", LCID: 1033 }), PrivateData: new Bag("PrivateData"), IsRunspacePushed: false, Runspace: new Bag("Runspace"), SetShouldExit: (code) => { engine.code = num(code); }, EnterNestedPrompt: () => undefined });
}
function context(engine) {
  const run = (code) => { const out = []; if (code instanceof Block) engine.callBody(code.body, [], null, out); else engine.text(str(code), out); return flat(out); };
  const variables = new Com("PSVariable", { Get: (name) => new Obj({ Name: str(name), Value: engine.lookup(str(name).toLowerCase()) }), GetValue: (name) => engine.lookup(str(name).toLowerCase()), Set: (name, value) => { engine.setVariable(str(name).toLowerCase(), value); }, Remove: (name) => { engine.scope.vars.delete(str(name).toLowerCase()); } });
  const known = (name) => { const mask = like(str(name)); return [...Object.keys(CMDLETS)].filter((n) => mask.test(n)).map((n) => commandInfo(engine, n)); };
  return new Com("System.Management.Automation.EngineIntrinsics", {
    Host: null, InvokeCommand: new Com("InvokeCommand", { InvokeScript: (...v) => run(v.find((x) => typeof x === "string" || x instanceof Block)), NewScriptBlock: (code) => newBlock(engine, str(code)), ExpandString: (value) => expand(engine, str(value)), GetCommand: (name) => known(name)[0] ?? commandInfo(engine, str(name)), GetCmdlet: (name) => known(name)[0] ?? null, GetCmdlets: (name) => known(name ?? "*"), GetCommandName: (name) => known(name).map((c) => c.get("Name")), GetCommands: known, LocationChangedAction: null, CommandNotFoundAction: null, PreCommandLookupAction: null }),
    SessionState: new Com("SessionState", { PSVariable: variables, LanguageMode: "FullLanguage", InvokeCommand: null, Path: new Com("Path", { CurrentLocation: pathInfo(engine.proc.cwd), CurrentFileSystemLocation: pathInfo(engine.proc.cwd), GetUnresolvedProviderPathFromPSPath: (p) => engine.session.resolve(str(p), engine.proc.cwd), GetResolvedProviderPathFromPSPath: (p) => [engine.session.resolve(str(p), engine.proc.cwd)], Combine: (a, b) => `${str(a)}\\${str(b)}` }), Module: null, Applications: ["*"], Scripts: ["*"] }),
  });
}
function cmdletObject(engine, title) {
  return new Com("PSCmdlet", { ShouldProcess: () => true, ShouldContinue: () => true, ParameterSetName: "__AllParameterSets", MyInvocation: invocation(engine, title, engine.file, null), WriteVerbose: () => undefined, WriteDebug: () => undefined, WriteWarning: () => undefined, WriteProgress: () => undefined, WriteObject: (v) => v, WriteError: (record) => { engine.report(engine.thrown(record)); }, ThrowTerminatingError: (record) => { throw engine.thrown(record); }, GetVariableValue: (name) => engine.lookup(str(name).toLowerCase()), GetUnresolvedProviderPathFromPSPath: (p) => engine.session.resolve(str(p), engine.proc.cwd), SessionState: engine.lookup("executioncontext").get("SessionState"), Host: engine.lookup("host"), InvokeCommand: engine.lookup("executioncontext").get("InvokeCommand"), PagingParameters: null, Stopping: false });
}
export const proper = (name) => name.replace(/(^|-)([a-z])/g, (_, a, b) => a + b.toUpperCase());
const TITLES = { "invoke-expression": "Invoke-Expression", "new-object": "New-Object", "get-childitem": "Get-ChildItem", "invoke-webrequest": "Invoke-WebRequest", "invoke-restmethod": "Invoke-RestMethod", "foreach-object": "ForEach-Object", "where-object": "Where-Object", "set-itemproperty": "Set-ItemProperty", "get-itemproperty": "Get-ItemProperty" };
export function commandInfo(engine, name) {
  const key = name.toLowerCase(), title = TITLES[key] ?? proper(key), own = engine.functions.get(key), path = toolPath(name);
  const made = new Com("CommandInfo", { Name: own ? own.title ?? name : Object.hasOwn(CMDLETS, key) ? title : path ? baseName(path) : name, CommandType: new Word("CommandTypes", own ? "Function" : Object.hasOwn(CMDLETS, key) ? "Cmdlet" : "Application", 8), Source: path ?? "", Path: path, Definition: own?.text ?? path ?? title, Version: "3.1.0.0", ModuleName: own ? "" : "Microsoft.PowerShell.Utility", ScriptBlock: own ? new Block(own, engine) : null, Parameters: new Hash(), Visibility: "Public" }, { get: () => (own ? name : path ?? title) });
  made.runs = (args, input, out) => engine.invoke(name, args, input, out);
  return made;
}
export const newBlock = (engine, code) => { if (engine.session.masked(code) || engine.session.ran(code)) return new Block(parse(""), engine); return new Block(parse(code, () => engine.tick()), engine); };
export function expand(engine, value) { const body = parse(`@"\n${value.replace(/\r\n/g, "\n")}\n"@`, () => engine.tick()), out = []; engine.run(body.end, out); return str(collapse(out)); }

const longText = (v) => (v instanceof TypeRef ? fullType(v.name) : str(v));
export function formatText(engine, shape, list) {
  return shape.replace(/\{\{|\}\}|\{(\d+)(?:,(-?\d+))?(?::([^{}]*))?\}/g, (part, at, width, format) => {
    if (at === undefined) return part[0];
    if (Number(at) >= list.length) throw new PsError("Error formatting a string: Index (zero based) must be greater than or equal to zero and less than the size of the argument list..", { kind: "System.FormatException" });
    const v = list[Number(at)] ?? null;
    let text = format && (typeof v === "number" || typeof v === "bigint") ? numberText(v, format) : format && v instanceof Date ? dateText(v, format) : isList(v) ? "System.Object[]" : longText(v);
    if (width) { const n = Math.min(1000, Math.abs(Number(width))); text = Number(width) < 0 ? text.padEnd(n) : text.padStart(n); }
    return text;
  });
}

const VIEWS = { "system.io.fileinfo": ["Mode", "LastWriteTime", "Length", "Name"], "system.io.directoryinfo": ["Mode", "LastWriteTime", "Length", "Name"], "system.diagnostics.process": ["Handles", "WorkingSet", "Id", "ProcessName"], "system.serviceprocess.servicecontroller": ["Status", "Name", "DisplayName"] };
export function columns(engine, v) {
  if (v instanceof Obj) return [...v.props.values()].map((p) => [p.name, p.get ? null : p.value]);
  if (v instanceof Hash) return v.pairs().map(([k, value]) => [str(k), value]);
  if (v instanceof Com) return [...v.members.values()].filter((m) => !m.call && !(m.value instanceof Blank)).map((m) => [m.name, m.get ? m.get.call(v.self) : m.value]);
  return [];
}
export function formatAll(engine, list) {
  const out = [];
  let head = null;
  for (const v of list) {
    engine.tick();
    if (v === null || v === undefined || v instanceof Blank) continue;
    if (v instanceof Com || v instanceof Obj || v instanceof Hash) {
      const view = v instanceof Com ? VIEWS[v.name.toLowerCase()] : null;
      if (view) { const cells = view.map((k) => str(v.get(k))); if (head !== v.name) { out.push("", view.join("  "), view.map((k) => "-".repeat(k.length)).join("  ")); head = v.name; } out.push(cells.join("  ")); continue; }
      if (v instanceof Com && v.item && !v.keyed) { out.push(str(v)); continue; }
      const cells = columns(engine, v).slice(0, 60);
      if (!cells.length) { out.push(str(v)); continue; }
      if (cells.length <= 4) { const key = cells.map(([k]) => k).join("  "); if (head !== key) { out.push("", v instanceof Hash ? "Name  Value" : key, v instanceof Hash ? "----  -----" : cells.map(([k]) => "-".repeat(k.length)).join("  ")); head = key; } if (v instanceof Hash) for (const [k, value] of cells) out.push(`${k}  ${short(value)}`); else out.push(cells.map(([, value]) => short(value)).join("  ")); continue; }
      const wide = Math.max(...cells.map(([k]) => k.length));
      out.push("", ...cells.map(([k, value]) => `${k.padEnd(wide)} : ${short(value)}`), "");
      continue;
    }
    if (v instanceof Uint8Array || Array.isArray(v)) { for (const item of v) out.push(str(item)); continue; }
    if (v instanceof Date) { out.push("", dateText(v, "F"), ""); continue; }
    out.push(str(v));
  }
  return out;
}
const CATEGORY = { "System.Management.Automation.ItemNotFoundException": ["ObjectNotFound", "PathNotFound"], "System.Management.Automation.CommandNotFoundException": ["ObjectNotFound", "CommandNotFoundException"], "System.Management.Automation.PSInvalidCastException": ["InvalidArgument", "InvalidCastFromStringToInteger"], "System.Management.Automation.ParameterBindingValidationException": ["InvalidData", "ParameterArgumentValidationError"], "System.Management.Automation.ParameterBindingException": ["InvalidArgument", "ParameterBindingException"], "System.Net.WebException": ["InvalidOperation", "WebCmdletWebResponseException"], "System.UnauthorizedAccessException": ["PermissionDenied", "UnauthorizedAccess"], "System.Management.Automation.ParseException": ["ParserError", "ParseException"] };
export function wide(text, mark = true) {
  const out = new Uint8Array(text.length * 2 + (mark ? 2 : 0)), at = mark ? 2 : 0;
  if (mark) { out[0] = 0xff; out[1] = 0xfe; }
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); out[at + i * 2] = c & 255; out[at + i * 2 + 1] = c >> 8; }
  return out;
}
const short = (v) => (isList(v) ? `{${items(v).slice(0, 20).map(str).join(", ")}}` : str(v));

function start(session, text, proc, options) {
  const { file = null, args = [], live = false, input = "" } = options, engine = new Engine(session, proc, { live, file, input });
  let code = 0, error = null;
  try {
    const parser = new Parser(text, () => session.tick()), out = [], list = options.words ?? words(args);
    let body = null;
    try { body = parser.script(); } catch (caught) {
      if (!(caught instanceof SyntaxProblem) || !live) throw caught;
      const damaged = /[\0-\x08\x0e-\x1f]/.test(text.slice(parser.i, parser.i + 200));
      if (!damaged && !parser.done?.length) throw caught;
      body = { ...parser.top, end: parser.done ?? [], text };
      if (damaged) session.info("The rest of the file is damaged, Windows can't run it", caught.message); else error = caught.message;
    }
    const flush = () => { if (out.length) { engine.show(flat(out.splice(0))); } };
    if (body.begin || body.process) { engine.callBody(body, list, null, out, { same: true }); flush(); } else engine.callBody(body, list, input && !file ? input.split(/\r?\n/).filter(Boolean) : null, out, { same: true, flush });
    flush();
    code = engine.code;
  } catch (caught) {
    if (caught instanceof Halt) throw caught;
    if (caught instanceof Exit) code = caught.code; else if (caught instanceof Flow) code = 0; else { const problem = caught instanceof SyntaxProblem ? caught : engine.error(caught); error = problem.message; code = 1; }
  }
  return { out: engine.shown.join(""), err: error ? `${error}\r\n` : "", code, error, engine };
}
const words = (args) => args.map((a) => { const m = /^-([A-Za-z]\w*)(?::(.*))?$/.exec(a); return m ? { p: m[1], raw: a, tied: m[2] !== undefined, v: m[2] === undefined ? undefined : /^\$(true|false)$/i.test(m[2]) ? /true/i.test(m[2]) : m[2] } : { v: a }; });

export function powershellText(session, text, proc, options = {}) {
  connect(session);
  return session.nest(() => start(session, text, proc, options), { out: "", code: 1 });
}
export async function runPowerShell(source, pc, options = {}) {
  const opened = openScript(source, pc, options), { session } = opened;
  const text = opened.text.replace(/^(\s*)("[^"\n]*\\(?:powershell|pwsh|cmd)(?:\.exe)?"\s+[-/]\w)/i, "$1& $2");
  session.begin(text);
  connect(session);
  return finish(session, () => start(session, text, session.proc(), { file: pc.program, args: options.args ?? [], live: true }));
}
export { Exit as ExitSignal, bytesOf, isReply };
