import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const JAIL = fileURLToPath(new URL("./python-jail.js", import.meta.url));
const [major] = process.versions.node.split(".").map(Number);

export function runInJail(name, bytes, { files = [], replies = null, milliseconds, purpose = "", place = "", args = [] }) {
  return new Promise((done) => {
    const flags = major >= 24 ? ["--permission"] : ["--experimental-permission"];
    const child = spawn(process.execPath, [...flags, `--allow-fs-read=${ROOT}*`, "--no-warnings", "--max-old-space-size=2048", JAIL], { stdio: ["pipe", "pipe", "ignore"], env: {}, windowsHide: true, cwd: ROOT });
    const chunks = [];
    const timer = setTimeout(() => child.kill(), Math.max(90000, (milliseconds ?? 0) + 60000));
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.on("error", () => done(null));
    child.on("close", () => {
      clearTimeout(timer);
      try { done(JSON.parse(Buffer.concat(chunks).toString())); } catch { done(null); }
    });
    child.stdin.on("error", () => {});
    const pack = (value) => Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString("base64");
    child.stdin.end(JSON.stringify({
      name, milliseconds, purpose, place, args, bytes: pack(bytes), files: files.map((file) => [file.name, pack(file.bytes)]),
      replies: replies && [...replies].map(([url, value]) => (typeof value === "string" ? [url, value, false] : [url, pack(value), true])),
    }));
  });
}
