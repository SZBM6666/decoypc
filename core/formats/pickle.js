import { toLatin1 } from "../bytes.js";

const MARK = Symbol("mark");
const OPAQUE = Symbol("object");
const RUNS_CODE = /^(?:os|posix|nt|subprocess|commands|pty|runpy|importlib|webbrowser|socket|ctypes|_posixsubprocess|asyncio\.subprocess|pip(?:\..*)?|code|bdb|pdb|timeit|shutil|requests(?:\..*)?|urllib\.request|marshal|cProfile|profile|trace|doctest|ensurepip|venv|_pyrepl(?:\..*)?|idlelib(?:\..*)?|torch\.utils\.bottleneck(?:\..*)?|numpy\.testing(?:\..*)?)$/;
const RUNS_BUILTIN = /^(?:eval|exec|execfile|compile|open|__import__|breakpoint|input)(?:\.|$)/;
export function isPickle(bytes, name = "") {
  if (/\.(?:pkl|pickle|p|dill|joblib)$/i.test(name) && bytes[0] !== 0x78 && bytes[0] !== 0x1f && bytes[0] !== 0x50) return true;
  return bytes[0] === 0x80 && bytes[1] >= 2 && bytes[1] <= 5 || /^c(?:os|posix|nt|subprocess|__builtin__|builtins)\n\w+\n/.test(toLatin1(bytes.subarray(0, 60)));
}

