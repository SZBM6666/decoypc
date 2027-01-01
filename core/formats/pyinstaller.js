import { indexOf, inflate, toLatin1, toUtf8 } from "../bytes.js";

const COOKIE = [0x4d, 0x45, 0x49, 0x0c, 0x0b, 0x0a, 0x0b, 0x0e];
const MAX_ENTRY = 64 * 1024 * 1024;
const MAGIC = { 38: 3413, 39: 3425, 310: 3439, 311: 3495, 312: 3531, 313: 3571, 314: 3627 };
const STANDARD = new Set("__future__ __phello__ _abc _aix_support _android_support _apple_support _ast _asyncio _bisect _blake2 _bootsubprocess _bz2 _codecs _collections _collections_abc _colorize _compat_pickle _compression _contextvars _csv _ctypes _datetime _decimal _elementtree _functools _hashlib _heapq _io _json _locale _lsprof _lzma _markupbase _md5 _msi _multiprocessing _opcode _opcode_metadata _operator _osx_support _overlapped _pickle _posixshmem _posixsubprocess _py_abc _pydatetime _pydecimal _pyio _pylong _pyrepl _queue _random _scproxy _sha1 _sha2 _signal _sitebuiltins _socket _sqlite3 _sre _ssl _stat _statistics _string _strptime _struct _symtable _sysconfig _thread _threading_local _tkinter _tokenize _tracemalloc _typing _uuid _warnings _weakref _weakrefset _winapi _wmi _zoneinfo abc aifc antigravity argparse array ast asynchat asyncio asyncore atexit audioop base64 bdb binascii binhex bisect builtins bz2 cProfile calendar cgi cgitb chunk cmath cmd code codecs codeop collections colorsys compileall concurrent configparser contextlib contextvars copy copyreg crypt csv ctypes curses dataclasses datetime dbm decimal difflib dis distutils doctest email encodings ensurepip enum errno faulthandler filecmp fileinput fnmatch formatter fractions ftplib functools gc genericpath getopt getpass gettext glob graphlib grp gzip hashlib heapq hmac html http idlelib imaplib imghdr imp importlib inspect io ipaddress itertools json keyword lib2to3 linecache locale logging lzma mailbox mailcap marshal math mimetypes mmap modulefinder msilib msvcrt multiprocessing netrc nntplib nt ntpath nturl2path numbers opcode operator optparse os parser pathlib pdb pickle pickletools pipes pkgutil platform plistlib poplib posix posixpath pprint profile pstats pty pwd py_compile pyclbr pydoc pydoc_data pyexpat queue quopri random re readline reprlib resource rlcompleter runpy sched secrets select selectors shelve shlex shutil signal site smtpd smtplib sndhdr socket socketserver spwd sqlite3 sre_compile sre_constants sre_parse ssl stat statistics string stringprep struct subprocess sunau symbol symtable sys sysconfig syslog tabnanny tarfile telnetlib tempfile termios textwrap this threading time timeit tkinter token tokenize tomllib trace traceback tracemalloc tty turtle turtledemo types typing unicodedata unittest urllib uu uuid venv warnings wave weakref webbrowser winreg winsound wsgiref xdrlib xml xmlrpc zipapp zipfile zipimport zlib zoneinfo".split(" "));
const USELESS = /^(?:base_library\.zip$|_?tcl|_?tk|tcl8|certifi|pytz|tzdata|setuptools|pkg_resources|.*\.(?:dist|egg)-info[\\/]|api-ms-|ucrtbase|vcruntime|python3\d*\.dll|lib(?:crypto|ssl|ffi)|sqlite3\.dll)/i;

function readMarshal(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const known = [];
  let at = 0;
  const take = (size) => { if (size < 0 || at + size > bytes.length) throw new RangeError("The list is cut off."); at += size; return bytes.subarray(at - size, at); };
  const int = () => { at += 4; return view.getInt32(at - 4, true); };
  const value = (depth) => {
    if (depth > 50) throw new RangeError("The list is too deep.");
    const mark = take(1)[0], kind = String.fromCharCode(mark & 127);
    const place = mark & 128 && kind !== "r" ? known.push(null) - 1 : -1;
    let made;
    if (kind === "i") made = int();
    else if (kind === "r") return known[int()];
    else if ("NFT0".includes(kind)) made = { N: null, F: false, T: true, 0: undefined }[kind];
    else if ("zZ".includes(kind)) made = toLatin1(take(take(1)[0]));
    else if ("aA".includes(kind)) made = toLatin1(take(int()));
    else if ("ust".includes(kind)) made = toUtf8(take(int()));
    else if (kind === ")" || kind === "(" || kind === "[") { const size = kind === ")" ? take(1)[0] : int(); if (size > bytes.length) throw new RangeError("The list is damaged."); made = []; for (let i = 0; i < size; i++) made.push(value(depth + 1)); }
    else if (kind === "{") { made = []; for (let key; (key = value(depth + 1)) !== undefined;) made.push([key, value(depth + 1)]); }
    else throw new RangeError("The list has an unknown part.");
    if (place >= 0) known[place] = made;
    return made;
  };
  return value(0);
}

