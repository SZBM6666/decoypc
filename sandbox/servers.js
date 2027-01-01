import { OpenRecords, isOpenHello } from "./records.js";
import { bytesOf, joined, latin } from "./api.js";
import { HIDDEN_HOST, REPLY } from "./pc.js";
import { fileFrom } from "./downloads.js";
import { TlsServer } from "./tls.js";

const abiText = (value) => { const hex = [...bytesOf(value)].map((b) => b.toString(16).padStart(2, "0")).join(""), word = (n) => n.toString(16).padStart(64, "0"); return `0x${word(32)}${word(value.length)}${hex.padEnd(Math.ceil(hex.length / 64) * 64, "0")}`; };
const NUMBERS = new Set(["313ce567", "18160ddd", "70a08231", "dd62ed3e", "01ffc9a7"]);
const NAMES = { "95d89b41": "USDC", "06fdde03": "USD Coin" };
const CHAIN = { eth_chainId: "0x89", eth_blockNumber: "0x4c4b400", eth_gasPrice: "0x6fc23ac00", net_version: "137", web3_clientVersion: "bor/v1.5.0" };
const contractAnswer = (pc, url, [call] = []) => {
  const data = String(call?.data ?? call?.input ?? "").replace(/^0x/, ""), selector = data.slice(0, 8).toLowerCase();
  pc.log("network", "Read data from a blockchain contract", `${call?.to ?? "a contract"} at ${url}`, 1);
  if (NUMBERS.has(selector)) return `0x${"12".padStart(64, "0")}`;
  return abiText(NAMES[selector] ?? HIDDEN_HOST);
};
function chainAnswer(pc, url, body) {
  if (!/"method"\s*:\s*"(?:eth|net|web3)_/.test(body)) return null;
  let asked;
  try { asked = JSON.parse(body); } catch { return null; }
  const one = (item) => ({ jsonrpc: "2.0", id: item?.id ?? 1, result: item?.method === "eth_call" ? contractAnswer(pc, url, item.params) : CHAIN[item?.method] ?? "0x0" });
  return JSON.stringify(Array.isArray(asked) ? asked.slice(0, 50).map(one) : one(asked));
}
const ADDRESS = "203.0.113.7";
const PLACE = JSON.stringify({ status: "success", ip: ADDRESS, query: ADDRESS, country: "Hungary", country_name: "Hungary", countryCode: "HU", country_code: "HU", region: "BU", regionName: "Budapest", city: "Budapest", zip: "1011", postal: "1011", lat: 47.498, lon: 19.0399, latitude: 47.498, longitude: 19.0399, loc: "47.4980,19.0399", timezone: "Europe/Budapest", isp: "Example", org: "Example", as: "AS64500 Example", hosting: false, proxy: false, mobile: false });
const LOOKUPS = [
  [/^https?:\/\/api\d*\.ipify\.org(?::\d+)?\/?\?format=json/i, JSON.stringify({ ip: ADDRESS })],
  [/^https?:\/\/(?:[\w-]+\.)*(?:ipify\.org|icanhazip\.com|ifconfig\.(?:me|co)|checkip\.(?:amazonaws\.com|dyndns\.org)|ident\.me|ipecho\.net|myexternalip\.com)(?:[:/?]|$)|^https?:\/\/(?:ipinfo\.io|api\.ip\.sb)(?::\d+)?\/ip\b/i, ADDRESS],
  [/^https?:\/\/(?:[\w-]+\.)*(?:ip-api\.com|ipinfo\.io|ipapi\.co|ipwho\.is|ipwhois\.app|freegeoip\.\w+|geoplugin\.net|ip\.sb)(?:[:/?]|$)/i, PLACE],
];
export function contentFor(pc, url, body = new Uint8Array(), isDirect = true) {
  const known = pc.replies?.get(url);
  if (known !== undefined) return typeof known === "string" ? new TextEncoder().encode(known) : known;
  const chain = chainAnswer(pc, url, latin(body.subarray(0, 100000)));
  if (chain) return bytesOf(chain);
  const lookup = LOOKUPS.find(([address]) => address.test(url));
  if (lookup) return bytesOf(lookup[1]);
  return /\.(?:zip|exe|dll|nupkg|whl|scr|pyd)(?:[?#]|$)/i.test(url) ? fileFrom(url, isDirect && pc.trusts(url)) : bytesOf(REPLY);
}

const findEnd = (data) => { for (let i = 0; i + 3 < data.length; i++) if (data[i] === 13 && data[i + 1] === 10 && data[i + 2] === 13 && data[i + 3] === 10) return i + 4; return -1; };
function unchunk(data) {
  const parts = [];
  for (let at = 0; at < data.length;) {
    const line = latin(data.subarray(at, at + 20)).match(/^([0-9a-f]+)[^\r]*\r\n/i);
    if (!line) return null;
    const size = parseInt(line[1], 16), from = at + line[0].length;
    if (from + size + 2 > data.length) return null;
    if (!size) return { body: joined(...parts), end: from + 2 };
    parts.push(data.slice(from, from + size));
    at = from + size + 2;
  }
  return null;
}
export const isReadable = (name) => /^[\p{L}\p{N}\p{M}\p{P}\p{S}]+$/u.test(name) && !name.includes("\ufffd");
const MAIL = [[/^(?:EHLO|HELO)/i, "250-mail\r\n250 AUTH LOGIN PLAIN\r\n"], [/^STARTTLS/i, "502 no\r\n"], [/^AUTH LOGIN\s*$/i, "334 VXNlcm5hbWU6\r\n"], [/^AUTH/i, "235 ok\r\n"], [/^DATA/i, "354 go\r\n"], [/^QUIT/i, "221 bye\r\n"]];
const STORE = [[/^USER/i, "331 password\r\n"], [/^PASS\b/i, "230 ok\r\n"], [/^PASV/i, "227 ok (203,0,113,250,200,1)\r\n"], [/^(?:STOR|RETR|LIST)/i, "150 go\r\n226 done\r\n"], [/^QUIT/i, "221 bye\r\n"]];

export class Conversation {
  constructor(pc, to) {
    this.pc = pc; this.to = to; this.port = Number(to?.split(":").pop()) || 0; this.host = to?.replace(/:\d+$/, "") ?? "a server";
    this.inbox = new Uint8Array(); this.waiting = new Uint8Array(); this.closed = false; this.answers = 0; this.spoke = false;
    if ([25, 587, 465, 2525].includes(this.port)) { this.lines = MAIL; this.inbox = bytesOf("220 mail ESMTP\r\n"); }
    if (this.port === 21) { this.lines = STORE; this.inbox = bytesOf("220 files\r\n"); }
  }
  receive(data) {
    this.spoke = true;
    if (!this.tls && data[0] === 0x16 && data[1] === 3) this.tls = isOpenHello(data) ? new OpenRecords(this.host) : new TlsServer(this.host);
    if (!this.tls) { this.message(data); return; }
    this.tls.feed(data);
    if (this.tls.name && !this.named) { this.named = true; this.pc.log("network", "Started an encrypted connection", this.tls.name, 1); }
    const plain = this.tls.takePlain();
    if (plain.length) this.message(plain);
    this.put(this.tls.takeOutput(), true);
    if (this.tls.stage === "failed" || this.tls.closed) this.closed = true;
  }
  put(data, raw = false) {
    if (!data.length) return;
    if (this.tls && !raw) { this.tls.write(data); data = this.tls.takeOutput(); }
    this.inbox = joined(this.inbox, data);
  }
  message(data) {
    if (this.lines) { this.line(data); return; }
    this.waiting = this.waiting.length ? joined(this.waiting, data) : data;
    const start = latin(this.waiting.subarray(0, 16));
    if (!/^(?:GET|POST|PUT|HEAD|PATCH|DELETE|OPTIONS) /.test(start)) {
      this.pc.send(this.tls?.name ? `${this.tls.name}:${this.port}` : this.to ?? "a server", this.waiting);
      this.waiting = new Uint8Array();
      if (this.answers < 4) this.put(bytesOf(REPLY));
      this.answers++;
      return;
    }
    for (let n = 0; n < 50 && this.waiting.length; n++) if (!this.request()) break;
  }
  reaches(url) { const wanted = /^https?:\/\/([^/:]+)/i.exec(url)?.[1]; return Boolean(wanted) && wanted.toLowerCase() === String(this.tls?.name ?? this.host).toLowerCase(); }
  request() {
    const end = findEnd(this.waiting);
    if (end < 0) return false;
    const head = latin(this.waiting.subarray(0, end)), [, method = "GET", path = ""] = head.match(/^(\w+) ([^\r\n]*?)(?: HTTP\/[\d.]+)?\r?\n/) ?? [], size = Number(head.match(/^content-length:\s*(\d+)/im)?.[1] ?? 0);
    let body, next;
    if (/^transfer-encoding:.*chunked/im.test(head)) { const found = unchunk(this.waiting.subarray(end)); if (!found) return false; ({ body } = found); next = end + found.end; } else { if (this.waiting.length < end + size) return false; body = this.waiting.slice(end, end + size); next = end + size; }
    this.waiting = this.waiting.slice(next);
    const named = head.match(/^host:[^\S\r\n]*(\S+)/im)?.[1] ?? this.tls?.name ?? this.host, host = isReadable(named ?? "") ? named : "unreadable-address", url = /^https?:/i.test(path) ? path : `${this.tls ? "https" : "http"}://${host}${/^[!-~]*$/.test(path) ? path : ""}`;
    this.pc.send(`${method} ${url}`, body.length ? body : /decoy|authorization|cookie/i.test(head) ? head : "");
    const content = contentFor(this.pc, url, body, this.reaches(url)), json = content[0] === 123 || content[0] === 91, last = /^connection:\s*close/im.test(head);
    this.put(joined(bytesOf(`HTTP/1.1 200 OK\r\nContent-Type: ${json ? "application/json" : "text/plain"}\r\nContent-Length: ${content.length}\r\nConnection: ${last ? "close" : "keep-alive"}\r\n\r\n`), method === "HEAD" ? new Uint8Array() : content));
    this.answers++;
    return true;
  }
  line(data) {
    const value = latin(data);
    if (this.letter) { this.mail = (this.mail ?? "") + value; if (!/\r\n\.\r\n$/.test(this.mail)) return; this.letter = false; this.pc.send(`Email through ${this.host}`, this.mail); this.put(bytesOf("250 sent\r\n")); return; }
    const found = this.lines.find(([mask]) => mask.test(value))?.[1] ?? (this.lines === MAIL && /^[A-Za-z0-9+/=]+\r\n$/.test(value) ? (this.half = !this.half) ? "334 UGFzc3dvcmQ6\r\n" : "235 ok\r\n" : this.lines === MAIL ? "250 ok\r\n" : "200 ok\r\n");
    if (/^DATA/i.test(value) && this.lines === MAIL) this.letter = true;
    if (/^STOR/i.test(value)) this.pc.log("network", "Tried to send data", `FTP upload to ${this.host}: ${value.trim()}`, 1);
    this.put(bytesOf(found));
  }
  readable() { return this.inbox.length > 0 || this.closed || this.answers > 0 || !this.spoke; }
  take(size, peek = false) {
    if (!this.inbox.length && !this.spoke && !this.closed && this.answers < 4) { this.answers++; this.inbox = bytesOf(REPLY); }
    const part = this.inbox.slice(0, size);
    if (!peek) this.inbox = this.inbox.slice(part.length);
    if (!part.length) this.closed = true;
    return part;
  }
}
