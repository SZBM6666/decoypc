export const JS_FILES = String.raw`
  const makePath = (win) => {
    const sep = win ? "\\" : "/", cut = win ? /[\\/]+/ : /\/+/, tail = win ? /[\\/]+$/ : /\/+$/;
    const check = (p) => { if (typeof p !== "string") throw coded(TypeError, "ERR_INVALID_ARG_TYPE", 'The "path" argument must be of type string. Received ' + (p === undefined ? "undefined" : p === null ? "null" : "type " + typeof p)); return p; };
    const rootOf = (p) => (win ? /^(?:[\\/]{2}[^\\/]+[\\/]+[^\\/]+|[a-z]:)?[\\/]*/i.exec(p)[0] : p[0] === "/" ? "/" : ""), isAbsolute = (p) => (win ? /^(?:[a-z]:)?[\\/]/i.test(check(p)) : check(p)[0] === "/");
    const normalize = (p) => { if (!check(p)) return "."; const root = rootOf(p), abs = isAbsolute(p), out = []; for (const x of p.slice(root.length).split(cut)) { if (!x || x === ".") continue; if (x !== "..") out.push(x); else if (out.length && out[out.length - 1] !== "..") out.pop(); else if (!abs) out.push(".."); } const head = win ? root.replace(tail, "").replace(/\//g, "\\") + (abs ? sep : "") : abs ? "/" : ""; const body = out.join(sep) + (out.length && tail.test(p) ? sep : ""); return head + body || "."; };
    const join = (...p) => { const all = p.map(check).filter(Boolean).join(sep); return all ? normalize(all) : "."; };
    const resolve = (...p) => { let r = win ? (globalThis.process ? globalThis.process.cwd() : "C:\\Users\\demo\\Downloads") : "/"; for (const x of p) { if (!check(x)) continue; r = win ? (/^[a-z]:[\\/]/i.test(x) || /^[\\/]{2}[^\\/]/.test(x) ? x : /^[\\/]/.test(x) ? r.slice(0, 2) + x : /^[a-z]:/i.test(x) ? x[0] + ":\\" + x.slice(2) : r + "\\" + x) : x[0] === "/" ? x : r + "/" + x; } r = normalize(r); return r.length > rootOf(r).length ? r.replace(tail, "") : r; };
    const basename = (p, e) => { let b = check(p).replace(tail, "").split(cut).pop(); if (win && /^[a-z]:$/i.test(b)) b = ""; return e && b !== e && b.endsWith(e) ? b.slice(0, -e.length) : b; };
    const dirname = (p) => { const root = rootOf(check(p)), rest = p.slice(root.length).replace(tail, ""), at = Math.max(rest.lastIndexOf("/"), win ? rest.lastIndexOf("\\") : -1); return at < 0 ? root || "." : root + rest.slice(0, at).replace(tail, ""); };
    const extname = (p) => { const b = basename(p), at = b.lastIndexOf("."); return at <= 0 || b === ".." ? "" : b.slice(at); };
    const relative = (a, b) => { const x = resolve(a).split(cut).filter(Boolean), y = resolve(b).split(cut).filter(Boolean), same = (s, t) => (win ? s.toLowerCase() === t.toLowerCase() : s === t); let i = 0; while (i < x.length && i < y.length && same(x[i], y[i])) i++; return [...x.slice(i).map(() => ".."), ...y.slice(i)].join(sep); };
    return { sep, delimiter: win ? ";" : ":", normalize, join, resolve, basename, dirname, extname, relative, isAbsolute, parse: (p) => { const root = rootOf(check(p)), base = basename(p), ext = extname(p), dir = dirname(p); return { root, dir: dir === "." && !/^\./.test(p) ? "" : dir, base, ext, name: ext ? base.slice(0, -ext.length) : base }; }, format: (o) => { const base = o.base || (o.name || "") + (o.ext ? (o.ext[0] === "." ? "" : ".") + o.ext : ""), dir = o.dir || o.root; return dir ? dir + (dir === o.root || tail.test(dir) ? "" : sep) + base : base; }, toNamespacedPath: (p) => p, matchesGlob: (p, g) => globTest(g).test(p.replace(/\\/g, "/")) };
  };
  const globTest = (g) => new RegExp("^" + String(g).replace(/\\/g, "/").replace(/[.+^$()|[\]]/g, "\\$&").replace(/\{([^}]*)\}/g, (_, x) => "(?:" + x.split(",").join("|") + ")").replace(/\*\*\/?/g, "\u0001").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]").replace(/\u0001/g, "(?:.*/)?") + "$", "i");
  const path = makePath(true), posixPath = makePath(false);
  path.win32 = posixPath.win32 = path; path.posix = posixPath.posix = posixPath;

  const TROUBLE = { ENOENT: [-4058, "no such file or directory"], EEXIST: [-4075, "file already exists"], EISDIR: [-4068, "illegal operation on a directory"], ENOTDIR: [-4052, "not a directory"], ENOTEMPTY: [-4051, "directory not empty"], EPERM: [-4048, "operation not permitted"], EBADF: [-4083, "bad file descriptor"], EINVAL: [-4071, "invalid argument"] };
  const trouble = (code, call, at, to) => { const [errno, words] = TROUBLE[code], e = new Error(code + ": " + words + ", " + call + (at === undefined ? "" : " '" + at + "'") + (to === undefined ? "" : " -> '" + to + "'")); e.errno = errno; e.code = code; e.syscall = call; if (at !== undefined) e.path = at; if (to !== undefined) e.dest = to; return e; };
  const fromUrl = (u) => { let p = decodeURIComponent(String(u && u.href || u).replace(/^file:\/\//i, "")); return p.replace(/^\/(?=[a-z]:)/i, "").replace(/\//g, "\\"); };
  const placeOf = (p) => { if (p instanceof Uint8Array) p = latin(p); else if (p && typeof p === "object" && typeof p.href === "string") p = fromUrl(p); if (typeof p !== "string") { if (p && typeof p === "function") return String(p); throw coded(TypeError, "ERR_INVALID_ARG_TYPE", 'The "path" argument must be of type string or an instance of Buffer or URL. Received ' + (p === undefined ? "undefined" : p === null ? "null" : "type " + typeof p)); } p = p.replace(/^[\\/](?:home|Users)[\\/][^\\/]+(?=[\\/]|$)|^[\\/]root(?=[\\/]|$)/, () => env.USERPROFILE).replace(/^[\\/](?:var[\\/])?tmp(?=[\\/]|$)/, () => env.TEMP).replace(/^\\\\\?\\/, ""); return /^(?:[a-z]:)?[\\/]|^~|^[a-z]:|^%/i.test(p) ? p : path.resolve(p); };
  const kindAt = (p) => { const s = p === "" ? null : host("stat", p); return s === null ? null : s === "d" ? { folder: true, size: 0 } : { folder: false, size: Number(s.slice(1)) }; };
  const keyOf = (p) => path.resolve(p).toLowerCase();
  const times = new Map(), fds = new Map();
  let nextFd = 3;
  class Stats {
    constructor(info, at, big) { const t = times.get(at) || 1766700000000, n = (v) => (big ? BigInt(v) : v); let ino = 7; for (const c of at) ino = (ino * 31 + c.charCodeAt(0)) % 281474976710655; Object.assign(this, { dev: n(66306), mode: n(info.folder ? 16822 : 33206), nlink: n(1), uid: n(0), gid: n(0), rdev: n(0), blksize: n(4096), ino: n(ino), size: n(info.size), blocks: n(Math.ceil(info.size / 512)), atimeMs: n(t), mtimeMs: n(t), ctimeMs: n(t), birthtimeMs: n(t) }); hidden(this, "folder", info.folder); for (const k of ["atime", "mtime", "ctime", "birthtime"]) this[k] = new Date(t); }
    isDirectory() { return this.folder; } isFile() { return !this.folder; } isSymbolicLink() { return false; } isSocket() { return false; } isFIFO() { return false; } isBlockDevice() { return false; } isCharacterDevice() { return false; }
  }
  class Dirent { constructor(name, parent, folder) { this.name = name; this.parentPath = parent; this.path = parent; hidden(this, "folder", folder); } isDirectory() { return this.folder; } isFile() { return !this.folder; } isSymbolicLink() { return false; } isSocket() { return false; } isFIFO() { return false; } isBlockDevice() { return false; } isCharacterDevice() { return false; } }
  const encodingOf = (o) => (typeof o === "string" ? o : o && o.encoding);
  const rawAt = (p, call) => { const at = placeOf(p); if (p !== "" && /^(?:\/dev\/stdin|CONIN\$)$/.test(p)) return Buffer.alloc(0); const data = host("take", at); if (data === null) throw trouble(kindAt(at) ? "EISDIR" : "ENOENT", kindAt(at) ? "read" : call || "open", kindAt(at) ? undefined : String(p)); return Buffer.from(data, "latin1"); };
  const readFile = (p, o) => { const b = typeof p === "number" ? (p < 3 ? Buffer.alloc(0) : handleOf(p, "read").all()) : p instanceof Handle ? p.all() : rawAt(p), e = encodingOf(o); return e && e !== "buffer" ? b.toString(e) : b; };
  const bytesFrom = (d, o) => (typeof d === "string" ? Buffer.from(d, encodingOf(o) || "utf8") : d instanceof Uint8Array ? d : ArrayBuffer.isView(d) ? Buffer.from(d.buffer, d.byteOffset, d.byteLength) : d instanceof ArrayBuffer ? Buffer.from(d) : (() => { throw coded(TypeError, "ERR_INVALID_ARG_TYPE", 'The "data" argument must be of type string or an instance of Buffer, TypedArray, or DataView. Received ' + (d === undefined ? "undefined" : "type " + typeof d)); })());
  const put = (at, b, more) => { host(more ? "append" : "store", at, latin(b)); times.set(keyOf(at), Date.now()); };
  class Handle {
    constructor(p, flags) {
      const at = placeOf(p), f = typeof flags === "number" ? (flags & 3 ? (flags & 1024 || flags & 8 ? "a" : flags & 512 || flags & 1536 ? "w" : "r+") : "r") : String(flags || "r"), there = kindAt(at);
      if (!there && /^r/.test(f)) throw trouble("ENOENT", "open", String(p));
      if (there && /x/.test(f)) throw trouble("EEXIST", "open", String(p));
      if (there && there.folder && !/^r$/.test(f)) throw trouble("EISDIR", "open", String(p));
      this.path = at; this.at = 0; this.adds = /^a/.test(f); this.fd = nextFd++;
      if (/^w/.test(f) || (!there && this.adds)) put(at, Buffer.alloc(0));
      fds.set(this.fd, this);
    }
    all() { return rawAt(this.path, "read"); }
    take(into, offset, n, from) { const all = this.all(), start = from === undefined || from === null || Number(from) < 0 ? this.at : Number(from), part = all.subarray(start, start + (n ?? into.byteLength - offset)); new Uint8Array(into.buffer, into.byteOffset, into.byteLength).set(part, offset); if (from === undefined || from === null || Number(from) < 0) this.at = start + part.length; return part.length; }
    give(b, from) { const size = kindAt(this.path)?.size ?? 0, start = this.adds ? size : typeof from === "number" ? from : this.at; if (start >= size) put(this.path, start > size ? Buffer.concat([Buffer.alloc(start - size), b]) : b, size > 0); else { const all = this.all(), out = Buffer.alloc(Math.max(all.length, start + b.length)); out.set(all); out.set(b, start); put(this.path, out); } if (typeof from !== "number") this.at = start + b.length; return b.length; }
    shut() { fds.delete(this.fd); }
  }
  const handleOf = (fd, call) => { const h = fd instanceof Handle ? fd : fds.get(fd && typeof fd === "object" ? fd.fd : fd); if (!h) throw trouble("EBADF", call || "fstat"); return h; };
  const statAt = (p, o, call) => { const at = placeOf(p), info = p === "" ? null : kindAt(at); if (!info) { if (o && o.throwIfNoEntry === false) return undefined; throw trouble("ENOENT", call || "stat", String(p)); } return new Stats(info, keyOf(at), o && o.bigint); };
  const entries = (at) => JSON.parse(host("list", at));
  const removeAll = (at) => { host("removeall", at); };
  const files = {
    readFileSync: readFile,
    writeFileSync: (p, d, o) => { const b = bytesFrom(d, o), f = (o && o.flag) || "w"; if (typeof p === "number") { if (p < 3) host("print", text(b)); else handleOf(p, "write").give(b); return; } if (p instanceof Handle) { p.give(b); return; } const at = placeOf(p), there = /[ax]/.test(f) && kindAt(at); if (/x/.test(f) && there) throw trouble("EEXIST", "open", String(p)); put(at, b, /a/.test(f) && there); },
    appendFileSync: (p, d, o) => files.writeFileSync(p, d, { ...(typeof o === "string" ? { encoding: o } : o), flag: "a" }),
    existsSync: (p) => { try { return p !== "" && kindAt(placeOf(p)) !== null; } catch { return false; } },
    accessSync: (p) => { statAt(p, null, "access"); },
    readdirSync: (p, o) => { const at = placeOf(p), info = kindAt(at); if (!info) { host("list", at); throw trouble("ENOENT", "scandir", String(p)); } if (!info.folder) throw trouble("ENOTDIR", "scandir", String(p)); const out = [], walkIn = (folder, before, depth) => { for (const e of entries(folder)) { out.push(o && o.withFileTypes ? new Dirent(e.name, before ? path.join(String(p), before) : String(p), e.directory) : before + e.name); if (o && o.recursive && e.directory && depth < 12 && out.length < 5000) walkIn(folder + "\\" + e.name, before + e.name + "\\", depth + 1); } }; walkIn(at, "", 0); return out.sort((a, b) => ((a.name ?? a) < (b.name ?? b) ? -1 : 1)); },
    mkdirSync: (p, o) => { const at = placeOf(p), deep = o && o.recursive; if (kindAt(at)) { if (deep) return undefined; throw trouble("EEXIST", "mkdir", String(p)); } let first; if (deep) { first = at; for (let up = path.dirname(at); up.length > 3 && !kindAt(up); up = path.dirname(up)) first = up; } host("mkdir", at); return first; },
    unlinkSync: (p) => { const at = placeOf(p), info = kindAt(at); if (!info) throw trouble("ENOENT", "unlink", String(p)); if (info.folder) throw trouble("EPERM", "unlink", String(p)); host("remove", at); },
    rmdirSync: (p, o) => { const at = placeOf(p), info = kindAt(at); if (!info) throw trouble("ENOENT", "rmdir", String(p)); if (entries(at).length && !(o && o.recursive)) throw trouble("ENOTEMPTY", "rmdir", String(p)); removeAll(at); },
    rmSync: (p, o) => { const at = placeOf(p), info = kindAt(at); if (!info) { if (o && o.force) return; throw trouble("ENOENT", "lstat", String(p)); } if (info.folder) { if (!(o && o.recursive)) throw coded(Error, "ERR_FS_EISDIR", "Path is a directory: rm returned EISDIR (is a directory) " + p); removeAll(at); } else host("remove", at); },
    copyFileSync: (a, b, mode) => { const from = placeOf(a), to = placeOf(b); if (!kindAt(from)) { host("read", from); throw trouble("ENOENT", "copyfile", String(a), String(b)); } if (mode === 1 && kindAt(to)) throw trouble("EEXIST", "copyfile", String(a), String(b)); host("copy", from, to); },
    cpSync: (a, b, o) => { const from = placeOf(a), to = placeOf(b), info = kindAt(from); if (!info) throw trouble("ENOENT", "cp", String(a)); if (!info.folder) { host("copy", from, to); return; } if (!(o && o.recursive)) throw coded(Error, "ERR_FS_EISDIR", "Recursive option not enabled, cannot copy a directory: " + a); host("mkdir", to); for (const e of entries(from)) files.cpSync(from + "\\" + e.name, to + "\\" + e.name, o); },
    renameSync: (a, b) => { const from = placeOf(a), to = placeOf(b), info = kindAt(from); if (!info) throw trouble("ENOENT", "rename", String(a), String(b)); if (info.folder) { files.cpSync(from, to, { recursive: true }); removeAll(from); } else { host("copy", from, to); host("remove", from); } },
    statSync: (p, o) => statAt(p, o), lstatSync: (p, o) => statAt(p, o, "lstat"), fstatSync: (f, o) => statAt(handleOf(f).path, o, "fstat"),
    openSync: (p, flags) => new Handle(p, flags).fd, closeSync: (f) => { handleOf(f, "close").shut(); },
    readSync: (f, into, at = 0, n, from) => { if (at && typeof at === "object") ({ offset: at = 0, length: n, position: from } = at); return f === 0 ? 0 : handleOf(f, "read").take(into, at || 0, n, from); },
    writeSync: (f, d, at, n, from) => { let b; if (typeof d === "string") { from = at; b = Buffer.from(d, typeof n === "string" ? n : "utf8"); } else { if (at && typeof at === "object") ({ offset: at = 0, length: n, position: from } = at); b = bytesFrom(d); b = Buffer.from(b.buffer, b.byteOffset, b.byteLength).subarray(at || 0, n === undefined || n === null ? undefined : (at || 0) + n); } if (f === 1 || f === 2) { host("print", b.toString().replace(/\n$/, "")); return b.length; } return handleOf(f, "write").give(b, from); },
    readvSync: (f, list, from) => { let sum = 0; for (const b of list) { sum += files.readSync(f, b, 0, b.length, typeof from === "number" ? from + sum : undefined); } return sum; }, writevSync: (f, list, from) => { let sum = 0; for (const b of list) sum += files.writeSync(f, b, 0, b.length, typeof from === "number" ? from + sum : undefined); return sum; },
    truncateSync: (p, n = 0) => { const at = typeof p === "number" ? handleOf(p).path : placeOf(p), b = rawAt(at), out = Buffer.alloc(n); out.set(b.subarray(0, n)); put(at, out); },
    utimesSync: (p, a, m) => { statAt(p, null, "utime"); times.set(keyOf(placeOf(p)), m instanceof Date ? m.getTime() : Number(m) * 1000); }, realpathSync: (p) => { statAt(p, null, "lstat"); return path.resolve(placeOf(p)); },
    mkdtempSync: (p) => { const made = placeOf(p) + "a1B2c3".split("").map((c, i) => (i % 2 ? c : String.fromCharCode(97 + Math.floor(Math.random() * 26)))).join(""); host("mkdir", made); return made; },
    readlinkSync: (p) => { statAt(p, null, "readlink"); throw trouble("EINVAL", "readlink", String(p)); }, linkSync: (a, b) => files.copyFileSync(a, b), symlinkSync: (a, b) => { const from = path.resolve(path.dirname(placeOf(b)), String(a)), info = kindAt(from); if (info && !info.folder) host("copy", from, placeOf(b)); else host("mkdir", placeOf(b)); },
    opendirSync: (p) => { const list = files.readdirSync(p, { withFileTypes: true }); let i = 0; return { path: String(p), readSync: () => list[i++] || null, read: async () => list[i++] || null, closeSync() {}, close: async () => {}, [Symbol.asyncIterator]: async function* () { yield* list; } }; },
    statfsSync: () => ({ type: 0, bsize: 4096, blocks: 124000000, bfree: 60000000, bavail: 60000000, files: 0, ffree: 0 }), globSync: (g, o) => { const at = (o && o.cwd) || globalThis.process.cwd(), tests = [].concat(g).map(globTest); return files.readdirSync(at, { recursive: true }).filter((x) => tests.some((t) => t.test(x.replace(/\\/g, "/")))); },
  };
  for (const n of ["chmod", "fchmod", "lchmod", "chown", "fchown", "lchown", "fsync", "fdatasync", "futimes", "lutimes"]) files[n + "Sync"] = () => {};
  files.ftruncateSync = files.truncateSync;
  files.realpathSync.native = files.realpathSync;
  const ReadStream = function ReadStream(p, o) {
    if (!(this instanceof ReadStream)) return new ReadStream(p, o);
    o = typeof o === "string" ? { encoding: o } : o || {};
    let all = null, at = 0, end = 0;
    Readable.call(this, { highWaterMark: o.highWaterMark || 65536, encoding: o.encoding, autoDestroy: o.autoClose !== false, read() { if (all === null) return; const next = Math.min(end, at + (o.highWaterMark || 65536)); this.push(at < next ? all.subarray(at, next) : null); this.bytesRead += next - at; at = next; } });
    this.path = p; this.flags = "r"; this.fd = o.fd ?? null; this.bytesRead = 0; this.pending = true; hidden(this, "fromFile", true);
    later(() => { if (this.destroyed) return; try { const fd = o.fd && typeof o.fd === "object" ? o.fd.fd : o.fd; const got = typeof fd === "number" ? readFile(fd) : rawAt(p); at = o.start || 0; end = o.end === undefined || o.end === Infinity ? got.length : Math.min(got.length, o.end + 1); this.fd = fd ?? 3; this.pending = false; all = got; } catch (e) { this.destroy(e); return; } this.emit("open", this.fd); this.emit("ready"); this._readableState.reading = false; this.read(0); }, 1);
  };
  inherit(ReadStream, Readable);
  ReadStream.prototype.close = function (f) { this.destroy(null, f); };
  const WriteStream = function WriteStream(p, o) {
    if (!(this instanceof WriteStream)) return new WriteStream(p, o);
    o = typeof o === "string" ? { encoding: o } : o || {};
    let handle = null;
    const open = () => (handle ??= typeof o.fd === "number" ? handleOf(o.fd) : new Handle(p, o.flags || "w"));
    Writable.call(this, { defaultEncoding: o.encoding || "utf8", highWaterMark: o.highWaterMark || 16384, autoDestroy: o.autoClose !== false, write: (c, e, done) => { try { open().give(c); this.bytesWritten += c.length; } catch (x) { done(x); return; } done(); }, final: (done) => { try { open(); } catch (x) { done(x); return; } done(); }, destroy: (e, done) => { if (handle) handle.shut(); done(e); } });
    this.path = p; this.flags = o.flags || "w"; this.bytesWritten = 0; this.pending = true; this.fd = null;
    later(() => { if (this.destroyed) return; try { this.fd = open().fd; } catch (e) { this.destroy(e); return; } this.pending = false; this.emit("open", this.fd); this.emit("ready"); }, 1);
  };
  inherit(WriteStream, Writable);
  WriteStream.prototype.close = function (f) { if (f) { if (this.closed) tick(f); else this.once("close", () => f()); } this.end(); }; WriteStream.prototype.destroySoon = WriteStream.prototype.end;
  const fs = { ...files, constants: { F_OK: 0, R_OK: 4, W_OK: 2, X_OK: 1, COPYFILE_EXCL: 1, COPYFILE_FICLONE: 2, COPYFILE_FICLONE_FORCE: 4, O_RDONLY: 0, O_WRONLY: 1, O_RDWR: 2, O_CREAT: 256, O_TRUNC: 512, O_APPEND: 8, O_EXCL: 1024, S_IFMT: 61440, S_IFREG: 32768, S_IFDIR: 16384, S_IFLNK: 40960, S_IRUSR: 256, S_IWUSR: 128, S_IXUSR: 64 }, F_OK: 0, R_OK: 4, W_OK: 2, X_OK: 1, promises: {}, Stats, Dirent, ReadStream, WriteStream, FileReadStream: ReadStream, FileWriteStream: WriteStream, createReadStream: (p, o) => new ReadStream(p, o), createWriteStream: (p, o) => new WriteStream(p, o) };
  const later1 = (work, done) => { let r, e = null; try { r = work(); } catch (x) { e = x; } later(() => { if (typeof done === "function") { if (e) done(e); else done(null, r); } }, 1); };
  for (const [name, fn] of Object.entries(files)) {
    const short = name.replace(/Sync$/, "");
    fs.promises[short] = async (...a) => fn(...a);
    fs[short] = (...a) => { const done = a.pop(); if (typeof done !== "function") throw coded(TypeError, "ERR_INVALID_ARG_TYPE", 'The "cb" argument must be of type function. Received ' + (done === undefined ? "undefined" : typeof done)); later1(() => fn(...a), done); };
  }
  fs.realpath.native = fs.realpath;
  fs.exists = (p, done) => { const r = files.existsSync(p); later(() => done(r), 1); };
  fs.read = (f, into, ...o) => { const done = o.pop(); if (!(into instanceof Uint8Array)) { o = [into || {}]; into = o[0].buffer || Buffer.alloc(16384); } let n = 0, e = null; try { n = files.readSync(f, into, ...o); } catch (x) { e = x; } later(() => (e ? done(e) : done(null, n, into)), 1); };
  fs.write = (f, d, ...o) => { const done = o.pop(); let n = 0, e = null; try { n = files.writeSync(f, d, ...o); } catch (x) { e = x; } later(() => (e ? done(e) : done(null, n, d)), 1); };
  for (const n of ["open", "close", "read", "write", "exists", "fstat", "fsync", "fdatasync", "fchmod", "fchown", "ftruncate", "futimes", "readv", "writev", "realpathSync"]) delete fs.promises[n];
  const fileHandle = (h) => Object.assign(new EventEmitter(), { fd: h.fd, readFile: async (o) => readFile(h, o), writeFile: async (d, o) => { h.give(bytesFrom(d, o)); }, appendFile: async (d, o) => { h.give(bytesFrom(d, o)); }, write: async (d, ...o) => ({ bytesWritten: files.writeSync(h.fd, d, ...o), buffer: d }), writev: async (l, p) => ({ bytesWritten: files.writevSync(h.fd, l, p), buffers: l }), read: async (into, ...o) => { if (!(into instanceof Uint8Array)) { o = [into || {}]; into = (into && into.buffer) || Buffer.alloc(16384); } return { bytesRead: files.readSync(h.fd, into, ...o), buffer: into }; }, stat: async (o) => statAt(h.path, o), truncate: async (n) => files.truncateSync(h.path, n), chmod: async () => {}, chown: async () => {}, sync: async () => {}, datasync: async () => {}, utimes: async () => {}, close: async () => { h.shut(); }, createReadStream: (o) => new ReadStream(h.path, { ...o }), createWriteStream: (o) => new WriteStream(h.path, { flags: "a", ...o }), readLines: (o) => modules.readline.createInterface({ input: new ReadStream(h.path, o) }), readableWebStream: () => Readable.toWeb(new ReadStream(h.path)), [Symbol.asyncDispose || Symbol.for("asyncDispose")]: async () => { h.shut(); } });
  fs.promises.open = async (p, flags) => fileHandle(new Handle(p, flags));
  fs.promises.readFile = async (p, o) => (p && typeof p === "object" && typeof p.readFile === "function" ? p.readFile(o) : readFile(p, o));
  fs.promises.writeFile = async (p, d, o) => { if (d && (isStream(d) || (typeof d === "object" && d[Symbol.asyncIterator]))) d = await gather(d); if (p && typeof p === "object" && typeof p.writeFile === "function") return p.writeFile(d, o); return files.writeFileSync(p, d, o); };
  fs.promises.constants = fs.constants; fs.promises.watch = async function* () {};
  fs.openAsBlob = async (p) => new Blob([readFile(p)]);
  fs.watch = (p, o, f) => { const w = new EventEmitter(); w.close = () => {}; w.ref = w.unref = () => w; const call = typeof o === "function" ? o : f; if (call) w.on("change", call); return w; };
  fs.watchFile = () => fs.watch(); fs.unwatchFile = () => {};
`;
