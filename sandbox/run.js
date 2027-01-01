import { isAndroid } from "../core/formats/android.js";
import { readBundle } from "../core/formats/dotnet.js";
import { parsePe } from "../core/pe.js";
import { FakePc, REPLY, judge } from "./pc.js";
import { isJava } from "./java-class.js";

const JAVASCRIPT = /\.(?:js|mjs|cjs|jse)$/i;
const LUA = /\.(?:lua|luau)$/i;
const PYTHON = /\.(?:py|pyw|pyc|pyo)$/i;
const POWERSHELL = /\.(?:ps1|psm1)$/i;
const BATCH = /\.(?:bat|cmd)$/i;
const VISUAL_BASIC = /\.(?:vbs|vbe|hta|wsf|sct)$/i;

const latin1 = (bytes) => {
  let text = "";
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return text;
};

export function runnerFor(name, bytes) {
  if (bytes[0] === 0x4d && bytes[1] === 0x5a) return parsePe(bytes)?.isDotNet || readBundle(bytes) ? "dotnet" : "program";
  if (isAndroid(bytes)) return "android";
  if (isJava(name, bytes)) return "java";
  if (JAVASCRIPT.test(name)) return "javascript";
  if (LUA.test(name)) return "lua";
  if (PYTHON.test(name)) return "python";
  if (POWERSHELL.test(name)) return "powershell";
  if (BATCH.test(name)) return "batch";
  if (VISUAL_BASIC.test(name)) return "vbscript";
  if (/\.txt$/i.test(name) || !/\.[a-z0-9]{1,5}$/i.test(name)) {
    const sample = latin1(bytes.subarray(0, 200000));
    if (/^#!.*\bpython/.test(sample) || /^(?:from [\w.]+ import |import [\w., ]+$)/m.test(sample) && !/[;{]\s*$/m.test(sample.slice(0, 2000))) return "python";
    if (/^\s*@echo off\b/i.test(sample)) return "batch";
    if (/\bNew-Object\s+(?:-\w|[\w]+\.\w)|\b(?:New-Object|Invoke-Expression|Invoke-WebRequest|Invoke-RestMethod|Start-Process|Get-ChildItem|Set-ItemProperty)\b[^\n]*[$('"-]|\$env:\w+|\bpowershell(?:\.exe)?\s+-/i.test(sample)) return "powershell";
    if (/\bCreateObject\s*\(\s*"/i.test(sample) && /^\s*(?:dim|set|option explicit|on error resume next)\b/im.test(sample)) return "vbscript";
    if (/loadstring|game:GetService|Citizen\.|PerformHttpRequest|\blocal\s+\w+\s*=|\bfunction\b[\s\S]{0,4000}\bend\b/.test(sample)) return "lua";
    if (/\brequire\(|=>|\bconst\s+\w+\s*=|ActiveXObject/.test(sample)) return "javascript";
  }
  return null;
}

const LINUX = { "proc\\uptime": "90000.10 340000.20\n", "etc\\passwd": "root:x:0:0:root:/root:/bin/bash\ndemo:x:1000:1000:demo:/home/demo:/bin/bash\n", "etc\\hostname": "DESKTOP-DEMO\n", "users\\demo\\documents\\project\\package.json": '{"name":"project","version":"1.0.0","private":true,"scripts":{"start":"node index.js"},"dependencies":{}}\n', "users\\demo\\documents\\project\\package-lock.json": '{"name":"project","version":"1.0.0","lockfileVersion":3,"requires":true,"packages":{}}\n', "proc\\cpuinfo": "model name : Intel(R) Core(TM) i7-12700K\n" };

export async function runInFakePc(name, bytes, { onEvent = () => {}, pause = async () => {}, milliseconds = 15000, files = [], parts = null, replies = null, purpose = "", place = "", args = [], onMore = () => {} } = {}) {
  const runner = runnerFor(name, bytes);
  if (!runner) return { supported: false, reason: "The fake PC can run Windows programs, Python, JavaScript, Lua, PowerShell, batch files, VBScript and Java, and the fake phone can run Android apps. This file is a different type." };
  if (runner === "android") return (await import("./phone.js")).runInFakePhone(name, bytes, { onEvent, pause, milliseconds });
  if (runner === "python" && globalThis.process?.versions?.node && !globalThis.insideJail) {
    const { runInJail } = await import("./python-node.js");
    const result = await runInJail(name, bytes, { files, replies, milliseconds, purpose, place, args });
    if (!result || result.failed) return { supported: false, reason: "The fake PC could not start Python here." };
    for (const event of result.events) onEvent(event);
    return result;
  }
  const pc = new FakePc(name, onEvent);
  pc.neighbours = new Set();
  pc.replies = replies;
  if (runner === "python" || runner === "javascript") for (const [name, body] of Object.entries(LINUX)) pc.files.set(`c:\\${name}`, { path: `C:\\${name}`, data: new TextEncoder().encode(body) });
  pc.purpose = purpose;
  pc.arguments = args;
  pc.runner = runner;
  if (place) {
    pc.program = pc.normalize(place);
    pc.files.set(pc.program.toLowerCase(), { path: pc.program, data: bytes });
  }
  for (const file of files) {
    const path = pc.normalize(file.name);
    if (pc.files.has(path.toLowerCase())) continue;
    pc.files.set(path.toLowerCase(), { path, data: file.bytes });
    pc.neighbours.add(path.toLowerCase());
  }
  const result = { supported: true, runner, memory: "" };
  const before = new Map([...pc.files].map(([key, file]) => [key, file.data]));
  const drain = ["powershell", "batch", "vbscript", "dotnet"].includes(runner) ? null : await (await import("./tools.js")).serveCommands(pc);
  if (!["program", "java", "python"].includes(runner)) pc.hostDotNet = (await import("./dotnet-shell.js")).hostDotNet;
  const started = performance.now();
  if (runner === "program") {
    const [{ Machine, canRun, openUnicorn }, { default: startUnicorn }] = await Promise.all([import("./machine.js"), import("../vendor/unicorn.js")]);
    const check = canRun(bytes);
    if (!check.ok) return { supported: false, reason: check.reason };
    const machine = new Machine(await openUnicorn(startUnicorn), bytes, pc, { milliseconds });
    try {
      Object.assign(result, await machine.run(pause));
    } catch (error) {
      result.ended = "crash";
      result.error = String(error?.message ?? error);
    }
    try { result.memory = machine.memoryText?.() ?? ""; } catch {}
    result.regions = (machine.unpackedRegions ?? []).map(({ bytes: data }) => data);
    for (const [wanted, world, title, detail] of [
      [machine.wantsService, { admin: true, service: true }, "Ran again as a Windows service", "The program is made to be started by Windows."],
      [machine.wantsAdmin && !machine.wantsService, { admin: true }, "Ran again as administrator", "The program had checked for these rights."],
      [machine.wantsOldWindows, { admin: machine.wantsAdmin, windows: [6, 1, 7601, 1] }, "Ran again on an older Windows", "The program had checked which Windows this is, and then did very little."],
    ]) {
      const left = milliseconds - (performance.now() - started);
      if (!wanted || left < 3000 || ["time", "waiting"].includes(result.ended) || judge(pc) === "danger" || (world.windows && result.apiCalls > 4000)) continue;
      pc.log("info", title, detail);
      const next = new Machine(await openUnicorn(startUnicorn), bytes, pc, { milliseconds: left, world });
      try {
        const more = await next.run(pause);
        result.memory += next.memoryText?.() ?? "";
        if (more.apiCalls > result.apiCalls) Object.assign(result, more);
      } catch {}
    }
  } else if (runner === "java") {
    const { runJava } = await import("./java.js");
    Object.assign(result, await runJava(bytes, pc, { milliseconds, pause, name }));
  } else if (runner === "python") {
    const { runPython } = await import("./python.js");
    Object.assign(result, await runPython(bytes, pc, { milliseconds, compiled: /\.py[co]$/i.test(name) }));
  } else if (runner === "dotnet") {
    const { canRunDotNet, runDotNet } = await import("./dotnet.js");
    const check = canRunDotNet(bytes);
    if (!check.ok) return { supported: false, reason: check.reason };
    Object.assign(result, await runDotNet(bytes, pc, { milliseconds, pause }));
  } else if (runner === "powershell") {
    const { runPowerShell } = await import("./powershell.js");
    Object.assign(result, await runPowerShell(bytes, pc, { milliseconds: Math.min(milliseconds, 10000) }));
  } else if (runner === "batch") {
    const { runBatch } = await import("./batch.js");
    Object.assign(result, await runBatch(bytes, pc, { milliseconds: Math.min(milliseconds, 10000) }));
  } else if (runner === "vbscript") {
    const { runVisualBasic } = await import("./vbscript.js");
    Object.assign(result, await runVisualBasic(bytes, pc, { milliseconds: Math.min(milliseconds, 10000) }));
  } else {
    const { runJavaScript, runLua } = await import("./script.js");
    if (runner === "lua") Object.assign(result, await runLua((parts ?? [{ name, bytes }]).map((part) => ({ name: part.name, code: latin1(part.bytes) })), pc, { milliseconds }));
    else {
      const scripts = parts?.map((part) => ({ name: part.name, code: new TextDecoder().decode(part.bytes) })) ?? null, code = scripts ? scripts.map((part) => part.code).join("\n") : new TextDecoder().decode(bytes);
      Object.assign(result, await runJavaScript(code, pc, scripts));
      if ((pc.askedSystem || result.ended === "time" && /["']\/["']/.test(code)) && judge(pc) !== "danger") {
        pc.persona = "linux";
        const { ownCode, asked, loads } = pc;
        await runJavaScript(code, pc, scripts);
        if (/\bget(?:UTC)?Day\(/.test(code)) for (const days of [1, 2, 4, 5, 6]) {
          if (judge(pc) === "danger" || performance.now() - started > milliseconds) break;
          pc.daysLater = days;
          await runJavaScript(code, pc, scripts);
        }
        Object.assign(pc, { ownCode, asked: [...new Set([...asked, ...pc.asked])], loads: [...new Set([...loads, ...pc.loads])] });
      }
    }
  }
  if (pc.unpacked && !result.memory) result.memory = [...new Set(pc.unpacked)].join("\n\n");
  await drain?.();
  if (!["batch", "powershell", "vbscript", "dotnet"].includes(runner)) pc.launches = pc.launches?.filter((launch) => launch.python);
  if (pc.launches?.length && judge(pc) !== "danger") {
    const room = Math.max(milliseconds * 2 - 2000, milliseconds - (performance.now() - started));
    onMore(room);
    await runLaunched(pc, result, { pause, milliseconds: room, before });
  }
  if (pc.drivers?.length) await (await import("./makers.js")).settleDrivers(pc);
  if (["program", "dotnet"].includes(runner) && judge(pc) !== "danger" && result.worst !== "danger") { const unreached = await lookInside(pc, bytes, result.regions ?? []); if (unreached) result.unreached = [result.unreached, unreached].filter(Boolean).join(" "); }
  const { worst, regions, ...told } = result, summary = summarize(pc);
  return { ...told, ...summary, verdict: RANK[worst] > RANK[summary.verdict] ? worst : summary.verdict };
}

const RANK = { nothing: 0, suspicious: 1, danger: 2 };

async function lookInside(pc, bytes, regions) {
  const own = [bytes, ...[...pc.neighbours].map((path) => pc.files.get(path)?.data)];
  const isKnown = (data) => own.some((known) => known?.length === data.length && data.every((byte, i) => byte === known[i]));
  const carried = [...(pc.carried ?? [])].filter(([, data]) => !isKnown(data) && !latin1(data.subarray(0, 300)).includes(REPLY));
  if (!carried.length && !regions.length) return "";
  const { inspectCarried } = await import("../core/second-look.js");
  const starts = pc.events.filter((e) => e.kind === "process").map((e) => e.detail.toLowerCase()).join("\n"), started = (name) => starts.includes(name.toLowerCase().split("\\").pop());
  const { found, missed } = await inspectCarried(carried.map(([name, data]) => ({ name, bytes: data })), regions, started);
  for (const { title, detail, severity } of found) pc.log("hidden-program", title, detail, severity);
  const all = missed + (pc.uncarried ?? 0);
  return all ? `It carries many programs, and we could not fully check ${all} of them. Check them one by one if you don't trust this file.` : "";
}

async function runPythonChild(pc, result, { path, python, code }, before, milliseconds) {
  const files = [...pc.files].filter(([key, file]) => pc.neighbours.has(key) || before.get(key) !== file.data).slice(0, 1500).map(([, file]) => ({ name: file.path, bytes: file.data }));
  const bytes = code === undefined ? pc.files.get(path.toLowerCase())?.data : new TextEncoder().encode(code);
  if (!bytes) return;
  const own = await runInFakePc(path.split("\\").pop(), bytes, { files, milliseconds, purpose: pc.purpose, place: path, args: python });
  if (!own.supported) return;
  for (const { kind, title, detail, severity } of own.events) pc.log(kind, title, detail, severity);
  for (const { id, label } of own.opened) pc.touched.set(id, label);
  pc.leaks.push(...own.leaks);
  for (const name of ["asked", "loads"]) pc[name] = [...new Set([...(pc[name] ?? []), ...own[name]])];
  if (own.output) pc.print(own.output);
  if (!(RANK[result.worst] > RANK[own.verdict])) result.worst = own.verdict;
  if (own.ended !== "finished" && result.ended === "finished") Object.assign(result, { ended: own.ended, error: own.error });
}

async function runLaunched(pc, result, { pause, milliseconds, before }) {
  const script = pc.program, done = new Set(), began = performance.now();
  const { serveCommands } = await import("./tools.js");
  for (const launch of pc.launches.slice(0, 12)) {
    const { path, line, folder, wanted } = launch;
    const key = line.toLowerCase(), data = pc.files.get(path.toLowerCase())?.data ?? launch.code, left = milliseconds - (performance.now() - began);
    if (!data || done.has(key) || done.size >= 2 || left < 2000 || (!launch.python && data.length < 65536 && latin1(data).includes(REPLY))) continue;
    done.add(key);
    if (launch.python) {
      (result.started ??= []).push(path);
      try { await runPythonChild(pc, result, launch, before, left); } catch (error) { Object.assign(result, { ended: "crash", error: String(error?.message ?? error) }); }
      if (judge(pc) === "danger" || result.worst === "danger") break;
      continue;
    }
    pc.program = path;
    (result.started ??= []).push(path);
    const finish = await serveCommands(pc);
    try {
      let own;
      if (runnerFor(path, data) === "dotnet") {
        const { canRunDotNet, runDotNet } = await import("./dotnet.js");
        const check = canRunDotNet(data);
        own = check.ok ? await runDotNet(data, pc, { milliseconds: left, pause, line }) : { ended: "crash", error: check.reason };
      } else {
        const [{ Machine, canRun, openUnicorn }, { default: startUnicorn }] = await Promise.all([import("./machine.js"), import("../vendor/unicorn.js")]);
        const check = canRun(data);
        if (check.ok) {
          const machine = new Machine(await openUnicorn(startUnicorn), data, pc, { milliseconds: left, program: path, commandLine: line, folder, wanted });
          own = await machine.run(pause);
          try { result.memory += machine.memoryText?.() ?? ""; } catch {}
        } else own = { ended: "crash", error: check.reason };
      }
      if (result.runner !== "dotnet" || result.ended === "finished" || own.ended !== "finished") Object.assign(result, own, { memory: result.memory });
    } catch (error) { Object.assign(result, { ended: "crash", error: String(error?.message ?? error) }); }
    await finish();
    if (judge(pc) === "danger") break;
  }
  pc.program = script;
}

const CHAIN_NODE = /(?:^|[.-])rpc(?:[.-]|\d|$)|(?:^|\.)(?:infura\.io|alchemy\.com|ankr\.com|quiknode\.pro|publicnode\.com|llamarpc\.com|1rpc\.io|zan\.top|nodies\.app|omniatech\.io|blastapi\.io|drpc\.org|cloudflare-eth\.com|subquery\.network)$/i;

function noteBlockchain(pc) {
  const nodes = new Set();
  for (const event of pc.events) {
    if (event.kind !== "network") continue;
    for (const [host] of event.detail.matchAll(/(?:[a-z0-9-]+\.)+[a-z]{2,24}/gi)) if (CHAIN_NODE.test(host)) nodes.add(host.toLowerCase());
  }
  if (nodes.size >= 3) pc.log("chain", "Asked several blockchain servers, one after another", `${[...nodes].slice(0, 8).join(", ")}. Malware hides the address of its real server this way. Crypto wallets contact blockchains too.`, 3);
}

export function summarize(pc) {
  noteBlockchain(pc);
  return {
    verdict: judge(pc),
    events: pc.events,
    output: pc.output ?? "",
    opened: [...pc.touched].map(([id, label]) => ({ id, label })),
    leaks: pc.leaks,
    asked: pc.asked ?? [],
    loads: pc.loads ?? [],
  };
}
