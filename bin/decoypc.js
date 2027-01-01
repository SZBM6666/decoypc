#!/usr/bin/env node
import { advice, headline, lead } from "../web/words.js";
import { checkFile } from "./check.js";
import { forMachines, serve } from "./mcp.js";
import { serve as serveWebsite } from "./serve.js";

const EXIT_CODES = { nothing: 0, unreadable: 1, suspicious: 1, danger: 2 };
const safe = (text) => text.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, "?");

const args = process.argv.slice(2);
if (args[0] === "mcp") {
  serve();
} else if (args[0] === "web") {
  await serveWebsite({ open: !args.includes("--no-open") });
} else {
  const json = args.includes("--json");
  const passwords = [];
  const files = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--password") { if (args[++i] !== undefined) passwords.push(args[i]); }
    else if (args[i].startsWith("--password=")) passwords.push(args[i].slice(11));
    else if (!args[i].startsWith("--")) files.push(args[i]);
  }
  if (!files.length) {
    console.log("Usage: decoypc <file> [more files] [--password <password>] [--json]\n       decoypc web\n       decoypc mcp");
    process.exit(args.includes("--help") ? 0 : 64);
  }
  let worst = 0;
  const reports = [];
  for (const file of files) {
    try {
      const outcome = await checkFile(file, { passwords });
      worst = Math.max(worst, EXIT_CODES[outcome.verdict]);
      reports.push(outcome);
      if (!json) print(outcome);
    } catch (error) {
      worst = Math.max(worst, 1);
      console.error(`${file}: ${error.message}`);
    }
  }
  if (json) console.log(JSON.stringify(reports.map(forMachines), null, 2));
  process.exitCode = worst;
}

function print(outcome) {
  const line = (text = "") => console.log(safe(text));
  const list = (title, items) => { if (!items.length) return; line(`\n${title}`); for (const item of items) line(`  - ${item}`); };
  line(`\n${outcome.report.name}`);
  line(`Is this file malware? ${headline(outcome)}`);
  line(lead(outcome));
  line();
  for (const check of outcome.checks) line(`${check.title}: ${check.answer}. ${check.detail}`);
  list("What it goes after", outcome.wants);
  list("Where it sends it", outcome.sends);
  list("What we found", outcome.signs.map((s) => `${s.title}. ${s.detail}`));
  list("Steps in the fake PC", (outcome.run?.events ?? []).filter((e) => e.severity > 0).slice(0, 15).map((e) => `${e.title}${e.detail ? `: ${e.detail.split("\n")[0].slice(0, 160)}` : ""}`));
  list("What we couldn't see", outcome.limits);
  list("What to do now", advice(outcome));
  line(`\nSHA-256 ${outcome.report.sha256}`);
}
