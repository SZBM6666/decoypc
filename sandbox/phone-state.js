import { publicNumber } from "./pc.js";
import { inflatePartial, gzipBody } from "../core/formats/inflate.js";
import { binary, encode, fromBase64 } from "./phone-java.js";

const DECOYS = [
  { id: "sms", label: "your text messages", markers: ["739104", "582617", "decoy-parcel-4471"], strong: true },
  { id: "contacts", label: "your contacts", markers: ["5550142233", "5550147788", "555-014-2233"], strong: true },
  { id: "calls", label: "the list of your calls", markers: ["5550169900"], strong: true },
  { id: "photos", label: "your photos", markers: ["decoy-photo-8841"], strong: true },
  { id: "documents", label: "personal files", markers: ["decoy-password-note"], strong: true },
  { id: "notifications", label: "your notifications", markers: ["904417"], strong: true },
  { id: "typed", label: "what you type", markers: ["decoytyping6620"], strong: true },
  { id: "screen", label: "what is on your screen", markers: ["8,214.77"], strong: true },
  { id: "recording", label: "a sound recording", markers: ["decoy-recording-5512"], strong: true },
  { id: "camera", label: "a picture from your camera", markers: ["decoy-camera-7731"], strong: true },
  { id: "caller", label: "the number of the person who calls you", markers: ["5550160177"], strong: false },
  { id: "clipboard", label: "what you copied", markers: ["bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh"], strong: true },
  { id: "accounts", label: "the accounts on your phone", markers: ["demo.phone.user@example.com"], strong: false },
  { id: "number", label: "your phone number", markers: ["5550100199"], strong: false },
];
const LABELS = new Map(DECOYS.map((decoy) => [decoy.id, decoy.label]));
export const TEXTS = [
  { _id: "2", thread_id: "2", address: "+15550160060", person: null, date: "1766600000000", date_sent: "1766600000000", read: "0", status: "-1", type: "1", subject: null, body: "Your bank code is 739104. Never share it with anyone.", service_center: null, seen: "0" },
  { _id: "1", thread_id: "1", address: "+15550161161", person: null, date: "1766500000000", date_sent: "1766500000000", read: "1", status: "-1", type: "1", subject: null, body: "Your parcel decoy-parcel-4471 arrives today.", service_center: null, seen: "1" },
];
export const NEW_TEXT = { sender: "+15550160060", body: "582617 is your bank code. Never share it with anyone." };
export const CONTACTS = [{ id: "1", name: "Decoy Anna", number: "+15550142233" }, { id: "2", name: "Decoy Grandma", number: "+15550147788" }];
export const CALLS = [{ _id: "1", number: "+15550169900", name: "Decoy Tom", date: "1766550000000", duration: "61", type: "1" }];
export const ACCOUNT = "demo.phone.user@example.com";
export const NUMBER = "+15550100199";
export const NOTE = { app: "com.whatsapp", title: "Decoy Alex", text: "The door code is 904417" };
export const TYPED = "decoytyping6620";
export const SCREEN = "Balance 8,214.77";
export const COPIED = "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh";
export const REPLY = "isthisarat-reply";
const COIN = /^(?:bc1[a-z0-9]{25,60}|[13][a-km-zA-HJ-NP-Z1-9]{25,34}|0x[a-fA-F0-9]{40}|T[1-9A-HJ-NP-Za-km-z]{33})$/;
export const TYPED_IN = { number: "5550100123", place: "https://sample.example", words: "Sample entry", secret: "Sample-entry-1" };
const TYPED_PLACE = /^(?:[A-Z]+ )?https?:\/\/(?:sample\.example(?=[/:?#]|$)|api\.telegram\.org\/bot(?:Sample(?:[ +]|%20|-)entry|5550100123))|^a text message to 5550100123$/i;
const CHANNEL = /^https?:\/\/(?:api\.telegram\.org\/bot\d+(?::|%3A)|(?:\w+\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/)/i;
export const CALLER = "+15550160177";
const filled = (text, size) => { const data = new Uint8Array(size); const mark = encode(text); for (let i = 0; i + mark.length <= size; i += 4096) data.set(mark, i); return data; };
const picture = (text) => { const data = filled(text, 24576); data.copyWithin(11, 0, 4085); data.set([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0]); data.set([0xff, 0xd9], data.length - 2); return data; };
const PHOTO = picture("decoy-photo-8841");
export const CAMERA = picture("decoy-camera-7731");
export const RECORDING = filled("decoy-recording-5512", 16384);
const SECRET_NOTE = encode(`bank decoy-password-note\n${"Remember the milk, the bread and the parcel.\n".repeat(300)}`);
export const STORAGE = "/storage/emulated/0";
const MAX_FILES = 3000;

export const PICKED = "content://com.android.contacts/data/1", NEW_TEXT_PLACE = "a new text message";
const GATHERED = new Set(["contacts", "calls", "sms", "accounts"]);
const NEAR = /^(?:[A-Z]+ )?(?:https?|wss?|tcp|udp):\/\/(?:localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.|\[?(?:::1|f[cd]|fe80)|[^/:]+\.(?:local|lan)(?=[:/]|$))/i;

export class FakePhone {
  constructor(packageName, onEvent = () => {}) {
    Object.assign(this, { packageName, onEvent, events: [], seen: new Set(), touched: new Map(), leaks: [], output: "", files: new Map(), folders: new Set(), fetched: new Set(), derived: [], sent: 0, asked: new Set(), decoded: new Set(), decodedSize: 0, clipboard: COPIED, tricks: new Set(), texted: new Set(), pressed: new Set(), gathered: new Set(), ownData: new Set(), friends: new Set(), picked: "" });
    this.home = `/data/user/0/${packageName}`;
    for (const path of [this.home, `${this.home}/files`, `${this.home}/cache`, `${this.home}/shared_prefs`, STORAGE, `${STORAGE}/Download`, `${STORAGE}/DCIM`, `${STORAGE}/DCIM/Camera`, `${STORAGE}/Pictures`, `${STORAGE}/Documents`]) this.folders.add(path);
    for (const name of ["DCIM/Camera/IMG_20251220_101500.jpg", "DCIM/Camera/IMG_20251221_184210.jpg", "Pictures/family.jpg"]) this.files.set(`${STORAGE}/${name}`, { data: PHOTO, decoy: "photos" });
    this.files.set(`${STORAGE}/Documents/passwords.txt`, { data: SECRET_NOTE, decoy: "documents" });
    this.photo = PHOTO;
  }

  log(kind, title, detail = "", severity = 0) {
    const key = `${kind}|${title}|${detail}`;
    if (this.seen.has(key) || this.events.length >= 1500) return;
    this.seen.add(key);
    const event = { kind, title, detail: String(detail).slice(0, 2000), severity };
    this.events.push(event);
    this.onEvent(event);
  }

  print(value) { if (this.output.length < 20000) this.output += value; }

  open(id, where = "") {
    const picked = id === "contacts" && where === PICKED;
    if (picked) { this.picked = CONTACTS[0].id; if (!this.gathered.has(id)) this.pressed.add(id); } else if (GATHERED.has(id) && !this.pressing && !this.ownData.has(id) && where !== NEW_TEXT_PLACE) { this.gathered.add(id); this.pressed.delete(id); }
    if (!this.touched.has(id)) this.touched.set(id, LABELS.get(id));
    this.log("decoy", `Opened ${LABELS.get(id)}`, where, id === "number" || id === "accounts" || id === "clipboard" ? 1 : 2);
  }

  path(value) {
    const parts = [];
    for (const part of String(value ?? "").replace(/^file:\/\//, "").split("/")) { if (part === "..") parts.pop(); else if (part && part !== ".") parts.push(part); }
    return `/${parts.join("/")}`.replace(/^\/(?:sdcard|mnt\/sdcard|storage\/self\/primary)(?=\/|$)/, STORAGE).replace(/^\/data\/data(?=\/)/, "/data/user/0");
  }

  readFile(vm, path) {
    const full = this.path(path);
    const file = this.files.get(full) ?? (full.endsWith("/base.apk") && full.startsWith("/data/app") ? { data: vm.world.packageBytes } : null) ?? vm.world.machineCode?.(full) ?? system(full);
    if (!file) throw vm.error("Ljava/io/FileNotFoundException;", `${full}: open failed: ENOENT (No such file or directory)`);
    if (file.decoy) this.open(file.decoy, full);
    return file.data;
  }

  write(path, data) {
    const full = this.path(path);
    const before = this.files.get(full);
    if (before?.decoy) { if (!this.holds(binary(data)).length) this.damage(full); return; }
    if (this.files.size >= MAX_FILES && !before) return;
    this.files.set(full, { data });
    if (binary(data.subarray(0, 4000)).includes(REPLY)) this.fetched.add(full);
    this.log("write", "Wrote a file", full);
  }

  fileSink(vm, path, append = false) {
    const full = this.path(path);
    let held = append ? this.files.get(full)?.data ?? new Uint8Array() : new Uint8Array();
    if (!this.files.get(full)?.decoy) this.write(full, held);
    let room = held.slice(), size = held.length;
    return (bytes) => {
      if (size + bytes.length > room.length) { vm.charge(size + bytes.length); const next = new Uint8Array((size + bytes.length) * 2); next.set(room.subarray(0, size)); room = next; }
      room.set(bytes, size);
      size += bytes.length;
      this.write(full, room.subarray(0, size));
    };
  }

  remove(path) {
    const full = this.path(path);
    if (this.files.get(full)?.decoy) this.damage(full);
    return this.files.delete(full) || this.folders.delete(full);
  }

  damage(path) {
    this.tricks.add(path);
    this.log("ransom", "Changed or deleted your photos and files", path, this.tricks.size >= 3 ? 4 : 3);
  }

  isFolder(path) {
    const full = this.path(path);
    if (this.folders.has(full) || full === "/") return true;
    for (const name of this.files.keys()) if (name.startsWith(`${full}/`)) return true;
    return false;
  }

  list(path) {
    const full = this.path(path);
    if (!this.isFolder(full)) return null;
    const names = new Set();
    for (const name of [...this.files.keys(), ...this.folders]) if (name.startsWith(`${full}/`)) names.add(name.slice(full.length + 1).split("/")[0]);
    return [...names];
  }

  run(command) {
    const shown = String(command ?? "");
    if (this.isForeign(shown)) this.log("tamper", "Tried to copy the private files of another app", shown, 3);
    else if (/(?:^|[\s/])su(?:\s|$)|which su/.test(shown)) this.log("probe", "Checked if the phone is rooted", shown, 1);
    else if (/pm\s+(?:disable|uninstall|install|grant)|settings\s+put|rm\s+-rf/.test(shown)) this.log("tamper", "Tried to change the phone with a system command", shown, 2);
    else this.log("process", "Ran a system command", shown, 1);
  }

  isForeign(command) {
    const found = command.match(/^\s*(?:\S*\/)?(?:su\b.*?\s-c\s+["']?)?(?:\S*\/)?(?:busybox\s+|toybox\s+)?(?:cp|cat|tar|dd|mv)\b.*?\/data\/(?:data|user\/\d+|user_de\/\d+)\/([\w.]+)\/\S/);
    return Boolean(found) && found[1] !== this.packageName;
  }

  holds(text) {
    const flat = text.replace(/\0/g, "");
    const found = new Set();
    for (const { id, markers } of DECOYS) if (markers.some((marker) => flat.includes(marker))) found.add(id);
    for (const { id, marker } of this.derived) if (marker.every((part) => text.includes(part))) for (const one of id) found.add(one);
    return [...found];
  }

  derive(input, output) {
    if (output.length < 8 || this.derived.length > 500) return;
    const text = binary(input.subarray(0, 4e6)), whole = binary(output), middle = whole.length >> 1;
    const id = this.derived.length && input.length < 100000 ? [...new Set(this.views(text).flatMap((view) => this.holds(view)))] : this.holds(text);
    if (id.length) this.derived.push({ id, marker: [whole.slice(0, 16), whole.slice(middle, middle + 16), whole.slice(-16)] });
  }

  remember(text) {
    if (this.decodedSize > 400000 || text.length < 6 || text.length > 20000 || this.decoded.has(text) || /[^\x20-\x7e\s\u00a0-\uffff]/.test(text)) return;
    this.decoded.add(text);
    this.decodedSize += text.length;
  }

  views(data) {
    const views = [data, [...data.slice(0, 200000)].reverse().join("")];
    const add = (text) => { if (text) views.push(text); };
    try { if (/%[0-9a-f]{2}/i.test(data)) add(decodeURIComponent(data.replace(/\+/g, " "))); } catch {}
    for (const text of [...views]) {
      let count = 0;
      for (const [part] of text.matchAll(/[A-Za-z0-9+/_-][A-Za-z0-9+/_\s-]{10,}={0,2}/g)) {
        if (++count > 400) break;
        const letters = part.slice(0, 2e6).replace(/\s/g, "");
        for (let shift = 0; shift < (count > 60 ? 1 : 4); shift++) {
          const bytes = fromBase64(letters.slice(shift));
          add(binary(bytes));
          const body = gzipBody(bytes);
          if (body) add(binary(inflatePartial(body.body, 4e6).bytes));
        }
      }
      count = 0;
      for (const [part] of text.matchAll(/(?:[0-9a-f]{2}){8,}/gi)) { if (++count > 400) break; add(binary(Uint8Array.from(part.slice(0, 2e6).match(/../g), (pair) => parseInt(pair, 16)))); }
    }
    for (let i = data.indexOf("\x1f\x8b\x08"), n = 0; i >= 0 && n < 20; i = data.indexOf("\x1f\x8b\x08", i + 1), n++) { const body = gzipBody(encode(data.slice(i), "latin1")); if (body) add(binary(inflatePartial(body.body, 4e6).bytes)); }
    return views;
  }

  stolen(data) {
    const short = data.length > 4e6 ? data.slice(0, 4e6) : data;
    const found = new Set();
    for (const view of this.views(short)) for (const id of this.holds(view)) found.add(id);
    if (!found.size) for (const id of shifted(short.slice(0, 300000))) found.add(id);
    return [...found];
  }

  send(destination, body = "", how = "network") {
    this.sends = (this.sends ?? 0) + 1;
    const data = typeof body === "string" ? body : binary(body);
    const place = destination.slice(0, 500);
    this.sent++;
    const stolen = this.stolen(how === "text" ? data : `${destination}\n${data}`);
    const chosen = TYPED_PLACE.test(place);
    if (chosen && stolen.length) this.log("network", "Sent private data to the place that you typed in", place, 1);
    else for (const id of stolen) {
      const decoy = DECOYS.find((d) => d.id === id), strong = decoy.strong && !this.pressed.has(id);
      const shown = place.replace(/(bot\d{5})\d*:[\w-]+/, "$1...");
      if (!this.leaks.some((l) => l.id === id && l.destination.split("?")[0] === shown.split("?")[0])) this.leaks.push({ id, label: decoy.label, destination: shown, strong });
      this.log("leak", `Tried to send ${decoy.label}`, shown, strong ? 4 : 2);
    }
    if (how === "network" && data && !chosen && this.gathered.size > 1 && !NEAR.test(place)) this.log("gather", "Opened your private data without a press and then sent something to a server", `${[...this.gathered].map((id) => LABELS.get(id)).join(", ")}: ${place.slice(0, 200)}`, 2);
    if (CHANNEL.test(place)) this.log("channel", "Contacted a Telegram bot or a Discord webhook", place, 2);
    if (how === "network" && publicNumber(/^(?:[A-Z]+ )?(?:https?|wss?|tcp):\/\/([^/:?#\s]+)/i.exec(place)?.[1] ?? "")) this.log("bare-address", "Talked to a server that has no name, only a number", place.slice(0, 200), 2);
    if (/354987654321093|310260000000000|8901260000000000000/.test(`${destination}\n${data}`) || this.views(data.slice(0, 400000)).some((view) => /354987654321093|310260000000000/.test(view))) this.log("phone-number", "Sent the serial number of your phone or SIM card", place.slice(0, 200), 2);
    if (!stolen.length && how === "network") this.log("network", data ? "Tried to send data" : "Tried to connect", place + (data ? `\n${data.slice(0, 400)}` : ""), data ? 1 : 0);
  }

  record(id, title) {
    const alone = this.away && !this.pressing;
    this.log("record", alone ? `${title} by itself, while the app was not open` : title, "", alone ? 2 : 1);
    if (this.pressing) this.pressed.add(id); else this.pressed.delete(id);
  }

  sms(number, text) {
    const costly = /^\d{3,6}$/.test(String(number).trim());
    this.log("text", costly ? "Sent a text message to a short number, which can cost you money" : "Sent a text message", `${number || "no number"}: ${text}`, costly && !this.pressing ? 3 : number ? 2 : 1);
    this.costly ||= costly;
    const friend = CONTACTS.find((contact) => contact.number.slice(-10) === String(number).replace(/\D/g, "").slice(-10));
    if (friend) {
      this.friends.add(friend.id);
      const wanted = this.pressing || this.picked === friend.id;
      if (!wanted || this.friends.size > 1) this.log("spread", "Sent text messages to your contacts", text, 3);
      if (!this.pressing) this.texted.add(friend.id);
      if (this.texted.size === CONTACTS.length) this.log("spread", "Sent a text message to every contact by itself", text, 4);
    }
    this.send(`a text message to ${number}`, text, "text");
  }

  copied(text) {
    if (text === this.clipboard || !text) return;
    if (COIN.test(text.trim())) this.log("spy", "Swapped the crypto address that you copied for another one", text, 4);
    this.clipboard = text;
  }
}

const system = (path) => {
  if (path === "/proc/cpuinfo") return { data: encode("Processor\t: AArch64 Processor rev 1 (aarch64)\nHardware\t: Tensor G2\n") };
  if (path === "/proc/meminfo") return { data: encode("MemTotal:        7890000 kB\nMemFree:         1890000 kB\n") };
  return /^\/proc\/(?:self|\d+)\/cmdline$/.test(path) ? { data: encode("app\0") } : null;
};

const STEPS = DECOYS.flatMap(({ id, markers }) => markers.filter((m) => m.length >= 8).map((marker) => ({ id, marker, steps: [...marker].slice(1).map((c, i) => c.charCodeAt(0) ^ marker.charCodeAt(i)) })))
  .concat([["sms", "Your bank code is "], ["sms", " is your bank code"]].map(([id, marker]) => ({ id, marker, steps: [...marker].slice(1).map((c, i) => c.charCodeAt(0) ^ marker.charCodeAt(i)) })));
function shifted(data) {
  const found = new Set();
  if (data.length < 8) return found;
  let steps = "";
  for (let i = 1; i < data.length; i++) steps += String.fromCharCode((data.charCodeAt(i) ^ data.charCodeAt(i - 1)) & 255);
  for (const { id, steps: wanted } of STEPS) if (!found.has(id) && steps.includes(String.fromCharCode(...wanted))) found.add(id);
  return found;
}

export function judgePhone(phone) {
  const has = (kind, least = 0) => phone.events.some((e) => e.kind === kind && e.severity >= least);
  if (phone.leaks.some((leak) => leak.strong) || has("ransom", 4) || has("spy", 4) || has("spread", 4)) return "danger";
  const personal = [...phone.touched.keys()].some((id) => ["sms", "notifications", "typed"].includes(id));
  const controls = (words) => phone.events.some((e) => e.kind === "control" && e.severity >= 2 && e.title.startsWith(words));
  const presses = controls("Pressed a button in another app"), fills = controls("Filled in a field in another app");
  if (presses && fills) return "danger";
  const signs = [has("remote-code", 3), has("hidden-code", 2), has("icon", 3), has("tamper", 3), has("hide", 3), has("spread"), has("ransom", 3), has("install", 2), has("text", 3)].filter(Boolean).length;
  const helpers = [has("icon"), has("channel"), personal && phone.sent > 0, has("text", 2)].filter(Boolean).length;
  const wiped = new Set(phone.events.filter((e) => e.kind === "ransom" && e.severity >= 3).map((e) => e.title)).size;
  if (wiped >= 2 || phone.costly && phone.disguised || has("spread") && signs >= 2 || signs >= 3 || signs >= 2 && helpers >= 1) return "danger";
  if (signs || has("gather") || has("text", 2) && phone.events.some((e) => e.kind === "text" && !/^\+?1555/.test(e.detail)) || phone.leaks.length || personal && has("channel") || has("record", 2) && has("network", 1)) return "suspicious";
  if (phone.events.some((e) => e.kind === "bare-address" || e.kind === "phone-number" || e.kind === "sms-first")) return "suspicious";
  return "nothing";
}