const headed = (code, version) => {
  if (code[2] === 13 && code[3] === 10 || !MAGIC[version]) return code;
  const made = new Uint8Array(code.length + 16);
  made.set([MAGIC[version] & 255, MAGIC[version] >> 8, 13, 10]);
  made.set(code, 16);
  return made;
};

async function unlock(data, key) {
  const made = await crypto.subtle.importKey("raw", key, "AES-CTR", false, ["decrypt"]);
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-CTR", counter: data.slice(0, 16), length: 128 }, made, data.slice(16)));
}

async function readModules(pack, version, key, room) {
  const view = new DataView(pack.buffer, pack.byteOffset, pack.byteLength);
  const list = readMarshal(pack.subarray(view.getUint32(8)));
  const wanted = list.filter(([name]) => typeof name === "string" && !STANDARD.has(name.split(".")[0]) && !USELESS.test(name)).sort(([a], [b]) => a.split(".").length - b.split(".").length);
  const modules = [];
  let locked = 0;
  for (const [name, [kind, start, size]] of wanted) {
    if (kind === 3 || modules.length >= 3000) continue;
    let data = pack.subarray(start, start + size);
    let code = null;
    try { code = await inflate(data, "deflate", MAX_ENTRY); } catch {}
    if (!code?.length && key) try { data = await unlock(data, key); code = await inflate(data, "deflate", MAX_ENTRY); } catch {}
    if (!code?.length) { locked++; continue; }
    if (kind === 2) { modules.push({ name, bytes: code }); continue; }
    if ((room -= code.length) < 0) break;
    modules.push({ name: name.replaceAll(".", "/") + (kind === 1 ? "/__init__.pyc" : ".pyc"), bytes: headed(code, version) });
  }
  return { modules, locked };
}

export async function unpackPyInstaller(bytes) {
  const cookie = indexOf(bytes, COOKIE, Math.max(0, bytes.length - 65536));
  if (cookie < 0) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const files = [], parts = [], packs = [];
  let key = null, locked = 0, version = 0;
  try {
    const length = view.getUint32(cookie + 8);
    version = view.getUint32(cookie + 20);
    const newFormat = /python|\.dll|\.so/i.test(toLatin1(bytes.subarray(cookie + 24, cookie + 88)));
    const base = cookie + (newFormat ? 88 : 24) - length;
    let at = base + view.getUint32(cookie + 12);
    const end = at + view.getUint32(cookie + 16);
    let room = 24 * 1024 * 1024;
    while (at + 18 <= end) {
      const size = view.getUint32(at);
      if (size < 18) break;
      const start = base + view.getUint32(at + 4), packed = view.getUint32(at + 8), full = view.getUint32(at + 12);
      const kind = String.fromCharCode(bytes[at + 17]).toLowerCase();
      const name = toUtf8(bytes.subarray(at + 18, at + size)).replace(/\0+$/, "").replaceAll("\\", "/");
      const read = async () => { const data = bytes.subarray(start, start + packed); return bytes[at + 16] ? await inflate(data, "deflate", MAX_ENTRY) : data; };
      if (kind === "s" && !/^pyi(?:boot|_rth|mod)/.test(name)) files.push({ name: name + ".pyc", bytes: headed(await read(), version) });
      else if (/^pyimod\d+_crypto_key$/.test(name)) key = (toLatin1(await read()).match(/[\x10]([\x20-\x7e]{16})/) ?? [])[1] ?? null;
      else if (kind === "z") packs.push(await read());
      else if (/\.pyd$/i.test(name)) parts.push({ name, bytes: new Uint8Array(0) });
      else if ("bx".includes(kind) && full < room && !USELESS.test(name) && !(kind === "b" && /\.dll$/i.test(name))) { room -= full; parts.push({ name, bytes: await read() }); }
      at += size;
    }
  } catch {
    return { files, parts, damaged: true };
  }
  for (const pack of packs) {
    try {
      const found = await readModules(pack, version, key && new TextEncoder().encode(key), 16 * 1024 * 1024);
      parts.push(...found.modules);
      locked += found.locked;
    } catch { locked++; }
  }
  return { files, parts, locked, version };
}
