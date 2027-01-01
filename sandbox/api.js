export const APIS = {};
const owners = {};
export const dllOf = (name) => owners[name] ?? "kernel32.dll";

export function add(dll, names, count, handler, convention) {
  for (const raw of names.split(" ")) {
    for (const name of raw.endsWith("*") ? [raw.slice(0, -1) + "A", raw.slice(0, -1) + "W"] : [raw]) {
      APIS[name] = [count, handler, convention];
      owners[name] = dll;
    }
  }
}
export const steady = (value) => Object.assign(() => value, { steady: value });
export const returns = (dll, value, table) => { for (const [names, count] of table) add(dll, names, count, steady(value)); };

export const INVALID = -1;
export const INVALID_FILE = 0xffffffff;
export const NOT_FOUND = 2;
export const NO_MORE = 18;
export const latin = (bytes) => { let out = ""; for (let i = 0; i < bytes.length; i += 32768) out += String.fromCharCode(...bytes.subarray(i, i + 32768)); return out; };
export const bytesOf = (value) => Uint8Array.from(value, (c) => c.charCodeAt(0) & 255);
export const signed = (n) => Number(BigInt.asIntN(32, BigInt(n)));
export const wideOf = (bytes) => new TextDecoder("utf-16le", { ignoreBOM: true }).decode(bytes);
export const compare = (a, b) => (a === b ? 0 : a < b ? -1 : 1);
export const joined = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
export const random = (m, size) => Uint8Array.from({ length: Math.min(size, 0x1000000) }, () => { m.state.random = (Math.imul(m.state.random, 1103515245) + 12345) >>> 0; return m.state.random >>> 16; });
export const atoms = (c) => c.m.state.atoms ??= new Map();
export const handleOf = (c, i = 0) => c.m.handles.get(c.n(i));
export const giveString = (c, value, to, size) => {
  if (!to || size <= value.length) return value.length + 1;
  c.m.putString(to, value, c.wide);
  return value.length;
};
export const isSelf = (c, path) => c.pc.normalize(path).toLowerCase() === c.m.program.toLowerCase();
export const SECURITY_PROGRAM = /MsMpEng|MpCmdRun|smartscreen|SecurityHealth|WinDefend|Sense\b|avast|avg|kaspersky|malwarebytes|mbam|eset|bitdefender/i;
export const untilZero = (m, at, most = 1 << 24) => {
  if (m.bytesUntil) return m.bytesUntil(at, most);
  const out = [];
  for (let value; out.length < most && (value = m.u8(at + out.length)); ) out.push(value);
  return Uint8Array.from(out);
};
