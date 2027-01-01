import { completed } from "./kernel.js";
import { trustOurRoot } from "./trust.js";
import "./system.js";
import { APIS, INVALID, INVALID_FILE, add, bytesOf, handleOf, joined, returns } from "./api.js";
import { REPLY as FETCHED } from "./pc.js";
import { isReadable, Conversation, contentFor } from "./servers.js";

const H = "winhttp.dll", I = "wininet.dll", W = "ws2_32.dll", O = "urlmon.dll";
const finishRequest = (c, h, extra = new Uint8Array()) => {
  if (h.sent) return;
  h.sent = true;
  h.body = joined(h.body ?? new Uint8Array(), extra);
  c.pc.send(`${h.method ?? "GET"} ${h.url}`, h.body.length ? h.body : h.headers && /decoy|authorization/i.test(h.headers) ? h.headers : "");
  h.reply = contentFor(c.pc, h.url, h.body); h.at = 0;
};
const pull = (c, h, to, size, out) => { const part = h.reply?.subarray(h.at, h.at + size) ?? new Uint8Array(); h.at = (h.at ?? 0) + part.length; c.m.write(to, part); if (out) c.m.put32(out, part.length); return 1; };
const address = (h, path, secure) => `${secure ? "https" : "http"}://${h?.host}${[80, 443, 0, undefined].includes(h?.port) ? "" : ":" + h.port}${path ? path.replace(/^(?!\/)/, "/") : "/"}`;
const sized = (c, i, size, wide) => { if (!c.n(i)) return ""; const count = c.d(size); return count === INVALID_FILE ? c.s(i, wide) : c.s(i, wide).slice(0, count); };
const headersOf = (length) => ({ 19: "200", 20: "OK", 22: `HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: ${length}\r\n\r\n`, 21: `HTTP/1.1 200 OK\r\nContent-Length: ${length}\r\n\r\n`, 5: String(length), 1: "text/plain", 9: "Fri, 25 Dec 2026 10:00:00 GMT" });
const header = (c, info, to, sizeAt) => {
  const id = info & 0xffff, HEADERS = headersOf(handleOf(c)?.reply?.length ?? 0);
  if (!(id in HEADERS)) return c.fail(12150);
  if (info & 0x20000000) { if (to) c.m.put32(to, Number(HEADERS[id]) || 0); if (sizeAt) c.m.put32(sizeAt, 4); return 1; }
  const data = c.m.encode(HEADERS[id], c.wide), room = c.m.u32(sizeAt);
  if (!to || room < data.length) { c.m.put32(sizeAt, data.length); return c.fail(122); }
  c.m.write(to, data); c.m.put32(sizeAt, data.length - (c.wide ? 2 : 1));
  return 1;
};

