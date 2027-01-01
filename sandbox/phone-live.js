const POLLING = /[?&]EIO=([34])\b/;
const PING = 25000;
const SESSION = "sample000001";

const framed = (version, packets) => (version === "3" ? packets.map((packet) => `${packet.length}:${packet}`).join("") : packets.join("\u001e"));

function sessionOf(world, method, url) {
  const version = POLLING.exec(url)?.[1];
  if (!version || !/[?&]transport=polling\b/.test(url)) return null;
  const sid = /[?&]sid=([^&#]+)/.exec(url)?.[1] ?? "";
  return { version, sid, place: `${url.split("?")[0]} ${sid}`, method, sessions: world.sessions ??= new Map() };
}

export function waitsFor(world, method, url) {
  const live = sessionOf(world, method, url);
  return live && method === "GET" && live.sessions.get(live.place) > 0 ? PING : 0;
}

export function liveReply(world, method, url) {
  const live = sessionOf(world, method, url);
  if (!live) return null;
  const { version, sid, place, sessions } = live;
  if (method !== "GET") return "ok";
  if (!sessions.has(place)) {
    sessions.set(`${url.split("?")[0]} ${SESSION}`, 0);
    return framed(version, [`0{"sid":"${SESSION}","upgrades":[],"pingInterval":${PING},"pingTimeout":${PING * 2},"maxPayload":1000000}`]);
  }
  const count = sessions.get(place);
  sessions.set(place, count + 1);
  if (count) return framed(version, [version === "3" ? "3" : "2"]);
  return framed(version, [version === "3" ? "40" : `40{"sid":"${sid}"}`]);
}
