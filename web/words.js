import { weigh } from "../core/evidence.js";

const RANK = { nothing: 0, unreadable: 1, suspicious: 2, danger: 3 };
const worst = (...verdicts) => verdicts.filter(Boolean).reduce((a, b) => (RANK[b] > RANK[a] ? b : a), "nothing");

export const DECOY_NAMES = [
  { name: "Browser passwords", labels: ["saved browser passwords", "the key that unlocks saved browser passwords", "saved Firefox passwords", "passwords saved in Opera", "passwords saved in Brave", "passwords saved in Vivaldi"] },
  { name: "Browser cookies", labels: ["browser cookies", "Firefox cookies"] },
  { name: "Saved bank cards", labels: ["saved bank cards"] },
  { name: "Browsing history", labels: ["your browsing history"] },
  { name: "Discord login", labels: ["your Discord login"] },
  { name: "Crypto wallet", labels: ["a crypto wallet", "your MetaMask wallet", "your Phantom wallet"] },
  { name: "Steam session", labels: ["your Steam session"] },
  { name: "Roblox login", labels: ["your Roblox login"] },
  { name: "Minecraft login", labels: ["your Minecraft login", "your Lunar Client login", "your Prism Launcher login", "your Feather login", "your ATLauncher login", "your Badlion Client login", "your TLauncher login", "your Modrinth App login"] },
  { name: "Other game logins", labels: ["your Epic Games login", "your Riot Games login", "your Battle.net login", "your Ubisoft login"] },
  { name: "Telegram session", labels: ["your Telegram session"] },
  { name: "Password manager", labels: ["a password manager vault"] },
  { name: "E-mail", labels: ["your saved e-mail"] },
  { name: "Personal files", labels: ["personal files"] },
  { name: "Developer keys", labels: ["your SSH key", "your Amazon cloud keys", "your npm login", "your Git login", "secret keys of a project"] },
  { name: "Server and VPN logins", labels: ["passwords saved in FileZilla", "passwords saved in WinSCP", "your VPN settings"] },
  { name: "What you copy", labels: ["what you copied"] },
  { name: "What you type", labels: ["what you type"] },
  { name: "Your screen", labels: ["a picture of your screen"] },
];

