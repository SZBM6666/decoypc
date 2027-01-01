import { EXAMPLES } from "./examples.js";
import { isWebPage, linkInside, nameOfDownload, readAddress } from "./address.js";
import { drawDetails } from "./details.js";
import { download, downloadFile } from "./follow.js";
import { buildReport, reportToJson, reportToStix, tacticGroups } from "../core/report.js";
import { settle } from "./partial.js";
import { DECOY_NAMES, PHONE_DECOYS, advice, adviceForLink, alreadyRan, barelyRan, combine, forPhone, isPhone, knownTheft, opinions as opinionsOf, headline, lead } from "./words.js";

const $ = (id) => document.getElementById(id);
const body = document.body;
const MAX_SIZE = 200 * 1024 * 1024;
const RUN_TIME = 15000;
const LONG_TIME = 180000;
const READ_TIME = 90000;
const workers = new Set();
let session = 0;
let lastReport = "";
let lastCheck = null;
const MAX_HOPS = 6;
const MAX_DOWNLOADS = 15;

const make = (tag, text, attributes = {}) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
};

function startWorker(file) {
  const source = `import ${JSON.stringify(new URL(file, import.meta.url).href)};`;
  const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  const worker = new Worker(url, { type: "module" });
  workers.add(worker);
  return worker;
}
function stopWorker(worker) {
  worker.terminate();
  workers.delete(worker);
}

const progress = (done) => $("pill").style.setProperty("--done", String(done));

function setState(state, verdict) {
  body.dataset.state = state;
  if (verdict) body.dataset.verdict = verdict; else delete body.dataset.verdict;
  $("file").disabled = state === "busy";
  $("examples").hidden = state !== "idle";
  $("about").hidden = state !== "idle";
  $("result").hidden = state !== "done";
  $("filename").hidden = state === "idle";
  if (state !== "busy") $("pill-text").textContent = state === "done" ? "Check another file" : "Upload or drop a file";
  $("hint").textContent = state === "busy" ? "Your real files are not touched" : "Your file never leaves this browser";
}

function reset() {
  session++;
  lastCheck = null;
  for (const worker of [...workers]) stopWorker(worker);
  $("file").value = "";
  setState("idle");
  progress(0);
}

function readFileContent(name, bytes, onProgress, passwords = []) {
  const worker = startWorker("check-worker.js");
  const answer = new Promise((resolve) => {
    worker.onerror = (event) => resolve({ error: event.message || "A part of this page could not load. An ad blocker or a lost connection can cause this. Allow this page in your ad blocker, then reload it." });
    worker.onmessage = ({ data }) => {
      if (data.type === "progress") onProgress(data.name);
      if (data.type === "report") resolve(data);
      if (data.type === "error") resolve({ error: data.message });
    };
    worker.postMessage({ name, bytes, passwords });
    setTimeout(() => resolve({ error: "Reading this file took too long, so we stopped.", late: true }), READ_TIME);
  });
  const readMemory = (memory, program) => new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 10000);
    worker.onmessage = ({ data }) => { clearTimeout(timer); resolve(data.report ?? null); };
    worker.postMessage({ memory, program });
  });
  return { answer, readMemory, worker };
}

function runFile({ name, bytes, files, parts, purpose, place }, replies = null, time = RUN_TIME) {
  return new Promise((resolve) => {
    const worker = startWorker("pc-worker.js");
    const events = [];
    const finish = (result) => { clearTimeout(timer); stopWorker(worker); resolve({ name, ...result }); };
    const late = (wait) => setTimeout(() => finish({ supported: true, ended: "time", events, partial: true }), wait + 9000);
    let timer = late(time);
    worker.onerror = (event) => { event.preventDefault(); finish({ supported: true, ended: "crash", events, partial: true, error: event.message }); };
    worker.onmessage = ({ data }) => {
      if (data.type === "event") events.push(data.event);
      if (data.type === "more") { clearTimeout(timer); timer = late(data.milliseconds); }
      if (data.type === "result") finish(data.result);
      if (data.type === "error") finish({ supported: true, ended: "crash", events, partial: true, error: data.message });
    };
    worker.postMessage({ name, bytes, files, parts, purpose, place, replies, milliseconds: time });
  });
}

function askModel(bytes) {
  return new Promise((resolve) => {
    const worker = startWorker("ai-worker.js");
    const finish = (result) => { clearTimeout(timer); stopWorker(worker); resolve(result); };
    const timer = setTimeout(() => finish(null), 45000);
    worker.onerror = (event) => { event.preventDefault(); finish(null); };
    worker.onmessage = ({ data }) => finish(data.type === "result" ? data.result : null);
    worker.postMessage({ bytes });
  });
}

