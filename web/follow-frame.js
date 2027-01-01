import { nameInHeader } from "./address.js";

const MAX_CODE = 20 * 1024 * 1024;
const MAX_FILE = 200 * 1024 * 1024;
const LOCAL = ["127.0.0.1", "localhost"].includes(location.hostname);

async function readAnswer(response, whole, onProgress) {
  const limit = whole ? MAX_FILE : MAX_CODE;
  if (!response.body) return new Uint8Array(0);
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.length;
    if (size > limit) { reader.cancel(); throw new Error(`The file is larger than ${limit / 1024 / 1024} MB, which is too much for a browser tab.`); }
    chunks.push(part.value);
    onProgress(size);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

const unpacked = (response, name) => decodeURIComponent(response.headers.get(name) ?? "");

async function get(url, whole, onProgress) {
  if (LOCAL) {
    const response = await fetch(`/fetch?url=${encodeURIComponent(url)}${whole ? "&whole=1" : ""}`, { headers: { "x-decoypc": "1" }, ...(whole ? {} : { signal: AbortSignal.timeout(50000) }) });
    const length = Number(response.headers.get("x-length")) || 0;
    const bytes = await readAnswer(response, whole, (size) => onProgress(size, length)).catch((error) => { throw /larger/.test(error.message) ? error : new Error("The download broke off."); });
    if (response.headers.get("x-problem")) throw new Error(decodeURIComponent(response.headers.get("x-problem")));
    return { status: Number(response.headers.get("x-status")), bytes, url: unpacked(response, "x-address") || url, name: nameInHeader(unpacked(response, "x-disposition")) };
  }
  let response;
  try {
    response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", ...(whole ? {} : { signal: AbortSignal.timeout(25000) }) });
  } catch {
    throw new Error("This server doesn't let websites read its files. The version you download from GitHub can read them.");
  }
  return { status: response.status, bytes: await readAnswer(response, whole, (size) => onProgress(size, Number(response.headers.get("content-length")) || 0)), url: response.url || url, name: nameInHeader(response.headers.get("content-disposition")) };
}

addEventListener("message", async (event) => {
  if (event.origin !== location.origin || event.source !== parent || typeof event.data?.url !== "string") return;
  const { id, url, whole } = event.data;
  let told = 0;
  const onProgress = (size, length) => { if (performance.now() - told > 200) { told = performance.now(); parent.postMessage({ id, size, length }, location.origin); } };
  try {
    if (!/^https?:\/\//i.test(url)) throw new Error("This kind of address can't be opened.");
    parent.postMessage({ id, done: true, ...(await get(url, whole === true, onProgress)) }, location.origin);
  } catch (error) {
    parent.postMessage({ id, problem: String(error?.message ?? error) }, location.origin);
  }
});
parent.postMessage({ ready: true }, location.origin);
