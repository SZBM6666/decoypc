import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { fetchCode, limited, openFile } from "./fetch.js";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const MAX_FILE = 200 * 1024 * 1024;
const PUBLIC = ["index.html", "web", "core", "sandbox", "vendor", "ai"];
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".wasm": "application/wasm",
};

async function relay(request, response, address, whole) {
  if (request.method !== "GET" || request.headers["x-decoypc"] !== "1") return response.writeHead(403).end();
  const headers = { "content-type": "application/octet-stream", "cache-control": "no-store", "x-content-type-options": "nosniff", "content-disposition": "attachment" };
  try {
    if (whole) {
      const file = await openFile(address);
      if (file.length > MAX_FILE) { file.response.destroy(); throw new Error("The file is larger than 200 MB, which is too much for a browser tab."); }
      response.on("close", () => file.response.destroy());
      response.writeHead(200, { ...headers, "x-status": String(file.status), "x-length": String(file.length), "x-address": encodeURIComponent(file.url), "x-disposition": encodeURIComponent(Buffer.from(file.disposition, "latin1").toString("utf8")) });
      try {
        await pipeline(limited(file.response, MAX_FILE), response);
      } catch { response.destroy(); }
      return;
    }
    const result = await fetchCode(address);
    response.writeHead(200, { ...headers, "x-status": String(result.status) });
    response.end(result.bytes);
  } catch (error) {
    response.writeHead(200, { ...headers, "x-problem": encodeURIComponent(String(error?.message || error?.code || "The address could not be opened.").slice(0, 300)) });
    response.end();
  }
}

async function answer(request, response) {
  if (!/^(?:127\.0\.0\.1|localhost):\d+$/.test(request.headers.host ?? "")) return response.writeHead(403).end();
  const target = new URL(request.url, "http://localhost");
  if (target.pathname === "/fetch") return relay(request, response, target.searchParams.get("url") ?? "", target.searchParams.get("whole") === "1");
  try {
    const wanted = decodeURIComponent(new URL(request.url, "http://localhost").pathname).replace(/^\/+/, "") || "index.html";
    const path = resolve(ROOT, wanted);
    const allowed = PUBLIC.some((name) => path === resolve(ROOT, name) || path.startsWith(resolve(ROOT, name) + sep));
    if (!allowed) throw new Error("not public");
    const content = await readFile(path);
    response.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream", "cache-control": "no-store" });
    response.end(content);
  } catch {
    response.writeHead(404, { "content-type": "text/plain" });
    response.end("Not found");
  }
}

function openBrowser(address) {
  const [command, args] = process.platform === "win32" ? ["explorer.exe", [address]] : process.platform === "darwin" ? ["open", [address]] : ["xdg-open", [address]];
  spawn(command, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

export function serve({ port = 8787, open = true } = {}) {
  return new Promise((done, fail) => {
    const server = createServer(answer);
    server.on("error", (error) => {
      if (error.code !== "EADDRINUSE" || port === 0) return fail(error);
      serve({ port: 0, open }).then(done, fail);
    });
    server.listen(port, "127.0.0.1", () => {
      const address = `http://127.0.0.1:${server.address().port}/`;
      console.log(`decoypc is running at ${address}\nKeep this window open. Close it to stop.`);
      if (open) openBrowser(address);
      done({ server, address });
    });
  });
}