const join = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const SAME = {
  "Discord account": "Discord login", "Saved browser passwords": "Browser passwords", "Saved Firefox passwords": "Browser passwords",
  "Crypto wallets": "Crypto wallet", "Minecraft account": "Minecraft login",
};
const plainName = (label) => SAME[label] ?? label;
const nameOf = (label) => [...DECOY_NAMES, ...PHONE_DECOYS].find((d) => d.labels.includes(label))?.name ?? label;
const unique = (items) => [...new Set(items)];
const lower = (text) => (/^(?:Discord|Steam|Minecraft|Telegram)/.test(text) ? text : text[0].toLowerCase() + text.slice(1));
const hostOf = (destination) => destination.match(/(?:https?|wss?|tcp|tls):\/\/([^/\s?#]+)/)?.[1] ?? destination.split("\n")[0].slice(0, 100);

export const PHONE_DECOYS = [
  { name: "Text messages", labels: ["your text messages"] },
  { name: "Contacts", labels: ["your contacts"] },
  { name: "Call list", labels: ["the list of your calls"] },
  { name: "Photos", labels: ["your photos"] },
  { name: "Personal files", labels: ["personal files"] },
  { name: "Notifications", labels: ["your notifications"] },
  { name: "Accounts on the phone", labels: ["the accounts on your phone"] },
  { name: "Phone number", labels: ["your phone number"] },
  { name: "What you copy", labels: ["what you copied"] },
  { name: "What you type", labels: ["what you type"] },
  { name: "Your screen", labels: ["what is on your screen"] },
];
export const isPhone = (outcome) => (outcome.run ?? outcome.runs?.[0])?.runner === "android" || outcome.report?.type === "Android app";
export const forPhone = (text) => text.replace(/fake PC/g, "fake phone").replace(/Fake PC/g, "Fake phone").replace(/Don't run it on your computer/g, "Don't install it").replace(/before you run it/g, "before you install it").replace(/The program/g, "The app").replace(/the program/g, "the app").replace(/your computer/g, "your phone");

const KNOWN_THEFT = {
  SilentNet: ["Browser passwords", "Browser cookies", "Saved bank cards", "Browsing history", "Discord login", "Crypto wallet", "Steam session", "Roblox login", "Other game logins", "Telegram session", "Password manager", "E-mail", "Personal files", "Developer keys", "Server and VPN logins", "Your screen"],
};
export function knownTheft(report) {
  const family = Object.keys(KNOWN_THEFT).find((name) => report.findings.some((f) => f.weight >= 100 && f.title.includes(name)));
  return family ? { family, names: KNOWN_THEFT[family] } : null;
}

export const alreadyRan = (runs, program) => runs.some((run) => (run.started ?? []).some((path) => path.split("\\").pop().toLowerCase() === program.name.split(/[\\/]/).pop().toLowerCase()));
export const keptWaiting = (run) => run?.verdict === "nothing" && run.progress?.settled === true;
export const barelyRan = (run) => !keptWaiting(run) && (run.progress?.early && run.verdict === "nothing" || run.ended !== "finished" && run.verdict === "nothing" && (run.events ?? []).filter((e) => e.kind !== "info" && e.kind !== "probe").length < 3);

export function combine(report, runs, opinion, trail = []) {
  const run = runs.filter((r) => r.supported).sort((a, b) => RANK[b.verdict] - RANK[a.verdict])[0] ?? runs[0];
  const running = run?.supported ? run : null;
  const memory = running?.memoryReport;
  const locked = report.facts.find((f) => f.protector);
  let verdict = worst(report.verdict, running?.verdict, memory && RANK[memory.verdict] >= 2 ? memory.verdict : null);
  const finished = running && running.ended === "finished";
  if (verdict === "unreadable" && locked && finished && running.runner !== "program") verdict = "nothing";
  if (verdict === "nothing" && running && barelyRan(running) && (locked || ["program", "python", "powershell", "batch", "vbscript", "dotnet", "java"].includes(running.runner) || running.partial || running.unseen)) verdict = "unreadable";
  if (verdict === "nothing" && !running && run?.reason && /Windows (?:program|library)/i.test(report.type ?? "")) verdict = "unreadable";
  const together = RANK[verdict] < 2 && opinion?.label !== "malicious" ? weigh(opinion, running) : null;
  const raised = RANK[verdict] < 2 && (opinion?.label === "malicious" || Boolean(together));
  if (raised) verdict = "suspicious";

  const seen = trail.filter((step) => step.report);
  verdict = worst(verdict, ...seen.map((step) => step.report.verdict).filter((v) => RANK[v] >= 2), ...seen.map((step) => step.run?.verdict));

  const stolen = unique((running?.leaks ?? []).map((l) => nameOf(l.label)));
  const opened = unique((running?.opened ?? []).map((o) => nameOf(o.label)));
  const wants = unique([...stolen, ...opened, ...[...report.targets, ...(memory?.targets ?? []), ...seen.flatMap((step) => step.report.targets)].map((t) => plainName(t.label))]);
  const contacts = (running?.events ?? []).filter((e) => e.kind === "network" || e.kind === "leak").map((e) => hostOf(e.detail));
  const withPort = (host) => host.replace(/:(?:80|443)$/, "");
  const sends = unique([...(running?.leaks ?? []).map((l) => hostOf(l.destination)), ...contacts, ...report.channels.map((c) => c.label)].map(withPort)).slice(0, 8);
  const signs = [...report.findings, ...(memory?.findings ?? []).filter((f) => !report.findings.some((x) => `memory-${x.id}` === f.id)), ...seen.flatMap((step) => step.report.findings)].filter((f, i, all) => all.findIndex((x) => x.id === f.id) === i).slice(0, 6);
  const limits = [...report.limits, ...(report.notes ?? [])].slice(0, 4);
  for (const missed of unique(runs.map((r) => r.unreached).filter(Boolean)).slice(0, 2)) limits.push(missed);
  if (running && running.ended !== "finished") limits.push(running.ended === "hidden" ? running.error : running.ended === "time" ? "The program was still running when we stopped it, so it may do more later." : "The program stopped early in the fake PC, so we saw only its first steps.");
  const open = unique(runs.flatMap((r) => r.loads ?? [])).filter((url) => !seen.some((step) => step.url === url));
  if (open.length || (!running?.loads && running?.events.some((e) => e.kind === "remote-code"))) limits.push("It downloads its real code from the internet. We can't see that code, and it can change at any time.");

  const outcome = { report, runs, run: running, opinion, verdict, raised, together, locked, stolen, opened, wants, sends, signs, limits, trail };
  const toneOfModel = { malicious: "suspicious", unsure: "none", "clean-looking": "nothing" };
  outcome.checks = [
    { ...readCheck(outcome), tone: report.verdict },
    { ...phrased(runCheck(outcome, run), outcome), tone: running ? (running.verdict === "nothing" && !finished ? "none" : running.verdict) : "none" },
    { ...modelCheck(opinion, together), tone: together ? "suspicious" : toneOfModel[opinion?.label] ?? "none" },
  ];
  return outcome;
}

export function opinions({ report, run, opinion, trail }) {
  const list = [];
  const add = (name, verdict, label) => list.push({ name, verdict, label });
  const by = (test) => report.findings.filter((f) => test.test(f.id));
  const listed = by(/^(?:known-file|host-|listed-(?:package|part|extension)$)/);
  const family = by(/^family-/);
  const rest = report.findings.filter((f) => !listed.includes(f) && !family.includes(f));
  const lists = (report.engines ?? []).find((e) => e.id === "reputation");
  add("Known malware lists", listed.length ? (listed.some((f) => !(f.weight < 100)) ? "malicious" : "suspicious") : lists?.verdict ?? "none", listed[0]?.title ?? lists?.label ?? "Not on the lists");
  add("Malware families", family.length ? "malicious" : "none", family[0]?.title ?? "No known family recognized");
  const weight = rest.reduce((sum, f) => sum + (f.weight ?? 0), 0);
  if (report.verdict === "unreadable" && !rest.length) add("Reading the content", "none", "The content is locked");
  else add("Reading the content", report.verdict === "danger" && !listed.length && !family.length || weight >= 100 ? "malicious" : weight >= 40 || report.verdict === "suspicious" && !listed.length && !family.length ? "suspicious" : "clean", rest[0]?.title ?? (report.targets.length ? `Mentions ${join(report.targets.slice(0, 2).map((t) => lower(t.label)))}` : "No bad signs"));
  if (!run) add("Fake PC", "none", "Can't run this file type");
  else if (barelyRan(run)) add("Fake PC", "none", "It didn't start properly");
  else add("Fake PC", { danger: "malicious", suspicious: "suspicious" }[run.verdict] ?? (run.ended === "finished" ? "clean" : "none"), [...run.events].sort((a, b) => b.severity - a.severity).find((e) => e.severity > 1)?.title ?? (run.ended === "finished" ? "Nothing bad while it ran" : keptWaiting(run) ? "It started and is waiting" : "Stopped before the end"));
  if (!opinion) add("AI model", "none", "Doesn't know this file type");
  else add("AI model", { malicious: "malicious", "clean-looking": "clean" }[opinion.label] ?? "none", { malicious: "Resembles malware", "clean-looking": "Resembles normal programs" }[opinion.label] ?? "Not sure");
  const loaded = trail.filter((step) => step.report);
  if (loaded.length) {
    const worstStep = [...loaded].sort((a, b) => RANK[b.report.verdict] - RANK[a.report.verdict]).find((step) => step.did?.length) ?? loaded[0];
    const bad = worstStep.did?.length || loaded.some((step) => step.report.verdict === "danger" || step.run?.verdict === "danger");
    add("Downloaded code", bad ? "malicious" : loaded.some((step) => step.report.verdict === "suspicious") ? "suspicious" : loaded.every((step) => step.report.verdict === "unreadable") ? "none" : "clean", worstStep.did?.[0] ?? `${loaded.length} ${loaded.length === 1 ? "file" : "files"} checked`);
  }
  if (isPhone({ run, report })) for (const item of list) { item.name = forPhone(item.name); item.label = forPhone(item.label); }
  for (const engine of report.engines ?? []) if (engine !== lists) add(engine.name, engine.verdict, engine.label || engine.detail);
  return list;
}

function readCheck({ report }) {
  const title = "Reading the file";
  if (report.verdict === "danger") return { title, answer: "Malware signs", detail: report.findings[0]?.title ?? "It has the parts of a stealer." };
  if (report.verdict === "suspicious") return { title, answer: "Some bad signs", detail: report.findings[0]?.title ?? "It mentions private data." };
  if (report.verdict === "unreadable") return { title, answer: "Not readable", detail: "Its content is locked, compressed or damaged." };
  if (report.targets.length || report.findings.length) return { title, answer: "Weak signs only", detail: report.targets.length ? `It mentions ${join(report.targets.slice(0, 3).map((t) => lower(t.label)))}.` : report.findings[0].title };
  return { title, answer: "No bad signs", detail: `${report.filesChecked === 1 ? "The file was" : `${report.filesChecked} files were`} checked.` };
}

const phrased = (check, outcome) => (isPhone(outcome) ? Object.fromEntries(Object.entries(check).map(([key, text]) => [key, forPhone(text)])) : check);

function runCheck({ run, stolen, opened }, attempt) {
  const title = "Running it in the fake PC";
  if (!run) return { title, answer: "Can't run it", detail: attempt?.reason ?? "This file type doesn't run by itself." };
  if (stolen.length) return { title, answer: "It took the bait", detail: `It tried to send out the decoy ${join(stolen.map(lower))}.` };
  if (opened.length && run.runner === "android" && run.verdict !== "danger") return { title, answer: "It read private data", detail: `It opened ${join(opened.map(lower))}, but we did not see it send them. Messaging and backup apps do this too.` };
  if (opened.length) return { title, answer: "It went for private data", detail: `It opened ${join(opened.map(lower))}.` };
  if (run.verdict === "danger") return { title, answer: "It acts like malware", detail: gravest(run) ? `It ${lower(gravest(run).title)}.` : "The steps are listed below." };
  if (run.verdict === "suspicious") return { title, answer: "It did risky things", detail: run.events.filter((e) => e.severity > 1)[0]?.title ?? "The steps are listed below." };
  if (barelyRan(run)) return { title, answer: "It didn't start properly", detail: run.ended === "stopped" && run.error ? run.error.replace(/\.?$/, ".") : run.progress?.stoppedAt ? `${run.progress.stoppedAt.replace(/\.?$/, ".")} This check says nothing about the file.` : "The fake PC could not run it far enough, so this check says nothing about the file." };
  if (keptWaiting(run)) return { title, answer: "It started and is waiting", detail: "It did nothing bad up to there. It may do more when somebody uses it." };
  if (run.ended === "finished") return { title, answer: "It behaved", detail: "It ran to the end and left the decoys alone." };
  return { title, answer: "No bad steps seen", detail: run.ended === "time" ? "It was still running when we stopped it." : "It stopped early, so this says little." };
}

function modelCheck(opinion, together) {
  const title = "AI model";
  if (together) return { title, answer: "Probably malware", detail: `It has much in common with malware. ${together.join(". ")}.` };
  if (!opinion) return { title, answer: "No opinion", detail: "The model only knows programs, not this file type." };
  if (opinion.label === "malicious") return { title, answer: "Looks like malware", detail: "It resembles malware that the model learned from." };
  if (opinion.label === "unsure") return { title, answer: "Not sure", detail: "It has something in common with both good and bad programs." };
  return { title, answer: "Looks normal", detail: "It resembles ordinary programs. Models can be wrong." };
}

export const lead = (outcome) => (isPhone(outcome) ? forPhone(leadText(outcome)) : leadText(outcome));

export function headline({ verdict, stolen, opened, report, run }) {
  if (verdict === "danger") {
    if (stolen.length) return `Yes. It steals your ${lower(stolen.includes("Discord login") ? "Discord login" : stolen[0])}.`;
    if (opened.length || report.targets.length) return "Yes. It's after your accounts.";
    return isPhone({ run, report }) ? "Yes. Don't install it." : "Yes. Don't open it.";
  }
  if (verdict === "suspicious") return "Maybe. Be careful.";
  if (verdict === "unreadable") return "We can't tell.";
  return "We found nothing bad.";
}

const gravest = (run) => run.events.filter((e) => e.severity > 1 && /^(?:[A-Z][a-z]+(?:ed|nt|ot|id|ade|an|ook|ote|et|pt|ut)|Hid|Ran|Set|Put|Let|Made)\b/.test(e.title)).sort((a, b) => b.severity - a.severity)[0];

function leadText({ verdict, stolen, opened, sends, signs, raised, together, run, runs = [], locked, report, trail = [] }) {
  const followed = trail.filter((step) => step.report);
  if (verdict === "danger") {
    if (stolen.length) return `In the fake PC it took the decoy ${join(stolen.map(lower))} and tried to send ${stolen.length > 1 || /s$/.test(stolen[0]) ? "them" : "it"} to ${sends[0]}. Don't run it on your computer.`;
    if (run?.events.some((e) => e.kind === "hidden-server")) return `It reads the address of its real server from ${run.events.some((e) => e.kind === "hidden-server" && /public page/.test(e.title)) ? "a public web page, so that the server can change at any time" : "a blockchain, so that nobody can block it"}, and downloads more programs from there. Don't run it on your computer.`;
    const told = run?.verdict === "danger" && !opened.length && run.events.find((e) => e.kind === "details");
    if (told) return `It ${told.title.replace(/^Sent/, "sends").replace(/ to a server$/, "")} to ${sends[0] ?? "a server"} as soon as you install it. Don't run it on your computer.`;
    if (run?.events.some((e) => e.kind === "remote-code")) return `It hides code that downloads more code from ${sends[0] ?? "the internet"} and runs it. Whoever owns that address controls your computer or server.`;
    if (opened.length) return `In the fake PC it opened the decoy ${join(opened.map(lower))}. Don't run it on your computer.`;
    if (report.targets.length) return `Its code looks for ${join(report.targets.slice(0, 4).map((t) => lower(t.label)))}. Don't run it on your computer.`;
    if (run?.verdict === "danger" && gravest(run)) return `In the fake PC it ${lower(gravest(run).title)}. Don't run it on your computer.`;
    return `${signs[0]?.title ?? "It acts like malware"}. Don't run it on your computer.`;
  }
  if (together) return "The AI model finds it close to malware, and other signs point the same way. That is no proof, so get a second opinion before you run it.";
  if (raised) return "We saw no bad steps, but the AI model thinks it resembles malware. Models can be wrong, so get a second opinion before you run it.";
  if (verdict === "suspicious") {
    if (followed.length && run?.events.some((e) => e.kind === "remote-code")) return `It loads its code from ${hostOf(followed[0].url)}. We downloaded that code, ran it too, and saw nothing worse. The owner can still change it at any time.`;
    if (run?.events.some((e) => e.kind === "remote-code" && /^Ran a command that it received/.test(e.title))) return `It takes commands from ${sends[0] ?? "the internet"} and runs them on your computer. Whoever controls that address controls your computer.`;
    if (run?.events.some((e) => e.kind === "remote-code")) return `It downloads its code from ${sends[0] ?? "the internet"} and runs it. Many script hubs work this way, but you have to trust the owner of that address every time you run it.`;
    return `${signs[0]?.title ?? run?.events.find((e) => e.severity > 1)?.title ?? "It has some bad signs"}. That can have a good reason, so find out why before you run it.`;
  }
  if (verdict === "unreadable" && run && barelyRan(run) && run.ended === "time") return "The program was still busy when we stopped it, and it had not shown anything by then. Treat it as unchecked.";
  if (verdict === "unreadable" && ["stopped", "hidden"].includes(run?.ended) && run.error) return `${run.error.replace(/\.?$/, ".")} Treat it as unchecked, because this result says nothing about whether it is safe.`;
  if (verdict === "unreadable" && run && barelyRan(run)) return "The program did not get far enough in the fake PC. Treat it as unchecked, because this result says nothing about whether it is safe.";
  if (verdict === "unreadable" && !run && report.verdict !== "unreadable" && runs[0]?.reason) return `We could read this file, but not run it. ${runs[0].reason} Treat it as unchecked.`;
  if (verdict === "unreadable") return "The content is locked, so this check says nothing about whether the file is safe.";
  if (!run && report.type !== "Script or text") return "We could only read this file, because it can't run here. That is not proof that it is safe.";
  if (keptWaiting(run)) return "The program started in the fake PC and is now waiting, for example for a click. It did nothing bad up to there. That is not proof that it is safe, because it may do more later.";
  if (locked) return "The script is locked, which is common for paid scripts. We ran it, and it did nothing bad. That is not proof that it is safe.";
  return "That is not proof that it is safe. New or well-hidden malware can get past this check.";
}

export function advice({ verdict, run, runs, report }) {
  if (isPhone({ run, runs, report }) && ADVICE_PHONE[verdict]) return ADVICE_PHONE[verdict];
  const loads = run?.events.some((e) => e.kind === "remote-code");
  const server = /\.(?:lua|js)$/i.test(report.name);
  if (verdict === "danger" && loads && server) return ["Remove this file from your server and restart it.", "Look for the same address in your other files, because backdoors copy themselves.", "Change your database, RCON and admin passwords.", "Reinstall the script from its original source."];
  return report.adviceFor?.[verdict] ?? ADVICE[verdict];
}

const ADVICE_PHONE = {
  danger: [
    "Don't install it. If the file is in your downloads, delete it.",
    "If you already installed it, turn on airplane mode, then remove the app. If it won't go, first take away its device admin and accessibility rights in the settings.",
    "From a different device, change your passwords and call your bank if you use its app on this phone.",
    "Turn on Play Protect in the Play Store and run a scan.",
  ],
  suspicious: [
    "Don't install it until you know why these signs are there.",
    "Get the app from the Play Store or from the official site of its maker instead.",
    "Look up its fingerprint on VirusTotal. The link is below, and it doesn't upload your file.",
  ],
};

const ADVICE = {
  danger: [
    "Don't open the file. If it is still in your downloads, delete it.",
    "If you already ran it, disconnect that computer from the internet.",
    "From a different device, change your passwords and sign out of all sessions, starting with email and Discord.",
    "Move any crypto to a new wallet that you create on a clean device.",
  ],
  suspicious: [
    "Don't run it until you know why these signs are there.",
    "Ask where the file came from. A message from a friend is not proof, because hacked accounts send malware.",
    "Look up its fingerprint on VirusTotal. The link is below, and it doesn't upload your file.",
  ],
  unreadable: [
    "Treat the file as unchecked.",
    "Only run it if you got it from the official site of its maker.",
    "Look up its fingerprint on VirusTotal. The link is below, and it doesn't upload your file.",
  ],
  nothing: [
    "Only run it if you trust where it came from.",
    "Look up its fingerprint on VirusTotal. The link is below, and it doesn't upload your file.",
  ],
};

export function adviceForLink(outcome) {
  if (outcome.verdict === "danger") return ["Don't download it. Nothing was saved on your computer.", "If you already downloaded and ran it, disconnect that computer from the internet and change your passwords from a different device.", "Warn the person who sent you the link. Their account may be hacked."];
  if (outcome.verdict === "nothing") return ["If you want it, save the file that we checked. The button is below. The link can give you a different file later.", "Only run it if you trust where it came from."];
  return ["Don't download it until you know why.", ...advice(outcome).slice(1)];
}