function walk(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), utf8 = new TextDecoder(), stack = [], calls = [], texts = [];
  let memo = new Map(), at = 0, value = null;
  const line = () => { let end = at; while (end < bytes.length && bytes[end] !== 10) end++; const text = toLatin1(bytes.subarray(at, end)); at = end + 1; return text; };
  const take = (size, raw) => { const part = bytes.subarray(at, at + size); at += size; const text = raw ? toLatin1(part.subarray(0, 4000000)) : utf8.decode(part.subarray(0, 4000000)); texts.push(text); stack.push(text); };
  const upTo = () => { const from = stack.lastIndexOf(MARK); return from < 0 ? stack.splice(0) : stack.splice(from).slice(1); };
  const top = () => stack.at(-1);
  const fill = (target, list) => { if (target instanceof Map) for (let i = 0; i + 1 < list.length; i += 2) target.set(list[i], list[i + 1]); };
  const big = (size) => { let out = 0n; for (let i = size - 1; i >= 0; i--) out = out << 8n | BigInt(bytes[at + i]); if (size && bytes[at + size - 1] & 128) out -= 1n << BigInt(size * 8); at += size; return Number.isSafeInteger(Number(out)) ? Number(out) : out; };
  try {
    for (let steps = 0; at < bytes.length && steps < 4000000; steps++) {
      const op = bytes[at++];
      switch (op) {
        case 0x2e: value ??= stack.pop(); if (bytes[at] === 0x80 || bytes[at] === 0x63 || bytes[at] === 0x28 || bytes[at] === 0x56) { memo = new Map(); stack.length = 0; break; } return { calls, texts, value };
        case 0x28: stack.push(MARK); break;
        case 0x63: calls.push([line(), line()]); stack.push(OPAQUE); break;
        case 0x69: calls.push([line(), line()]); upTo(); stack.push(OPAQUE); break;
        case 0x93: { const name = stack.pop(), module = stack.pop(); calls.push([String(typeof module === "string" ? module : ""), String(typeof name === "string" ? name : "")]); stack.push(OPAQUE); break; }
        case 0x8c: { const size = bytes[at++]; take(size); break; }
        case 0x55: case 0x43: { const size = bytes[at++]; take(size, true); break; }
        case 0x58: { const size = view.getUint32(at, true); at += 4; take(size); break; }
        case 0x54: case 0x42: { const size = view.getUint32(at, true); at += 4; take(size, true); break; }
        case 0x8d: { const size = Number(view.getBigUint64(at, true)); at += 8; take(size); break; }
        case 0x8e: case 0x96: { const size = Number(view.getBigUint64(at, true)); at += 8; take(size, true); break; }
        case 0x53: case 0x56: { const text = line(), plain = op === 0x53 ? text.replace(/^(["'])(.*)\1$/, "$2") : text; texts.push(plain); stack.push(plain); break; }
        case 0x49: case 0x4c: case 0x46: { const text = line(); stack.push(text === "00" ? false : text === "01" ? true : parseFloat(text)); break; }
        case 0x4b: stack.push(bytes[at++]); break;
        case 0x4d: stack.push(view.getUint16(at, true)); at += 2; break;
        case 0x4a: stack.push(view.getInt32(at, true)); at += 4; break;
        case 0x47: stack.push(view.getFloat64(at)); at += 8; break;
        case 0x8a: { const size = bytes[at++]; stack.push(big(size)); break; }
        case 0x8b: { const size = view.getUint32(at, true); at += 4; if (size > 4096) { at += size; stack.push(0); } else stack.push(big(size)); break; }
        case 0x4e: stack.push(null); break;
        case 0x88: stack.push(true); break;
        case 0x89: stack.push(false); break;
        case 0x7d: stack.push(new Map()); break;
        case 0x5d: case 0x29: case 0x8f: stack.push([]); break;
        case 0x64: { const list = upTo(), made = new Map(); fill(made, list); stack.push(made); break; }
        case 0x6c: case 0x74: case 0x91: stack.push(upTo()); break;
        case 0x85: stack.push([stack.pop()]); break;
        case 0x86: { const b = stack.pop(), a = stack.pop(); stack.push([a, b]); break; }
        case 0x87: { const c = stack.pop(), b = stack.pop(), a = stack.pop(); stack.push([a, b, c]); break; }
        case 0x61: { const item = stack.pop(); if (Array.isArray(top())) top().push(item); break; }
        case 0x65: case 0x90: { const list = upTo(); if (Array.isArray(top())) for (const item of list) top().push(item); break; }
        case 0x73: { const item = stack.pop(), key = stack.pop(); fill(top(), [key, item]); break; }
        case 0x75: fill(stack[stack.lastIndexOf(MARK) - 1], upTo()); break;
        case 0x30: stack.pop(); break;
        case 0x31: upTo(); break;
        case 0x32: stack.push(top()); break;
        case 0x52: case 0x81: stack.pop(); stack.pop(); stack.push(OPAQUE); break;
        case 0x92: stack.length -= 3; stack.push(OPAQUE); break;
        case 0x6f: upTo(); stack.push(OPAQUE); break;
        case 0x62: stack.pop(); break;
        case 0x51: stack.pop(); stack.push(OPAQUE); break;
        case 0x50: line(); stack.push(OPAQUE); break;
        case 0x68: stack.push(memo.get(bytes[at++])); break;
        case 0x6a: stack.push(memo.get(view.getUint32(at, true))); at += 4; break;
        case 0x67: stack.push(memo.get(parseInt(line(), 10))); break;
        case 0x71: memo.set(bytes[at++], top()); break;
        case 0x72: memo.set(view.getUint32(at, true), top()); at += 4; break;
        case 0x70: memo.set(parseInt(line(), 10), top()); break;
        case 0x94: memo.set(memo.size, top()); break;
        case 0x80: at++; break;
        case 0x95: at += 8; break;
        case 0x82: at += 1; stack.push(OPAQUE); break;
        case 0x83: at += 2; stack.push(OPAQUE); break;
        case 0x84: at += 4; stack.push(OPAQUE); break;
        case 0x97: stack.push(OPAQUE); break;
        case 0x98: break;
        default: return { calls, texts, value };
      }
    }
  } catch {}
  return { calls, texts, value };
}

export const readPickleValue = (bytes) => walk(bytes).value;
export const pickleTexts = (bytes) => walk(bytes).texts;

export function readPickle(bytes) {
  const { calls, texts } = walk(bytes);
  const bad = calls.filter(([module, name]) => RUNS_CODE.test(module) && !/^(?:os|importlib)$/.test(module) || /^os$/.test(module) && /^(?:system|popen|exec\w*|spawn\w*|posix_spawn\w*|startfile|remove|unlink)(?:\.|$)/.test(name) || module === "importlib" && name === "import_module" || /^(?:builtins|__builtin__)$/.test(module) && RUNS_BUILTIN.test(name));
  return bad.length ? [{ id: "model-runs-code", evidence: [bad[0].join("."), ...texts.filter((t) => t.length > 6 && !bad.some((b) => b.includes(t))).slice(0, 2)] }] : [];
}