async function checkAddress(text) {
  const address = readAddress(text);
  if (!address) return fail("That is not a web address we can open. It should start with https://.", "This link can't be checked.");
  reset();
  const mine = ++session;
  const active = () => mine === session;
  setState("busy");
  $("headline").textContent = "Let's see.";
  $("lead").textContent = "We download the file into this page and check it here. Nothing is saved on your computer.";
  $("filename").textContent = hostName(address);
  $("hint").textContent = "Nothing is saved on your computer";
  $("pill-text").textContent = "Downloading";
  progress(0.02);
  const onProgress = (done, all) => {
    if (!active()) return;
    $("pill-text").textContent = `Downloading, ${size(done)}${all ? ` of ${size(all)}` : ""}`;
    if (all) progress(Math.min(1, done / all));
  };
  try {
    let answer = await downloadFile(address, onProgress);
    if (!active()) return;
    let name = nameOfDownload(answer);
    if (isWebPage(answer.bytes, name)) {
      const inner = linkInside(answer.bytes, answer.url);
      if (inner) {
        answer = await downloadFile(inner, onProgress);
        if (!active()) return;
        name = nameOfDownload(answer);
      }
    }
    if (isWebPage(answer.bytes, name)) {
      const reading = readFileContent("page.html", answer.bytes.slice(), () => {});
      const read = await reading.answer;
      stopWorker(reading.worker);
      if (!active()) return;
      if (!["danger", "suspicious"].includes(read.report?.verdict)) return fail("It opens a web page, not a file. On that page, right-click the download button, copy its link and paste it here. On a phone, hold your finger on the button.", "This link isn't a file.");
      name = "page.html";
    }
    await check(name, answer.bytes, { address, host: hostName(answer.url) });
  } catch (error) {
    if (active()) fail(String(error?.message ?? error), "We couldn't download it.");
  }
}

async function check(name, bytes, source = null, passwords = []) {
  reset();
  const mine = ++session;
  const active = () => mine === session;
  setState("busy");
  $("headline").textContent = "Let's see.";
  $("lead").textContent = "This takes a few seconds.";
  $("filename").textContent = name;
  $("pill-text").textContent = "Reading the file";
  progress(0.08);

  const begin = () => readFileContent(name, bytes, (inner) => { if (active()) $("pill-text").textContent = `Reading ${inner.split(" > ").pop().slice(0, 60)}`; }, passwords);
  let reading = begin();
  let read = await reading.answer;
  if (!active()) return;
  if (read.error && !read.late) {
    stopWorker(reading.worker);
    reading = begin();
    read = await reading.answer;
    if (!active()) return;
  }
  if (read.error) return fail(read.error);
  progress(0.45);

  let programs = read.inside.length ? read.inside : [{ name, bytes }];
  const tried = [];
  $("pill-text").textContent = read.report.type === "Android app" ? "Running it in the fake phone" : "Running it in the fake PC";
  const thinking = Promise.all(programs.map((p) => askModel(p.bytes)));
  const runs = [];
  for (const program of programs) {
    if (alreadyRan(runs, program)) continue;
    tried.push(program);
    runs.push(settle(await runFile(program)));
    if (!active()) return;
    progress(0.45 + (0.35 * runs.length) / programs.length);
    if (runs.at(-1).verdict === "danger") break;
  }
  programs = [...tried, ...programs.filter((p) => !tried.includes(p))];
  for (const [index, run] of runs.entries()) {
    if (run.memory) run.memoryReport = await reading.readMemory(run.memory, { bytes: programs[index].bytes, type: programs[index].bytes[0] === 0x4d && programs[index].bytes[1] === 0x5a ? "Windows program" : "" });
    if (!active()) return;
  }
  $("pill-text").textContent = "Asking the AI model";
  progress(0.88);
  const opinions = (await thinking).filter(Boolean).sort((a, b) => (b.label === "malicious") - (a.label === "malicious") || b.score - a.score);
  if (!active()) return;
  stopWorker(reading.worker);
  progress(0);
  const sha1 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1", bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
  if (!active()) return;
  lastCheck = { name, bytes, source, passwords, sha1, programs, tree: read.tree, report: read.report, runs, opinion: opinions[0] ?? null, trail: [], replies: new Map() };
  show(combine(read.report, runs, opinions[0] ?? null));
  showDetails({ name, bytes });
}

