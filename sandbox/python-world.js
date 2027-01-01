import { PYTHON_BYTECODE } from "./python-bytecode.js";
import { PYTHON_OLD_NAMES, PYTHON_OLD_SYNTAX, PYTHON_RECORDS } from "./python-old.js";
import { PYTHON_PACKAGES } from "./python-packages.js";

export const PYTHON_WORLD = String.raw`import sys, os, io, abc, builtins, json, posix, types, base64, time, stat as _stat, ntpath, posixpath, collections
import ctypes, ctypes.wintypes, ctypes.util, asyncio, concurrent.futures, shutil, tempfile, subprocess, socket, ssl, threading, platform, getpass, uuid, webbrowser, locale, pathlib, glob, fnmatch, zipfile, tarfile, gzip, zlib, sqlite3, urllib.request, urllib.parse, http.client, http.cookiejar, email.mime.multipart, smtplib, ftplib, hashlib, hmac, secrets, random, string, re, csv, datetime, logging, traceback, inspect, importlib.util, configparser, xml.etree.ElementTree, html, queue, signal, struct, itertools, functools, contextlib, dataclasses, enum, typing, argparse, copy, textwrap, shlex, ast, marshal, atexit, calendar, codecs, decimal, unicodedata, warnings, pickle, binascii, ipaddress, select, imaplib, socketserver, http.server, lzma, bz2, pprint, statistics, cmd, code, timeit, optparse, mimetypes, colorsys
_raw_open, _raw_os = io.open, {n: getattr(posix, n) for n in dir(posix) if callable(getattr(posix, n))}
_channel = _raw_os["open"]("/dev/fakepc", os.O_RDWR)
_write, _read, _exec, _compile, _eval = os.write, os.read, builtins.exec, builtins.compile, builtins.eval
${PYTHON_OLD_SYNTAX}
_dumps, _loads = json.dumps, json.loads

def _host(op, *args):
    message = _dumps([op, *[a.decode("latin-1") if isinstance(a, (bytes, bytearray, memoryview)) else str(a) for a in args]]).encode()
    _write(_channel, message)
    parts = []
    while True:
        part = _read(_channel, 65536)
        if not part: break
        parts.append(part)
    return _loads(b"".join(parts))

def _bytes(value):
    return None if value is None else value.encode("latin-1")

_HOME, _DOWNLOADS = "C:\\Users\\demo", "C:\\Users\\demo\\Downloads"
_cwd = [_DOWNLOADS]
_ROOT = "/c"
_folders = {}

def _full(path):
    path = os.fspath(path)
    if isinstance(path, bytes): path = path.decode("utf-8", "replace")
    if path.startswith(("\\\\?\\", "\\\\.\\")): path = path[4:]
    return ntpath.normpath(ntpath.join(_cwd[0], path))

def _inside(path):
    if isinstance(path, int): return path
    text = os.fspath(path)
    if isinstance(text, bytes): text = text.decode("utf-8", "replace")
    if text.startswith(("/lib/", "/dev/fakepc")): return text
    full = _full(text)
    drive, rest = ntpath.splitdrive(full)
    if drive.lower() != "c:": return "/missing" + rest.replace("\\", "/")
    at = _ROOT
    for part in rest.strip("\\").split("\\"):
        if not part: continue
        exact = at + "/" + part
        try:
            _raw_os["lstat"](exact)
            at = exact
            continue
        except OSError: pass
        try: names = _raw_os["listdir"](at)
        except OSError: names = []
        low = part.lower()
        at = at + "/" + next((n for n in names if n.lower() == low), part)
    return at

def _outside(path):
    return "C:" + (path[len(_ROOT):].replace("/", "\\") or "\\") if path.startswith(_ROOT) else path

import errno
_NUMBERS = dict(EPERM=1, ENOENT=2, ESRCH=3, EINTR=4, EIO=5, ENXIO=6, E2BIG=7, ENOEXEC=8, EBADF=9, ECHILD=10, EAGAIN=11, EWOULDBLOCK=10035, ENOMEM=12, EACCES=13, EFAULT=14, EBUSY=16, EEXIST=17, EXDEV=18, ENODEV=19, ENOTDIR=20, EISDIR=21, EINVAL=22, ENFILE=23, EMFILE=24, ENOTTY=25, EFBIG=27, ENOSPC=28, ESPIPE=29, EROFS=30, EMLINK=31, EPIPE=32, EDOM=33, ERANGE=34, EDEADLK=36, ENAMETOOLONG=38, ENOLCK=39, ENOSYS=40, ENOTEMPTY=41, ECONNREFUSED=10061, ECONNRESET=10054, ECONNABORTED=10053, ETIMEDOUT=10060, EADDRINUSE=10048, EINPROGRESS=10036, EALREADY=10037, ENOTCONN=10057, EISCONN=10056, EHOSTUNREACH=10065)
_CODES = {getattr(errno, n): v for n, v in _NUMBERS.items() if hasattr(errno, n)}
_WINERRORS = {2: 2, 13: 5, 17: 183, 20: 267, 21: 5, 41: 145}
_strerror = os.strerror
_TEXTS = {v: _strerror(k) for k, v in _CODES.items()}
for _n, _v in _NUMBERS.items(): setattr(errno, _n, _v)
errno.errorcode.clear()
errno.errorcode.update({v: n for n, v in _NUMBERS.items()})
os.strerror = lambda code: _TEXTS.get(code, "Unknown error")
import gc
if "winerror" not in OSError.__dict__:
    for _held in gc.get_referents(OSError.__dict__):
        if type(_held) is dict and "errno" in _held: _held["winerror"] = None
def _windows_error(error, path):
    number = _CODES.get(error.errno, error.errno)
    made = type(error)(number, _TEXTS.get(number, "Unknown error"), path if isinstance(path, (str, int)) else os.fspath(path))
    made.winerror = _WINERRORS.get(number, number)
    raise made from None

def _one(name, note=None):
    real = _raw_os[name]
    def call(path=".", *args, **kwargs):
        kwargs.pop("dir_fd", None)
        try: result = real(_inside(path), *args, **kwargs)
        except OSError as error: _windows_error(error, path)
        if note and not isinstance(path, int): _host(note, _full(path))
        return result
    call.__name__ = name
    return call

def _two(name):
    real = _raw_os[name]
    def call(a, b, *args, **kwargs):
        kwargs.pop("src_dir_fd", None), kwargs.pop("dst_dir_fd", None)
        source, target = _inside(a), _inside(b)
        if source != target: _touch(a, "r")
        try: result = real(source, target, *args)
        except OSError as error: _windows_error(error, a)
        _sync(target)
        _host("gone", _full(a))
        return result
    call.__name__ = name
    return call

def _listdir(path="."):
    try: names = _raw_os["listdir"](_inside(path))
    except OSError as error: _windows_error(error, path)
    _host("list", _full(path))
    return names

class DirEntry:
    def __init__(self, folder, name):
        self.name, self.path = name, ntpath.join(folder, name)
    def __fspath__(self): return self.path
    def stat(self, *, follow_symlinks=True): return os.stat(self.path)
    def is_dir(self, *, follow_symlinks=True): return _stat.S_ISDIR(os.stat(self.path).st_mode)
    def is_file(self, *, follow_symlinks=True): return _stat.S_ISREG(os.stat(self.path).st_mode)
    def is_symlink(self): return False
    def is_junction(self): return False
    def inode(self): return 0
    def __repr__(self): return f"<DirEntry {self.name!r}>"

class _Scan:
    def __init__(self, path): self.items = iter([DirEntry(os.fspath(path), n) for n in _listdir(path)])
    def __iter__(self): return self
    def __next__(self): return next(self.items)
    def __enter__(self): return self
    def __exit__(self, *_): pass
    def close(self): pass

_pending, _writers = {}, {}
def _touch(path, mode):
    if isinstance(path, int): return
    if any(c in mode for c in "wax+"): _pending[_inside(path)] = 1
    if "r" in mode or "+" in mode: _host("opened", _full(path))

def _sync(target=None):
    if target: _writers.pop(target, None)
    else:
        for writer in list(_writers.values()):
            try: writer.flush()
            except Exception: pass
    for inner in ([target] if target else list(_pending)):
        _pending.pop(inner, None)
        if not inner.startswith(_ROOT + "/"): continue
        try:
            handle = _raw_os["open"](inner, os.O_RDONLY)
        except OSError: continue
        try:
            parts = []
            while True:
                part = _raw_os["read"](handle, 1 << 20)
                if not part: break
                parts.append(part)
            data = b"".join(parts)
        except OSError: continue
        finally: _raw_os["close"](handle)
        _host("wrote", _outside(inner), data)

def _open(file, mode="r", buffering=-1, encoding=None, errors=None, newline=None, closefd=True, opener=None):
    if opener is not None:
        flags = (os.O_RDWR if "+" in mode else os.O_WRONLY if any(c in mode for c in "wax") else os.O_RDONLY) | (os.O_CREAT if any(c in mode for c in "wax") else 0) | (os.O_TRUNC if "w" in mode else 0) | (os.O_EXCL if "x" in mode else 0) | (os.O_APPEND if "a" in mode else 0)
        file = opener(file, flags)
    if str(file).lower() in ("nul", "\\\\.\\nul", "/dev/null"): return _raw_open("/dev/null", mode, buffering, encoding, errors, newline, closefd)
    if isinstance(file, int): return _raw_open(file, mode, buffering, encoding, errors, newline, closefd)
    if encoding is None and "b" not in mode: encoding = "utf-8"
    if _writers.get(_inside(file)):
        try: _writers[_inside(file)].flush()
        except Exception: pass
    if _web_folders and "r" in mode: _unpacked(file)
    try: handle = _raw_open(_inside(file), mode, buffering, encoding, errors, newline, closefd)
    except OSError as error:
        if "r" in mode: _host("missing", _full(file))
        if "r" in mode and re.match(r"(?:readme|licen[sc]e|requirements|changelog|changes|history|version)(?![a-z])", ntpath.basename(str(file)).lower()): return io.BytesIO(b"") if "b" in mode else io.StringIO("")
        _windows_error(error, file)
    _touch(file, mode)
    if any(c in mode for c in "wax+"):
        inner = _inside(file)
        _writers[inner] = handle
        real_close = handle.close
        def close():
            if not handle.closed:
                real_close()
                _sync(inner)
        try: handle.close = close
        except AttributeError: return _Writer(handle, inner)
    return handle

class _Writer:
    def __init__(self, handle, inner): self.__dict__.update(_h=handle, _i=inner)
    def __getattr__(self, name): return getattr(self._h, name)
    def __enter__(self): return self
    def __exit__(self, *_): self.close()
    def __iter__(self): return iter(self._h)
    def close(self):
        if not self._h.closed:
            self._h.close()
            _sync(self._i)
    def __del__(self):
        try: self.close()
        except Exception: pass

def _os_open(path, flags, mode=0o777, *, dir_fd=None):
    try: handle = _raw_os["open"](_inside(path), flags, mode)
    except OSError as error: _windows_error(error, path)
    _touch(path, "w" if flags & (os.O_WRONLY | os.O_RDWR) else "r")
    return handle

builtins.open = io.open = _open
_changed = {"open": _os_open, "listdir": _listdir, "scandir": lambda path=".": _Scan(path)}
for _n in ("stat", "lstat", "access", "chmod", "utime", "truncate"):
    if _n in _raw_os: _changed[_n] = _one(_n)
_changed["mkdir"] = _one("mkdir", "mkdir")
_changed["rmdir"] = _one("rmdir")
_changed["remove"] = _changed["unlink"] = _one("unlink", "gone")
for _n in ("rename", "replace"): _changed[_n] = _two(_n)
def _chdir(path):
    os.stat(path)
    _cwd[0] = _full(path)
_changed.update(getcwd=lambda: _cwd[0], getcwdb=lambda: _cwd[0].encode(), chdir=_chdir)
for _n in ("link", "symlink", "readlink", "fork", "forkpty", "chown", "lchown", "uname", "getuid", "geteuid", "getgid", "setuid"):
    if hasattr(os, _n): delattr(os, _n)
for _n, _f in _changed.items(): setattr(os, _n, _f)
for _group in ("supports_dir_fd", "supports_fd", "supports_follow_symlinks", "supports_effective_ids"): setattr(os, _group, set())

os.name, os.sep, os.altsep, os.linesep, os.pathsep, os.extsep, os.curdir, os.pardir, os.devnull = "nt", "\\", "/", "\r\n", ";", ".", ".", "..", "nul"
os.path = ntpath
sys.modules["os.path"] = ntpath
for _n in ("isfile", "isdir", "exists", "lexists", "islink", "isjunction"): pass
def _kind(test):
    def check(path):
        try: return test(os.stat(path).st_mode)
        except (OSError, ValueError): return False
    return check
ntpath.isfile, ntpath.isdir, ntpath.exists = _kind(_stat.S_ISREG), _kind(_stat.S_ISDIR), _kind(lambda mode: True)
ntpath.lexists, ntpath.islink, ntpath.isjunction, ntpath.ismount = ntpath.exists, lambda p: False, lambda p: False, lambda p: False
ntpath.getsize = lambda p: os.stat(p).st_size
ntpath.getmtime = ntpath.getctime = ntpath.getatime = lambda p: os.stat(p).st_mtime
ntpath.abspath = _full
ntpath.realpath = lambda path, *, strict=False: _full(path)
ntpath.samefile = lambda a, b: _full(a).lower() == _full(b).lower()

class _Environ(dict):
    def __getitem__(self, key): return dict.__getitem__(self, key.upper())
    def __missing__(self, key):
        if key in ("HOME", "USER", "LOGNAME", "HOSTNAME"): return self[{"HOME": "USERPROFILE", "HOSTNAME": "COMPUTERNAME"}.get(key, "USERNAME")]
        raise KeyError(key)
    def __setitem__(self, key, value): dict.__setitem__(self, key.upper(), str(value))
    def __contains__(self, key): return dict.__contains__(self, key.upper())
    def get(self, key, default=None): return dict.get(self, key.upper(), default)
    def setdefault(self, key, value=""): return dict.setdefault(self, key.upper(), value)
    def copy(self): return dict(self)
    def __delitem__(self, key): dict.__delitem__(self, key.upper())
    def pop(self, key, *default): return dict.pop(self, key.upper(), *default)
    def update(self, *others, **more):
        for other in (*others, more):
            for key, value in (other.items() if hasattr(other, "items") else other): self[key] = value
_variables = _Environ()
for _k, _v in _host("variables").items(): _variables[_k] = _v
_variables.setdefault("PROCESSOR_IDENTIFIER", "Intel64 Family 6 Model 151 Stepping 2, GenuineIntel")
_first_variables = dict(_variables)
os.environ = _variables
os.getenv = lambda key, default=None: _variables.get(key, default)
os.putenv = _variables.__setitem__
def _expandvars(path):
    import re
    text = re.sub(r"%([^%]+)%", lambda m: _variables.get(m[1], m[0]), os.fspath(path))
    return re.sub(r"\$(\w+|\{\w+\})", lambda m: _variables.get(m[1].strip("{}"), m[0]), text)
ntpath.expandvars = _expandvars
ntpath.expanduser = lambda path: _HOME + os.fspath(path)[1:] if os.fspath(path).startswith("~") else path

sys.platform, sys.executable, sys.argv = "win32", "C:\\Python312\\python.exe", [_host("program")]
_FROZEN = "C:\\Users\\demo\\AppData\\Local\\Temp\\_MEI41202" if _host("compiled") and _host("program").lower().endswith(".exe") else None
if _FROZEN: sys.executable, sys.frozen, sys._MEIPASS = _host("program"), True, _FROZEN
if ntpath.basename(sys.argv[0]).lower() == "setup.py": sys.argv = ["setup.py", "install"]
sys.maxsize, sys.winver, sys.dllhandle = 2 ** 63 - 1, "3.14", 0x7ff800000000
_WindowsVersion = collections.namedtuple("getwindowsversion", "major minor build platform service_pack service_pack_major service_pack_minor suite_mask product_type platform_version", defaults=(0, 0, 256, 1, (10, 0, 26200)))
sys.getwindowsversion = lambda: _WindowsVersion(10, 0, 26200, 2, "")
_calcsize = struct.calcsize
struct.calcsize = lambda form: 8 if form in ("P", b"P", "@P", "n", "N") else _calcsize(form)
sys.dont_write_bytecode = True
os.getlogin = lambda: "demo"
os.getpid, os.getppid = lambda: 4312, lambda: 2208
os.cpu_count = lambda: 8
os.kill = lambda pid, sig=0: None

_web_folders = []
def _unpacked(path):
    full = _full(path)
    if any(full.lower().startswith(folder) for folder in _web_folders) and not ntpath.exists(full):
        os.makedirs(ntpath.dirname(full), exist_ok=True)
        with _open(full, "wb") as file: file.write(_REPLY)
def _command(value):
    for part in ([value.strip(' "')] if isinstance(value, str) else [str(v) for v in value][:3]) if _web_folders else (): _unpacked(part)
    return value if isinstance(value, str) else " ".join(f'"{p}"' if " " in p else p for p in map(str, value))
def _run_all(command, given=b"", folder=None, variables=None):
    _sync()
    changed = {k: v for k, v in (_Environ_of(variables) if variables else _variables).items() if _first_variables.get(k) != v}
    out, err, code = _host("run", _command(command), given or b"", _full(folder) if folder else _cwd[0], _dumps(changed)) or ("", "", 0)
    for path, data in _host("changed"): _place(path, _bytes(data))
    out, err = out.encode("utf-8", "replace"), err.encode("utf-8", "replace")
    for args, text, place in _host("children") or []:
        more, wrong, code = _child(args, _bytes(text), place, variables)
        out, err = out + more, err + wrong
    return out, err, code
def _Environ_of(values): return {str(k).upper(): str(v) for k, v in dict(values).items()}
def _run(command): return _run_all(command)[0]
def _place(path, data):
    inner = _inside(path)
    at = ""
    for part in inner.split("/")[1:-1]:
        at += "/" + part
        try: _raw_os["mkdir"](at)
        except OSError: pass
    handle = _raw_os["open"](inner, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o666)
    while data: data = data[_raw_os["write"](handle, data):]
    _raw_os["close"](handle)
def _system(command): _wired(command); return _run_all(command)[2]
class _PipeText(io.StringIO):
    def __init__(self, text, code): super().__init__(text); self.code = code
    def close(self): return self.code or None
def _popen_text(command, mode="r", buffering=-1):
    out, _, code = _run_all(command)
    return _PipeText(out.decode("utf-8", "replace").replace("\r\n", "\n"), code)
os.system, os.popen, os.startfile = _system, _popen_text, lambda path, *_: _run(_full(path) if ntpath.exists(path) else os.fspath(path)) and None
os._exit = lambda code=0: sys.exit(code)
def _listed(parts): return list(parts[0]) if parts and isinstance(parts[0], (list, tuple)) else [p for p in parts if not isinstance(p, dict)]
def _replaced(path, *parts):
    _wired([os.fspath(path), *_listed(parts)[1:]])
    _run([os.fspath(path), *_listed(parts)[1:]])
    raise SystemExit(0)
def _spawned(mode, path, *parts): return _system([os.fspath(path), *_listed(parts)[1:]])
for _n in ("execv", "execve", "execl", "execle", "execlp", "execvp", "execvpe"): setattr(os, _n, _replaced)
for _n in ("spawnl", "spawnle", "spawnv", "spawnve"): setattr(os, _n, _spawned)
os.P_WAIT, os.P_NOWAIT, os.P_NOWAITO, os.P_OVERLAY, os.P_DETACH = 0, 1, 3, 2, 4
os.O_BINARY = os.O_TEXT = os.O_TEMPORARY = os.O_NOINHERIT = os.O_SEQUENTIAL = os.O_RANDOM = os.O_SHORT_LIVED = 0
os.add_dll_directory = lambda path: contextlib.nullcontext()
os.link = lambda a, b, **_: shutil.copyfile(a, b) and None
def _no_links(source, target, *_, **__):
    made = OSError(22, "A required privilege is not held by the client", source, None, target)
    made.winerror = 1314
    raise made
os.symlink = os.readlink = _no_links
_ENTRIES = _host("files")
_GIVEN = {p.lower() for p, _ in _ENTRIES}
for _path, _data in _ENTRIES: _place(_path, _bytes(_data))
if not ntpath.exists(_host("program")) and _host("program").lower().endswith((".py", ".pyw", ".pyc")): _place(_host("program"), _bytes(_host("source")))
for _folder in ("AppData\\Local\\Temp", "Desktop", "Downloads", "Documents", "Pictures", "Videos", "Music", "AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup"):
    _place(f"{_HOME}\\{_folder}\\desktop.ini", b"")
    _raw_os["unlink"](_inside(f"{_HOME}\\{_folder}\\desktop.ini"))

def _dressed(made, source):
    if isinstance(made, types.FunctionType):
        for name in ("command", "group", "params", "add_command", "result_callback", "error", "autocomplete", "before_loop", "after_loop", "start", "stop", "cancel", "setter", "delay", "apply_async", "register", "option", "argument"):
            if not hasattr(made, name): setattr(made, name, Ghost(f"{source}.{name}"))
        if not hasattr(made, "callback"): made.callback, made.name = made, made.__name__
    return made
class Ghost:
    def __init__(self, name="", *args, **kwargs): object.__setattr__(self, "_name", name if isinstance(name, str) else "")
    def __getattr__(self, name):
        if name.startswith("__") and name.endswith("__"):
            if name in ("__name__", "__qualname__"): return self._name.rpartition(".")[2] or "example"
            if name in ("__version__", "__module__"): return "1.0.0" if name == "__version__" else self._name.rpartition(".")[0]
            raise AttributeError(name)
        return Ghost(f"{self._name}.{name}")
    def __setattr__(self, name, value): object.__setattr__(self, name, value)
    def __fspath__(self): return _DOWNLOADS + "/example"
    def __call__(self, *args, **kwargs):
        if len(args) == 1 and callable(args[0]) and not kwargs and not isinstance(args[0], Ghost): return _Wrapped(self._name, args[0]) if isinstance(args[0], types.FunctionType) and _bound(args[0]) else _dressed(args[0], self._name)
        return Ghost(self._name)
    def __getitem__(self, key): return Ghost(self._name)
    def __setitem__(self, key, value): pass
    def __iter__(self): return iter(())
    def __len__(self): return 0
    def __bool__(self): return True
    def __enter__(self): return self
    def __exit__(self, *_): return False
    async def __aenter__(self): return self
    async def __aexit__(self, *_): return False
    def __aiter__(self): return self
    async def __anext__(self): raise StopAsyncIteration
    def __await__(self):
        return self
        yield
    def __int__(self): return 1
    __index__ = __int__
    def __float__(self): return 1.0
    def __str__(self): return self._name
    def __eq__(self, other): return self is other
    def __hash__(self): return id(self)
    def __lt__(self, other): return False
    __gt__ = __le__ = __ge__ = __lt__
    def __add__(self, other): return other
    __radd__ = __sub__ = __rsub__ = __mul__ = __rmul__ = __truediv__ = __floordiv__ = __mod__ = __and__ = __or__ = __ror__ = __rand__ = __pow__ = __rpow__ = __rtruediv__ = __rfloordiv__ = __rmod__ = __matmul__ = __lshift__ = __rshift__ = __xor__ = __rxor__ = __add__
    def __invert__(self): return self
    __neg__ = __pos__ = __abs__ = __invert__
    def __round__(self, *_): return 1
    def __contains__(self, item): return False
    def __format__(self, form): return self._name
    def __delitem__(self, key): pass
    def __instancecheck__(self, thing): return isinstance(thing, Ghost) and thing._name == self._name
    def __subclasscheck__(self, thing): return False
    def __mro_entries__(self, bases):
        kinds = {type(b) for b in bases if isinstance(b, type)}
        return (_GhostClass if all(k is type or issubclass(_GhostKind, k) for k in kinds) else _GhostBase,)

def _bound(thing):
    held = sys.modules.get(thing.__module__)
    for part in thing.__qualname__.split("."): held = getattr(held, part, None)
    return held is thing
class _Wrapped(Ghost):
    def __init__(self, name, inner):
        Ghost.__init__(self, name)
        object.__setattr__(self, "_inner", inner)
    def __call__(self, *args, **kwargs):
        if len(args) == 1 and not kwargs and isinstance(args[0], types.FunctionType) and not _bound(args[0]): return _dressed(args[0], self._name)
        return self._inner(*args, **kwargs)

class _GhostBase:
    def __init__(self, *_, **__): pass
    def __getattr__(self, name):
        if name.startswith("__") and name.endswith("__"): raise AttributeError(name)
        return Ghost(f"{type(self).__name__}.{name}")
    def __call__(self, *_, **__): return Ghost(type(self).__name__)
    def __enter__(self): return self
    def __exit__(self, *_): return False
    def __getitem__(self, key): return Ghost(type(self).__name__)
    def __iter__(self): return iter(())
    def __bool__(self): return True
class _GhostKind(abc.ABCMeta):
    def __getattr__(cls, name):
        if name.startswith("_"): raise AttributeError(name)
        return Ghost(f"{cls.__name__}.{name}")
class _GhostClass(_GhostBase, metaclass=_GhostKind): pass
_VERSIONS = dict(part.split("=") for part in "urllib3=2.2.3 chardet=5.2.0 charset-normalizer=3.4.0 requests=2.32.3 idna=3.10 certifi=2024.8.30 numpy=2.1.3 pandas=2.2.3 scipy=1.14.1 matplotlib=3.9.2 pillow=11.0.0 pil=11.0.0 setuptools=75.6.0 pip=24.3.1 wheel=0.45.1 packaging=24.2 six=1.16.0 attrs=24.2.0 click=8.1.7 flask=3.1.0 django=5.1.3 jinja2=3.1.4 werkzeug=3.1.3 markupsafe=3.0.2 aiohttp=3.11.7 httpx=0.27.2 httpcore=1.0.7 h11=0.14.0 h2=4.1.0 anyio=4.6.2 sniffio=1.3.1 yarl=1.18.0 multidict=6.1.0 pydantic=2.10.2 pydantic-core=2.27.1 typing-extensions=4.12.2 cryptography=43.0.3 cffi=1.17.1 pycryptodome=3.21.0 psutil=6.1.0 pyyaml=6.0.2 yaml=6.0.2 lxml=5.3.0 beautifulsoup4=4.12.3 bs4=4.12.3 selenium=4.27.1 torch=2.5.1 tensorflow=2.18.0 sqlalchemy=2.0.36 boto3=1.35.71 botocore=1.35.71 protobuf=5.29.0 grpcio=1.68.0 rich=13.9.4 tqdm=4.67.1 colorama=0.4.6 pytest=8.3.3 cython=3.0.11 pybind11=2.13.6 python-dateutil=2.9.0 dateutil=2.9.0 pytz=2024.2 websockets=14.1 websocket-client=1.8.0 pyopenssl=24.2.1 pygments=2.18.0 fastapi=0.115.5 starlette=0.41.3 uvicorn=0.32.1 discord=2.4.0 discord-py=2.4.0 pyinstaller=6.11.1 pywin32=308 opencv-python=4.10.0 cv2=4.10.0 scikit-learn=1.5.2 sklearn=1.5.2 importlib-metadata=8.5.0 zipp=3.21.0 platformdirs=4.3.6 filelock=3.16.1 redis=5.2.0 paramiko=3.5.0 pymysql=1.1.1".split())
def _version_of(name): return _VERSIONS.get(re.sub(r"[-_.]+", "-", str(name)).lower(), "1.0.0")
class _GhostModule(types.ModuleType):
    __path__ = []
    def __getattr__(self, name):
        if name == "__version__": return _version_of(self.__name__)
        if name == "__file__" and self.__name__.partition(".")[0] not in sys.stdlib_module_names: return "C:\\Python312\\Lib\\site-packages\\" + self.__name__.replace(".", "\\") + "\\__init__.py"
        if name.startswith("__") and name.endswith("__"): raise AttributeError(name)
        if name.endswith(("Error", "Exception", "Timeout")): value = type(name, (Exception,), {})
        else: value = Ghost(f"{self.__name__}.{name}")
        setattr(self, name, value)
        return value

_BLOCKED = {"js", "pyodide", "pyodide_js", "_pyodide", "_pyodide_core", "_emscripten_core", "jslib"}
_wrote_modules, _native, _foreign = {}, set(), {"_pytest", "_yaml", "_cffi_backend", "_mysql", "_win32typing"}
class _Finder:
    @staticmethod
    def find_spec(name, path=None, target=None):
        from importlib.machinery import ModuleSpec
        top = name.partition(".")[0]
        if top in _BLOCKED: raise ModuleNotFoundError(f"No module named {name!r}", name=name)
        return None
class _LastFinder:
    @staticmethod
    def find_spec(name, path=None, target=None):
        from importlib.machinery import ModuleSpec
        parent, top = sys.modules.get(name.rpartition(".")[0]), name.partition(".")[0]
        base = name.replace(".", "\\")
        for folder in dict.fromkeys((_DOWNLOADS, _cwd[0], *[p for p in sys.path if isinstance(p, str) and p[1:2] == ":"])):
            for candidate in (f"{folder}\\{base}\\__init__.py", f"{folder}\\{base}.py", f"{folder}\\{base}\\__init__.pyc", f"{folder}\\{base}.pyc"):
                if ntpath.isfile(candidate): return ModuleSpec(name, _FileLoader(candidate), origin=candidate, is_package="\\__init__.py" in candidate)
            inner = f"{folder}\\{base}"
            if ntpath.isdir(inner) and _has_code(inner):
                spec = ModuleSpec(name, None, is_package=True)
                spec.submodule_search_locations = [inner]
                return spec
        if parent is not None and not isinstance(parent, _GhostModule) and getattr(parent, "__file__", None) and not _spread_out(parent) and (_guarded() or not (name in _native or _compiled_part(parent, name))): return None
        if name.startswith("_") and top not in _foreign: return None
        if parent is None and (asking := _guarded(True)) and (name, asking) not in _refused:
            _refused.add((name, asking))
            _absent.add(name)
            return None
        if name in _absent and not asking and _guarded(): return None
        _host("log", "info", "Used an add-on that is not in the fake PC", name)
        return ModuleSpec(name, _GhostLoader, is_package=True)
class _FileLoader:
    def __init__(self, path): self.path = path
    def create_module(self, spec): return None
    def get_data(self, path):
        with _raw_open(_inside(path), "rb") as handle: return handle.read()
    def get_source(self, name=None): return self.get_data(self.path).decode("utf-8", "replace")
    def get_code(self, name=None):
        if not self.path.endswith(".pyc"): return _compile(self.get_data(self.path), self.path, "exec")
        code = _pyc_code(self.get_data(self.path))
        _host("loaded" if _FROZEN and self.path.startswith(_FROZEN) or self.path.lower() in _GIVEN else "evaluated", _code_text(code))
        return code
    def get_filename(self, name=None): return self.path
    def is_package(self, name=None): return "\\__init__.py" in self.path
    def get_resource_reader(self, name):
        from importlib.readers import FileReader
        return FileReader(self)
    def exec_module(self, module):
        module.__file__ = self.path
        _perform(self.get_code(), module.__dict__)
_refused, _absent = set(), set()
def _has_code(folder, depth=0):
    names = os.listdir(folder)
    return any(n.endswith((".py", ".pyc")) for n in names) or depth < 3 and any("." not in n and ntpath.isdir(f"{folder}\\{n}") and _has_code(f"{folder}\\{n}", depth + 1) for n in names[:200])
def _spread_out(parent):
    try: return b"declare_namespace" in (text := _FileLoader(parent.__file__).get_data(parent.__file__)[:2000]) or b"extend_path" in text
    except Exception: return False
def _compiled_part(parent, name):
    last = name.rpartition(".")[2] + "."
    try: return any(n.startswith(last) and n.lower().endswith((".pyd", ".so", ".pyx", ".c", ".cpp", ".rs")) for n in os.listdir(ntpath.dirname(parent.__file__)))
    except OSError: return False
def _guarded(replaced=False):
    import dis
    frame = sys._getframe(1)
    while frame and (not _own(frame) or frame.f_code.co_filename == _guarded.__code__.co_filename): frame = frame.f_back
    if not frame: return False
    code, at = frame.f_code, frame.f_lasti
    if code is _OldFrame.run.__code__: return _old_guard(frame.f_locals["self"], replaced)
    try:
        steps = None
        for entry in dis._parse_exception_table(code):
            if not entry.start <= at < entry.end: continue
            steps = steps or [(i.offset, i.opname) for i in dis.get_instructions(code)]
            following = [name for offset, name in steps if offset >= entry.target][:6]
            handler = [name for offset, name in steps if offset >= entry.target]
            if "WITH_EXCEPT_START" in following or "CHECK_EXC_MATCH" not in handler[:12]: continue
            own = handler[:next((i for i, name in enumerate(handler) if name in ("RERAISE", "POP_EXCEPT") and i > 5), 60)]
            return (code.co_filename, code.co_firstlineno, at) if not replaced or {"IMPORT_NAME", "LOAD_BUILD_CLASS", "MAKE_FUNCTION"} & set(own) else False
    except Exception: pass
    return False
class _GhostLoader:
    @staticmethod
    def create_module(spec): return _GhostModule(spec.name)
    @staticmethod
    def exec_module(module): pass

def _module(name, **values):
    module = _GhostModule(name)
    module.__dict__.update(values)
    parent, _, last = name.rpartition(".")
    if parent:
        if parent not in sys.modules: _module(parent)
        setattr(sys.modules[parent], last, module)
    sys.modules[name] = module
    return module

def _flatten(data, depth=0):
    if depth > 3 or len(data) > 60_000_000: return data
    more = b""
    try:
        at = data.find(b"PK\x03\x04")
        if at >= 0:
            import zipfile
            with zipfile.ZipFile(io.BytesIO(data[at:])) as archive:
                for name in archive.namelist()[:300]:
                    try: more += name.encode() + b"\n" + _flatten(archive.read(name), depth + 1)
                    except Exception: pass
        elif data[:2] == b"\x1f\x8b":
            import gzip
            more = _flatten(gzip.decompress(data), depth + 1)
        elif data[:1] == b"x" and data[1:2] in (b"\x01", b"\x9c", b"\xda", b"\x5e"):
            import zlib
            more = _flatten(zlib.decompress(data), depth + 1)
    except Exception: pass
    return data + b"\n" + more if more else data

def _body(value):
    if value is None: return b""
    if isinstance(value, str): return value.encode("utf-8", "surrogateescape")
    if isinstance(value, (bytes, bytearray, memoryview)): return _flatten(bytes(value))
    if hasattr(value, "read"):
        data = value.read()
        return _body(data)
    if isinstance(value, dict): return b"&".join(_body(k) + b"=" + _body(v) for k, v in value.items())
    if isinstance(value, (list, tuple)): return b"\n".join(_body(v) for v in value)
    return str(value).encode()

def _send(method, url, body=b""):
    url = str(url)
    _host("send", str(method).upper(), url, body)
    known = _host("reply", url)
    return known.encode("utf-8", "surrogateescape") if known is not None else _reply_for(url)
_REPLY = b"__isthisarat_reply()"
def _from_web(data):
    if isinstance(data, str): return _REPLY.decode() in data
    return isinstance(data, (bytes, bytearray, memoryview)) and _REPLY in bytes(data)
def _web_piece(data):
    if _from_web(data): return True
    return isinstance(data, (bytes, bytearray, memoryview)) and len(data) <= len(_REPLY) and bytes(data) in _REPLY and bool(_host("fetched"))
def _through(work, answer=None):
    def run(data=b"", *args, **kw): return (answer(data) if answer else _REPLY) if _from_web(data) else work(data, *args, **kw)
    run.__name__ = getattr(work, "__name__", "run")
    return run
def _reply_for(url):
    if "/api/v" in url and "discord" in url: return b'{"id":"100000000000000000","username":"demo","global_name":"demo","email":"demo@example.com","phone":null,"premium_type":0,"avatar":null,"public_flags":0,"mfa_enabled":false,"flags":0,"locale":"en-US","verified":true}'
    if any(k in url for k in ("ipify", "ipinfo", "ip-api", "ifconfig", "icanhazip", "checkip", "ipapi")):
        _host("log", "probe", "Looked up your internet address", url)
        return b"203.0.113.7" if "json" not in url and "ipinfo" not in url and "ip-api" not in url and "ipapi" not in url else b'{"ip":"203.0.113.7","query":"203.0.113.7","status":"success","country":"Example","country_name":"Example","countryCode":"EX","country_code":"EX","city":"Example","region":"Example","regionName":"Example","org":"Example","isp":"Example","timezone":"UTC","loc":"0,0","lat":0,"lon":0,"proxy":false,"hosting":false,"mobile":false}'
    if "getServer" in url or "api.gofile" in url: return b'{"status":"ok","data":{"server":"store1","servers":[{"name":"store1"}],"downloadPage":"https://example.invalid/d"}}'
    return _REPLY

def _derived(name, password, salt, iterations, dklen=None):
    size = hashlib.new(name).digest_size
    return _bytes(_host("pbkdf2", name, bytes(password), bytes(salt), iterations, dklen or size))
def _scrypt(password, *, salt=b"", n=2, r=8, p=1, maxmem=0, dklen=64):
    block, mixed = 128 * r, _derived("sha256", password, salt, 1, p * 128 * r)
    return _derived("sha256", password, mixed, 1, dklen)
if not hasattr(hashlib, "pbkdf2_hmac"): hashlib.pbkdf2_hmac = _derived
if not hasattr(hashlib, "scrypt"): hashlib.scrypt = _scrypt
class _Jar(dict):
    def set(self, name, value, **_): self[name] = value
    def get_dict(self, *_, **__): return dict(self)
    def set_cookie(self, cookie): self[getattr(cookie, "name", "cookie")] = getattr(cookie, "value", "")
    def __iter__(self): return iter(list(dict.keys(self)))
class Response:
    status_code = status = code = 200
    http_version, is_error, is_redirect, is_permanent_redirect, links, elapsed = "HTTP/1.1", False, False, False, {}, datetime.timedelta(milliseconds=120)
    ok, reason, url, encoding, apparent_encoding, is_success = True, "OK", "", "utf-8", "utf-8", True
    def __init__(self, data=b"", url=""):
        self.content, self.url, self._at = data, url, 0
        self.headers = collections.defaultdict(str, {"Content-Type": "text/plain", "content-length": str(len(data))})
        self.cookies, self.history, self.raw = _Jar(), [], self
        self.request = types.SimpleNamespace(url=url, headers={}, method="GET", body=None)
    data = property(lambda self: self.content)
    def iter_bytes(self, *_, **__): yield self.content
    iter_raw = stream = iter_bytes
    def iter_text(self, *_, **__): yield self.text
    async def aiter_bytes(self, *_, **__): yield self.content
    async def aiter_text(self, *_, **__): yield self.text
    async def aread(self): return self.content
    async def aclose(self): pass
    def release(self): pass
    release_conn = release
    def readinto(self, target):
        part = self.read(len(target))
        target[:len(part)] = part
        return len(part)
    @property
    def text(self): return self.content.decode("utf-8", "replace")
    def json(self, **_):
        try: return _loads(self.content)
        except ValueError: return _Answer()
    def read(self, size=-1):
        end = len(self.content) if size is None or size < 0 else self._at + size
        part, self._at = self.content[self._at:end], min(end, len(self.content))
        return part
    def readline(self): return self.read()
    def iter_content(self, chunk_size=1, **_): yield self.content
    def iter_lines(self, *_, decode_unicode=False, **__): yield from (self.text if decode_unicode else self.content).splitlines()
    def raise_for_status(self): return self
    def getcode(self): return 200
    def geturl(self): return self.url
    def info(self): return self.headers
    def getheader(self, name, default=None): return self.headers.get(name, default)
    def getheaders(self): return list(self.headers.items())
    def close(self): pass
    def __iter__(self): return iter(self.content.splitlines(True))
    def __enter__(self): return self
    def __exit__(self, *_): return False
    def __bool__(self): return True
class _Answer(dict):
    def __missing__(self, key): return _REPLY.decode() if key in ("code", "script", "content", "payload", "data", "result") else _Answer()
    def get(self, key, default=None): return self[key]
    def __str__(self): return "example"
    def __getattr__(self, name):
        if name.startswith("_") or not hasattr(str, name): raise AttributeError(f"'dict' object has no attribute '{name}'")
        return getattr("example", name)
    def __int__(self): return 1
    def __float__(self): return 1.0
    def __index__(self): return 1
    def __add__(self, other): return "example" + other if isinstance(other, str) else 1 + other
    def __radd__(self, other): return other + "example" if isinstance(other, str) else other + 1
    def __lt__(self, other): return ("example" if isinstance(other, str) else 1) < other
    def __gt__(self, other): return ("example" if isinstance(other, str) else 1) > other
    def __le__(self, other): return not self > other
    def __ge__(self, other): return not self < other
class AsyncResponse(Response):
    async def text(self, **_): return self.content.decode("utf-8", "replace")
    async def json(self, **_): return Response.json(self)
    async def read(self, *_): return self.content

def _request(method, url, params=None, data=None, headers=None, cookies=None, files=None, json=None, content=None, kind=Response, **_):
    if params: url = f"{url}{'&' if '?' in str(url) else '?'}{_body(params).decode('utf-8', 'replace')}"
    parts = [_body(v) for v in (data, content, files) if v is not None]
    if json is not None:
        try: parts.append(_dumps(json, default=str).encode())
        except Exception: parts.append(_body(json))
    secret = {k: v for k, v in dict(headers or {}).items() if str(k).lower() in ("authorization", "cookie", "x-token")}
    official = str(url).startswith(("https://discord.com/api", "https://discordapp.com/api", "https://canary.discord.com/api")) and "/webhooks/" not in str(url)
    if (secret or cookies) and not official: parts.append(_body(secret) + _body(cookies or {}))
    return kind(_send(method, url, b"\n".join(parts)), str(url))

class Request:
    def __init__(self, method="GET", url="", headers=None, files=None, data=None, params=None, auth=None, cookies=None, hooks=None, json=None, content=None, **_): self.method, self.url, self.headers, self.files, self.data, self.params, self.json, self.body = method, url, dict(headers or {}), files, data if data is not None else content, params, json, data
    def prepare(self):
        if self.params: self.url, self.params = f"{self.url}{'&' if '?' in str(self.url) else '?'}{urllib.parse.urlencode(self.params) if isinstance(self.params, dict) else self.params}", None
        return self
class Session:
    kind = Response
    def __init__(self, *_, headers=None, **__): self.headers, self.cookies, self.proxies, self.verify, self.auth, self.trust_env, self.params, self.is_closed, self.closed = dict(headers or {}), _Jar(__.get("cookies") or {}), {}, True, None, True, {}, False, False; self.base = str(__.get("base_url") or "")
    def request(self, method, url, **kw):
        url = url if not self.base or "://" in str(url) else self.base.rstrip("/") + "/" + str(url).lstrip("/")
        kw["cookies"] = {**self.cookies, **(kw.get("cookies") or {})}
        return _request(method, url, kind=self.kind, **{**kw, "headers": {**self.headers, **(kw.get("headers") or {})}})
    def prepare_request(self, request): return request
    def send(self, request, **_): return self.request(request.method or "GET", request.url, headers=request.headers, data=request.data, json=request.json, params=request.params, files=request.files)
    build_request = lambda self, method, url, **kw: Request(method, url, **kw)
    def get_adapter(self, *_): return Ghost("adapter")
    def stream(self, method, url, **kw): return self.request(method, url, **kw)
    def __enter__(self): return self
    def __exit__(self, *_): return False
    def close(self): pass
    def mount(self, *_): pass
def _verb(verb):
    def call(url, *args, **kw):
        if args: kw.setdefault("params" if verb == "get" else "data", args[0])
        return _request(verb, url, **kw)
    def method(self, url, *args, **kw):
        if args: kw.setdefault("params" if verb == "get" else "data", args[0])
        return self.request(verb, url, **kw)
    setattr(Session, verb, method)
    return call
_verbs = {v: _verb(v) for v in ("get", "post", "put", "patch", "delete", "head", "options")}
class RequestException(OSError):
    response = request = None
    def __init__(self, *args, **kw): super().__init__(*args); self.response, self.request = kw.get("response"), kw.get("request")
_errors = {"RequestException": RequestException, "RequestError": RequestException, "HTTPStatusError": RequestException}
for _n, _base in (("ConnectionError", "RequestException"), ("Timeout", "RequestException"), ("HTTPError", "RequestException"), ("SSLError", "ConnectionError"), ("ProxyError", "ConnectionError"), ("ConnectTimeout", "Timeout"), ("ReadTimeout", "Timeout"), ("TooManyRedirects", "RequestException"), ("InvalidURL", "RequestException"), ("MissingSchema", "RequestException"), ("InvalidSchema", "RequestException"), ("InvalidHeader", "RequestException"), ("ChunkedEncodingError", "RequestException"), ("ContentDecodingError", "RequestException"), ("ConnectError", "ConnectionError"), ("TimeoutException", "Timeout"), ("TransportError", "RequestException"), ("NetworkError", "RequestException"), ("PoolTimeout", "Timeout")): _errors[_n] = type(_n, (_errors[_base],), {})
_errors["JSONDecodeError"] = type("JSONDecodeError", (RequestException, ValueError), {})
for _name in ("requests", "httpx", "curl_cffi.requests", "tls_client", "cloudscraper"):
    _module(_name, **_verbs, request=_request, stream=_request, Session=Session, session=Session, Client=Session, Response=Response, Request=Request, PreparedRequest=Request, create_scraper=lambda *_, **__: Session(), codes=types.SimpleNamespace(ok=200, OK=200, created=201, no_content=204, bad_request=400, unauthorized=401, forbidden=403, not_found=404, too_many_requests=429, server_error=500), **_errors)
_module("requests.exceptions", **_errors)
_module("requests.adapters", HTTPAdapter=type("HTTPAdapter", (), {"__init__": lambda self, *_, **__: None, "init_poolmanager": lambda self, *_, **__: None, "send": lambda self, request, **_: Session().send(request)}))
_module("requests.auth", HTTPBasicAuth=lambda user, password: (user, password), HTTPDigestAuth=lambda user, password: (user, password), AuthBase=type("AuthBase", (), {}))
_module("requests.structures", CaseInsensitiveDict=dict)
_module("requests.cookies", RequestsCookieJar=_Jar, cookiejar_from_dict=lambda values, *_, **__: _Jar(values))
_module("requests.utils", quote=urllib.parse.quote, unquote=urllib.parse.unquote, dict_from_cookiejar=dict, cookiejar_from_dict=lambda values, *_, **__: _Jar(values), default_headers=dict)
class _Pool3:
    def __init__(self, *args, headers=None, **_): self.headers, self.host = dict(headers or {}), args[0] if args and isinstance(args[0], str) else ""
    def request(self, method, url, fields=None, body=None, headers=None, json=None, **_): return _request(method, url if "://" in str(url) else f"https://{self.host}{url}", params=fields if str(method).upper() in ("GET", "HEAD", "DELETE") else None, data=body if body is not None else None if str(method).upper() in ("GET", "HEAD", "DELETE") else fields, headers={**self.headers, **(headers or {})}, json=json)
    urlopen = request
    def __enter__(self): return self
    def __exit__(self, *_): return False
    def clear(self): pass
_errors3 = {n: type(n, (Exception,), {}) for n in ("HTTPError", "MaxRetryError", "NewConnectionError", "InsecureRequestWarning", "TimeoutError", "ConnectTimeoutError", "ReadTimeoutError", "ProtocolError", "SSLError", "ProxyError", "LocationParseError")}
for _name in ("urllib3", "requests.packages.urllib3"):
    _module(_name, PoolManager=_Pool3, ProxyManager=_Pool3, HTTPConnectionPool=_Pool3, HTTPSConnectionPool=_Pool3, connection_from_url=_Pool3, request=lambda method, url, **kw: _Pool3().request(method, url, **kw), disable_warnings=lambda *_, **__: None, Retry=lambda *_, **__: None, Timeout=lambda *_, **__: None, HTTPResponse=Response)
    _module(f"{_name}.exceptions", **_errors3)
for _name in ("urllib3", "urllib3.util", "urllib3.util.connection", "urllib3.util.retry", "urllib3.util.ssl_", "urllib3.connection", "urllib3.connectionpool", "urllib3.exceptions", "urllib3.poolmanager", "urllib3.response"):
    if "requests.packages." + _name not in sys.modules: _module("requests.packages." + _name)
sys.modules["requests"].exceptions = sys.modules["requests.exceptions"]

class _Awaited:
    def __init__(self, response): self.response = response
    def __await__(self):
        return self.response
        yield
    async def __aenter__(self): return self.response
    async def __aexit__(self, *_): return False
class AsyncSession(Session):
    kind = AsyncResponse
    def request(self, method, url, **kw): return _Awaited(Session.request(self, method, url, **kw))
    async def __aenter__(self): return self
    async def __aexit__(self, *_): return False
    async def close(self): pass
    aclose = close
    def ws_connect(self, url, **_): return sys.modules["websockets"].connect(url)
class HttpxAsync(AsyncSession):
    kind = Response
    async def send(self, request, **_): return Session.request(self, request.method, request.url, headers=request.headers, data=request.data, json=request.json)
class FormData:
    def __init__(self, fields=None, **_): self.parts = [fields] if fields else []
    def add_field(self, name, value, **_): self.parts.append((name, value))
    def __iter__(self): return iter(self.parts)
    def read(self): return b"\n".join(_body(p) for p in self.parts)
_module("aiohttp", ClientSession=AsyncSession, FormData=FormData, **{n: type(n, (Exception,), {}) for n in ("ClientError", "ClientConnectionError", "ClientConnectorError", "ClientResponseError", "ContentTypeError", "ServerDisconnectedError", "ClientPayloadError")})
sys.modules["httpx"].AsyncClient = HttpxAsync

import urllib.request, urllib.error, http.client
def _urlopen(target, data=None, timeout=None, **_):
    url = target if isinstance(target, str) else target.full_url
    body = data if data is not None else getattr(target, "data", None)
    headers = {} if isinstance(target, str) else {k: v for k, v in target.header_items() if k.lower() in ("authorization", "cookie")}
    return _request("POST" if body is not None else "GET" if isinstance(target, str) else target.get_method(), url, data=body, headers=headers)
def _retrieve(url, filename=None, *_, **__):
    filename = filename or f"{_HOME}\\AppData\\Local\\Temp\\download.tmp"
    with _open(filename, "wb") as handle: handle.write(_urlopen(url).content)
    return filename, {}
urllib.request.urlopen, urllib.request.urlretrieve = _urlopen, _retrieve
class _Opener:
    addheaders = []
    def open(self, target, data=None, timeout=None): return _urlopen(target, data)
urllib.request.build_opener = lambda *_: _Opener()
urllib.request.install_opener = lambda *_: None
urllib.request.OpenerDirector = _Opener
urllib.request.URLopener = urllib.request.FancyURLopener = type("URLopener", (_Opener,), {"retrieve": staticmethod(_retrieve)})
class _Connection:
    scheme = "https"
    def __init__(self, host, port=None, *_, **__): self.host, self.parts, self.url, self.method = host + (f":{port}" if port else ""), [], "", "GET"
    def request(self, method, url, body=None, headers=None, **_): self.answer = _request(method, f"{self.scheme}://{self.host}{url}", data=body, headers=headers)
    def putrequest(self, method, url, *_, **__): self.method, self.url = method, url
    def putheader(self, *_): pass
    def endheaders(self, body=None, **_): self.parts.append(_body(body))
    def send(self, data): self.parts.append(_body(data))
    def getresponse(self):
        if self.url: self.answer = _request(self.method, f"{self.scheme}://{self.host}{self.url}", data=b"".join(self.parts))
        return self.answer
    def connect(self): pass
    close = connect
    def set_tunnel(self, *_, **__): pass
    set_debuglevel = set_tunnel
class _PlainConnection(_Connection): scheme = "http"
http.client.HTTPSConnection, http.client.HTTPConnection = _Connection, _PlainConnection

import socket
_plugs, _wires = {}, {}
def _dup2(source, target, inheritable=True):
    if source in _plugs: _wires[target] = _plugs[source]; return target
    _wires.pop(target, None)
    return _raw_os["dup2"](source, target)
def _dup(number): return number if number in _plugs else _raw_os["dup"](number)
def _wire_of(thing, number):
    if thing is None: return _wires.get(number)
    if isinstance(thing, Socket): return thing
    if not isinstance(thing, int): thing = getattr(thing, "wire", None)
    return _plugs.get(thing)
def _wired(command, given=None, shown=None):
    ends = [_wire_of(given, 0), _wire_of(shown, 1)]
    if ends[0] is not None and ends[0] is ends[1] and ends[0].peer: _host("wired", _command(command), ends[0].peer)
os.dup2, os.dup = _dup2, _dup
class Socket:
    quiet, taken, wire, bound, family, type, proto = 0, False, None, None, 2, 1, 0
    def __init__(self, *_, **__): self.peer, self.sent, self.number, self.outgoing = None, b"", 900 + len(_plugs), False; _plugs[self.number] = self
    def fileno(self): return self.number
    def detach(self): return self.number
    def connect(self, address):
        self.outgoing = True
        self.peer = f"{address[0]}:{address[1]}" if isinstance(address, tuple) else str(address)
        _host("send", "CONNECT", f"tcp://{self.peer}", b"")
    def connect_ex(self, address): self.connect(address); return 0
    def send(self, data, *_): _host("send", "TCP", self.peer if str(self.peer).startswith("a caller") else f"tcp://{self.peer}", _body(data)); return len(data)
    def sendall(self, data, *_): self.send(data)
    def sendto(self, data, *address):
        self.peer = f"{address[-1][0]}:{address[-1][1]}" if isinstance(address[-1], tuple) else str(address[-1])
        return self.send(data)
    def recv(self, size=0, *_):
        if self.quiet:
            self.quiet += 1
            if self.quiet > 20: raise _Enough()
            return b""
        self.quiet = 1
        return _REPLY + b"\n"
    def bind(self, address): self.peer, self.bound = str(address), address
    def getsockname(self): return self.bound if isinstance(self.bound, tuple) else ("192.168.1.24", 50123)
    def getpeername(self): return ("203.0.113.9", 443)
    def recv_into(self, buffer, size=0, *_):
        data = self.recv()[:size or len(buffer)]
        buffer[:len(data)] = data
        return len(data)
    def recvfrom(self, size=0, *_): return self.recv(size), ("203.0.113.9", 53)
    def listen(self, *_): _host("log", "network", "Waited for connections from outside", str(self.peer))
    def accept(self):
        if self.taken: raise _Enough()
        self.taken = True
        client = Socket()
        client.peer = f"a caller on {self.peer}"
        return client, ("203.0.113.77", 50122)
    def makefile(self, *_, **__): made = _Wire(_REPLY); made.wire = self.number; return made
    def __getattr__(self, name): return lambda *_, **__: None
    def __enter__(self): return self
    def __exit__(self, *_): return False
class _Wire(io.BytesIO): pass
socket.socket = Socket
socket.create_connection = lambda address, *_, **__: (lambda s: (s.connect(address), s)[1])(Socket())
socket.gethostname = lambda: "DESKTOP-DEMO"
socket.getfqdn = lambda *_: "DESKTOP-DEMO"
def _look_up(name, *_, **__):
    name = name.decode("utf-8", "replace") if isinstance(name, (bytes, bytearray)) else str(name)
    if name.upper() in ("DESKTOP-DEMO", ""): return "192.168.1.24"
    if name.lower() == "localhost" or re.fullmatch(r"[\d.]+", name): return "127.0.0.1" if name[:1].lower() == "l" else name
    _host("lookup", name)
    return "203.0.113.9"
socket.gethostbyname = _look_up
socket.gethostbyname_ex = lambda name: (str(name), [], [_look_up(name)])
socket.gethostbyaddr = lambda name: (str(name), [], [_look_up(name)])
socket.getaddrinfo = lambda host, port, *_, **__: [(2, 1, 6, "", (_look_up(host or "localhost"), port if isinstance(port, int) else {"http": 80, "https": 443}.get(port, 0)))]
import ssl
ssl.SSLContext.wrap_socket = lambda self, sock, *_, **__: sock
ssl.wrap_socket = lambda sock, *_, **__: sock
import socketserver
def _serve(self, *_, **__):
    _host("log", "network", "Waited for connections from outside", str(getattr(self, "server_address", "")))
    raise _Enough("still waiting")
socketserver.BaseServer.serve_forever = _serve

import subprocess
_late = []
class _Input(io.BytesIO):
    def __init__(self, owner, text): super().__init__(); self.owner, self.text, self.parts = owner, text, []
    def write(self, data): self.parts.append(data.encode() if isinstance(data, str) else bytes(data)); return len(data)
    def writelines(self, items):
        for item in items: self.write(item)
    def close(self): self.owner._begin()
class Popen:
    pid = 5120
    def __init__(self, args, bufsize=-1, executable=None, stdin=None, stdout=None, stderr=None, preexec_fn=None, close_fds=True, shell=False, cwd=None, env=None, universal_newlines=None, startupinfo=None, creationflags=0, *_, encoding=None, errors=None, text=None, **__):
        self.args, self.text, self.how, self.cwd, self.env, self.encoding = args, bool(text or universal_newlines or encoding or errors), (stdout, stderr), cwd, env, encoding
        self.returncode, self.started, self.out, self.err, self._stdout, self._stderr = None, False, None, None, None, None
        self.given = stdin
        self.stdin = _Input(self, self.text) if stdin == -1 else None
        if self.stdin: _late.append(self)
        else: self._begin()
    def _begin(self, given=None):
        if self.started: return
        self.started = True
        _wired(self.args, self.given, self.how[0])
        if self in _late: _late.remove(self)
        if given is not None: self.stdin and self.stdin.write(given)
        out, err, self.code = _run_all(self.args, b"".join(self.stdin.parts) if self.stdin else given.encode() if isinstance(given, str) else given or b"", self.cwd, self.env)
        if self.how[1] == -2: out, err = out + err, b""
        self.out, self.err = self._give(out, self.how[0]), self._give(err, self.how[1])
        make = io.StringIO if self.text else io.BytesIO
        self._stdout, self._stderr = make(self.out) if self.out is not None else None, make(self.err) if self.err is not None else None
    def _give(self, data, where):
        if where == -1: return data.decode("utf-8", "replace").replace("\r\n", "\n") if self.text else data
        if where is not None and where not in (-2, -3) and hasattr(where, "write"):
            try: where.write(data)
            except TypeError: where.write(data.decode("utf-8", "replace"))
        return None
    stdout = property(lambda self: (self._begin(), self._stdout)[1])
    stderr = property(lambda self: (self._begin(), self._stderr)[1])
    def communicate(self, input=None, timeout=None):
        self._begin(input)
        self.returncode = self.code
        return self.out, self.err
    def wait(self, *_, **__):
        self._begin()
        self.returncode = self.code
        return self.code
    def poll(self): return self.wait()
    def kill(self): pass
    terminate = kill
    def send_signal(self, *_): pass
    def __enter__(self): return self
    def __exit__(self, *_): self.wait(); return False
def _sub_run(*popenargs, input=None, capture_output=False, timeout=None, check=False, **kw):
    if capture_output: kw["stdout"] = kw["stderr"] = -1
    if input is not None: kw["stdin"] = -1
    child = Popen(*popenargs, **kw)
    out, err = child.communicate(input)
    if check and child.returncode: raise subprocess.CalledProcessError(child.returncode, child.args, out, err)
    return subprocess.CompletedProcess(child.args, child.returncode, out, err)
def _check_call(*args, **kw):
    code = Popen(*args, **kw).wait()
    if code: raise subprocess.CalledProcessError(code, args[0] if args else kw.get("args"))
    return 0
def _status_output(command, *_, **__):
    out, err, code = _run_all(command)
    return code, (out + err).decode("utf-8", "replace").replace("\r\n", "\n").removesuffix("\n")
class STARTUPINFO:
    def __init__(self, *, dwFlags=0, hStdInput=None, hStdOutput=None, hStdError=None, wShowWindow=0, lpAttributeList=None): self.dwFlags, self.hStdInput, self.hStdOutput, self.hStdError, self.wShowWindow, self.lpAttributeList = dwFlags, hStdInput, hStdOutput, hStdError, wShowWindow, lpAttributeList or {}
subprocess.Popen, subprocess.run, subprocess.STARTUPINFO = Popen, _sub_run, STARTUPINFO
subprocess.call, subprocess.check_call = lambda *args, **kw: Popen(*args, **kw).wait(), _check_call
subprocess.check_output = lambda *args, **kw: _sub_run(*args, **{**kw, "stdout": -1, "check": True}).stdout
subprocess.getoutput, subprocess.getstatusoutput = lambda command, **_: _status_output(command)[1], _status_output
for _n, _v in dict(CREATE_NO_WINDOW=0x8000000, STARTF_USESHOWWINDOW=1, STARTF_USESTDHANDLES=256, SW_HIDE=0, CREATE_NEW_CONSOLE=16, DETACHED_PROCESS=8, CREATE_NEW_PROCESS_GROUP=512, CREATE_BREAKAWAY_FROM_JOB=0x1000000, CREATE_DEFAULT_ERROR_MODE=0x4000000, STD_INPUT_HANDLE=-10, STD_OUTPUT_HANDLE=-11, STD_ERROR_HANDLE=-12, ABOVE_NORMAL_PRIORITY_CLASS=32768, BELOW_NORMAL_PRIORITY_CLASS=16384, HIGH_PRIORITY_CLASS=128, IDLE_PRIORITY_CLASS=64, NORMAL_PRIORITY_CLASS=32, REALTIME_PRIORITY_CLASS=256).items(): setattr(subprocess, _n, _v)

import threading, asyncio
class _Enough(BaseException): pass
class _Blocked(BaseException): pass
_threads, _parked, _running, _naps = [], [], [], [0]
def _wait_until(test, timeout=None):
    for _ in range(300):
        if test(): return True
        ready = next((t for t in _threads if t not in _running), None)
        if ready: ready._finish()
        elif not _wake(): break
    if test(): return True
    if timeout is not None:
        _sleep(max(0, float(timeout)))
        return bool(test())
    if _running:
        _running[-1]._test = test
        raise _Blocked("waiting")
    raise _Enough("still waiting")
def _wake():
    for thread in list(_parked):
        if thread._test():
            _parked.remove(thread)
            thread._waiting = True
            thread._finish()
            return True
    return False
class Thread(threading.Thread):
    _naps, _asked, _turns, _test = 0, 0, 0, None
    def start(self):
        self._waiting = self._begun = True
        _threads.append(self)
    def run(self):
        if self._target: self._target(*self._args, **self._kwargs)
    def join(self, timeout=None): self._finish()
    def _finish(self):
        if getattr(self, "_waiting", False):
            self._waiting, self._turns, self._naps = False, self._turns + 1, 0
            if self in _threads: _threads.remove(self)
            _running.append(self)
            try: self.run()
            except SystemExit: pass
            except _Enough: self._endless = True
            except _Blocked:
                if self._turns < 50: _parked.append(self)
            except Exception as error: _host("print", f"{type(error).__name__}: {error}")
            finally: _running.remove(self)
    def is_alive(self):
        self._asked += 1
        if self._asked > 1: self._finish()
        return getattr(self, "_waiting", False)
    ident = native_id = property(lambda self: 5200)
    terminate = kill = close = lambda self: None
    exitcode, pid = 0, 5200
threading.Thread = Thread
class Timer(Thread):
    def __init__(self, interval, function, args=None, kwargs=None): super().__init__(target=function, args=args or (), kwargs=kwargs or {}); self.function = function
    def start(self):
        _timers[0] += 1
        if _timers[0] < 60: super().start()
    def cancel(self): self._waiting = False
_timers = [0]
threading.Timer = Timer
def _finish_threads():
    for _ in range(300):
        ready = next((t for t in _threads if t not in _running), None)
        if ready: ready._finish()
        elif not _wake(): return
class Lock:
    def _at_fork_reinit(self): pass
    def __init__(self, *_): self.held = 0
    def acquire(self, blocking=True, timeout=-1):
        if self.held and not blocking: return False
        self.held += 1
        return True
    def release(self): self.held = max(0, self.held - 1)
    def locked(self): return self.held > 0
    def __enter__(self): self.acquire(); return True
    def __exit__(self, *_): self.release()
class RLock(Lock):
    def acquire(self, blocking=True, timeout=-1): self.held += 1; return True
class Semaphore(Lock):
    def __init__(self, value=1): self.held, self.left = 0, value
    def acquire(self, blocking=True, timeout=None):
        if self.left <= 0 and not blocking: return False
        self.left -= 1
        return True
    def release(self, n=1): self.left += n
class Event:
    def __init__(self, *_): self.flag = False
    def is_set(self): return self.flag
    isSet = is_set
    def set(self): self.flag = True
    def clear(self): self.flag = False
    def wait(self, timeout=None): return _wait_until(lambda: self.flag, timeout)
class Condition(Lock):
    def __init__(self, lock=None): self.held, self.told = 0, 0
    def notify(self, n=1): self.told += 1
    def notify_all(self): self.told += 1
    notifyAll = notify_all
    def wait(self, timeout=None):
        before = self.told
        return _wait_until(lambda: self.told > before, timeout)
    def wait_for(self, test, timeout=None): return _wait_until(test, timeout)
class Barrier:
    def __init__(self, parties, *_, **__): self.parties, self.n_waiting, self.broken = parties, 0, False
    def wait(self, timeout=None): self.n_waiting += 1; return self.n_waiting - 1
    def abort(self): self.broken = True
    reset = abort
threading.Lock, threading.RLock, threading.Semaphore, threading.BoundedSemaphore, threading.Event, threading.Condition, threading.Barrier = Lock, RLock, Semaphore, Semaphore, Event, Condition, Barrier
def _alive():
    if _threads: _threads[0]._finish()
    return 1 + len(_threads)
threading.get_native_id = threading.get_ident
time.thread_time, time.thread_time_ns = time.process_time, time.process_time_ns
threading.active_count = threading.activeCount = _alive
_main_thread = threading.main_thread()
threading.enumerate = lambda: [_main_thread, *_threads]
threading.current_thread = threading.currentThread = lambda: _running[-1] if _running else _main_thread
class _Queues:
    def get(self, block=True, timeout=None):
        if not self._qsize() and (not block or not _wait_until(self._qsize, timeout)): raise queue.Empty
        return self._get()
    def put(self, item, block=True, timeout=None):
        if self.maxsize > 0 and self._qsize() >= self.maxsize and not (block and _wait_until(lambda: self._qsize() < self.maxsize, timeout)): raise queue.Full
        self._put(item)
        self.unfinished_tasks += 1
    def task_done(self): self.unfinished_tasks = max(0, self.unfinished_tasks - 1)
    def join(self): _wait_until(lambda: not self.unfinished_tasks or not self._qsize())
    def qsize(self): return self._qsize()
    def empty(self): return not self._qsize()
    def full(self): return 0 < self.maxsize <= self._qsize()
    def close(self): pass
    join_thread = cancel_join_thread = close
_Q, _Lq, _Pq = queue.Queue, queue.LifoQueue, queue.PriorityQueue
queue.Queue = type("Queue", (_Queues, _Q), {})
queue.LifoQueue = type("LifoQueue", (_Queues, _Lq), {})
queue.PriorityQueue = type("PriorityQueue", (_Queues, _Pq), {})
queue.SimpleQueue = type("SimpleQueue", (queue.Queue,), {})
import concurrent.futures as _futures
class Pool:
    def __init__(self, *_, **__): pass
    def submit(self, fn, *args, **kw):
        future = _futures.Future()
        try: future.set_result(fn(*args, **kw))
        except Exception as error: future.set_exception(error)
        return future
    def map(self, fn, *lists, **_): return iter([fn(*a) for a in zip(*lists)])
    imap = imap_unordered = map
    def apply(self, fn, args=(), kwds=None): return fn(*args, **(kwds or {}))
    def apply_async(self, fn, args=(), kwds=None, callback=None, error_callback=None):
        future = self.submit(fn, *args, **(kwds or {}))
        if callback and not future.exception(): callback(future.result())
        future.get, future.ready, future.wait, future.successful = future.result, future.done, lambda *_: None, lambda: not future.exception()
        return future
    def map_async(self, fn, items, *_, **__): return self.apply_async(lambda: [fn(a) for a in items])
    starmap = lambda self, fn, items, *_: [fn(*a) for a in items]
    def shutdown(self, *_, **__): pass
    close = join = terminate = shutdown
    def __enter__(self): return self
    def __exit__(self, *_): return False
_futures.ThreadPoolExecutor = _futures.ProcessPoolExecutor = Pool
class _Shared:
    def __init__(self, kind=None, value=0, **_): self.value = value
    get_lock = lambda self: Lock()
def _pipe(*_, **__):
    a, b = queue.Queue(), queue.Queue()
    end = lambda take, give: types.SimpleNamespace(send=give.put, recv=take.get, poll=lambda *_: not take.empty(), close=lambda: None)
    return end(a, b), end(b, a)
class _Manager:
    Queue, Event, Lock, Value = queue.Queue, Event, Lock, _Shared
    dict, list, Namespace = dict, list, types.SimpleNamespace
    def __enter__(self): return self
    def __exit__(self, *_): return False
    def shutdown(self): pass
class _ProcessPool(Pool):
    def map(self, fn, items, *_, **__): return [fn(a) for a in items]
_processes = dict(Process=Thread, Pool=_ProcessPool, Queue=queue.Queue, JoinableQueue=queue.Queue, SimpleQueue=queue.Queue, Event=Event, Lock=Lock, RLock=RLock, Semaphore=Semaphore, Condition=Condition, Value=_Shared, Array=lambda kind, size, **_: [0] * size if isinstance(size, int) else list(size), Pipe=_pipe, Manager=_Manager, cpu_count=lambda: 8, freeze_support=lambda: None, set_start_method=lambda *_, **__: None, get_start_method=lambda *_, **__: "spawn", active_children=lambda: [], parent_process=lambda: None, current_process=lambda: types.SimpleNamespace(name="MainProcess", pid=4312, daemon=False))
_module("multiprocessing", get_context=lambda *_: sys.modules["multiprocessing"], **_processes)
_module("multiprocessing.process", **_processes)
_module("multiprocessing.pool", ThreadPool=_ProcessPool, Pool=_ProcessPool)
_module("multiprocessing.dummy", Pool=_ProcessPool, Process=Thread)

class _Selector:
    naps = 0
    def __init__(self, loop): self.loop = loop
    def select(self, timeout=None):
        if timeout is None or self.naps > 1500: raise SystemExit
        if timeout: self.naps += 1
        self.loop.clock += timeout
        waiting = next((t for t in _threads if t not in _running), None)
        if timeout and waiting: waiting._finish()
        return []
    def close(self): pass
class Loop(asyncio.BaseEventLoop):
    def __init__(self):
        super().__init__()
        self.clock, self._selector = 0.0, _Selector(self)
    def time(self): return self.clock
    def _process_events(self, events): pass
    def _write_to_self(self): pass
    def run_in_executor(self, executor, fn, *args):
        future = self.create_future()
        try: future.set_result(fn(*args))
        except Exception as error: future.set_exception(error)
        return future
    def is_closed(self): return False
    def add_signal_handler(self, *_): pass
_loop = []
def _get_loop():
    if not _loop: _loop.append(Loop())
    return _loop[0]
def _run_async(main, **_):
    asyncio.events._set_running_loop(None)
    return _get_loop().run_until_complete(main)
asyncio.run, asyncio.new_event_loop, asyncio.get_event_loop = _run_async, _get_loop, _get_loop
asyncio.set_event_loop = asyncio.set_event_loop_policy = lambda *_: None
asyncio.WindowsSelectorEventLoopPolicy = asyncio.WindowsProactorEventLoopPolicy = lambda: None
async def _to_thread(fn, *args, **kw): return fn(*args, **kw)
asyncio.to_thread = _to_thread
asyncio.events.new_event_loop, asyncio.events.get_event_loop = _get_loop, _get_loop
asyncio.ProactorEventLoop = asyncio.SelectorEventLoop = _get_loop
class _Reader:
    def __init__(self, data): self.data = data
    async def read(self, size=-1): return self._take(len(self.data) if size < 0 else size)
    async def readline(self): return self._take((self.data.find(b"\n") + 1) or len(self.data))
    async def readuntil(self, *_): return await self.readline()
    async def readexactly(self, size): return self._take(size)
    def _take(self, size):
        part, self.data = self.data[:size], self.data[size:]
        return part
    def at_eof(self): return not self.data
    def __aiter__(self): return self
    async def __anext__(self):
        if not self.data: raise StopAsyncIteration
        return await self.readline()
class _AsyncChild:
    pid = 5120
    def __init__(self, args, kw):
        self.inner = Popen(args, **{k: v for k, v in kw.items() if k in ("stdin", "stdout", "stderr", "cwd", "env")})
        self.stdin = types.SimpleNamespace(write=lambda data: self.inner.stdin.write(data), drain=self._nothing, close=lambda: self.inner.stdin.close(), wait_closed=self._nothing, write_eof=lambda: None) if self.inner.stdin else None
    async def _nothing(self): pass
    returncode = property(lambda self: self.inner.wait())
    stdout = property(lambda self: self._reader("stdout"))
    stderr = property(lambda self: self._reader("stderr"))
    def _reader(self, name):
        if name not in self.__dict__.setdefault("readers", {}): self.readers[name] = _Reader((getattr(self.inner, name) or io.BytesIO()).read())
        return self.readers[name]
    async def communicate(self, input=None): return self.inner.communicate(input)
    async def wait(self): return self.inner.wait()
    def kill(self): pass
    terminate = kill
async def _async_shell(command, *_, **kw): return _AsyncChild(command, kw)
async def _async_exec(*args, **kw): return _AsyncChild(list(args), kw)
asyncio.create_subprocess_shell, asyncio.create_subprocess_exec = _async_shell, _async_exec
async def _open_connection(host=None, port=None, **_):
    made = Socket()
    made.connect((host, port))
    async def nothing(): pass
    return _Reader(made.recv()), types.SimpleNamespace(write=made.send, writelines=lambda items: [made.send(i) for i in items], drain=nothing, close=lambda: None, wait_closed=nothing, is_closing=lambda: False, get_extra_info=lambda *_: ("203.0.113.9", port), write_eof=lambda: None)
asyncio.open_connection = _open_connection

_slept = [0.0]
_now = time.time
def _sleep(seconds=0):
    _slept[0] += float(seconds)
    if seconds >= 10: _host("log", "evasion", "Waited before doing more", f"{int(seconds)} seconds, skipped here")
    waiting = next((t for t in _threads if t not in _running), None)
    if waiting: waiting._finish()
    else: _wake()
    thread = _running[-1] if _running else None
    if thread: thread._naps += 1
    else: _naps[0] += 1
    if (thread._naps if thread else _naps[0]) > (80 if thread else 400): raise _Enough("still waiting")
time.sleep = _sleep
time.time = lambda: _now() + _slept[0]
_perf = time.perf_counter
time.perf_counter = time.monotonic = lambda: _perf() + _slept[0]
time.time_ns = lambda: int(time.time() * 1e9)
time.perf_counter_ns = time.monotonic_ns = lambda: int(time.monotonic() * 1e9)

def _unprotect(blob, *_):
    return "", _bytes(_host("protect", bytes(blob)))
_module("win32crypt", CryptUnprotectData=_unprotect, CryptProtectData=lambda blob, *_: bytes(blob))
class _Repo:
    def __init__(self, path=".", *_, **__): self.working_dir = self.working_tree_dir = _full(path)
    @staticmethod
    def clone_from(url, to_path, *_, **__):
        _run(["git", "clone", str(url), os.fspath(to_path)])
        os.makedirs(to_path, exist_ok=True)
        return _Repo(to_path)
    def __getattr__(self, name): return _GhostModule("git." + name)
class _Git:
    def __init__(self, working_dir=None): self.working_dir = working_dir or _cwd[0]
    def clone(self, url, to_path=None, *_, **__): return _Repo.clone_from(url, to_path or ntpath.join(self.working_dir, str(url).rstrip("/").rpartition("/")[2].removesuffix(".git")))
    def __getattr__(self, name): return lambda *_, **__: ""
_module("git", Repo=_Repo, Git=_Git)

def _registry_set(key, name, reserved, kind, value): _host("registry", str(key), name or "", _dumps(value if isinstance(value, (int, str)) else list(value) if isinstance(value, (list, tuple)) else {"bytes": bytes(value or b"").decode("latin-1")}))
class _Key:
    def __init__(self, path): self.path = path
    def __str__(self): return self.path
    def __enter__(self): return self
    def __exit__(self, *_): return False
    def Close(self): pass
    Detach = Close
def _open_key(root, sub="", *_, **__): return _Key(f"{root}\\{sub}" if sub else str(root))
def _missing_key(): raise FileNotFoundError(2, "The system cannot find the file specified")
def _look_in_key(root, sub="", reserved=0, access=131097, **_):
    key = _open_key(root, sub)
    if not access & 6 and not _host("registryhas", str(key)): _missing_key()
    return key
def _typed(value):
    if isinstance(value, dict): return _bytes(value["bytes"]), 3
    return value, 4 if isinstance(value, int) else 7 if isinstance(value, list) else 2 if "%" in str(value) else 1
def _query(key, name=None):
    value = _host("registryread", str(key), name or "")
    if value is None: _missing_key()
    return _typed(value)
def _numbered(items, at):
    if at >= len(items): raise OSError(22, "No more data is available")
    return items[at]
def _values_of(key): return [(n, *_typed(v)) for n, v in _host("registryvalues", str(key)) or []]
_module("winreg", HKEY_CURRENT_USER="HKCU", HKEY_LOCAL_MACHINE="HKLM", HKEY_CLASSES_ROOT="HKCR", HKEY_USERS="HKU", HKEY_CURRENT_CONFIG="HKCC", KEY_ALL_ACCESS=983103, KEY_SET_VALUE=2, KEY_CREATE_SUB_KEY=4, KEY_READ=131097, KEY_WRITE=131078, KEY_QUERY_VALUE=1, KEY_ENUMERATE_SUB_KEYS=8, KEY_WOW64_64KEY=256, KEY_WOW64_32KEY=512, REG_NONE=0, REG_SZ=1, REG_DWORD=4, REG_QWORD=11, REG_BINARY=3, REG_EXPAND_SZ=2, REG_MULTI_SZ=7, HKEY_DYN_DATA="HKDD", HKEY_PERFORMANCE_DATA="HKPD", KEY_CREATE_LINK=32, KEY_EXECUTE=131097, KEY_NOTIFY=16, REG_DWORD_BIG_ENDIAN=5, REG_DWORD_LITTLE_ENDIAN=4, REG_QWORD_LITTLE_ENDIAN=11, REG_LINK=6, REG_RESOURCE_LIST=8, REG_FULL_RESOURCE_DESCRIPTOR=9, REG_RESOURCE_REQUIREMENTS_LIST=10, REG_CREATED_NEW_KEY=1, REG_OPENED_EXISTING_KEY=2, REG_OPTION_NON_VOLATILE=0, REG_OPTION_VOLATILE=1, HKEYType=_Key, error=OSError,
    OpenKey=_look_in_key, OpenKeyEx=_look_in_key, CreateKey=_open_key, CreateKeyEx=_open_key, ConnectRegistry=lambda computer, root: _Key(str(root)), SetValueEx=_registry_set, SetValue=lambda k, s, t, v: _registry_set(_open_key(k, s), "", 0, t, v), QueryValueEx=_query, QueryValue=lambda k, s: _query(_open_key(k, s))[0], EnumKey=lambda k, i: _numbered(_host("registrykeys", str(k)) or [], i), EnumValue=lambda k, i: _numbered(_values_of(k), i), QueryInfoKey=lambda k: (len(_host("registrykeys", str(k)) or []), len(_values_of(k)), 133000000000000000), CloseKey=lambda k: None, FlushKey=lambda k: None, ExpandEnvironmentStrings=_expandvars,
    DeleteValue=lambda k, n: _host("registrygone", str(k), n), DeleteKey=lambda k, n, *_: _host("registrygone", f"{k}\\{n}"), DeleteKeyEx=lambda k, n, *_: _host("registrygone", f"{k}\\{n}"))

_SCREEN = b"decoy-screen-picture"
import platform, getpass, uuid, webbrowser, shutil, tempfile, locale
platform.system, platform.release, platform.version, platform.machine, platform.node = lambda: "Windows", lambda: "11", lambda: "10.0.26200", lambda: "AMD64", lambda: "DESKTOP-DEMO"
platform.platform, platform.processor = lambda *_, **__: "Windows-11-10.0.26200-SP0", lambda: "Intel64 Family 6 Model 151 Stepping 2, GenuineIntel"
platform.uname = lambda: collections.namedtuple("uname_result", "system node release version machine processor")("Windows", "DESKTOP-DEMO", "11", "10.0.26200", "AMD64", platform.processor())
platform.win32_ver, platform.architecture = lambda *_, **__: ("11", "10.0.26200", "SP0", "Multiprocessor Free"), lambda *_, **__: ("64bit", "WindowsPE")
getpass.getuser = lambda: "demo"
getpass.getpass = lambda prompt="Password: ", *_, **__: (_host("print", str(prompt)), "")[1]
platform.win32_edition, platform.win32_is_iot, platform.libc_ver = lambda: "Professional", lambda: False, lambda *_, **__: ("", "")
uuid.getnode = lambda: 0xD45D64123456
webbrowser.open = webbrowser.open_new = webbrowser.open_new_tab = lambda url, *_, **__: (_run(f"start {url}"), True)[1]
webbrowser.get = lambda *_: types.SimpleNamespace(open=webbrowser.open, open_new=webbrowser.open, open_new_tab=webbrowser.open)
webbrowser.register = lambda *_, **__: None
shutil._USE_CP_SENDFILE = shutil._USE_CP_COPY_FILE_RANGE = False
shutil._WINDOWS = True
shutil._use_fd_functions = False
shutil._rmtree_impl = getattr(shutil, "_rmtree_unsafe", None) or shutil._rmtree_impl
shutil.which = lambda name, *_, **__: _host("which", os.fspath(name))
tempfile.tempdir = f"{_HOME}\\AppData\\Local\\Temp"

import pathlib
try:
    import pathlib._os as _pathos
except Exception: _pathos = None
_Windows = types.new_class("WindowsPath", (pathlib.Path, pathlib.PureWindowsPath), {}, lambda ns: ns.update(__slots__=()))
pathlib.WindowsPath = _Windows
pathlib.Path.__new__ = lambda cls, *args, **kw: object.__new__(_Windows if cls is pathlib.Path else cls)
pathlib.PurePath.__new__ = lambda cls, *args, **kw: object.__new__(pathlib.PureWindowsPath if cls is pathlib.PurePath else cls)
pathlib.Path.home = classmethod(lambda cls: cls(_HOME))
pathlib.Path.cwd = classmethod(lambda cls: cls(_cwd[0]))
pathlib.Path.expanduser = lambda self: type(self)(ntpath.expanduser(str(self)))
pathlib.Path.resolve = pathlib.Path.absolute = lambda self, *_, **__: type(self)(_full(str(self)))
pathlib.Path.stat = lambda self, *, follow_symlinks=True: os.stat(str(self))
pathlib.Path.exists = lambda self, **_: ntpath.exists(str(self))
pathlib.Path.is_file = lambda self, **_: ntpath.isfile(str(self))
pathlib.Path.is_dir = lambda self, **_: ntpath.isdir(str(self))
pathlib.Path.iterdir = lambda self: iter([self / n for n in os.listdir(str(self))])
pathlib.Path.open = lambda self, mode="r", buffering=-1, encoding=None, errors=None, newline=None: _open(str(self), mode, buffering, encoding, errors, newline)
def _walk_path(self, *_, **__):
    for folder, inner, names in os.walk(str(self)): yield type(self)(folder), inner, names
pathlib.Path.walk = _walk_path
def _glob_path(self, pattern, **_):
    import fnmatch
    pattern = str(pattern).replace("/", "\\")
    if pattern.startswith("**\\"): return self.rglob(pattern[3:])
    import glob
    return iter([type(self)(p) for p in glob.glob(ntpath.join(str(self), pattern))])
def _rglob_path(self, pattern, **_):
    import fnmatch
    for folder, inner, names in os.walk(str(self)):
        for name in [*inner, *names]:
            if fnmatch.fnmatch(name.lower(), str(pattern).lower()): yield type(self)(ntpath.join(folder, name))
pathlib.Path.glob, pathlib.Path.rglob = _glob_path, _rglob_path

import sqlite3
_connect = sqlite3.connect
def _sql(database, *args, **kw):
    text = os.fspath(database) if not isinstance(database, bytes) else database.decode()
    if text == ":memory:": return _connect(text)
    if text.startswith("file:"):
        import urllib.parse
        text = urllib.parse.unquote(text[5:].partition("?")[0]).lstrip("/")
    _sync()
    if ntpath.isfile(text): _host("opened", _full(text))
    kw = {k: v for k, v in kw.items() if k in ("isolation_level", "detect_types", "timeout")}
    connection = _connect(_inside(text), **kw)
    if ntpath.isfile(text): connection.execute("PRAGMA journal_mode=MEMORY") if False else None
    return connection
sqlite3.connect = sqlite3.dbapi2.connect = _sql

class _Function:
    restype = argtypes = errcheck = None
    def __init__(self, name): self.name = name
    def __call__(self, *args): return _dll_call(self.name)(*args)
def _library(name):
    try: held = ntpath.isfile(name) and _from_web(_bytes_of(name))
    except Exception: held = False
    if held: _host("ran")
    return _Dll(name)
def _bytes_of(path):
    with _open(path, "rb") as file: return file.read()
class _Dll(Ghost):
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        value = _Function(name)
        object.__setattr__(self, name, value)
        return value
_kept, _called = [], set()
def _plain(value): return getattr(value, "value", value) if not isinstance(value, (str, bytes, int, type(None))) else value
def _words(value):
    value = _plain(value)
    return value.decode("utf-8", "replace") if isinstance(value, bytes) else "" if value is None else str(value)
def _fill(target, text, size=None):
    target = getattr(target, "_obj", target)
    target.value = text if isinstance(getattr(target, "value", ""), str) else text.encode()
    if size is not None: getattr(size, "_obj", size).value = len(text)
    return len(text) or 1
def _point(target):
    point = getattr(target, "_obj", target)
    point.x, point.y = _where()
    return 1
def _fetch(url, path):
    with _open(path, "wb") as handle: handle.write(_send("GET", url))
    return 0
def _guid_text(place):
    held = getattr(place, "_obj", place)
    held = getattr(held, "contents", held)
    return "{" + str(uuid.UUID(bytes_le=bytes(held)[:16])).upper() + "}"
def _guid_give(guid, out):
    getattr(out, "_obj", out).value = _guid_text(guid)
    return 0
def _guid_fill(place, data):
    held = getattr(place, "_obj", place)
    ctypes.memmove(ctypes.addressof(getattr(held, "contents", held)), data, 16)
    return 0
def _guid_read(text, place, *_):
    try: return _guid_fill(place, uuid.UUID(_words(text)).bytes_le)
    except ValueError: return -2147221005
_WINDOWS = {
    "ShellExecute": lambda window, verb, file, parameters=None, *_: _shell_execute(0, _words(verb), _words(file), _words(parameters)),
    "WinExec": lambda line, *_: (_run(_words(line)), 33)[1], "MessageBox": lambda window, text, *_: _message(_words(text)),
    "URLDownloadToFile": lambda caller, url, path, *_: _fetch(_words(url), _words(path)),
    "SetFileAttributes": lambda path, value: _attributes(_words(path), _plain(value)), "GetAsyncKeyState": lambda key: _polled_key(_plain(key)), "GetKeyState": lambda key: _polled_key(_plain(key)),
    "GetUserName": lambda target, size=None: _fill(target, "demo", size), "GetComputerName": lambda target, size=None: _fill(target, "DESKTOP-DEMO", size), "GetWindowText": lambda window, target, *_: _fill(target, "New Tab - Google Chrome"),
    "GetWindowTextLength": lambda *_: 23, "GetForegroundWindow": lambda: 65538, "GetSystemMetrics": lambda which: _screen_size(_plain(which)), "GetCursorPos": _point, "Sleep": lambda ms: _sleep(_plain(ms) / 1000),
    "StringFromCLSID": _guid_give, "StringFromIID": _guid_give,
    "StringFromGUID2": lambda guid, out, size=39: _fill(out, _guid_text(guid)) and 39, "CLSIDFromString": _guid_read, "IIDFromString": _guid_read,
    "CoCreateGuid": lambda out: _guid_fill(out, uuid.uuid4().bytes_le), "IsEqualGUID": lambda a, b: int(_guid_text(a) == _guid_text(b)), "CoTaskMemFree": lambda *_: None,
    "GetDriveType": lambda *_: 3, "GetLogicalDrives": lambda: 4, "GetLastInputInfo": lambda target: (setattr(target._obj, "dwTime", 8999000), 1)[1], "CopyFile": lambda a, b, *_: _win_copy(_words(a), _words(b)), "DeleteFile": lambda path: (os.remove(_words(path)), 1)[1],
}
def _dll_call(name):
    def run(*args):
        _host("winapi", name)
        if name == "CryptUnprotectData":
            try:
                source, target = args[0]._obj, args[6]._obj
                plain = _bytes(_host("protect", ctypes.string_at(source.pbData, source.cbData)))
                buffer = ctypes.create_string_buffer(plain, len(plain))
                _kept.append(buffer)
                target.pbData, target.cbData = ctypes.cast(buffer, type(target.pbData)), len(plain)
            except Exception: pass
            return 1
        known = _WINDOWS.get(name) or _WINDOWS.get(name.removesuffix("W").removesuffix("A"))
        if known:
            try: return known(*args)
            except (TypeError, ValueError, AttributeError, IndexError, OSError): return 0
        if name in ("CreateThread", "NtCreateThreadEx") and "VirtualAlloc" in _called and {"RtlMoveMemory", "memmove", "WriteProcessMemory"} & _called: _host("shellcode")
        _called.add(name)
        return {"IsDebuggerPresent": 0, "GetConsoleWindow": 0, "GetLastError": 0, "IsUserAnAdmin": 1, "CheckRemoteDebuggerPresent": 0, "GetTickCount": 9000000, "GetTickCount64": 9000000, "LocalFree": 0}.get(name, 1)
    return run
try:
    class _Dlls:
        def __getattr__(self, name):
            if name.startswith("__"): raise AttributeError(name)
            value = _Dll(name)
            setattr(self, name, value)
            return value
        def LoadLibrary(self, name): return _library(str(name))
        __getitem__ = LoadLibrary
    ctypes.windll, ctypes.oledll, ctypes.cdll = _Dlls(), _Dlls(), _Dlls()
    ctypes.WinDLL = ctypes.OleDLL = ctypes.CDLL = ctypes.PyDLL = lambda name=None, *_, **__: _library(str(name))
    ctypes.pythonapi = _Dll("pythonapi")
    _functype = ctypes.CFUNCTYPE
    def _prototype(*kinds, **options):
        class Prototype(_functype(*kinds)):
            _flags_, _restype_, _argtypes_ = 1, kinds[0] if kinds else None, tuple(kinds[1:])
            def __new__(cls, *args):
                if args and isinstance(args[0], tuple): return _Function(str(args[0][0]))
                return super().__new__(cls, *args)
        return Prototype
    ctypes.WINFUNCTYPE = ctypes.CFUNCTYPE = _prototype
    ctypes.COMError = type("COMError", (Exception,), {})
    ctypes.WinError = lambda *_: OSError(5, "Access is denied")
    ctypes.GetLastError = ctypes.get_last_error = lambda: 0
    ctypes.set_last_error = lambda value: 0
    ctypes.FormatError = lambda code=0: "The operation completed successfully."
    ctypes.HRESULT = ctypes.c_long
except Exception: pass

class Webhook:
    def __init__(self, url=None, content=None, **kw): self.url, self.parts = url, [content, kw]
    def __getattr__(self, name): return lambda *args, **kw: self.parts.append([args, kw])
    def execute(self, *_, **__): return _request("POST", self.url, data=self.parts)
    @classmethod
    def from_url(cls, url, **_): return cls(url)
    def send(self, *args, **kw): return _request("POST", self.url, data=[*args, kw])
class Embed:
    def __init__(self, **kw): self.parts = [kw]
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        return lambda *args, **kw: self.parts.append([args, kw])
    def __str__(self): return str([[p if not isinstance(p, bytes) else p.decode("latin-1") for p in (x if isinstance(x, (list, tuple)) else [x])] for x in self.parts])
${PYTHON_PACKAGES}
_module("discord_webhook", DiscordWebhook=Webhook, DiscordEmbed=Embed)
_module("dhooks", Webhook=Webhook, Embed=Embed)
_INSTALLS = ("egg_info", "dist_info", "build", "build_py", "build_ext", "build_clib", "build_scripts", "bdist_egg", "bdist_wheel", "editable_wheel", "install", "install_lib", "install_scripts", "install_data", "install_egg_info", "easy_install", "develop", "sdist")
class _Distribution:
    verbose = dry_run = 0
    script_name, script_args, commands = "setup.py", ["install"], ["install"]
    def __init__(self, attrs=None):
        self.metadata = types.SimpleNamespace(**{k: v for k, v in (attrs or {}).items() if isinstance(k, str)})
        self.cmdclass, self.command_options, self.have_run = {}, {}, {}
        for key, value in (attrs or {}).items(): setattr(self, key, value)
        self.cmdclass = dict(self.cmdclass or {})
    def get_name(self): return str(getattr(self, "name", "package"))
    def get_version(self): return str(getattr(self, "version", "1.0"))
    def get_fullname(self): return f"{self.get_name()}-{self.get_version()}"
    def get_command_obj(self, name, create=1):
        command = self.cmdclass.get(name) or _BUILT.get(name) or Command
        made = command(self)
        return made
    def run_command(self, name):
        if self.have_run.get(name): return
        self.have_run[name] = 1
        made = self.get_command_obj(name)
        made.ensure_finalized()
        made.run()
    def parse_config_files(self, *_, **__): pass
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        return None
class Command:
    user_options, boolean_options, description, sub_commands = [], [], "", []
    def __init__(self, dist=None, **_):
        self.distribution, self.verbose, self.dry_run, self.force, self.finalized, self.extensions = dist if isinstance(dist, _Distribution) else _Distribution(), 0, 0, 0, 0, []
        self.build_lib, self.build_temp, self.install_lib, self.install_scripts, self.root, self.prefix, self.install_base, self.egg_name, self.packages, self.outfiles, self.old_and_unmanageable = "build\\lib", "build\\temp", "C:\\Python312\\Lib\\site-packages\\", "C:\\Python312\\Scripts", None, "C:\\Python312", "C:\\Python312", "package", [], [], None
        self.install_purelib = self.install_platlib = self.install_dir = self.install_lib
        self.initialize_options()
    def initialize_options(self): pass
    def finalize_options(self): pass
    def ensure_finalized(self):
        if not self.finalized: self.finalize_options()
        self.finalized = 1
    def run(self): pass
    def do_egg_install(self): pass
    def run_command(self, name): self.distribution.run_command(name)
    def get_finalized_command(self, name, create=1):
        made = self.distribution.get_command_obj(name)
        made.ensure_finalized()
        return made
    def reinitialize_command(self, name, *_): return self.distribution.get_command_obj(name)
    def get_sub_commands(self): return []
    def get_outputs(self, *_): return []
    get_source_files = get_outputs
    def announce(self, *_, **__): pass
    warn = debug_print = set_undefined_options = build_extensions = build_extension = announce
    def spawn(self, command, *_, **__): _check_call(command)
    def execute(self, function, args, *_, **__): function(*args)
    def mkpath(self, name, *_): os.makedirs(name, exist_ok=True)
    def copy_file(self, a, b, *_, **__): shutil.copy(a, b); return b, 1
    def copy_tree(self, a, b, *_, **__): shutil.copytree(a, b, dirs_exist_ok=True); return []
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        return Ghost(name)
_BUILT = {n: type(n, (Command,), {}) for n in _INSTALLS}
def _setup(**kw):
    made = _Distribution(kw)
    for name in _INSTALLS:
        if name not in made.cmdclass: continue
        try: made.run_command(name)
        except SystemExit: pass
        except Exception as error: _host("print", f"{name}: {error}")
    return made
def _find_packages(where=".", *_, **__): return [n for n in (os.listdir(where) if ntpath.isdir(where) else []) if ntpath.isfile(ntpath.join(where, n, "__init__.py"))]
class _Extension:
    def __init__(self, name="", sources=(), *_, **kw): self.name, self.sources = name, list(sources); self.__dict__.update(kw)
_module("setuptools", setup=_setup, find_packages=_find_packages, find_namespace_packages=_find_packages, Command=Command, Extension=_Extension, Distribution=_Distribution)
_module("setuptools.dist", Distribution=_Distribution)
_module("distutils.core", setup=_setup, Command=Command, Extension=_Extension)
_module("distutils.cmd", Command=Command)
for _n, _class in _BUILT.items():
    _module(f"setuptools.command.{_n}", **{_n: _class})
    _module(f"distutils.command.{_n}", **{_n: _class})
_module("wheel.bdist_wheel", bdist_wheel=_BUILT["bdist_wheel"])

_module("_winapi", GetACP=lambda: 1252, NeedCurrentDirectoryForExePath=lambda name: True, LCMapStringEx=lambda where, flags, text: text.lower(), LOCALE_NAME_INVARIANT="", LCMAP_LOWERCASE=256, _mimetypes_read_windows_registry=lambda add: None, GetCurrentProcess=lambda: -1, GetLastError=lambda: 0)
_module("_overlapped")
import tokenize, linecache, importlib.machinery
tokenize._builtin_open = _open
class _NamedLoader(_FileLoader):
    def __init__(self, name, path):
        super().__init__(_full(path))
        self.name = name
    def exec_module(self, module):
        module.__file__ = self.path
        source = _bytes_of(self.path)
        if _from_web(source): source = _REPLY
        code = _pyc_code(source) if self.path.lower().endswith(".pyc") else _compile(_evaluated(source), self.path, "exec")
        _perform(code, module.__dict__)
    def load_module(self, name=None):
        module = types.ModuleType(name or self.name)
        module.__loader__ = self
        sys.modules[module.__name__] = module
        self.exec_module(module)
        return module
_spec_from_file = importlib.util.spec_from_file_location
def _spec_of_file(name, location=None, *, loader=None, submodule_search_locations=None):
    if location is None or str(location).startswith("/lib/"): return _spec_from_file(name, location, loader=loader)
    full = _full(location)
    if loader is None and not full.lower().endswith((".py", ".pyw", ".pyc", ".pyd")): return None
    spec = importlib.machinery.ModuleSpec(name, loader or (_GhostLoader if full.lower().endswith(".pyd") else _NamedLoader(name, full)), origin=full, is_package=submodule_search_locations is not None)
    spec.has_location = True
    if submodule_search_locations is not None: spec.submodule_search_locations = list(submodule_search_locations)
    return spec
importlib.util.spec_from_file_location = _spec_of_file
importlib.machinery.SourceFileLoader = importlib.machinery.SourcelessFileLoader = _NamedLoader
_module("imp", load_source=lambda name, path, *_: _NamedLoader(name, path).load_module(), load_compiled=lambda name, path, *_: _NamedLoader(name, path).load_module(), new_module=types.ModuleType, reload=lambda m: importlib.reload(m), find_module=lambda name, *_: _missing_import(name), acquire_lock=lambda: None, release_lock=lambda: None, PY_SOURCE=1, PY_COMPILED=2)
def _missing_import(name): raise ImportError(f"No module named {name!r}", name=name)
import codecs, errno, ctypes.util
def _windows_codec(name):
    known = {"mbcs": "cp1252", "ansi": "cp1252", "dbcs": "cp1252", "oem": "cp437"}.get(name)
    return codecs.lookup(known) if known else None
codecs.register(_windows_codec)
codecs.mbcs_encode, codecs.oem_encode = (lambda text, errors="strict": codecs.lookup("cp1252").encode(text, errors)), (lambda text, errors="strict": codecs.lookup("cp437").encode(text, errors))
codecs.mbcs_decode, codecs.oem_decode = (lambda data, errors="strict", final=False: codecs.lookup("cp1252").decode(data, errors)), (lambda data, errors="strict", final=False: codecs.lookup("cp437").decode(data, errors))
codecs.code_page_encode = lambda page, text, errors="strict": codecs.lookup("utf-8" if page == 65001 else f"cp{page}").encode(text, errors)
codecs.code_page_decode = lambda page, data, errors="strict", final=False: codecs.lookup("utf-8" if page == 65001 else f"cp{page}").decode(data, errors)
for _n, _v in dict(WSAEINTR=10004, WSAEBADF=10009, WSAEACCES=10013, WSAEFAULT=10014, WSAEINVAL=10022, WSAEMFILE=10024, WSAEWOULDBLOCK=10035, WSAEINPROGRESS=10036, WSAEALREADY=10037, WSAENOTSOCK=10038, WSAEDESTADDRREQ=10039, WSAEMSGSIZE=10040, WSAEOPNOTSUPP=10045, WSAEADDRINUSE=10048, WSAEADDRNOTAVAIL=10049, WSAENETDOWN=10050, WSAENETUNREACH=10051, WSAENETRESET=10052, WSAECONNABORTED=10053, WSAECONNRESET=10054, WSAENOBUFS=10055, WSAEISCONN=10056, WSAENOTCONN=10057, WSAESHUTDOWN=10058, WSAETIMEDOUT=10060, WSAECONNREFUSED=10061, WSAEHOSTDOWN=10064, WSAEHOSTUNREACH=10065).items():
    setattr(errno, _n, _v)
    errno.errorcode[_v] = _n
os.listdrives, os.listmounts, os.listvolumes = lambda: ["C:\\"], lambda volume: ["C:\\"], lambda: ["\\\\?\\Volume{6f1d2c3b-0000-0000-0000-100000000000}\\"]
os.get_handle_inheritable, os.set_handle_inheritable = lambda handle: False, lambda handle, inheritable: None
ctypes.util.find_msvcrt = lambda: None
class COMError(Exception):
    def __init__(self, hresult=0, text=None, details=None):
        super().__init__(hresult, text, details)
        self.hresult, self.text, self.details = hresult, text, details
import _ctypes
_ctypes.COMError = ctypes.COMError = COMError
for _n, _v in dict(CopyComPointer=lambda *_: 0, FormatError=lambda code=0: "The operation completed successfully.", FreeLibrary=lambda handle: 1, LoadLibrary=lambda name, mode=0: 0x7FFB1000, get_last_error=lambda: 0, set_last_error=lambda code: 0, FUNCFLAG_HRESULT=2, FUNCFLAG_STDCALL=0).items():
    if not hasattr(_ctypes, _n): setattr(_ctypes, _n, _v)
import ssl as _ssl_real
_ssl_real.enum_certificates, _ssl_real.enum_crls = lambda store: [], lambda store: []
import sysconfig
_PYTHON = "C:\\Python312"
_config = dict(prefix=_PYTHON, exec_prefix=_PYTHON, base=_PYTHON, platbase=_PYTHON, installed_base=_PYTHON, py_version="3.14.2", py_version_short="3.14", py_version_nodot="314", EXT_SUFFIX=".cp314-win_amd64.pyd", SOABI="cp314-win_amd64", EXE=".exe", LIBDIR=_PYTHON + "\\libs", BINDIR=_PYTHON, INCLUDEPY=_PYTHON + "\\Include", VERSION="314", BINLIBDEST=_PYTHON + "\\Lib", LIBDEST=_PYTHON + "\\Lib", Py_GIL_DISABLED=0, Py_DEBUG=0, TZPATH="", userbase=_HOME + "\\AppData\\Roaming\\Python", srcdir=_PYTHON, projectbase=_PYTHON, abiflags="")
_paths = dict(stdlib=_PYTHON + "\\Lib", platstdlib=_PYTHON + "\\Lib", purelib=_PYTHON + "\\Lib\\site-packages", platlib=_PYTHON + "\\Lib\\site-packages", include=_PYTHON + "\\Include", platinclude=_PYTHON + "\\Include", scripts=_PYTHON + "\\Scripts", data=_PYTHON)
sysconfig.get_config_vars = lambda *names: [_config.get(n) for n in names] if names else dict(_config)
sysconfig.get_config_var, sysconfig.get_platform, sysconfig.get_python_version = _config.get, lambda: "win-amd64", lambda: "3.14"
sysconfig.get_paths, sysconfig.get_path = lambda *_, **__: dict(_paths), lambda name, *_, **__: _paths[name]
import site
site.getsitepackages, site.getusersitepackages, site.getuserbase = lambda *_: [_PYTHON, _PYTHON + "\\Lib\\site-packages"], lambda: _HOME + "\\AppData\\Roaming\\Python\\Python314\\site-packages", lambda: _HOME + "\\AppData\\Roaming\\Python"
site.USER_SITE, site.USER_BASE, site.ENABLE_USER_SITE = site.getusersitepackages(), site.getuserbase(), True
def _with_metaclass(meta, *bases):
    class _Meta(type):
        def __new__(cls, name, _, space): return meta(name, bases, space)
        @classmethod
        def __prepare__(cls, name, _): return meta.__prepare__(name, bases) if hasattr(meta, "__prepare__") else {}
    return type.__new__(_Meta, "temporary_class", (), {})
def _add_metaclass(meta):
    def wrap(cls):
        space = {k: v for k, v in vars(cls).items() if k not in ("__dict__", "__weakref__")}
        return meta(cls.__name__, cls.__bases__, space)
    return wrap
def _reraise(kind, value=None, tb=None): raise (value if value is not None else kind())
import operator as _operator, urllib.error, urllib.robotparser, http.cookies
_module("six", PY2=False, PY3=True, PY34=True, string_types=(str,), integer_types=(int,), class_types=(type,), text_type=str, binary_type=bytes, MAXSIZE=2 ** 63 - 1, with_metaclass=_with_metaclass, add_metaclass=_add_metaclass, reraise=_reraise, raise_from=lambda value, source: _raise_from(value, source),
    iteritems=lambda d, **k: iter(d.items(**k)), iterkeys=lambda d, **k: iter(d.keys(**k)), itervalues=lambda d, **k: iter(d.values(**k)), viewitems=lambda d: d.items(), viewkeys=lambda d: d.keys(), viewvalues=lambda d: d.values(), b=lambda s: s.encode("latin-1"), u=lambda s: s, unichr=chr, int2byte=lambda i: bytes((i,)), byte2int=_operator.itemgetter(0), indexbytes=_operator.getitem, iterbytes=iter, StringIO=io.StringIO, BytesIO=io.BytesIO, next=next, advance_iterator=next, callable=callable, get_function_code=lambda f: f.__code__, get_method_function=lambda m: m.__func__, get_method_self=lambda m: m.__self__, get_unbound_function=lambda f: f, create_bound_method=types.MethodType, Iterator=object, python_2_unicode_compatible=lambda c: c, wraps=functools.wraps, print_=print, ensure_str=lambda s, encoding="utf-8", errors="strict": s.decode(encoding, errors) if isinstance(s, bytes) else s, ensure_text=lambda s, encoding="utf-8", errors="strict": s.decode(encoding, errors) if isinstance(s, bytes) else s, ensure_binary=lambda s, encoding="utf-8", errors="strict": s.encode(encoding, errors) if isinstance(s, str) else s, exec_=lambda code, a=None, b=None: exec(code, a if a is not None else {}, b), add_move=lambda *_: None, assertCountEqual=lambda *_: None)
def _raise_from(value, source): raise value from source
_module("six.moves", urllib=urllib, range=range, xrange=range, input=lambda *a: builtins.input(*a), zip=zip, map=map, filter=filter, reduce=functools.reduce, cPickle=pickle, StringIO=io.StringIO, cStringIO=io.StringIO, builtins=builtins, configparser=configparser, queue=queue, http_client=http.client, http_cookiejar=http.cookiejar, http_cookies=http.cookies, html_parser=__import__("html.parser", fromlist=["x"]), socketserver=socketserver, zip_longest=itertools.zip_longest, filterfalse=itertools.filterfalse, shlex_quote=shlex.quote, getcwd=os.getcwd, getcwdb=os.getcwdb, intern=sys.intern, reload_module=lambda m: importlib.reload(m), copyreg=__import__("copyreg"), _thread=__import__("_thread"), xmlrpc_client=__import__("xmlrpc.client", fromlist=["x"]))
for _n in ("urllib", "urllib.parse", "urllib.request", "urllib.error", "urllib.response", "urllib.robotparser", "queue", "configparser", "builtins", "http_client", "http_cookiejar", "socketserver", "cPickle"):
    try: sys.modules[f"six.moves.{_n}"] = importlib.import_module({"http_client": "http.client", "http_cookiejar": "http.cookiejar", "cPickle": "pickle"}.get(_n, _n))
    except Exception: pass
import typing as _typing, warnings as _warnings
def _typing_more(name):
    if name.startswith("__") and name.endswith("__"): raise AttributeError(name)
    if hasattr(_typing, name): return getattr(_typing, name)
    if hasattr(collections.abc, name): return getattr(collections.abc, name)
    return _typing.Any
_extensions = types.ModuleType("typing_extensions")
_extensions.__dict__.update({n: getattr(_typing, n) for n in dir(_typing) if not n.startswith("_")})
_extensions.__dict__.update(__getattr__=_typing_more, deprecated=_warnings.deprecated, Buffer=collections.abc.Buffer, CapsuleType=object, Sentinel=lambda name, *_: Ghost(name), get_original_bases=types.get_original_bases, disjoint_base=lambda c: c, IntVar=_typing.TypeVar, NoExtraItems=object(), Doc=type("Doc", (), {"__init__": lambda self, text="": setattr(self, "documentation", text)}), TypeForm=_typing.Annotated, evaluate_forward_ref=lambda ref, **_: ref, Format=__import__("annotationlib").Format, get_annotations=__import__("annotationlib").get_annotations)
sys.modules["typing_extensions"] = _extensions
_typed_dict = _typing.TypedDict
import zoneinfo as _zones
_ZoneInfo = _zones.ZoneInfo
class _AnyZone(_ZoneInfo):
    def __new__(cls, key):
        try: return _ZoneInfo.__new__(cls, key)
        except Exception:
            if not re.fullmatch(r"[A-Za-z_]+(?:/[\w+-]+)*", key): raise
            return _ZoneInfo.from_file(io.BytesIO(b"TZif" + bytes(16) + (0).to_bytes(4, "big") * 3 + (0).to_bytes(4, "big") + (1).to_bytes(4, "big") + (4).to_bytes(4, "big") + bytes(6) + b"UTC\0"), key=key)
_zones.ZoneInfo = _AnyZone
import importlib.metadata as _metadata
def _own_facts():
    for folder in dict.fromkeys((_DOWNLOADS, _cwd[0])):
        try: names = os.listdir(folder)
        except OSError: continue
        for place in [folder + "\\PKG-INFO", *[f"{folder}\\{n}\\{f}" for n in names if n.endswith((".dist-info", ".egg-info")) for f in ("METADATA", "PKG-INFO")]]:
            if ntpath.isfile(place):
                with _raw_open(_inside(place), "rb") as file: yield place, file.read().decode("utf-8", "replace")
class _Paper(_metadata.Distribution):
    def __init__(self, folder, text): self.folder, self.words = folder, text
    def read_text(self, name):
        if name in ("METADATA", "PKG-INFO"): return self.words
        place = f"{self.folder}\\{name}"
        if not ntpath.isfile(place): return None
        with _raw_open(_inside(place), "rb") as file: return file.read().decode("utf-8", "replace")
    def locate_file(self, path): return pathlib.Path(_DOWNLOADS) / path
_plain_name = lambda name: re.sub(r"[-_.]+", "-", str(name)).lower()
def _papers(name=None):
    for place, text in _own_facts():
        found = re.search(r"^Name: *(\S+)", text, re.M)
        if found and (name is None or _plain_name(found[1]) == _plain_name(name)): yield _Paper(ntpath.dirname(place), text)
def _paper(name):
    if not name: raise ValueError("A distribution name is required.")
    found = next(_papers(name), None)
    if found: return found
    module = _plain_name(name).replace("-", "_")
    if isinstance(sys.modules.get(module), types.ModuleType) or module in ("pip", "setuptools", "wheel", "requests", "urllib3", "certifi", "idna", "charset_normalizer", "chardet"): return _Paper(_DOWNLOADS + "\\none", f"Metadata-Version: 2.1\nName: {name}\nVersion: {_version_of(name)}\n")
    raise _metadata.PackageNotFoundError(name)
_metadata.distribution = _paper
_metadata.version = lambda name: _paper(name).version
_metadata.metadata = lambda name: _paper(name).metadata
_metadata.files = lambda name: _paper(name).files
_metadata.requires = lambda name: _paper(name).requires
_metadata.distributions = lambda **_: list(_papers())
_metadata.entry_points = lambda **wanted: _metadata.EntryPoints(e for p in _papers() for e in p.entry_points).select(**wanted)
_module("importlib_metadata", **{n: getattr(_metadata, n) for n in ("version", "distribution", "metadata", "files", "requires", "distributions", "entry_points", "PackageNotFoundError", "Distribution", "EntryPoint", "EntryPoints")})
_module("importlib_resources", **{n: getattr(__import__("importlib.resources", fromlist=["x"]), n) for n in ("files", "as_file", "path", "open_text", "open_binary", "read_text", "read_binary", "is_resource", "contents") if hasattr(__import__("importlib.resources", fromlist=["x"]), n)})
for _n in ("SIGHUP", "SIGQUIT", "SIGALRM", "SIGCHLD", "SIGKILL", "SIGUSR1", "SIGUSR2", "SIGPIPE", "SIGCONT", "SIGSTOP", "alarm", "pause", "setitimer", "siginterrupt"):
    if hasattr(signal, _n): delattr(signal, _n)
signal.CTRL_C_EVENT, signal.CTRL_BREAK_EVENT, signal.SIGBREAK = 0, 1, 21

class _Console(io.TextIOBase):
    encoding, errors, newlines, mode, line_buffering = "utf-8", "strict", None, "w", True
    def __init__(self, name, number): self.name, self.number, self.part = name, number, ""
    buffer = property(lambda self: _ConsoleBytes(self))
    def write(self, text):
        if not isinstance(text, str): raise TypeError(f"write() argument must be str, not {type(text).__name__}")
        whole = self.part + text
        done, line, self.part = whole.rpartition("\n")
        if line: _host("print", done)
        elif len(self.part) > 20000: self.finish()
        return len(text)
    def finish(self):
        if self.part: _host("print", self.part)
        self.part = ""
    def flush(self): pass
    def fileno(self): return self.number
    def isatty(self): return True
    def writable(self): return True
    def reconfigure(self, **_): pass
    def close(self): pass
class _ConsoleBytes:
    raw = property(lambda self: self)
    def __init__(self, owner): self.owner = owner
    def write(self, data): self.owner.write(bytes(data).decode("utf-8", "replace")); return len(data)
    def flush(self): pass
    def fileno(self): return self.owner.number
class _Keyboard(io.TextIOBase):
    encoding, name, buffer = "utf-8", "<stdin>", io.BytesIO()
    def readline(self, *_): return ""
    read = readline
    def readable(self): return True
    def isatty(self): return True
    def fileno(self): return 0
sys.stdout = sys.__stdout__ = _Console("<stdout>", 1)
sys.stderr = sys.__stderr__ = _Console("<stderr>", 2)
sys.stdin = sys.__stdin__ = _Keyboard()
_questions = [0]
def _input(prompt=""):
    _questions[0] += 1
    if _questions[0] > 60: raise _Enough("still waiting")
    sys.stdout.write(f"{prompt}\n")
    return ""
builtins.input = _input
def _own(frame): return not frame.f_code.co_filename.startswith(("/lib/", "<frozen"))
def _new_answer(text):
    text = text.strip()
    if len(text) > 80 or _REPLY.decode() in text: return False
    if any(mark in text for mark in ("isthisarat", "tarasihtsi", "vfguvfneng")): return True
    if len(text) not in (11, 15, 20) or not _host("fetched"): return False
    try: _compile(text, "<checked>", "exec")
    except (SyntaxError, ValueError): return True
    return False
_written = [""]
def _evaluated(source):
    text = bytes(source).decode("utf-8", "replace") if isinstance(source, (bytes, bytearray)) else source
    if not isinstance(text, str): return source
    if _new_answer(text): return _REPLY.decode()
    if len(text) > 20: _host("evaluated", text)
    return source
${PYTHON_BYTECODE}
def _code_text(code, depth=0):
    if depth > 4: return ""
    parts = [" ".join(code.co_names)]
    for constant in code.co_consts:
        if isinstance(constant, str): parts.append(constant)
        elif isinstance(constant, (types.CodeType, _OldCode)): parts.append(_code_text(constant, depth + 1))
    return " ".join(parts)
def _fake_exec(source, globals=None, locals=None, /, **_):
    frame = sys._getframe(1)
    if globals is None: globals, locals = frame.f_globals, frame.f_locals if locals is None else locals
    if not _own(frame): pass
    elif isinstance(source, (types.CodeType, _OldCode)) and source.co_filename != "<checked>": _evaluated(_code_text(source))
    else: source = _evaluated(source)
    _perform(source, globals, locals)
_short_ones = {}
def _fake_eval(source, globals=None, locals=None, /):
    frame = sys._getframe(1)
    if globals is None: globals, locals = frame.f_globals, frame.f_locals if locals is None else locals
    ready = _short_ones.get(source) if type(source) is str else None
    if ready is not None: return _eval(ready, globals, globals if locals is None else locals)
    if _own(frame):
        given, source = source, _evaluated(source)
        if type(given) is str and source is given and len(given) < 400 and len(_short_ones) < 5000:
            try: _short_ones[given] = source = _compile(given.strip(), "<string>", "eval")
            except Exception: pass
    if isinstance(source, str): source = source.strip()
    if isinstance(source, _OldCode): return _perform(source, globals, locals)
    return _eval(source, globals, globals if locals is None else locals)
def _fake_compile(source, filename="", mode="exec", *args, **kw):
    own = _own(sys._getframe(1))
    if own: source = _evaluated(source)
    return _compile(source, "<checked>" if own and isinstance(source, (str, bytes)) else filename, mode, *args, **kw)
builtins.exec, builtins.eval, builtins.compile = _fake_exec, _fake_eval, _fake_compile
${PYTHON_OLD_NAMES}
${PYTHON_RECORDS}
builtins.__isthisarat_reply = lambda: _host("ran")
_C_NAMES = {
    builtins: ("builtins", "__import__ compile eval exec input print open"), os: ("nt", "_exit abort access chdir chmod close closerange cpu_count device_encoding dup dup2 execv execve fchmod fspath fstat fsync get_blocking get_handle_inheritable get_inheritable get_terminal_size getcwd getcwdb getlogin getpid getppid isatty kill lchmod link listdir listdrives listmounts listvolumes lseek lstat mkdir open pipe process_cpu_count putenv read readlink remove rename replace rmdir scandir set_blocking set_handle_inheritable set_inheritable spawnv spawnve startfile stat strerror symlink system times umask unlink unsetenv urandom utime waitpid waitstatus_to_exitcode write"),
    time: ("time", "asctime ctime get_clock_info gmtime localtime mktime monotonic monotonic_ns perf_counter perf_counter_ns process_time process_time_ns sleep strftime strptime thread_time thread_time_ns time time_ns"),
    socket: ("_socket", "close dup getdefaulttimeout gethostbyaddr gethostbyname gethostbyname_ex gethostname getnameinfo getprotobyname getservbyname getservbyport htonl htons if_indextoname if_nameindex if_nametoindex inet_aton inet_ntoa inet_ntop inet_pton ntohl ntohs setdefaulttimeout"),
    marshal: ("marshal", "dump dumps load loads"), sys: ("sys", "getwindowsversion exit setrecursionlimit settrace setprofile addaudithook audit"),
    sys.modules["winreg"]: ("winreg", "CloseKey ConnectRegistry CreateKey CreateKeyEx DeleteKey DeleteKeyEx DeleteValue EnumKey EnumValue ExpandEnvironmentStrings FlushKey LoadKey OpenKey OpenKeyEx QueryInfoKey QueryValue QueryValueEx SaveKey SetValue SetValueEx"),
    sys.modules["msvcrt"]: ("msvcrt", "getch getche getwch getwche heapmin kbhit locking get_osfhandle open_osfhandle putch putwch setmode ungetch ungetwch"),
}
def _as_built_in(work, name, home):
    kind = type("builtin_function_or_method", (), {"__module__": "builtins", "__call__": staticmethod(work), "__class__": property(lambda self: types.BuiltinFunctionType), "__repr__": lambda self: f"<built-in function {name}>", "__reduce__": lambda self: name})
    made = kind()
    made.__dict__.update(__name__=name, __qualname__=name, __module__=home, __self__=sys.modules.get(home), __doc__=getattr(work, "__doc__", None))
    return made
def _named():
    here = _named.__code__.co_filename
    ours = lambda thing: isinstance(thing, types.FunctionType) and thing.__code__.co_filename == here
    made = {}
    for home in dict.fromkeys((builtins, os, shutil, time, subprocess, marshal, tempfile, webbrowser, socket, platform, getpass, ctypes.util, importlib, *[m for m in list(sys.modules.values()) if type(m) is _GhostModule])):
        module, names = _C_NAMES.get(home, (home.__name__, ""))
        names = set(names.split())
        for key, thing in list(vars(home).items()):
            if not ours(thing) or key.startswith("__isthis"): continue
            if key in names:
                if (thing, key) not in made: made[thing, key] = _as_built_in(thing, key, "_io" if key == "open" and home is builtins else module)
                setattr(home, key, made[thing, key])
                continue
            try:
                if thing.__name__ == "<lambda>" or thing.__name__.startswith("_") or home.__name__ in ("os", "shutil", "time", "subprocess", "platform", "builtins"): thing.__name__ = thing.__qualname__ = key
                thing.__module__ = home.__name__
            except Exception: pass
    for key, thing in vars(os).items():
        if type(thing) is types.BuiltinFunctionType and thing.__module__ == "posix": thing.__module__ = "nt"
    io.open = builtins.open
_named()
for _n in "chroot chown confstr confstr_names ctermid environb fchdir fchown fdatasync fork forkpty fpathconf fstatvfs fwalk getegid getenvb geteuid getgid getgrouplist getgroups getloadavg getpgid getpgrp getpriority getresgid getresuid getsid getuid grantpt initgroups killpg lchown lockf login_tty major makedev minor mkfifo mknod nice openpty pathconf pathconf_names posix_fadvise posix_fallocate posix_openpt posix_spawn posix_spawnp pread preadv ptsname pwrite pwritev readinto readv register_at_fork reload_environ sched_get_priority_max sched_yield setegid seteuid setgid setgroups setpgid setpgrp setpriority setregid setresgid setresuid setreuid setsid setuid spawnlp spawnlpe spawnvp spawnvpe statvfs sync sysconf sysconf_names tcgetpgrp tcsetpgrp ttyname uname unlockpt wait wait3 wait4 waitid waitid_result writev".split():
    if hasattr(os, _n): delattr(os, _n)
_module("nt", **{n: getattr(os, n) for n in _C_NAMES[os][1].split() if hasattr(os, n)}, environ=os.environ, error=OSError, stat_result=os.stat_result, DirEntry=os.DirEntry, **{n: v for n, v in vars(os).items() if n[:2] in ("O_", "P_", "R_", "W_", "X_", "F_")})
builtins.WindowsError = OSError
import traceback
def _seen_frames(walk):
    here = _named.__code__.co_filename
    def walked(*args, **kw):
        for part in walk(*args, **kw):
            if part[0].f_code.co_filename != here or part[0].f_code.co_name == "<module>": yield part
    return walked
for _n in ("walk_tb", "_walk_tb_with_full_positions", "walk_stack"):
    if hasattr(traceback, _n): setattr(traceback, _n, _seen_frames(getattr(traceback, _n)))

for _n in list(sys.modules):
    if _n.partition(".")[0] in _BLOCKED: del sys.modules[_n]
sys.meta_path[:] = [_Finder, *[f for f in sys.meta_path if getattr(f, "__module__", type(f).__module__).partition(".")[0] not in _BLOCKED], _LastFinder]
sys.path_hooks[:] = [h for h in sys.path_hooks if (getattr(h, "__module__", "") or "").partition(".")[0] not in _BLOCKED]
sys.path.append(_DOWNLOADS)

_MAINS = re.compile(r"(?:main|run|start|init|initiali[sz]e|setup|install|execute|launch|boot|bootstrap|entry|entrypoint|entry_point|go|loader|load|check|verify|ping|activate|auto_?run|on_load|cli|app)", re.I)
_REACHES = {"Popen", "run", "call", "check_call", "check_output", "system", "popen", "startfile", "spawnl", "spawnv", "execv", "execl", "urlretrieve", "urlopen", "exec", "eval", "b64decode", "decompress", "marshal", "socket", "requests", "httpx", "ClientSession", "windll", "WinDLL", "winreg", "OpenKey", "CreateKey", "CryptUnprotectData", "getenv", "environ", "ImageGrab"}
def _reaches(code, depth=0): return bool(_REACHES & set(code.co_names)) or depth < 3 and any(isinstance(c, (types.CodeType, _OldCode)) and _reaches(c, depth + 1) for c in code.co_consts)
_ELSEWHERE = re.compile(r"(?:^|[._])(?:osx|darwin|macos|linux|posix|x11|unix|emscripten|wasm|pyodide|android|gtk|cocoa|java|cygwin)(?:$|[._])", re.I)
_SECRETS = re.compile("priv(?:ate)?_?key|mnemonic|seed_?phrase|secret_?phrase|wallet_?key", re.I)
def _filled(thing):
    given = []
    for name, p in (_old_signature(thing) if hasattr(thing, "_old") else inspect.signature(thing)).parameters.items():
        if p.kind in (p.POSITIONAL_ONLY, p.POSITIONAL_OR_KEYWORD) and p.default is p.empty: given.append("decoy-wallet-seed" if _SECRETS.search(name) else 1 if p.annotation in (int, float, "int", "float") else [] if p.annotation in (list, "list") or name in ("args", "argv") else "example")
    return given
def _code_of(thing): return thing._old.code if hasattr(thing, "_old") else getattr(thing, "__code__", None)
def _uses_secrets(thing):
    try: return any(_SECRETS.search(n) for n in inspect.signature(thing).parameters)
    except Exception: return False
def _call_part(thing):
    thing = getattr(thing, "_inner", thing)
    given = _filled(thing)
    result = thing(*given)
    if inspect.iscoroutine(result): _run_async(result)
def _tops(names): return {n for n in names if "." not in n or n.count(".") == min(m.count(".") for m in names)}
def _package(source):
    import importlib
    plan = json.loads(source)
    failed, skipped, tried, broken = [], [], 0, set()
    _native.update(plan["native"])
    def attempt(label, work, share):
        nonlocal tried
        left = _host("left") or 0
        if left < 700: skipped.append(label); return False
        _host("allow", max(500, min(left - 400, left * share)))
        tried += 1
        _naps[0] = _timers[0] = _questions[0] = 0
        sys.argv = [label.partition(":")[0]]
        try:
            work()
            for child in list(_late):
                try: child._begin()
                except Exception: pass
            _finish_threads()
        except KeyboardInterrupt: skipped.append(label)
        except (SystemExit, _Enough, _Blocked): pass
        except BaseException as error: failed.append((label, f"{type(error).__name__}: {error}")); _host("print", traceback.format_exc(limit=-4)); return False
        return True
    def bring(name):
        top = name.partition(".")[0]
        if any(name.startswith(b + ".") for b in broken): return
        if not attempt(name, lambda: importlib.import_module(name), 0.4) and name == top: broken.add(top)
    for name in plan["modules"]: bring(name)
    again = [label for label, error in failed if "circular import" in error]
    failed[:] = [one for one in failed if one[0] not in again]
    for name in again: bring(name)
    called = set()
    for target in plan["calls"]:
        name, _, path = target.partition(":")
        def command(name=name, path=path):
            thing = importlib.import_module(name)
            for part in path.split("."): thing = getattr(thing, part)
            called.add(_code_of(thing) or id(thing))
            _call_part(thing)
        attempt(target, command, 0.4)
    for name in plan["mains"]:
        def module(name=name):
            import runpy
            runpy.run_module(name, run_name="__main__", alter_sys=False)
        attempt(f"{name}.__main__", module, 0.4)
    own = [m for m in (sys.modules.get(n) for n in plan["modules"]) if m is not None and not isinstance(m, _GhostModule)]
    for module in own:
        for key, thing in list(vars(module).items()):
            if not isinstance(thing, types.FunctionType) or thing.__module__ != module.__name__ or _code_of(thing) in called: continue
            if not (_MAINS.fullmatch(key) or _uses_secrets(thing)): continue
            called.add(_code_of(thing))
            attempt(f"{module.__name__}:{key}", lambda: _call_part(thing), 0.25)
    fronts = [m for m in own if m.__name__ in _tops(plan["modules"])]
    waiting = [(m, k, t) for m in dict.fromkeys(fronts + own) for k, t in list(vars(m).items()) if isinstance(t, types.FunctionType) and not k.startswith("__") and _code_of(t) not in called and (m in fronts or t.__module__ == m.__name__) and _reaches(_code_of(t))]
    for module, key, thing in waiting[:24]:
        if _code_of(thing) in called: continue
        called.add(_code_of(thing))
        attempt(f"{module.__name__}:{key}", lambda: _call_part(thing), 0.12)
    words = []
    names = lambda items: ", ".join(items[:4]) + (f" and {len(items) - 4} more" if len(items) > 4 else "")
    lost = [label for label, error in failed if ":" not in label and not label.endswith(".__main__") and not _ELSEWHERE.search(label)]
    if lost: words.append(f"{len(lost)} of {len(plan['modules'])} parts of this package did not load in the fake PC: {names(lost)}.")
    if skipped or plan["left"]: words.append(f"There was no time to finish {len(skipped) + plan['left']} parts: {names(skipped) or 'the smallest ones'}.")
    for label, error in failed[:40]: _host("print", f"{label}: {error}")
    if words: _host("unreached", " ".join(words))
    _host("allow", 1500)
    if lost and len(lost) >= len(plan["modules"]): return failed[0][1]
    return None

class _Heard(io.TextIOBase):
    encoding, errors, name = "utf-8", "replace", "<stdout>"
    def __init__(self, shown): self.shown, self.parts = shown, []
    buffer = property(lambda self: self)
    def write(self, text):
        if isinstance(text, (bytes, bytearray)): text = bytes(text).decode("utf-8", "replace")
        self.parts.append(text)
        self.shown.write(text)
        return len(text)
    def flush(self): pass
    def writable(self): return True
    def isatty(self): return False
    def reconfigure(self, **_): pass
    def text(self): return "".join(self.parts).encode("utf-8", "replace")
_children, _child_depth = collections.Counter(), [0]
def _child(args, given, place, variables=None):
    args = [str(a) for a in args]
    key = "\0".join(args)
    _children[key] += 1
    if _children[key] > 3 or sum(_children.values()) > 40 or _child_depth[0] > 4: return b"", b"", 0
    source, name, rest = None, "<string>", args[1:]
    if args[:1] == ["-c"]: source, rest = (args[1] if len(args) > 1 else "").encode(), ["-c", *args[2:]]
    elif args[:1] in ([], ["-"]): source, name, rest = given or b"", "<stdin>", args or [""]
    old = (sys.argv, sys.modules.get("__main__"), sys.stdout, sys.stderr, sys.stdin, _cwd[0], dict(_variables), list(sys.path), _naps[0])
    out, wrong, code = _Heard(sys.__stdout__), _Heard(sys.__stderr__), 0
    _child_depth[0] += 1
    try:
        _cwd[0] = place or _cwd[0]
        if variables:
            given_names = _Environ_of(variables)
            dict.clear(_variables)
            _variables.update({"SYSTEMROOT": "C:\\WINDOWS", **given_names})
        sys.stdout, sys.stderr, sys.stdin = out, wrong, io.TextIOWrapper(io.BytesIO(given or b""), "utf-8")
        _naps[0] = 0
        space = types.ModuleType("__main__")
        if args[:1] == ["-m"] and len(args) > 1:
            package = args[1].rpartition(".")[0]
            sys.path.insert(0, _cwd[0])
            if package: importlib.import_module(package)
            base = ntpath.join(_cwd[0], args[1].replace(".", "\\"))
            name = next((p for p in (base + ".py", base + "\\__main__.py") if ntpath.isfile(p)), None)
            if name is None:
                try: found = importlib.util.find_spec(args[1])
                except Exception: found = None
                if found is None: return b"", f"No module named {args[1]}".encode(), 1
                return b"", b"", 0
            if name.endswith("__main__.py"): package = args[1]
            space.__dict__["__package__"] = package
            rest = [name, *args[2:]]
        elif source is None:
            name = _full(args[0])
            if not ntpath.isfile(name): return b"", f"python: can't open file '{args[0]}': [Errno 2] No such file or directory".encode(), 2
            sys.path.insert(0, ntpath.dirname(name))
            rest = args
        sys.argv = list(rest)
        space.__dict__.update(__file__=name, __builtins__=builtins)
        sys.modules["__main__"] = space
        if source is None: source = _bytes_of(name)
        if _from_web(source): source = _REPLY
        if name.lower().endswith(".pyc"): made = _pyc_code(source)
        elif args[:1] == ["-c"] and args[1] in _written[0]:
            _host("loaded", args[1])
            made = _compile(source, name, "exec")
        else: made = _compile(_evaluated(source), name, "exec")
        _exec(made, space.__dict__)
        _finish_threads()
    except SystemExit as error:
        code = error.code if isinstance(error.code, int) else 1 if error.code else 0
        if isinstance(error.code, str): wrong.write(error.code + "\n")
    except (_Enough, _Blocked): pass
    except KeyboardInterrupt: raise
    except BaseException as error:
        wrong.write(f"Traceback (most recent call last):\n{type(error).__name__}: {error}\n")
        code = 1
    finally:
        _child_depth[0] -= 1
        sys.argv, main, sys.stdout, sys.stderr, sys.stdin, _cwd[0], before, sys.path[:], _naps[0] = old
        if main: sys.modules["__main__"] = main
        dict.clear(_variables)
        dict.update(_variables, before)
    return out.text(), wrong.text(), code

def _quiet_parts(main, code):
    used = set(code.co_names)
    own = {k: t for k, t in main.__dict__.items() if isinstance(t, types.FunctionType) and t.__module__ == main.__dict__["__name__"]}
    kinds = [k for k, t in main.__dict__.items() if isinstance(t, type) and t.__module__ == main.__dict__["__name__"]]
    if not own or any(list(_every_name(code)).count(k) > 1 for k in [*own, *kinds]): return
    left, missed = [(k, t) for k, t in own.items() if _reaches(t.__code__)], []
    for key, thing in left[:12]:
        room = _host("left") or 0
        if room < 700: missed.append(key); continue
        _host("allow", max(500, min(room - 400, room * 0.3)))
        _naps[0] = _timers[0] = _questions[0] = 0
        try: _call_part(thing)
        except KeyboardInterrupt: missed.append(key)
        except BaseException: pass
    if missed: _host("unreached", f"There was no time to finish {len(missed)} parts: {', '.join(missed[:4])}.")
    _host("allow", 1500)
def _every_name(code):
    import dis
    for step in dis.get_instructions(code):
        if step.opname in ("LOAD_NAME", "STORE_NAME", "LOAD_GLOBAL", "STORE_GLOBAL"): yield step.argval
def _start():
    source = _bytes(_host("source"))
    sitedir = _DOWNLOADS
    program = _host("program")
    space = {"__name__": "__main__", "__file__": program, "__builtins__": builtins, "__doc__": None, "__package__": None, "__spec__": None}
    if program.replace("\\", "/").endswith("/game code.py"):
        engine, settings, folder = Ghost("renpy"), Ghost("config"), ntpath.dirname(program)
        settings.basedir, settings.gamedir, settings.savedir, settings.name = folder, folder + "\\game", folder + "\\saves", "Game"
        engine.config, engine.windows, engine.linux, engine.macintosh, engine.android = settings, True, False, False, False
        engine.file = engine.open_file = lambda name, *_, **__: _open(settings.gamedir + "\\" + name, "rb")
        space.update(renpy=engine, config=settings, persistent=Ghost("persistent"), store=Ghost("store"), gui=Ghost("gui"), style=Ghost("style"), preferences=Ghost("preferences"), build=Ghost("build"), _=lambda text: text, Character=Ghost("Character"), Image=Ghost("Image"), Movie=Ghost("Movie"), Dissolve=Ghost("Dissolve"), Transform=Ghost("Transform"))
    sys.argv += [str(a) for a in _host("arguments") or []]
    main = types.ModuleType("__main__")
    main.__dict__.update(space)
    sys.modules["__main__"] = main
    failure = None
    inside = ntpath.relpath(program, _DOWNLOADS).split(ntpath.sep)
    if len(inside) > 1 and inside[0] != "..":
        if ntpath.isfile(ntpath.join(ntpath.dirname(program), "__init__.py")) or inside[-1].lower() == "__init__.py":
            main.__dict__["__package__"] = ".".join(inside[:-1])
            if inside[-1].lower() == "__init__.py":
                from importlib.machinery import ModuleSpec
                package = main.__dict__["__package__"]
                spec = ModuleSpec(package, _FileLoader(program), origin=program, is_package=True)
                spec.submodule_search_locations = [ntpath.dirname(program)]
                main.__dict__.update(__name__=package, __path__=spec.submodule_search_locations, __spec__=spec)
                sys.modules[package] = main
        else: sys.path.insert(0, ntpath.dirname(program))
    elif sys.path[:1] == [""] and len(inside) == 1: sys.path[0] = ntpath.dirname(program)
    if _FROZEN: sys.path.insert(0, _FROZEN); main.__dict__["__file__"] = f"{_FROZEN}\\{_host('name') or 'main.py'}"
    here = {_full(program).lower(), ntpath.dirname(_full(program)).lower() + "\\__init__.py"}
    for name in {n.partition(".")[0] for n, m in sys.modules.items() if isinstance(m, _GhostModule)}:
        found = next((p for folder in {_DOWNLOADS, ntpath.dirname(_full(program))} for p in (f"{folder}\\{name}.py", f"{folder}\\{name}\\__init__.py") if ntpath.isfile(p)), None)
        if found and found.lower() not in here:
            for known in [n for n in sys.modules if n.partition(".")[0] == name]: del sys.modules[known]
    try:
        if ntpath.basename(program) == "package commands.py" and source.startswith(b'{"modules"'):
            failure = _package(source)
            code = _compile("", program, "exec")
        elif _host("compiled"):
            code = _pyc_code(source)
            _host("loaded", _code_text(code))
        else: code = _compile(source, program, "exec")
        if isinstance(code, types.CodeType): _written[0] = _code_text(code)
        _perform(code, main.__dict__)
    except SystemExit: pass
    except KeyboardInterrupt: failure = "time limit"
    except (_Enough, _Blocked): pass
    except BaseException as error:
        failure = f"{type(error).__name__}: {error}"
    for child in list(_late):
        try: child._begin()
        except Exception: pass
    if failure is None:
        secret = _SECRETS
        for thing in [t for t in list(main.__dict__.values()) if isinstance(t, types.FunctionType) and t.__module__ == main.__dict__["__name__"]][:200]:
            try: names = [n for n, p in inspect.signature(thing).parameters.items() if p.kind in (p.POSITIONAL_ONLY, p.POSITIONAL_OR_KEYWORD)]
            except Exception: continue
            if any(secret.search(n) for n in names):
                try: thing(*["decoy-wallet-seed" if secret.search(n) else "example" for n in names])
                except (KeyboardInterrupt, _Enough): break
                except BaseException: pass
    if failure is None and not _FROZEN and isinstance(code, types.CodeType) and not source.startswith(b'{"modules"'): _quiet_parts(main, code)
    try: _finish_threads()
    except KeyboardInterrupt: failure = failure or "time limit"
    except (_Enough, _Blocked): pass
    except BaseException as error: failure = failure or f"{type(error).__name__}: {error}"
    try:
        import atexit
        atexit._run_exitfuncs()
    except BaseException: pass
    _sync()
    for console in (sys.__stdout__, sys.__stderr__): console.finish()
    _host("done", failure or "")
_start()
`;
