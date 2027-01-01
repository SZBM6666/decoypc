import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";

const MAX_SIZE = 20 * 1024 * 1024;
const TIME = 20000;
const AGENTS = ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36", "Roblox/WinInet"];

const PRIVATE = new BlockList();
for (const [address, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]]) PRIVATE.addSubnet(address, bits, "ipv4");
for (const [address, bits] of [["::", 96], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]]) PRIVATE.addSubnet(address, bits, "ipv6");

export function isPrivate(address) {
  const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
  if (mapped) return PRIVATE.check(mapped, "ipv4");
  if (/^::ffff:/i.test(address)) return true;
  return PRIVATE.check(address, isIP(address) === 6 ? "ipv6" : "ipv4");
}

function checkedLookup(name, options, done) {
  lookup(name, { all: true }).then((found) => {
    if (!found.length || found.some((f) => isPrivate(f.address))) return done(new Error("This address belongs to a private network."));
    if (options.all) done(null, found);
    else done(null, found[0].address, found[0].family);
  }, done);
}

const proxied = () => Boolean(process.env.HTTPS_PROXY || process.env.https_proxy);
let agents;
function agentFor(protocol) {
  if (!proxied()) return undefined;
  agents ??= { "http:": new http.Agent({ proxyEnv: process.env }), "https:": new https.Agent({ proxyEnv: process.env }) };
  return agents[protocol];
}

function once(url, userAgent) {
  return new Promise((done, fail) => {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (isIP(host) ? isPrivate(host) : /(?:^|\.)(?:localhost|local|internal|lan|home|arpa)$|^[^.]+$/i.test(host)) return fail(new Error("This address belongs to a private network."));
    const agent = agentFor(url.protocol);
    const request = (url.protocol === "https:" ? https : http).get(url, {
      headers: { "user-agent": userAgent, accept: "*/*", "accept-encoding": "identity" },
      ...(agent ? { agent } : { lookup: checkedLookup }),
    }, done);
    request.setTimeout(TIME, () => request.destroy(new Error("The server did not answer in time.")));
    request.on("error", fail);
  });
}

async function follow(address, userAgent) {
  let url = new URL(address);
  for (let hop = 0; hop < 8; hop++) {
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw new Error("This kind of address can't be opened.");
    const response = await once(url, userAgent);
    if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
      response.destroy();
      url = new URL(response.headers.location, url);
      continue;
    }
    return { status: response.statusCode, url: url.href, disposition: response.headers["content-disposition"] ?? "", length: Number(response.headers["content-length"]) || 0, response };
  }
  throw new Error("The address keeps redirecting.");
}

export const openFile = (address) => follow(address, AGENTS[0]);

export async function* limited(response, limit) {
  let size = 0;
  for await (const chunk of response) {
    size += chunk.length;
    if (size > limit) { response.destroy(); throw new Error(`The answer is larger than ${limit / 1024 / 1024} MB.`); }
    yield chunk;
  }
}

export async function fetchCode(address) {
  let answer;
  for (const userAgent of AGENTS) {
    const { response, ...rest } = await follow(address, userAgent);
    const chunks = [];
    const timer = setTimeout(() => response.destroy(new Error("The server did not answer in time.")), TIME);
    try { for await (const chunk of limited(response, MAX_SIZE)) chunks.push(chunk); } finally { clearTimeout(timer); }
    answer = { ...rest, bytes: Buffer.concat(chunks) };
    if (answer.status < 400 && answer.bytes.length) break;
  }
  return answer;
}