const hostName = (url) => { try { return new URL(url).host; } catch { return url; } };
const openAddresses = ({ runs, trail }) => {
  const leaking = new Set(runs.flatMap((r) => r.leaks ?? []).map((l) => l.destination.replace(/^[A-Z]+ /, "")));
  return [...new Set([...runs.flatMap((r) => r.loads ?? []), ...runs.flatMap((r) => r.asked ?? [])])].filter((url) => /^https?:/i.test(url) && !leaking.has(url) && !trail.some((step) => step.url === url));
};
function nameFromAddress(url, parent) {
  const last = decodeURIComponent(new URL(url).pathname.split("/").pop() || "code").replace(/[^\w.-]/g, "_").slice(0, 80);
  const ending = parent.match(/\.(?:lua|luau|js|mjs|cjs|ps1|bat|cmd|vbs)$/i)?.[0] ?? ".txt";
  return /\.[a-z0-9]{1,5}$/i.test(last) ? last : last + ending;
}

async function runLonger() {
  const found = lastCheck;
  if (!found) return;
  for (const worker of [...workers]) stopWorker(worker);
  const mine = ++session;
  setState("busy");
  $("headline").textContent = "Let's give it more time.";
  $("lead").textContent = "The program starts again and can run for up to 3 minutes. You can use other tabs meanwhile.";
  const began = performance.now();
  const clock = setInterval(() => {
    if (mine !== session) return clearInterval(clock);
    const seconds = Math.round((performance.now() - began) / 1000);
    $("pill-text").textContent = `Running it in the fake PC, ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    progress(Math.min(0.98, (seconds * 1000) / LONG_TIME));
  }, 500);
  const runs = [];
  for (const [index, before] of found.runs.entries()) {
    const program = found.programs[index];
    runs.push(before?.ended === "time" ? settle(await runFile(program, found.replies.size ? found.replies : null, LONG_TIME)) : before);
    if (mine !== session) return;
  }
  clearInterval(clock);
  for (const run of runs) run.long ??= true;
  found.runs = runs;
  progress(0);
  show(combine(found.report, found.runs, found.opinion, found.trail));
  showDetails({ name: found.name, bytes: found.bytes });
}

async function followTrail() {
  const found = lastCheck;
  if (!found) return;
  for (const worker of [...workers]) stopWorker(worker);
  const mine = ++session;
  const active = () => mine === session;
  setState("busy");
  $("headline").textContent = "Following the trail.";
  $("lead").textContent = "We download the code that this file loads, and run it in the fake PC too.";
  let downloads = 0;
  for (let hop = 0; hop < MAX_HOPS && downloads < MAX_DOWNLOADS; hop++) {
    const next = openAddresses(found).slice(0, MAX_DOWNLOADS - downloads);
    if (!next.length) break;
    let news = false;
    for (const url of next) {
      downloads++;
      $("pill-text").textContent = `Downloading from ${hostName(url)}`;
      progress(Math.min(0.9, 0.1 + downloads * 0.12));
      const step = { url, hop };
      found.trail.push(step);
      try {
        const bytes = await download(url);
        if (!active()) return;
        step.size = bytes.length;
        step.name = nameFromAddress(url, found.programs[0].name);
        $("pill-text").textContent = `Reading ${step.name}`;
        const reading = readFileContent(step.name, bytes.slice(), () => {});
        const read = await reading.answer;
        stopWorker(reading.worker);
        if (!active()) return;
        if (read.error) throw new Error(read.error);
        step.report = read.report;
        if (bytes[0] === 0x4d && bytes[1] === 0x5a) step.run = settle(await runFile({ name: step.name, bytes }));
        else { found.replies.set(url, new TextDecoder().decode(bytes)); news = true; }
      } catch (error) {
        if (!active()) return;
        step.problem = String(error?.message ?? error);
      }
      if (!active()) return;
    }
    if (!news) break;
    $("pill-text").textContent = "Running it with the downloaded code";
    for (const [i, program] of found.programs.entries()) {
      if (!(found.runs[i]?.asked ?? []).length && !(found.runs[i]?.loads ?? []).length) continue;
      const run = settle(await runFile(program, found.replies));
      if (!active()) return;
      if (run.supported) found.runs[i] = { ...run, asked: run.asked ?? [], loads: run.loads ?? [] };
    }
  }
  for (const run of found.runs) {
    let step = null;
    for (const event of run.events ?? []) {
      if (event.kind === "remote-code") step = found.trail.find((s) => event.detail.startsWith(`It comes from ${s.url}. `)) ?? null;
      else if (step && event.severity >= 3 && !(step.did ??= []).includes(event.title)) step.did.push(event.title);
    }
  }
  progress(0);
  show(combine(found.report, found.runs, found.opinion, found.trail));
  showDetails({ name: found.name, bytes: found.bytes });
}

const OPINION_WORDS = { malicious: "malware", suspicious: "suspicious", clean: "nothing bad", none: "no opinion" };
const OPINION_TONES = { malicious: "danger", suspicious: "suspicious", clean: "nothing", none: "none" };
const opinionRow = ({ name, verdict, label }) => {
  const item = make("li", "", { "data-tone": OPINION_TONES[verdict] });
  const text = make("div");
  text.append(make("b", name), make("p", label));
  item.append(text, make("span", OPINION_WORDS[verdict]));
  return item;
};

async function askCymru(sha1) {
  const bytes = await download(`https://dns.google/resolve?name=${sha1}.hash.cymru.com&type=TXT`);
  const answer = JSON.parse(new TextDecoder().decode(bytes));
  const found = answer.Answer?.find((a) => a.type === 16)?.data.match(/^"?(\d+) (\d+)"?$/);
  if (found) return { verdict: Number(found[2]) >= 20 ? "malicious" : "suspicious", label: `Known there. ${found[2]}% of their antivirus engines detected it, last seen ${new Date(found[1] * 1000).toISOString().slice(0, 10)}` };
  if (answer.Status === 3) return { verdict: "none", label: "Not known there. New malware is often missing" };
  throw new Error("The service gave no usable answer.");
}

function showOpinions(outcome) {
  const list = opinionsOf(outcome);
  const count = (verdict) => list.filter((o) => o.verdict === verdict).length;
  const bad = count("malicious") + count("suspicious");
  const silent = count("none");
  const rows = make("ol", "", { class: "hops opinions" });
  rows.append(...list.map(opinionRow));
  const outside = opinionRow({ name: "Team Cymru", verdict: "none", label: "Asks a free service how many antivirus engines know this file" });
  const button = make("button", "Ask", { type: "button", class: "plain small" });
  outside.lastChild.replaceWith(button);
  const sha1 = lastCheck?.sha1;
  button.addEventListener("click", async () => {
    button.disabled = true;
    button.textContent = "Asking";
    let row;
    try { row = opinionRow({ name: "Team Cymru", ...(await askCymru(sha1)) }); } catch (error) { row = opinionRow({ name: "Team Cymru", verdict: "none", label: String(error?.message ?? error) }); }
    outside.replaceWith(row);
  });
  rows.append(outside);
  $("opinions").replaceChildren(
    make("h2", "What each check says"),
    make("p", bad ? `${bad} of ${list.length} checks found something.${silent ? ` ${silent} had no opinion.` : ""}` : silent === list.length ? "None of the checks could say anything about this file." : `${count("clean")} ${count("clean") === 1 ? "check" : "checks"} found nothing bad, and ${silent} had no opinion.`, { class: "tally" }),
    rows,
    make("p", "These are our own checks, and they work in different ways. Team Cymru only receives the fingerprint of the file, never the file.", { class: "quiet" }),
  );
}

const STEP_WORDS = { danger: "malware", suspicious: "suspicious", nothing: "nothing bad", unreadable: "not readable" };
function showTrail(outcome) {
  const open = lastCheck ? openAddresses(lastCheck) : [];
  const { trail } = outcome;
  $("trail").hidden = !open.length && !trail.length;
  if ($("trail").hidden) return;
  const parts = [make("h2", "What it loads from the internet")];
  const list = make("ol", "", { class: "hops" });
  for (const step of trail) {
    const item = make("li", "", { "data-tone": step.problem ? "none" : step.did?.length ? "danger" : step.run && step.run.verdict !== "nothing" ? step.run.verdict : step.report.verdict });
    const text = make("div");
    text.append(make("b", hostName(step.url)), make("small", step.url.slice(0, 300)));
    if (step.problem) text.append(make("p", step.problem));
    else if (step.did?.length) text.append(make("p", step.did.slice(0, 4).join(". ") + "."));
    else if (step.report.findings.length) text.append(make("p", step.report.findings.slice(0, 3).map((f) => f.title).join(". ") + "."));
    item.append(text, make("span", step.problem ? "not reached" : `${STEP_WORDS[item.dataset.tone] ?? "checked"}, ${size(step.size)}`));
    list.append(item);
  }
  for (const url of open.slice(0, 12)) {
    const item = make("li", "", { "data-tone": "none" });
    const text = make("div");
    text.append(make("b", hostName(url)), make("small", url.slice(0, 300)));
    item.append(text, make("span", "not checked yet"));
    list.append(item);
  }
  parts.push(list);
  if (open.length) {
    const button = make("button", trail.length ? "Follow the rest" : "See what it loads", { type: "button", class: "follow" });
    button.addEventListener("click", followTrail);
    parts.push(button, make("p", "This downloads the code from the address above and runs it in the fake PC. The owner of the server can see your internet address. Your file is not sent.", { class: "quiet" }));
  }
  $("trail").replaceChildren(...parts);
}

function fail(message, title = "This file can't be checked.") {
  reset();
  setState("done", "unreadable");
  $("filename").hidden = true;
  $("headline").textContent = title;
  $("lead").textContent = message;
  for (const id of ["checks", "story", "evidence", "opinions"]) $(id).replaceChildren();
  $("locked").hidden = $("inside").hidden = true;
  for (const button of document.querySelectorAll("[data-report]")) button.hidden = true;
  $("trail").hidden = $("opinions").hidden = true;
  $("details").hidden = true;
  $("pc").hidden = true;
  $("lookup").hidden = true;
  $("copy").hidden = true;
  $("save").hidden = true;
  $("headline").focus();
}

const listOf = (items) => { const list = make("ul"); list.append(...items.map((i) => (typeof i === "string" ? make("li", i) : i))); return list; };
const block = (title, ...children) => { const section = make("section"); section.append(make("h2", title), ...children); return section; };
const fold = (title, ...children) => { const details = make("details"); const inside = make("div"); inside.append(...children); details.append(make("summary", title), inside); return details; };

function show(outcome) {
  const { report, run, verdict } = outcome;
  setState("done", verdict);
  $("lookup").hidden = $("copy").hidden = false;
  for (const button of document.querySelectorAll("[data-report]")) button.hidden = !lastCheck;
  const source = lastCheck?.source;
  $("save").hidden = !source || verdict !== "nothing";
  if (source) outcome.limits.push(`We got this file from ${source.host}. A server can give you a different file than it gave us.`);
  $("headline").textContent = headline(outcome);
  $("lead").textContent = lead(outcome);
  $("filename").textContent = `${report.name}  ${size(report.size)}`;

  $("checks").replaceChildren(...outcome.checks.map(({ title, answer, detail, tone }) => {
    const node = make("div", "", { class: "check", "data-tone": tone ?? "none" });
    node.append(make("h2", title), make("strong", answer), make("p", detail));
    return node;
  }));

  const story = [];
  if (outcome.wants.length) story.push(block("What it goes after", listOf(outcome.wants)));
  if (outcome.sends.length) story.push(block(outcome.stolen.length ? "Where it sends it" : "Where it connects", listOf(outcome.sends.map((s) => make("li", s, { class: "where" })))));
  const abilities = [...new Set(report.facts.flatMap((f) => f.abilities ?? []))];
  if (abilities.length) story.push(block("What this app may do on the phone", make("p", "Many honest apps need some of these. Ask yourself if this app needs them.", { class: "ask" }), listOf(abilities)));
  if (outcome.signs.length) story.push(block("What we found", listOf(outcome.signs.map((s) => { const li = make("li"); li.append(make("b", s.title), make("br"), s.detail); return li; }))));
  if (outcome.limits.length) story.push(block("What we couldn't see", listOf(outcome.limits)));
  story.push(block("What to do now", listOf(source ? adviceForLink(outcome) : advice(outcome))));
  $("story").replaceChildren(...story);

  showLocked(report);
  showInside(lastCheck?.tree);
  showTrail(outcome);
  showOpinions(outcome);
  showPc(run, report);
  showEvidence(outcome);
  $("lookup").href = `https://www.virustotal.com/gui/file/${report.sha256}`;
  lastReport = asText(outcome);
  scrollTo({ top: 0 });
  $("headline").focus({ preventScroll: true });
}

function showLocked(report) {
  const needed = Boolean(report.passwordNeeded);
  $("locked").hidden = !needed;
  if (!needed) return;
  const locked = report.files.find((f) => f.needsPassword)?.path.split(" > ").pop() ?? report.name;
  const tried = lastCheck?.passwords.at(-1);
  $("locked-title").textContent = tried ? "That password didn't open it" : "It is locked with a password";
  $("locked-note").textContent = `${locked} can only be read with its password. It is usually on the page or in the message where you got the file. The password stays in this browser.`;
  $("password").value = tried ?? "";
}

function showInside(tree) {
  const total = (node) => node.children.reduce((sum, child) => sum + 1 + total(child), 0);
  const count = tree ? total(tree) : 0;
  $("inside").hidden = !count;
  if (!count) return;
  const order = ["nothing", "unreadable", "suspicious", "danger"];
  const worse = (a, b) => (order.indexOf(b) > order.indexOf(a) ? b : a);
  const toneOf = (node) => lastCheck.runs.reduce((tone, run, i) => (lastCheck.programs[i]?.path === node.path && ["danger", "suspicious"].includes(run.verdict) ? worse(tone, run.verdict) : tone), node.verdict);
  const worst = (node) => node.children.reduce((tone, child) => worse(tone, worst(child)), toneOf(node));
  const row = (node) => {
    const tone = toneOf(node);
    const line = make("span", "", { class: "file", "data-tone": tone });
    line.append(make("span", node.name));
    if (node.size !== null) line.append(make("small", size(node.size)));
    if (node.needsPassword || node.locked) line.append(make("em", "locked"));
    else if (tone !== "nothing") line.append(make("em", STEP_WORDS[tone]));
    return line;
  };
  const branch = (node, depth) => {
    const list = make("ul", "", { class: "files" });
    for (const child of [...node.children].sort((a, b) => order.indexOf(worst(b)) - order.indexOf(worst(a))).slice(0, 100)) {
      const item = make("li");
      if (child.children.length) {
        const holder = make("details");
        const summary = make("summary");
        summary.append(row(child));
        holder.append(summary, branch(child, depth + 1));
        holder.open = depth < 2 && (node.children.length < 4 || ["danger", "suspicious"].includes(worst(child)));
        item.append(holder);
      } else item.append(row(child));
      if (child.reasons?.length && child.verdict !== "nothing") item.append(make("p", child.reasons.slice(0, 2).map((r) => r.title ?? r).join(". ") + "."));
      list.append(item);
    }
    if (node.children.length > 100) list.append(make("li", `${node.children.length - 100} more files`));
    return list;
  };
  $("inside").replaceChildren(make("h2", "What is inside"), make("p", `${count + (tree.leftOut ?? 0)} ${count === 1 ? "file" : "files"}. The worst ones come first.`, { class: "tally" }), branch(tree, 0));
}

const reportNow = () => buildReport({ name: lastCheck.name, report: lastCheck.report, tree: lastCheck.tree, verdict: body.dataset.verdict, runs: lastCheck.runs.map((run, i) => ({ name: run.name, path: lastCheck.programs[i]?.path ?? run.name, result: run })) });

function showDetails(file) {
  const { name, bytes, programs } = lastCheck;
  const mine = session;
  const inside = programs.filter((p) => p.bytes !== bytes);
  const panel = $("details");
  const open = new Set([...panel.querySelectorAll("details[open] > summary")].map((s) => s.textContent));
  const draw = (...content) => {
    const picker = make("div", "", { class: "picker" });
    if (inside.length) for (const choice of [{ name, bytes }, ...inside]) {
      const button = make("button", choice.name.split(" > ").pop(), { type: "button", class: "plain small", "aria-pressed": String(choice.bytes === file.bytes) });
      button.addEventListener("click", () => showDetails(choice));
      picker.append(button);
    }
    panel.replaceChildren(make("h2", "File details"), ...(inside.length ? [picker] : []), ...content);
    for (const node of panel.querySelectorAll("details")) if (open.has(node.firstChild.textContent)) node.open = true;
  };
  panel.hidden = false;
  draw(make("p", "Reading the details.", { class: "tally" }));
  const worker = startWorker("details-worker.js");
  const failed = () => { stopWorker(worker); if (mine === session) draw(make("p", "We couldn't read the details of this file.", { class: "tally" })); };
  let details = null;
  worker.onerror = (event) => { event.preventDefault(); if (!details) failed(); };
  worker.onmessage = ({ data }) => {
    if (mine !== session) return;
    if (data.error && !details) return failed();
    if (data.details) details = data.details;
    if (!details) return;
    const { basic, parts } = drawDetails(details, data.similar ?? (data.error ? {} : null));
    if (data.details) draw(basic, ...parts);
    else { panel.querySelector("dl").replaceWith(basic); stopWorker(worker); }
  };
  worker.postMessage({ name: file.name.split(" > ").pop(), bytes: file.bytes });
}

function showPc(run, report) {
  $("pc").hidden = !run?.supported;
  if (!run?.supported) return;
  const sent = run.leaks.map((l) => l.label);
  const opened = run.opened.map((o) => o.label);
  const hit = sent.length + opened.length > 0;
  const followed = lastCheck?.trail.some((step) => step.report);
  const waiting = !hit && !followed && run.events.some((e) => /^(?:network|chain|send|remote-code)$/.test(e.kind));
  const known = hit ? null : knownTheft(report);
  $("pc-note").textContent = known ? `${known.family} is known to take everything marked “known target”. We didn't see that in this run, because the part that steals is not in this file. It downloads that part later.`
    : barelyRan(run) && run.ended === "time" ? "It was still busy when we stopped it, and it had not shown anything by then."
    : barelyRan(run) ? "The program did not start properly here, so the decoys say nothing this time."
    : followed && !hit && run.ended !== "finished" ? "We gave it the code that it asked for. It was not finished when we stopped, and it had not touched our decoys by then."
    : waiting ? "It contacted a server and got no real answer here. Many stealers download the part that steals first, so it may have stopped before it reached our decoys."
    : "Nothing here is real. We planted decoys to see if the file takes them.";
  $("pc").append(...(hit ? [$("decoys"), $("timeline"), $("more"), $("longer")] : [$("timeline"), $("more"), $("longer"), $("decoys")]));
  const phone = isPhone({ run, report });
  $("pc").querySelector("h2").textContent = phone ? "Inside the fake phone" : "Inside the fake PC";
  if (phone) $("pc-note").textContent = run.ended === "hidden" ? run.error : forPhone($("pc-note").textContent);
  $("decoys").replaceChildren(...(phone ? PHONE_DECOYS : DECOY_NAMES).map(({ name, labels }) => {
    const state = labels.some((l) => sent.includes(l)) ? "sent" : labels.some((l) => opened.includes(l)) ? "opened" : "";
    const item = make("li");
    const target = !state && known?.names.includes(name);
    if (state) item.dataset.hit = state;
    if (target) item.dataset.known = "";
    item.append(make("span", name), make("span", state === "sent" ? "stolen" : target ? "known target" : state || (barelyRan(run) ? "not tested" : waiting ? "not reached" : "untouched")));
    return item;
  }));
  const events = tidy(run.events);
  const important = events.filter((e) => e.severity > 0);
  const shown = important.length ? important : events;
  const draw = (steps) => $("timeline").replaceChildren(...steps.slice(0, 200).map((e) => {
    const item = make("li");
    if (e.severity >= 3) item.dataset.level = "high";
    item.append(make("b", e.title));
    if (e.detail) item.append(make("small", e.detail.slice(0, 400)));
    if (e.kind === "remote-code" && lastCheck && openAddresses(lastCheck).length) {
      const button = make("button", "See what it loads", { type: "button", class: "plain small" });
      button.addEventListener("click", followTrail);
      item.append(button);
    }
    return item;
  }));
  draw(shown.slice(0, 8));
  if (!events.length) $("timeline").replaceChildren(make("li", barelyRan(run) ? "It stopped before it did anything." : "It ran to the end and did nothing that we could see."));
  $("longer").hidden = run.ended !== "time" || run.long || !lastCheck || (hit && run.leaks.length > 0);
  $("more").hidden = events.length <= Math.min(shown.length, 8);
  $("more").textContent = `Show all ${events.length} steps`;
  $("more").onclick = () => { draw(events); $("more").hidden = true; };
}

function tidy(events) {
  const steps = [];
  for (const event of events) {
    const last = steps.at(-1);
    if (event.kind === "leak" && last?.kind === "leak" && last.detail === event.detail) last.title += `, ${event.title.replace("Tried to send ", "")}`;
    else steps.push({ ...event });
  }
  return steps;
}

function showEvidence({ report, runs, opinion }) {
  const parts = [];
  const proof = report.findings.filter((f) => f.evidence.length).map((f) => { const li = make("li", `${f.title}: `); li.append(make("code", f.evidence.join("  |  "))); return li; });
  for (const t of [...report.targets, ...report.channels]) { const li = make("li", `${t.label}: `); li.append(make("code", t.evidence.join("  |  "))); proof.push(li); }
  if (proof.length) parts.push(fold("Exact text that we matched", listOf(proof)));
  if (report.decoded.length) parts.push(fold("Hidden text that we decoded", ...report.decoded.slice(0, 6).flatMap((d) => [make("p", d.source), make("pre", d.text.slice(0, 6000))])));
  const output = runs.map((r) => r.output).filter(Boolean).join("\n");
  if (output) parts.push(fold("What the program printed", make("pre", output.slice(0, 6000))));
  if (opinion?.reasons?.length) parts.push(fold("Why the AI model thinks so", listOf(opinion.reasons.map((r) => r.text ?? r))));
  if (report.capabilities?.length) {
    const abilities = [...new Set(report.capabilities.map((c) => c.name))];
    parts.push(fold(`What the code can do (${abilities.length})`, make("p", "Normal programs can do these things too, so this list alone means nothing bad."), listOf(abilities.map((a) => a[0].toUpperCase() + a.slice(1)))));
  }
  if (lastCheck) {
    const built = reportNow();
    const groups = tacticGroups(built);
    if (groups.length) parts.push(fold(`Methods from the MITRE ATT&CK list (${built.techniques.length})`, ...groups.flatMap((group) => [make("p", group.label), listOf(group.techniques.map((t) => { const li = make("li"); li.append(make("code", t.id), ` ${t.name}`); return li; }))]), make("p", built.attackNotice)));
  }
  if (report.hosts.length) parts.push(fold(`Web addresses in the file (${report.hosts.length})`, listOf(report.hosts.slice(0, 80))));
  $("evidence").replaceChildren(...parts);
}

const size = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n > 1000 ? `${Math.round(n / 1000)} KB` : `${n} bytes`);
const asText = (o) => [
  `${headline(o)} ${lead(o)}`, `File: ${o.report.name}`, `SHA-256: ${o.report.sha256}`, "",
  ...o.checks.map((c) => `${c.title}: ${c.answer}. ${c.detail}`),
  ...(o.wants.length ? ["", "What it goes after:", ...o.wants.map((w) => `- ${w}`)] : []),
  ...(o.sends.length ? ["", o.stolen.length ? "Where it sends it:" : "Where it connects:", ...o.sends.map((w) => `- ${w}`)] : []),
  "", "Checked with https://szbm6666.github.io/decoypc/",
].join("\n");

async function take(file) {
  if (!file) return;
  if (file.size > MAX_SIZE) return fail("It is larger than 200 MB, which is too much for a browser tab.");
  if (!file.size) return fail("The file is empty. If you dropped a folder, put it in a ZIP first.");
  let bytes;
  try { bytes = new Uint8Array(await file.arrayBuffer()); } catch { return fail("Your browser could not read it. Your antivirus may have blocked it, which is a bad sign."); }
  check(file.name, bytes);
}

$("file").addEventListener("change", (event) => take(event.target.files[0]));
$("copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(lastReport); $("copy").textContent = "Copied"; } catch { $("copy").textContent = "Your browser blocked copying"; }
  setTimeout(() => { $("copy").textContent = "Copy the report"; }, 2000);
});
function save(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  make("a", "", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
for (const button of document.querySelectorAll("[data-report]")) button.addEventListener("click", async () => {
  if (!lastCheck) return;
  const kind = button.dataset.report;
  const built = reportNow();
  save(`${lastCheck.name}.${kind === "stix" ? "stix" : "report"}.json`, kind === "stix" ? JSON.stringify(await reportToStix(built), null, 2) : reportToJson(built), "application/json");
});
$("locked").addEventListener("submit", (event) => {
  event.preventDefault();
  const password = $("password").value;
  if (!lastCheck || !password) return $("password").focus();
  const { name, bytes, source, passwords } = lastCheck;
  check(name, bytes, source, [...passwords.filter((p) => p !== password), password]);
});
for (const button of document.querySelectorAll("[data-example]")) {
  button.addEventListener("click", () => {
    const example = EXAMPLES[button.dataset.example];
    check(example.name, new TextEncoder().encode(example.make()));
  });
}
let depth = 0;
addEventListener("dragenter", (event) => { event.preventDefault(); depth++; body.classList.add("dragging"); });
addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; body.classList.remove("dragging"); } });
addEventListener("dragover", (event) => event.preventDefault());
addEventListener("drop", (event) => { event.preventDefault(); depth = 0; body.classList.remove("dragging"); event.dataTransfer.files.length ? take(event.dataTransfer.files[0]) : checkAddress(event.dataTransfer.getData("text/uri-list").split(/[\r\n]+/).find((line) => line && !line.startsWith("#")) ?? event.dataTransfer.getData("text")); });
addEventListener("paste", (event) => {
  if (body.dataset.state === "busy") return;
  if (event.clipboardData?.files.length) return take(event.clipboardData.files[0]);
  if (event.target === $("address")) return;
  const text = event.clipboardData?.getData("text") ?? "";
  if (readAddress(text)) checkAddress(text);
});
$("link").addEventListener("submit", (event) => {
  event.preventDefault();
  if (body.dataset.state === "busy" || !$("address").value.trim()) return $("address").focus();
  checkAddress($("address").value);
  $("address").value = "";
});
$("longer").addEventListener("click", runLonger);
$("save").addEventListener("click", () => {
  if (!lastCheck) return;
  save(lastCheck.name, lastCheck.bytes, "application/octet-stream");
});