add(H, "WinHttpOpen", 5, (c) => c.m.open({ kind: "http", agent: c.n(0) ? c.s(0, true) : "" }));
add(H, "WinHttpConnect", 4, (c) => c.m.open({ kind: "http", host: c.s(1, true), port: c.d(2) & 65535 }));
add(H, "WinHttpOpenRequest", 7, (c) => c.m.open({ kind: "http", method: c.n(1) ? c.s(1, true) : "GET", url: address(handleOf(c), c.n(2) ? c.s(2, true) : "", c.d(6) & 0x800000) }));
add(H, "WinHttpSendRequest", 7, (c) => { const h = handleOf(c); if (!h) return c.fail(6); h.headers = (h.headers ?? "") + sized(c, 1, 2, true); h.body = c.data(c.n(3), c.d(4)); h.total = c.d(5); if (h.total <= h.body.length) finishRequest(c, h); return 1; });
add(H, "WinHttpWriteData", 4, (c) => { const h = handleOf(c); if (!h) return c.fail(6); h.body = joined(h.body ?? new Uint8Array(), c.data(c.n(1), c.d(2))); if (c.n(3)) c.m.put32(c.n(3), c.d(2)); return 1; });
add(H, "WinHttpReceiveResponse", 2, (c) => { const h = handleOf(c); if (h) finishRequest(c, h); return 1; });
add(H, "WinHttpQueryDataAvailable", 2, (c) => { const h = handleOf(c); if (c.n(1)) c.m.put32(c.n(1), (h?.reply?.length ?? 0) - (h?.at ?? 0)); return 1; });
add(H, "WinHttpReadData", 4, (c) => pull(c, handleOf(c) ?? {}, c.n(1), c.d(2), c.n(3)));
add(H, "WinHttpQueryHeaders", 6, (c) => { c.wide = true; return header(c, c.d(1), c.n(3), c.n(4)); });
add(H, "WinHttpAddRequestHeaders", 4, (c) => { const h = handleOf(c); if (h) h.headers = (h.headers ?? "") + sized(c, 1, 2, true); return 1; });
add(H, "WinHttpCrackUrl", 4, (c) => crack(c, c.s(0, true).slice(0, c.d(1) || undefined), c.n(3), true));
returns(H, 1, [["WinHttpSetOption WinHttpQueryOption", 4], ["WinHttpSetTimeouts", 5], ["WinHttpCloseHandle", 1], ["WinHttpSetCredentials", 6], ["WinHttpSetDefaultProxyConfiguration", 1]]);
returns(H, 0, [["WinHttpGetIEProxyConfigForCurrentUser WinHttpGetDefaultProxyConfiguration", 1], ["WinHttpGetProxyForUrl", 4], ["WinHttpSetStatusCallback", 4]]);
const PARTS = { 8: [8, 24, 72, 88], 4: [4, 16, 44, 52] };
const crack = (c, url, at, wide) => {
  const m = url.match(/^(\w+):\/\/([^/:?#]+)(?::(\d+))?([^?#]*)([?#].*)?$/);
  if (!m) return c.fail(12006);
  const w = c.m.word, from = c.n(0), secure = /^https$/i.test(m[1]), [, scheme, host, port, path, extra = ""] = m;
  const starts = [0, scheme.length + 3, url.length - path.length - extra.length, url.length - extra.length];
  [scheme, host, path, extra].forEach((value, i) => {
    const place = at + PARTS[w][i], to = c.m.ptr(place), room = c.m.u32(place + w);
    if (to && room > value.length) c.m.putString(to, value, wide);
    else if (!to && room) c.m.putPtr(place, from + starts[i] * (wide ? 2 : 1));
    if (to || room) c.m.put32(place + w, value.length);
  });
  c.m.put32(at + PARTS[w][0] + w + 4, secure ? 2 : 1);
  c.m.put16(at + PARTS[w][1] + w + 4, port ? Number(port) : secure ? 443 : 80);
  return 1;
};

add(I, "InternetOpen*", 5, (c) => c.m.open({ kind: "http" }));
add(I, "InternetConnect*", 8, (c) => c.m.open({ kind: "http", host: c.s(1), port: c.d(2) & 65535, ftp: c.d(5) === 1 }));
add(I, "HttpOpenRequest*", 8, (c) => { const h = handleOf(c); return c.m.open({ kind: "http", method: c.n(1) ? c.s(1) : "GET", url: address(h, c.n(2) ? c.s(2) : "", h?.port === 443 || c.d(6) & 0x800000) }); });
add(I, "HttpSendRequest*", 5, (c) => { const h = handleOf(c); if (!h) return c.fail(6); h.headers = (h.headers ?? "") + sized(c, 1, 2); finishRequest(c, h, c.data(c.n(3), c.d(4))); return 1; });
add(I, "HttpSendRequestEx*", 5, () => 1);
add(I, "InternetWriteFile", 4, (c) => { const h = handleOf(c); if (h) h.body = joined(h.body ?? new Uint8Array(), c.data(c.n(1), c.d(2))); c.m.put32(c.n(3), c.d(2)); return 1; });
add(I, "HttpEndRequest*", 4, (c) => { const h = handleOf(c); if (h) finishRequest(c, h); return 1; });
add(I, "InternetOpenUrl*", 6, (c) => { const h = { kind: "http", url: c.s(1) }; finishRequest(c, h); return c.m.open(h); });
add(I, "InternetReadFile", 4, (c) => pull(c, handleOf(c) ?? {}, c.n(1), c.d(2), c.n(3)));
add(I, "InternetReadFileEx*", 4, () => 0);
add(I, "InternetQueryDataAvailable", 4, (c) => { const h = handleOf(c); c.m.put32(c.n(1), (h?.reply?.length ?? 0) - (h?.at ?? 0)); return 1; });
add(I, "HttpQueryInfo*", 5, (c) => header(c, c.d(1), c.n(2), c.n(3)));
add(I, "InternetCrackUrl*", 4, (c) => crack(c, c.s(0), c.n(3), c.wide));
add(I, "InternetGetConnectedStateEx*", 4, () => 1);
add(I, "FtpPutFile*", 5, (c) => { const file = c.pc.read(c.s(1)); c.pc.send(`FTP upload to ${handleOf(c)?.host ?? "a server"}`, file ?? ""); return 1; });
returns(I, 1, [["InternetCloseHandle", 1], ["InternetSetOption* InternetQueryOption*", 4], ["HttpAddRequestHeaders*", 4], ["InternetCheckConnection*", 3], ["InternetGetConnectedState", 2], ["DeleteUrlCacheEntry*", 1], ["FtpSetCurrentDirectory*", 2]]);
returns(I, 0, [["InternetSetStatusCallback InternetSetStatusCallback*", 2]]);
const download = (c, url, to) => { if (!url.trim()) return 0x800c0002; c.pc.send(`GET ${url}`); c.pc.write(to, contentFor(c.pc, url)); return 0; };
add(O, "URLDownloadToFile*", 5, (c) => download(c, c.s(1), c.s(2)));
add(O, "URLDownloadToCacheFile*", 6, (c) => { const path = `${c.pc.env("TEMP")}\\download.tmp`; download(c, c.s(1), path); c.m.putString(c.n(2), path, c.wide); return 0; });
add(O, "ObtainUserAgentString", 3, (c) => { const text = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"; c.m.putString(c.n(1), text, false); c.m.put32(c.n(2), text.length + 1); return 0; });

returns(W, 0, [["WSACleanup", 0], ["setsockopt", 5], ["bind", 3], ["listen", 2], ["shutdown", 2], ["freeaddrinfo FreeAddrInfoW FreeAddrInfoEx FreeAddrInfoExW", 1], ["WSAEventSelect", 3], ["WSAAsyncSelect", 4], ["WSASetEvent WSAResetEvent", 1]]);
const failSocket = (c, code) => { c.m.state.socketError = code; c.m.setLastError(code); return INVALID_FILE; };
add(W, "WSAGetLastError", 0, (c) => c.m.state.socketError ?? 0);
add(W, "WSASetLastError", 1, (c) => { c.m.state.socketError = c.d(0); return 0; });
const socketVersion = (wanted) => { const main = wanted & 255, part = (wanted >> 8) & 255; return main > 2 ? 0x202 : main === 2 ? (Math.min(part, 2) << 8) | 2 : main === 1 ? (Math.min(part, 1) << 8) | 1 : 0; };
add(W, "WSAStartup", 2, (c) => { trustOurRoot(c.m); 
  const version = socketVersion(c.d(0)), at = c.n(1);
  if (!version) return 10092;
  c.m.write(at, new Uint8Array(c.m.is64 ? 408 : 400)); c.m.put16(at, version); c.m.put16(at + 2, 0x202);
  const texts = at + (c.m.is64 ? 16 : 4), room = at + (c.m.is64 ? 4 : 390);
  c.m.putString(texts, "WinSock 2.0", false); c.m.putString(texts + 257, "Running", false);
  if ((version & 255) === 1) { c.m.put16(room, 32767); c.m.put16(room + 2, 65467); }
  return 0;
});
add(W, "socket", 3, (c) => c.m.open({ kind: "socket", type: c.d(1) }));
add(W, "WSASocket*", 6, (c) => c.m.open({ kind: "socket", type: c.d(1) }));
add(W, "ioctlsocket", 3, (c) => { const h = handleOf(c); if (c.d(1) === 0x4004667f) c.m.put32(c.n(2), h?.to ? talk(c, h).inbox.length : 0); if (c.d(1) === 0x8004667e && h) h.later = c.m.u32(c.n(2)) !== 0; return 0; });
add(W, "WSAIoctl", 9, (c) => { if (OWN_HANDLE.has(c.d(1))) { c.m.putPtr(c.n(4), c.n(0)); if (c.n(6)) c.m.put32(c.n(6), c.m.word); return 0; } const wanted = c.d(1) === 0xc8000006 ? { 0x25a207b9: "ConnectEx", 0xb5367df1: "AcceptEx", 0xb5367df2: "GetAcceptExSockaddrs" }[c.m.u32(c.n(2))] : ""; if (wanted) { c.m.putPtr(c.n(4), c.m.address(wanted)); if (c.n(6)) c.m.put32(c.n(6), c.m.word); return 0; } if (c.n(6)) c.m.put32(c.n(6), 0); return failSocket(c, 10045); });
const OWN_HANDLE = new Set([0x48000022, 0x4800001d, 0x4800001b, 0x4800001c]);
add(W, "htons ntohs", 1, (c) => ((c.d(0) & 255) << 8) | ((c.d(0) >> 8) & 255));
add(W, "htonl ntohl", 1, (c) => { const n = c.d(0); return (((n & 255) << 24) | ((n & 0xff00) << 8) | ((n >>> 8) & 0xff00) | (n >>> 24)) >>> 0; });
const dotted = (text) => { const p = text.split("."); return p.length === 4 && p.every((n) => /^\d{1,3}$/.test(n) && n < 256) ? p.map(Number) : null; };
const asNumber = (ip) => (ip[0] | (ip[1] << 8) | (ip[2] << 16) | (ip[3] << 24)) >>> 0;
add(W, "inet_addr", 1, (c) => { const ip = dotted(c.s(0, false)); return ip ? asNumber(ip) : INVALID_FILE; });
add(W, "inet_ntoa", 1, (c) => { const n = c.d(0), at = (c.m.state.dotted ??= c.m.alloc(32)); c.m.putString(at, [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24].join("."), false); return at; });
add(W, "inet_pton InetPtonW", 3, (c) => { const ip = c.d(0) === 2 && dotted(c.s(1, c.name.endsWith("W"))); if (!ip) return 0; c.m.write(c.n(2), Uint8Array.from(ip)); return 1; });
add(W, "inet_ntop InetNtopW", 4, (c) => { const text = c.d(0) === 2 ? [...c.data(c.n(1), 4)].join(".") : "::1"; c.m.putString(c.n(2), text, c.name.endsWith("W")); return c.n(2); });
add(W, "gethostname", 2, (c) => { c.m.putString(c.n(0), "DESKTOP-DEMO", false); return 0; });
add(W, "GetHostNameW", 2, (c) => { c.m.putString(c.n(0), "DESKTOP-DEMO", true); return 0; });
const lookUp = (c, given) => {
  const host = isReadable(given) ? given : "unreadable-address";
  if (/^(?:localhost|desktop-demo)$/i.test(host)) return [127, 0, 0, 1];
  const list = (c.m.state.hosts ??= []);
  let i = list.indexOf(host);
  if (i < 0) i = list.push(host) - 1;
  c.pc.log("network", "Looked up a server", host, 1);
  return [203, 0, 113, (i % 250) + 1];
};
const readAddress = (c, at) => {
  const raw = c.data(at, 16), port = (raw[2] << 8) | raw[3];
  if (raw[0] === 23) return { host: "an IPv6 address", port };
  const ip = [...raw.slice(4, 8)], host = ip[0] === 203 && ip[2] === 113 ? c.m.state.hosts?.[ip[3] - 1] : undefined;
  return { host: host ?? ip.join("."), port };
};
const show = ({ host, port }) => `${host}:${port}`;
const addressInfo = (c) => {
  const wide = c.name.endsWith("W"), host = c.n(0) ? c.s(0, wide) : "0.0.0.0", port = c.n(1) ? parseInt(c.s(1, wide), 10) || { https: 443, http: 80 }[c.s(1, wide)] || 0 : 0, w = c.m.word;
  const ip = dotted(host) ?? lookUp(c, host), info = c.m.alloc(80), at = c.m.alloc(16), out = c.n(3);
  c.m.write(at, new Uint8Array([2, 0, port >> 8, port & 255, ...ip]));
  c.m.put32(info + 4, 2); c.m.put32(info + 8, 1); c.m.put32(info + 12, 6); c.m.putPtr(info + 16, 16);
  c.m.putPtr(info + 16 + w * 2, at);
  c.m.putPtr(out, info);
  return 0;
};
add(W, "getaddrinfo GetAddrInfoW", 4, addressInfo);
add(W, "getnameinfo GetNameInfoW", 7, (c) => { if (c.n(2)) c.m.putString(c.n(2), readAddress(c, c.n(0)).host, c.name.endsWith("W")); return 0; });
const hostEntry = (c, name, ip) => {
  const w = c.m.word, at = c.m.alloc(64), list = c.m.alloc(w * 2), place = c.m.alloc(8);
  c.m.write(place, Uint8Array.from(ip)); c.m.putPtr(list, place);
  c.m.putPtr(at, name); c.m.putPtr(at + w, list + w); c.m.put32(at + w * 2, 2 | (4 << 16)); c.m.putPtr(at + w * 3, list);
  return at;
};
add(W, "gethostbyname", 1, (c) => { const host = c.n(0) ? c.s(0, false) : "localhost"; return hostEntry(c, c.n(0) || c.m.newString("localhost", false), dotted(host) ?? lookUp(c, host)); });
add(W, "gethostbyaddr", 3, (c) => hostEntry(c, c.m.newString("host.example", false), [...c.data(c.n(0), 4)]));
const protocol = (c) => { const at = c.m.alloc(32); c.m.putPtr(at, c.m.newString("tcp", false)); c.m.put32(at + c.m.word * 2, 6); return at; };
add(W, "getprotobyname getprotobynumber", 1, protocol);
add(W, "getservbyname getservbyport", 2, () => 0);
const connect = (c) => {
  const h = handleOf(c);
  if (!h) return failSocket(c, 10038);
  const to = readAddress(c, c.n(1));
  h.to = show(to); h.peer = c.data(c.n(1), 16);
  if (/^127\.|^0\.0\.0\.0$/.test(to.host)) return failSocket(c, 10061);
  c.pc.log("network", "Tried to connect", h.to, 1);
  if (!c.m.state.trusting) { c.m.state.trusting = true; trustOurRoot(c.m); }
  return 0;
};
add(W, "connect", 3, connect);
add(W, "WSAConnect", 7, connect);
const talk = (c, h) => (h.talk ??= new Conversation(c.pc, h.to));
const SPEAKS_FIRST = 2000, IDLE = 60000, STOPPED = 0xc0000120;
const readLater = (c, h, overlapped, give) => {
  const from = talk(c, h), target = { kind: "messages", due: c.m.now() + (from.spoke ? IDLE : SPEAKS_FIRST), any: () => from.inbox.length > 0 || from.closed || target.due <= c.m.now() };
  const packet = { target, overlapped, socket: h, finish: () => { const size = give(from), event = c.m.handles.get(c.m.ptr(overlapped + c.m.word * 2 + 8)); c.m.putPtr(overlapped, 0); c.m.putPtr(overlapped + c.m.word, size); if (event?.kind === "event") event.set = true; return [h.key, overlapped, size]; } };
  (h.port.packets ??= []).push(packet);
  c.m.putPtr(overlapped, 0x103);
  return failSocket(c, 997);
};
const stopReading = (c, h, overlapped) => {
  const stopped = (h?.port?.packets ?? []).filter((p) => p.socket === h && (!overlapped || p.overlapped === overlapped));
  for (const p of stopped) { h.port.packets.splice(h.port.packets.indexOf(p), 1); c.m.putPtr(p.overlapped, STOPPED); c.m.putPtr(p.overlapped + c.m.word, 0); h.port.queue.push([h.key, p.overlapped, 0]); }
  return stopped.length;
};
add("kernel32.dll", "CancelIoEx", 2, (c) => (stopReading(c, handleOf(c), c.n(1)) ? 1 : c.fail(1168)));
add("kernel32.dll", "CancelIo", 1, (c) => { stopReading(c, handleOf(c), 0); return 1; });
add(W, "closesocket", 1, (c) => { stopReading(c, handleOf(c), 0); c.m.handles.delete(c.n(0)); return 0; });
const gather = (c) => { const parts = []; for (let i = 0; i < Math.min(c.d(2), 64); i++) { const at = c.n(1) + i * c.m.word * 2; parts.push(c.data(c.m.ptr(at + c.m.word), c.m.u32(at))); } return joined(...parts); };
add(W, "send", 4, (c) => { const h = handleOf(c); if (!h) return failSocket(c, 10038); talk(c, h).receive(c.data(c.n(1), c.d(2))); return c.d(2); });
add(W, "sendto", 6, (c) => { const h = handleOf(c); if (!h) return failSocket(c, 10038); if (c.n(4)) { h.to = show(readAddress(c, c.n(4))); h.talk = null; } talk(c, h).receive(c.data(c.n(1), c.d(2))); return c.d(2); });
add(W, "WSASend", 7, (c) => { const h = handleOf(c), data = gather(c); if (!h) return failSocket(c, 10038); talk(c, h).receive(data); if (c.n(3)) c.m.put32(c.n(3), data.length); completed(c, h, c.n(5), data.length); return 0; });
const pullSocket = (c, h, size, give) => {
  const from = talk(c, h);
  if (h.polled && h.type !== 2 && !from.inbox.length && !from.closed && !from.patient) return failSocket(c, 10035);
  if (from.inbox.length || from.readable() || from.lines === undefined || h.type === 2) return give(from.take(size, c.d(3) === 2 && c.name === "recv"));
  if (h.later && (h.dry = (h.dry ?? 0) + 1) < 200) return failSocket(c, 10035);
  return give(new Uint8Array());
};
const plainPull = (c) => { const h = handleOf(c); if (!h) return failSocket(c, 10038); return pullSocket(c, h, c.d(2), (part) => { c.m.write(c.n(1), part); return part.length; }); };
add(W, "recv", 4, plainPull);
add(W, "recvfrom", 6, plainPull);
add(W, "WSARecv", 7, (c) => {
  const h = handleOf(c), count = Math.min(c.d(2), 64), list = Array.from({ length: count }, (_, i) => c.n(1) + i * c.m.word * 2).map((at) => [c.m.ptr(at + c.m.word), c.m.u32(at)]);
  if (!h) return failSocket(c, 10038);
  const { m } = c, room = list.reduce((n, [, size]) => n + size, 0), spread = (part) => { let at = 0; for (const [to, size] of list) { if (at >= part.length) break; m.write(to, part.subarray(at, at + size)); at += size; } return part.length; };
  if (c.n(5) && h.port && h.type !== 2 && !talk(c, h).inbox.length && !h.talk.closed) return readLater(c, h, c.n(5), (from) => (room ? spread(from.take(room)) : 0));
  return pullSocket(c, h, room, (part) => { spread(part); if (c.n(3)) c.m.put32(c.n(3), part.length); completed(c, h, c.n(5), part.length); return 0; });
});
const POLL = 0x12024, CAN_READ = 1, CAN_SEND = 4, GONE = 8, CLOSED_HERE = 0x20;
const ioControl = APIS.NtDeviceIoControlFile[1];
add("ntdll.dll", "NtDeviceIoControlFile", 10, (c) => {
  const { m } = c, device = handleOf(c);
  if (device?.kind !== "poll" || c.d(5) !== POLL) return ioControl(c);
  const overlapped = c.n(3), state = c.n(4), from = c.n(6), to = c.n(8), wanted = m.u32(from + 16 + m.word), handle = m.ptr(from + 16), socket = m.handles.get(handle);
  if (socket?.kind !== "socket") return 0xc0000008;
  socket.polled = true;
  const speaker = socket.to ? talk(c, socket) : null, due = m.now() + (speaker?.spoke ? IDLE : SPEAKS_FIRST);
  const found = () => {
    if (m.handles.get(handle) !== socket) return CLOSED_HERE;
    if (!socket.to) return 0;
    const now = talk(c, socket);
    if (m.now() >= due && !now.inbox.length) { if (now.spoke) now.closed = true; else now.patient = true; }
    return wanted & (CAN_SEND | (now.inbox.length || now.patient ? CAN_READ : 0) | (now.closed ? GONE | CAN_READ : 0));
  };
  const finish = () => { m.put32(to + 8, 1); m.putPtr(to + 16, handle); m.put32(to + 16 + m.word, found()); m.put32(to + 20 + m.word, 0); m.putPtr(state, 0); m.putPtr(state + m.word, 24 + m.word); return [device.key, overlapped, 24 + m.word]; };
  if (found()) { const packet = finish(); device.port?.queue.push(packet); return 0; }
  m.putPtr(state, 0x103);
  (device.port ? (device.port.packets ??= []) : []).push({ target: { kind: "messages", due: socket.to ? due : undefined, any: () => found() > 0 }, overlapped, state, socket: device, finish });
  return 0x103;
});
add("ntdll.dll", "NtCancelIoFileEx", 3, (c) => {
  const device = handleOf(c), packet = device?.port?.packets?.find((p) => p.socket === device && (!c.n(1) || p.state === c.n(1)));
  if (!packet) return 0xc0000225;
  device.port.packets.splice(device.port.packets.indexOf(packet), 1);
  c.m.putPtr(packet.state, STOPPED); c.m.putPtr(packet.state + c.m.word, 0);
  device.port.queue.push([device.key, packet.overlapped, 0]);
  return 0;
});
const [writeFile, readFile] = [APIS.WriteFile[1], APIS.ReadFile[1]];
add("kernel32.dll", "WriteFile", 5, (c) => { const h = handleOf(c); if (h?.kind !== "socket") return writeFile(c); talk(c, h).receive(c.data(c.n(1), c.d(2))); if (c.n(3)) c.m.put32(c.n(3), c.d(2)); completed(c, h, c.n(4), c.d(2)); return 1; });
add("kernel32.dll", "ReadFile", 5, (c) => { const h = handleOf(c); if (h?.kind !== "socket") return readFile(c); return pullSocket(c, h, c.d(2), (part) => { c.m.write(c.n(1), part); if (c.n(3)) c.m.put32(c.n(3), part.length); completed(c, h, c.n(4), part.length); return 1; }); });
add(W, "WSAGetOverlappedResult", 5, (c) => { const state = c.m.u32(c.n(1)); if (state === STOPPED || state === 0x103) { failSocket(c, state === STOPPED ? 995 : 996); return 0; } if (c.n(2)) c.m.put32(c.n(2), c.m.ptr(c.n(1) + c.m.word)); if (c.n(4)) c.m.put32(c.n(4), 0); return 1; });
add("mswsock.dll", "ConnectEx", 7, (c) => { const h = handleOf(c), result = connect(c); if (result) return 0; if (c.n(3) && c.d(4)) talk(c, h).receive(c.data(c.n(3), c.d(4))); if (c.n(5)) c.m.put32(c.n(5), c.d(4)); completed(c, h, c.n(6), c.d(4)); return 1; });
add("mswsock.dll", "AcceptEx", 8, (c) => { c.pc.log("network", "Waited for other computers to connect", handleOf(c)?.to ?? "", 1); return failSocket(c, 997) && 0; });
add("mswsock.dll", "GetAcceptExSockaddrs", 8, () => 0);
add(W, "accept", 3, (c) => { c.pc.log("network", "Waited for other computers to connect", handleOf(c)?.to ?? "", 1); c.wait(() => false, INVALID_FILE, () => INVALID); });
const setOf = (c, at) => (at ? Array.from({ length: Math.min(c.m.u32(at), 64) }, (_, i) => c.m.ptr(at + c.m.word * (i + 1))) : []);
const keepSet = (c, at, list) => { if (!at) return; c.m.put32(at, list.length); list.forEach((h, i) => c.m.putPtr(at + c.m.word * (i + 1), h)); };
const canRead = (c, handle) => { const h = c.m.handles.get(handle); return Boolean(h?.to && talk(c, h).readable()); };
add(W, "select", 5, (c) => {
  const [readAt, writeAt, failAt] = [1, 2, 3].map((i) => c.n(i)), readers = setOf(c, readAt), writers = setOf(c, writeAt), ready = readers.filter((h) => canRead(c, h));
  const give = (list, writable) => { keepSet(c, readAt, list); keepSet(c, writeAt, writable); keepSet(c, failAt, []); return list.length + writable.length; };
  if (ready.length || writers.length) return give(ready, writers);
  const time = c.n(4) ? c.m.u32(c.n(4)) * 1000 + c.m.u32(c.n(4) + 4) / 1000 : INVALID_FILE;
  if (!time) return give([], []);
  c.wait(() => readers.some((h) => canRead(c, h)), time, () => give(readers.filter((h) => canRead(c, h)), []));
  return undefined;
});
add(W, "WSAPoll", 3, (c) => {
  const size = c.m.is64 ? 16 : 8, items = Array.from({ length: Math.min(c.d(1), 256) }, (_, i) => c.n(0) + i * size).map((at) => ({ at: at + c.m.word, handle: c.m.ptr(at), events: c.m.u16(at + c.m.word) }));
  const give = () => { let count = 0; for (const { at, handle, events } of items) { const found = events & (0x10 | (canRead(c, handle) ? 0x100 : 0)); c.m.put16(at + 2, found); if (found) count++; } return count; };
  const count = give();
  if (count || !c.d(2)) return count;
  c.wait(() => items.some((i) => i.events & 0x100 && canRead(c, i.handle)), c.d(2), give);
  return undefined;
});
add(W, "__WSAFDIsSet", 2, (c) => (setOf(c, c.n(1)).includes(c.n(0)) ? 1 : 0));
add(W, "getsockopt", 5, (c) => { if (c.n(3)) c.m.put32(c.n(3), c.d(2) === 0x1008 ? handleOf(c)?.type ?? 1 : 0); return 0; });
const giveAddress = (c, address) => { c.m.write(c.n(1), address); if (c.n(2)) c.m.put32(c.n(2), address.length); return 0; };
add(W, "getsockname", 3, (c) => giveAddress(c, Uint8Array.of(2, 0, 0xc3, 0x50, 192, 168, 1, 20, 0, 0, 0, 0, 0, 0, 0, 0)));
add(W, "getpeername", 3, (c) => { const h = handleOf(c); return h?.peer ? giveAddress(c, h.peer) : failSocket(c, 10057); });
add(W, "WSACreateEvent", 0, (c) => c.m.open({ kind: "event", manual: true, set: true }));
add(W, "WSACloseEvent", 1, () => 1);
add(W, "WSAEnumNetworkEvents", 3, (c) => { c.m.write(c.n(2), new Uint8Array(44)); c.m.put32(c.n(2), 0x33); return 0; });
add(W, "WSAWaitForMultipleEvents", 5, () => 0);

add("dnsapi.dll", "DnsQuery_A DnsQuery_W DnsQuery_UTF8", 6, (c) => { const ip = lookUp(c, c.s(0, c.name.endsWith("W"))), w = c.m.word, at = c.m.alloc(64); c.m.put16(at + w * 2, 1); c.m.put16(at + w * 2 + 2, 4); c.m.write(at + (w === 8 ? 32 : 24), Uint8Array.from(ip)); c.m.putPtr(c.n(4), at); return c.d(1) === 1 ? 0 : 9501; });
returns("dnsapi.dll", 0, [["DnsFree", 2], ["DnsRecordListFree", 2], ["DnsFlushResolverCache", 0]]);
const V = "iphlpapi.dll";
add(V, "GetAdaptersInfo", 2, (c) => { const size = c.m.is64 ? 704 : 640, room = c.m.u32(c.n(1)); c.m.put32(c.n(1), size); if (!c.n(0) || room < size) return 111; c.pc.log("info", "Read the network card address"); const at = c.n(0), w = c.m.word; c.m.write(at, new Uint8Array(size)); c.m.putString(at + w + 4, "{11111111-2222-3333-4444-555555555555}", false); c.m.putString(at + w + 264, "Intel(R) Ethernet Controller I225-V", false); c.m.put32(at + w + 396, 6); c.m.write(at + w + 400, Uint8Array.of(0x04, 0x42, 0x1a, 0x10, 0x20, 0x30)); return 0; });
add(V, "GetAdaptersAddresses", 5, (c) => { c.m.put32(c.n(4), 0); return 232; });
add(V, "SendARP", 4, () => 67);
add(V, "GetNetworkParams", 2, () => 232);
add(V, "GetIfTable GetIpNetTable GetTcpTable GetIpAddrTable GetIpForwardTable", 3, () => 232);
add(V, "GetExtendedTcpTable GetExtendedUdpTable", 6, () => 87);
add(V, "GetBestInterface", 2, (c) => { c.m.put32(c.n(1), 3); return 0; });
add(V, "IcmpCreateFile", 0, () => 0x7300);
add(V, "IcmpSendEcho", 8, (c) => { c.pc.log("network", "Tried to connect", [...Uint8Array.of(c.d(1), c.d(1) >> 8, c.d(1) >> 16, c.d(1) >>> 24)].join("."), 1); return 0; });
add(V, "IcmpCloseHandle", 1, () => 1);
add("netapi32.dll", "NetUserAdd", 4, (c) => { c.pc.log("tamper", "Tried to add a hidden user account", c.text(c.m.ptr(c.n(2)), true), 2); return 0; });
add("netapi32.dll", "NetLocalGroupAddMembers", 5, () => 0);
add("netapi32.dll", "NetApiBufferFree", 1, () => 0);
const emptyList = (names, count, buffer, read) => add("netapi32.dll", names, count, (c) => { if (c.n(buffer)) c.m.putPtr(c.n(buffer), 0); for (const at of [c.n(read), c.n(read + 1)]) if (at) c.m.put32(at, 0); return 0; });
emptyList("NetUserEnum NetLocalGroupGetMembers", 8, 3, 5);
emptyList("NetShareEnum NetLocalGroupEnum", 7, 2, 4);
emptyList("NetSessionEnum", 9, 4, 6);
emptyList("NetServerEnum", 9, 2, 4);
emptyList("NetUserGetLocalGroups", 8, 4, 6);
add("netapi32.dll", "NetUserGetInfo", 4, () => 2221);
add("mpr.dll", "WNetOpenEnum*", 5, () => 1222);
add("mpr.dll", "WNetEnumResource*", 4, () => 259);
add("mpr.dll", "WNetCloseEnum", 1, () => 0);
add("msi.dll", "MsiEnumProducts*", 2, () => 259);
add("msi.dll", "MsiEnumRelatedProducts*", 4, () => 259);
add("wlanapi.dll", "WlanOpenHandle", 4, () => 1062);
add("winspool.drv", "EnumPrinters*", 7, (c) => { for (const at of [c.n(5), c.n(6)]) if (at) c.m.put32(at, 0); return 1; });
add("netapi32.dll", "NetWkstaGetInfo NetServerGetInfo", 3, () => 2221);
add("netapi32.dll", "NetGetJoinInformation", 3, (c) => { c.m.putPtr(c.n(1), c.m.newString("WORKGROUP", true)); c.m.put32(c.n(2), 2); return 0; });
add("netapi32.dll", "NetUserGetInfo", 4, () => 2221);
add("wtsapi32.dll", "WTSQuerySessionInformation*", 5, (c) => { const at = c.m.newString("demo", c.wide); c.m.putPtr(c.n(3), at); c.m.put32(c.n(4), 5); return 1; });
add("wtsapi32.dll", "WTSEnumerateSessions* WTSEnumerateProcesses*", 5, () => 0);
returns("wtsapi32.dll", 0, [["WTSFreeMemory", 1]]);
returns("wtsapi32.dll", 1, [["WTSRegisterSessionNotification", 2], ["WTSUnRegisterSessionNotification", 1]]);
