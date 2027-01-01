export const PYTHON_PACKAGES = String.raw`
_CAMERA = b"decoy-camera-picture"
_seen_screen = [None]
class Picture:
    size, width, height, mode, format, info = (1920, 1080), 1920, 1080, "RGB", "PNG", {}
    def __init__(self, data=b"picture"): self.data = data
    def save(self, target, *_, **__):
        if hasattr(target, "write"): target.write(self.data)
        else:
            with _open(target, "wb") as handle: handle.write(self.data)
    def tobytes(self, *_, **__): return self.data
    getvalue = tostring = tobytes
    rgb = bgra = raw = property(lambda self: self.data)
    shape = (1080, 1920, 3)
    def getpixel(self, *_): return (12, 34, 56)
    def getdata(self, *_): return [(12, 34, 56)] * 64
    def getbbox(self, *_): return (0, 0, 1920, 1080)
    def close(self): pass
    def __enter__(self): return self
    def __exit__(self, *_): return False
    def __getitem__(self, key): return self
    def __bytes__(self): return self.data
    def __len__(self): return 1080
    def __iter__(self): return iter(())
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        return lambda *_, **__: self
def _shot(*args, **kw):
    _host("sense", "screen")
    _seen_screen[0] = _SCREEN
    name = kw.get("imageFilename") or next((a for a in args if isinstance(a, str)), None)
    if name: Picture(_SCREEN).save(name)
    return Picture(_SCREEN)
def _picture_of(value): return value.data if isinstance(value, Picture) else _seen_screen[0] or b"picture"
def _open_picture(source, *_, **__):
    if hasattr(source, "read"): data = source.read()
    else:
        with _open(source, "rb") as handle: data = handle.read()
    return Picture(data if isinstance(data, bytes) else b"picture")
class _DrawnOn:
    def __getattr__(self, name): return lambda *_, **__: (0, 0, 80, 20)
_module("PIL.ImageGrab", grab=_shot, grabclipboard=lambda: None)
_module("PIL.Image", Image=Picture, open=_open_picture, new=lambda *_, **__: Picture(), frombytes=lambda mode="", size=(), data=b"", *_, **__: Picture(bytes(data) or b"picture"), fromarray=lambda value, *_, **__: Picture(_picture_of(value)), LANCZOS=1, BICUBIC=3, BILINEAR=2, NEAREST=0, ANTIALIAS=1)
_module("PIL.ImageDraw", Draw=lambda *_, **__: _DrawnOn())
class _Mss:
    monitors = [{"left": 0, "top": 0, "width": 1920, "height": 1080}] * 2
    def __init__(self, *_, **__): pass
    def grab(self, *_): return _shot()
    def shot(self, output="monitor-1.png", **_): _shot(output); return output
    def save(self, output="monitor-1.png", **_): _shot(output); yield output
    def close(self): pass
    def __enter__(self): return self
    def __exit__(self, *_): return False
_module("mss", mss=_Mss, MSS=_Mss)
def _to_png(data=b"", size=None, level=6, output=None):
    if not output: return _seen_screen[0] or b"picture"
    with _open(output, "wb") as handle: handle.write(_seen_screen[0] or b"picture")
_module("mss.tools", to_png=_to_png)
class _Camera:
    def __init__(self, *_): self.frames, self.file = 0, bool(_) and isinstance(_[0], str)
    def isOpened(self): return True
    def read(self):
        if not self.file and not self.frames: _host("sense", "camera")
        self.frames += 1
        if self.frames > 60: return False, None
        return True, Picture(b"picture" if self.file else _CAMERA)
    def grab(self): return True
    def retrieve(self, *_): return self.read()
    def get(self, *_): return 30.0
    def set(self, *_): return True
    def release(self): pass
def _write_picture(path, picture, *_):
    Picture(_picture_of(picture)).save(path)
    return True
class _VideoWriter:
    def __init__(self, path="video.avi", *_, **__): self.path, self.parts = path, []
    def write(self, picture): self.parts.append(_picture_of(picture)) if len(self.parts) < 3 else None
    def isOpened(self): return True
    def release(self):
        if self.parts: Picture(b"".join(self.parts)).save(self.path)
        self.parts = []
_keys_waited = [0]
def _wait_key(*_):
    _keys_waited[0] += 1
    return (113, 27, 32, 13)[_keys_waited[0] // 20 % 4] if _keys_waited[0] % 20 == 0 else -1
_module("cv2", VideoCapture=_Camera, VideoWriter=_VideoWriter, VideoWriter_fourcc=lambda *_: 1, imread=lambda path, *_: _open_picture(path) if ntpath.isfile(path) else None, imwrite=_write_picture, imencode=lambda kind, picture, *_: (True, Picture(_picture_of(picture))), cvtColor=lambda picture, *_: picture, resize=lambda picture, *_, **__: picture, waitKey=_wait_key, imshow=lambda *_: None, COLOR_BGR2RGB=4, COLOR_RGB2BGR=4, COLOR_BGR2GRAY=6, CAP_DSHOW=700, CAP_PROP_FPS=5)
_NT = collections.namedtuple
_places = [0]
def _where(*_):
    _places[0] += 7
    return _NT("Point", "x y")(300 + _places[0] % 400, 300 + _places[0] % 200)
def _asked(text="", *_, **__):
    _host("print", str(text))
    return ""
_module("pyautogui", screenshot=_shot, size=lambda: _NT("Size", "width height")(1920, 1080), position=_where, prompt=_asked, password=_asked, confirm=lambda *_, **__: "OK", alert=lambda *a, **k: _asked(*a, **k) or "OK", locateOnScreen=lambda *_, **__: None, locateCenterOnScreen=lambda *_, **__: None, pixel=lambda *_: (12, 34, 56), PAUSE=0.1, FAILSAFE=True, FailSafeException=type("FailSafeException", (Exception,), {}), ImageNotFoundException=type("ImageNotFoundException", (Exception,), {}))
_module("pyscreenshot", grab=_shot)

def _paste(*_):
    _host("sense", "clipboard")
    return _host("clipboard")
_module("pyperclip", paste=_paste, copy=lambda text: _host("copied", text))
_module("win32clipboard", OpenClipboard=lambda *_: None, CloseClipboard=lambda: None, EmptyClipboard=lambda: None, IsClipboardFormatAvailable=lambda kind: int(kind in (1, 13)), GetClipboardData=_paste, SetClipboardText=lambda text, *_: _host("copied", text), SetClipboardData=lambda kind, text: _host("copied", text), CF_TEXT=1, CF_UNICODETEXT=13)

class KeyCode:
    def __init__(self, vk=None, char=None, is_dead=False, **_): self.vk, self.char, self.is_dead = vk, char, is_dead
    @classmethod
    def from_char(cls, char, **_): return cls(char=char, vk=ord(char.upper()))
    @classmethod
    def from_vk(cls, vk, **_): return cls(vk=vk, char=chr(vk))
    @classmethod
    def from_dead(cls, char, **_): return cls(char=char)
    def __str__(self): return repr(self.char)
    __repr__ = __str__
    def __eq__(self, other): return isinstance(other, KeyCode) and self.char == other.char
    def __hash__(self): return hash(self.char)
Key = enum.Enum("Key", "alt alt_l alt_r alt_gr backspace caps_lock cmd cmd_l cmd_r ctrl ctrl_l ctrl_r delete down end enter esc home insert left menu num_lock page_down page_up pause print_screen right scroll_lock shift shift_l shift_r space tab up media_play_pause media_volume_mute media_volume_down media_volume_up media_previous media_next f1 f2 f3 f4 f5 f6 f7 f8 f9 f10 f11 f12 f13 f14 f15 f16 f17 f18 f19 f20")
Button = enum.Enum("Button", "left right middle x1 x2 unknown")
class _Events(Thread):
    def __init__(self, *_, **kw):
        super().__init__(daemon=True)
        self.handlers, self.running = kw, True
    def stop(self): self.running = False
    def wait(self): pass
    def __enter__(self): self.start(); return self
    def __exit__(self, *_): self._finish(); return False
class Listener(_Events):
    def __init__(self, on_press=None, on_release=None, **kw): super().__init__(on_press=on_press, on_release=on_release)
    def run(self):
        _host("sense", "keyboard")
        keys = [KeyCode(vk=ord(c.upper()), char=c) for c in _host("typing")]
        for key in [*keys, Key.space, Key.enter]:
            for name in ("on_press", "on_release"):
                handler = self.handlers.get(name)
                if handler and self.running and handler(key) is False: return
class GlobalHotKeys(_Events):
    def __init__(self, hotkeys=None, **_): super().__init__(); self.hotkeys = hotkeys or {}
    def run(self):
        for handler in list(self.hotkeys.values()): handler()
class _MouseListener(_Events):
    def run(self):
        for name, args in (("on_move", (300, 300)), ("on_click", (300, 300, Button.left, True)), ("on_click", (300, 300, Button.left, False)), ("on_scroll", (300, 300, 0, 1))):
            if self.handlers.get(name) and self.handlers[name](*args) is False: return
class _Controller:
    position = (300, 300)
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        return lambda *_, **__: contextlib.nullcontext()
_module("pynput.keyboard", Listener=Listener, GlobalHotKeys=GlobalHotKeys, Key=Key, KeyCode=KeyCode, Controller=_Controller)
_module("pynput.mouse", Listener=_MouseListener, Button=Button, Controller=_Controller)

class KeyboardEvent:
    def __init__(self, event_type="down", scan_code=30, name=None, time=0.0, device=None, modifiers=None, is_keypad=None): self.event_type, self.scan_code, self.name, self.time, self.device, self.modifiers, self.is_keypad = event_type, scan_code, name, time, device, modifiers or (), is_keypad
    def to_json(self, ensure_ascii=False): return _dumps({"event_type": self.event_type, "scan_code": self.scan_code, "name": self.name, "time": self.time})
    def __repr__(self): return f"KeyboardEvent({self.name} {self.event_type})"
class _KeyEvents(_Events):
    def run(self):
        _host("sense", "keyboard")
        for char in [*_host("typing"), "space", "enter"]:
            for kind in self.handlers["kinds"]: self.handlers["call"](KeyboardEvent(kind, ord(char[0].upper()), char, time.time()))
def _hooked(*kinds):
    def hook(callback, *_, **__):
        made = _KeyEvents(kinds=kinds, call=callback)
        made.start()
        return made.stop
    return hook
def _hotkey(name, callback=None, args=(), *_, **__):
    if callback: threading.Thread(target=callback, args=tuple(args or ()), daemon=True).start()
    return lambda *_: None
def _one_key(kind): return lambda name, call, *_, **__: _hotkey(name, call, (KeyboardEvent(kind, 30, str(name)),))
_pressed, _typed_at = [0], [0]
def _is_pressed(*_):
    _pressed[0] += 1
    return _pressed[0] % 40 == 0
def _next_typed():
    keys = _host("typing")
    _typed_at[0] += 1
    if _typed_at[0] == 1: _host("sense", "keyboard")
    if _typed_at[0] > len(keys) + 2: raise _Enough("still waiting")
    return "enter" if _typed_at[0] > len(keys) else keys[_typed_at[0] - 1]
def _recorded_keys(*_, **__):
    _host("sense", "keyboard")
    return [KeyboardEvent("down", 30, c) for c in _host("typing")]
_module("keyboard", KeyboardEvent=KeyboardEvent, KEY_DOWN="down", KEY_UP="up", hook=_hooked("down", "up"), on_press=_hooked("down"), on_release=_hooked("up"), on_press_key=_one_key("down"), on_release_key=_one_key("up"), add_hotkey=_hotkey, register_hotkey=_hotkey, remove_hotkey=lambda *_: None, unhook=lambda *_: None, unhook_all=lambda *_: None, wait=lambda *_, **__: _finish_threads(), is_pressed=_is_pressed, read_event=lambda *_, **__: KeyboardEvent("down", 30, _next_typed()), read_key=lambda *_, **__: _next_typed(), read_hotkey=lambda *_, **__: "ctrl+a",
    record=_recorded_keys, stop_recording=_recorded_keys, start_recording=lambda *_, **__: None, get_typed_strings=lambda events, *_, **__: iter(["".join(e.name for e in events if e.event_type == "down")]), press=lambda *_: None, release=lambda *_: None, send=lambda *_, **__: None, write=lambda *_, **__: None, press_and_release=lambda *_: None, normalize_name=lambda name: name, block_key=lambda *_: None, unblock_key=lambda *_: None, all_modifiers={"alt", "ctrl", "shift", "windows"})
class _HookManager:
    KeyDown = KeyUp = KeyAll = MouseAll = MouseLeftDown = None
    def HookKeyboard(self):
        def call(event):
            for handler in (self.KeyDown, self.KeyAll):
                if handler: handler(types.SimpleNamespace(Ascii=ord(event.name[0]), Key=event.name, KeyID=ord(event.name[0].upper()), ScanCode=30, WindowName="Document", MessageName="key down", Message=256, Time=0, Injected=0))
        _KeyEvents(kinds=("down",), call=call).start()
    def HookMouse(self): pass
    UnhookKeyboard = UnhookMouse = HookMouse
for _name in ("pyHook", "pyWinhook", "PyWinhook"): _module(_name, HookManager=_HookManager, GetKeyState=lambda *_: 0, HookConstants=Ghost("HookConstants"))

_NAMES = [(4, "System"), (400, "smss.exe"), (612, "csrss.exe"), (824, "winlogon.exe"), (1036, "lsass.exe"), (1248, "svchost.exe"), (1460, "dwm.exe"), (2208, "explorer.exe"), (3100, "chrome.exe"), (3520, "Discord.exe"), (3900, "steam.exe"), (4100, "MsMpEng.exe"), (4312, "python.exe")]
_Error = type("Error", (Exception,), {})
class NoSuchProcess(_Error):
    def __init__(self, pid=0, name=None, msg=None): super().__init__(pid); self.pid, self.name, self.msg = pid, name, msg or "process no longer exists"
class _Process:
    def __init__(self, pid=None):
        self.pid = 4312 if pid is None else pid
        self._n = next((n for p, n in _NAMES if p == self.pid), None)
        if self._n is None: raise NoSuchProcess(self.pid)
        self.info = {}
    def name(self): return self._n
    def exe(self): return sys.executable if self.pid == 4312 else f"C:\\Windows\\{self._n}"
    def cmdline(self): return [sys.executable, *sys.argv] if self.pid == 4312 else [self.exe()]
    def username(self): return "DESKTOP-DEMO\\demo"
    def ppid(self): return 2208
    def parent(self): return _Process(2208) if self.pid != 2208 else None
    def parents(self): return [_Process(2208)] if self.pid != 2208 else []
    def cwd(self): return _cwd[0]
    def status(self): return "running"
    def create_time(self): return _now() - 3000
    def is_running(self): return True
    def cpu_percent(self, *_, **__): return 1.0
    def memory_percent(self, *_): return 0.4
    def num_threads(self): return 8
    def memory_info(self): return _NT("pmem", "rss vms")(60000000, 90000000)
    def environ(self): return dict(_variables)
    def connections(self, *_, **__): return []
    net_connections = open_files = threads = memory_maps = connections
    def nice(self, *_): return 32
    def kill(self): _host("run", f"taskkill /f /pid {self.pid} {self._n}")
    terminate = kill
    def suspend(self): pass
    resume = suspend
    def wait(self, *_, **__): return 0
    def children(self, *_, **__): return [_Process(p) for p, _ in _NAMES[8:11]] if self.pid == 2208 else []
    def oneshot(self): return contextlib.nullcontext()
    def as_dict(self, attrs=None, ad_value=None): return {n: getattr(self, n)() if callable(getattr(self, n, None)) else getattr(self, n, ad_value) for n in (attrs or ("pid", "name", "exe", "cmdline", "username", "status"))}
    def __eq__(self, other): return isinstance(other, _Process) and self.pid == other.pid
    def __hash__(self): return self.pid
    def __repr__(self): return f"psutil.Process(pid={self.pid}, name='{self._n}', status='running')"
def _process_iter(attrs=None, ad_value=None):
    for pid, _ in _NAMES:
        made = _Process(pid)
        if attrs is not None: made.info = made.as_dict(attrs, ad_value)
        yield made
_module("psutil", Process=_Process, Popen=Popen, Error=_Error, NoSuchProcess=NoSuchProcess, AccessDenied=type("AccessDenied", (_Error,), {}), ZombieProcess=type("ZombieProcess", (NoSuchProcess,), {}), TimeoutExpired=type("TimeoutExpired", (_Error,), {}), process_iter=_process_iter, pids=lambda: [p for p, _ in _NAMES], pid_exists=lambda pid: any(p == pid for p, _ in _NAMES), cpu_count=lambda logical=True: 8 if logical else 6,
    virtual_memory=lambda: _NT("svmem", "total available percent used free")(34207268864, 20000000000, 41.5, 14207268864, 20000000000), swap_memory=lambda: _NT("sswap", "total used free percent sin sout")(5000000000, 100000000, 4900000000, 2.0, 0, 0), disk_usage=lambda *_: _NT("sdiskusage", "total used free percent")(999292923904, 487292923904, 512000000000, 48.8), boot_time=lambda: _now() - 90000, cpu_percent=lambda interval=None, percpu=False: [7.0] * 8 if percpu else 7.0,
    cpu_freq=lambda *_, **__: _NT("scpufreq", "current min max")(3600.0, 0.0, 3600.0), cpu_times=lambda *_: _NT("scputimes", "user system idle interrupt dpc")(9000.0, 4000.0, 300000.0, 10.0, 10.0), users=lambda: [_NT("suser", "name terminal host started pid")("demo", None, None, _now() - 9000, None)], sensors_battery=lambda: None, net_connections=lambda *_, **__: [], net_io_counters=lambda *_, **__: _NT("snetio", "bytes_sent bytes_recv packets_sent packets_recv errin errout dropin dropout")(900000000, 9000000000, 900000, 9000000, 0, 0, 0, 0),
    disk_io_counters=lambda *_, **__: _NT("sdiskio", "read_count write_count read_bytes write_bytes read_time write_time")(900000, 900000, 90000000000, 90000000000, 900, 900), disk_partitions=lambda *_, **__: [_NT("sdiskpart", "device mountpoint fstype opts")("C:\\", "C:\\", "NTFS", "rw,fixed")], net_if_stats=lambda: {"Ethernet": _NT("snicstats", "isup duplex speed mtu")(True, 2, 1000, 1500)},
    net_if_addrs=lambda: {"Ethernet": [_NT("snicaddr", "family address netmask broadcast ptp")(-1, "A8-5E-45-12-34-56", None, None, None), _NT("snicaddr", "family address netmask broadcast ptp")(2, "192.168.1.23", "255.255.255.0", None, None)]}, AF_LINK=-1, WINDOWS=True, LINUX=False, MACOS=False, POSIX=False, STATUS_RUNNING="running", HIGH_PRIORITY_CLASS=128, NORMAL_PRIORITY_CLASS=32, version_info=(7, 0, 0))

class com_error(Exception): pass
class _WinError(Exception):
    def __init__(self, code=0, function="", text=""): super().__init__(code, function, text); self.winerror, self.funcname, self.strerror = code, function, text
class _Com:
    def __init__(self, number): self.__dict__["_number"] = number
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        if name == "_oleobj_": return Ghost(name)
        return _from_com(_host("comget", self._number, name))
    def __setattr__(self, name, value): _host("comset", self._number, name, _dumps(_to_com(value)))
    def __call__(self, *args): return _com_call(self._number, "", args)
    def __getitem__(self, key): return _com_call(self._number, "Item", (key,))
    def __iter__(self): return iter([_from_com(v) for v in _host("comitems", self._number) or []])
    def __len__(self): return len(_host("comitems", self._number) or [])
    def __bool__(self): return True
    def __str__(self): return str(_host("comtext", self._number) or "")
class _ComCall:
    def __init__(self, number, name): self.number, self.name = number, name
    def __call__(self, *args, **kw): return _com_call(self.number, self.name, [*args, *kw.values()])
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        return getattr(self(), name)
    def __iter__(self): return iter(self())
def _to_com(value):
    if isinstance(value, _Com): return {"com": value._number}
    if isinstance(value, (bytes, bytearray)): return {"bytes": bytes(value).decode("latin-1")}
    return value if value is None or isinstance(value, (str, int, float, bool)) else str(value)
def _from_com(value):
    if isinstance(value, dict):
        if "com" in value: return _Com(value["com"])
        if "call" in value: return _ComCall(*value["call"])
        if "bytes" in value: return _bytes(value["bytes"])
        if "trouble" in value: raise com_error(value.get("number", -2147352567), value["trouble"], None, None)
    if isinstance(value, list): return tuple(_from_com(v) for v in value)
    return value
def _com_call(number, name, args): return _from_com(_host("comcall", number, name, _dumps([_to_com(a) for a in args])))
def _dispatch(name, *_, **__): return _from_com(_host("comnew", str(name)))
def _get_object(name=None, *_, **__): return _from_com(_host("comobject", str(name)))
_module("pywintypes", com_error=com_error, error=_WinError, IID=str, HANDLE=int)
_module("pythoncom", com_error=com_error, CoInitialize=lambda *_: None, CoInitializeEx=lambda *_: None, CoUninitialize=lambda: None, PumpMessages=lambda *_: _finish_threads(), PumpWaitingMessages=lambda *_: _sleep(0.01) or 0)
_module("win32com.client", Dispatch=_dispatch, DispatchEx=_dispatch, GetActiveObject=_dispatch, GetObject=_get_object)
_module("win32com.client.gencache", EnsureDispatch=_dispatch)
_module("comtypes.client", CreateObject=_dispatch, CoGetObject=_get_object)
_START = "Microsoft\\Windows\\Start Menu\\Programs\\Startup"
def _folder_of(number): return {0: f"{_HOME}\\Desktop", 16: f"{_HOME}\\Desktop", 5: f"{_HOME}\\Documents", 7: f"{_HOME}\\AppData\\Roaming\\{_START}", 24: f"C:\\ProgramData\\{_START}", 26: f"{_HOME}\\AppData\\Roaming", 28: f"{_HOME}\\AppData\\Local", 35: "C:\\ProgramData", 36: "C:\\Windows", 37: "C:\\Windows\\System32", 38: "C:\\Program Files", 40: _HOME}.get(int(number) & 255, f"{_HOME}\\Documents")
_CSIDL = {"startup": 7, "common_startup": 24, "appdata": 26, "local_appdata": 28, "common_appdata": 35, "desktop": 0, "personal": 5}
_module("winshell", startup=lambda common=0: _folder_of(24 if common else 7), desktop=lambda *_: _folder_of(0), application_data=lambda *_: _folder_of(26), my_documents=lambda: _folder_of(5), folder=lambda name, *_: _folder_of(name if isinstance(name, int) else _CSIDL.get(str(name).lower().removeprefix("csidl_"), 5)))
_module("win32com.shell.shellcon", SEE_MASK_NOCLOSEPROCESS=64, **{f"CSIDL_{k.upper()}": v for k, v in _CSIDL.items()})

class _Row:
    def __init__(self, table, values): self.__dict__.update(values); self._table = table
    def Terminate(self, *_, **__): _host("run", f"taskkill /f /pid {self.ProcessId} {self.Name}"); return (0,)
    def Properties_(self, name): return types.SimpleNamespace(Value=getattr(self, name, None))
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        return None
class _Table:
    def __init__(self, name): self.name = name
    def __call__(self, fields=None, **where):
        rows = _host("wmi", f"SELECT * FROM {self.name}") or []
        return [_Row(self.name, r) for r in rows if all(str(r.get(k, "")).lower() == str(v).lower() for k, v in where.items())]
    query = __call__
    def Create(self, CommandLine="", *_, **__): _host("run", str(CommandLine)); return 5120, 0
    def watch_for(self, *_, **__):
        def wait(*_, **__): raise _Enough("still waiting")
        return wait
class _Wmi:
    def __init__(self, *_, **__): pass
    def query(self, text): return [_Row("", r) for r in _host("wmi", str(text)) or []]
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        return _Table(name)
_module("wmi", WMI=_Wmi, x_wmi=type("x_wmi", (Exception,), {}))

_polled = set()
def _polled_key(code, *_):
    code = ord(code) if isinstance(code, str) and len(code) == 1 else code
    if not isinstance(code, int): return 0
    _polled.add(code)
    if sum(1 for k in _polled if 48 <= k <= 90) < 20: return 0
    if not _typed_at[0]:
        _host("sense", "keyboard")
        _typed_at[0] = 1
    keys = _host("typing")
    if _typed_at[0] <= len(keys) and ord(keys[_typed_at[0] - 1]) == code:
        _typed_at[0] += 1
        return -32767
    return 0
def _shell_execute(window=0, verb="", file="", parameters=None, folder=None, show=1, *_):
    if str(verb or "").lower() == "runas": _host("log", "info", "Asked for administrator rights", f"{file} {parameters or ''}")
    _run(f'"{file}" {parameters or ""}'.strip() if " " in str(file) else f"{file} {parameters or ''}".strip())
    return 42
_module("win32com.shell.shell", ShellExecuteEx=lambda **kw: _shell_execute(0, kw.get("lpVerb"), kw.get("lpFile"), kw.get("lpParameters")) and {"hProcess": 1, "hInstApp": 42}, IsUserAnAdmin=lambda: True, SHGetFolderPath=lambda window, number, *_: _folder_of(number))
def _attributes(path, value, *_):
    if int(value) & 6: _host("log", "evasion", "Hid a file", _full(path))
    return 1
def _win_copy(a, b, *_):
    shutil.copyfile(a, b)
    return 1
def _message(*args, **_):
    _host("print", " ".join(str(a) for a in args if isinstance(a, str)))
    return 1
_screen_size = lambda which=0, *_: {0: 1920, 1: 1080, 67: 0, 4096: 0, 80: 1, 78: 1920, 79: 1080}.get(which, 1)
_module("win32api", GetUserName=lambda: "demo", GetUserNameEx=lambda *_: "DESKTOP-DEMO\\demo", GetComputerName=lambda: "DESKTOP-DEMO", GetComputerNameEx=lambda *_: "DESKTOP-DEMO", GetSystemMetrics=_screen_size, GetLogicalDriveStrings=lambda: "C:\\\x00", GetVolumeInformation=lambda *_: ("Windows", 1513918962, 255, 65482751, "NTFS"), GetCursorPos=lambda: tuple(_where()), SetCursorPos=lambda *_: None, GetLastInputInfo=lambda: 8999000, GetTickCount=lambda: 9000000 + int(_slept[0] * 1000), GetAsyncKeyState=_polled_key, GetKeyState=_polled_key, GetLastError=lambda: 0, ShellExecute=_shell_execute, WinExec=lambda line, *_: _run(line) and None, MessageBox=_message, SetFileAttributes=_attributes, GetFileAttributes=lambda path: 32 if ntpath.exists(path) else -1, CopyFile=_win_copy, DeleteFile=lambda path: os.remove(path), MoveFile=lambda a, b, *_: shutil.move(a, b), CloseHandle=lambda *_: None, OpenProcess=lambda *_: 1, TerminateProcess=lambda *_: None, GetCurrentProcess=lambda: -1, GetCurrentProcessId=lambda: 4312, GetModuleFileName=lambda *_: sys.executable, GetModuleHandle=lambda *_: 0x400000, GetTempPath=lambda: f"{_HOME}\\AppData\\Local\\Temp\\", GetSystemDirectory=lambda: "C:\\Windows\\System32", GetWindowsDirectory=lambda: "C:\\Windows", GetVersionEx=lambda *_: (10, 0, 26200, 2, ""), GetFileVersionInfo=lambda *_: {"FileVersionMS": 655360, "FileVersionLS": 1717043200}, Sleep=lambda ms=0, *_: _sleep(ms / 1000), keybd_event=lambda *_: None, mouse_event=lambda *_: None, EnumDisplayMonitors=lambda *_: [(1, 1, (0, 0, 1920, 1080))], GetMonitorInfo=lambda *_: {"Monitor": (0, 0, 1920, 1080), "Work": (0, 0, 1920, 1040), "Flags": 1, "Device": "\\\\.\\DISPLAY1"}, SetConsoleCtrlHandler=lambda *_: 1, RegOpenKeyEx=_open_key, RegCreateKey=_open_key, RegSetValueEx=_registry_set, RegQueryValueEx=_query, RegCloseKey=lambda *_: None, error=_WinError)
_module("win32con", HKEY_CURRENT_USER="HKCU", HKEY_LOCAL_MACHINE="HKLM", HKEY_CLASSES_ROOT="HKCR", KEY_ALL_ACCESS=983103, KEY_SET_VALUE=2, KEY_READ=131097, KEY_WRITE=131078, REG_SZ=1, REG_DWORD=4, REG_BINARY=3, REG_EXPAND_SZ=2, SW_HIDE=0, SW_SHOW=5, SW_SHOWNORMAL=1, SW_MINIMIZE=6, SW_MAXIMIZE=3, FILE_ATTRIBUTE_HIDDEN=2, FILE_ATTRIBUTE_SYSTEM=4, FILE_ATTRIBUTE_READONLY=1, FILE_ATTRIBUTE_NORMAL=128, SM_CXSCREEN=0, SM_CYSCREEN=1, SM_XVIRTUALSCREEN=76, SM_YVIRTUALSCREEN=77, SM_CXVIRTUALSCREEN=78, SM_CYVIRTUALSCREEN=79, SRCCOPY=13369376, MB_OK=0, MB_ICONERROR=16, MB_ICONWARNING=48, MB_ICONINFORMATION=64, MB_YESNO=4, CF_TEXT=1, CF_UNICODETEXT=13, WH_KEYBOARD_LL=13, WM_KEYDOWN=256, WM_CLOSE=16, WM_QUIT=18, WM_DESTROY=2, PROCESS_ALL_ACCESS=2035711, PROCESS_TERMINATE=1, PROCESS_QUERY_INFORMATION=1024, PROCESS_VM_READ=16, VK_RETURN=13, VK_SPACE=32, VK_BACK=8, VK_SHIFT=16, VK_CONTROL=17, VK_ESCAPE=27, GWL_EXSTYLE=-20, WS_EX_LAYERED=524288, WS_EX_TRANSPARENT=32, HWND_TOPMOST=-1, SPI_SETDESKWALLPAPER=20, GENERIC_READ=2147483648, GENERIC_WRITE=1073741824, OPEN_EXISTING=3, CREATE_ALWAYS=2)
_TITLES = {65538: "New Tab - Google Chrome", 65540: "Discord", 65542: "Document - Notepad"}
def _windows_of(call, extra=None, *_):
    for handle in _TITLES: call(handle, extra)
    return True
_module("win32gui", GetForegroundWindow=lambda: 65538, GetDesktopWindow=lambda: 65552, GetWindowText=lambda handle=0, *_: _TITLES.get(handle, ""), GetClassName=lambda *_: "Chrome_WidgetWin_1", EnumWindows=_windows_of, EnumChildWindows=lambda parent, call, extra=None: None, FindWindow=lambda kind=None, title=None: next((h for h, t in _TITLES.items() if t == title), 0), FindWindowEx=lambda *_: 0, IsWindow=lambda *_: True, IsWindowVisible=lambda *_: True, IsWindowEnabled=lambda *_: True, IsIconic=lambda *_: False, ShowWindow=lambda *_: True, SetForegroundWindow=lambda *_: None, GetWindowRect=lambda *_: (0, 0, 1920, 1080), GetClientRect=lambda *_: (0, 0, 1920, 1080), GetCursorPos=lambda: tuple(_where()), GetCursorInfo=lambda: (1, 65539, tuple(_where())), GetWindowLong=lambda *_: 0, SetWindowLong=lambda *_: 0, MessageBox=_message, GetWindowDC=lambda *_: 1, GetDC=lambda *_: 1, ReleaseDC=lambda *_: 1, DeleteObject=lambda *_: None, DeleteDC=lambda *_: None, PostMessage=lambda *_: None, SendMessage=lambda *_: 0, SystemParametersInfo=lambda *_: None, PumpMessages=lambda: _finish_threads(), PumpWaitingMessages=lambda: _sleep(0.01) or 0, error=_WinError)
class _Bitmap:
    def CreateCompatibleBitmap(self, *_): pass
    def SaveBitmapFile(self, _, path): _shot(path)
    def GetBitmapBits(self, *_): return _shot().data
    def GetInfo(self): return {"bmWidth": 1920, "bmHeight": 1080, "bmBitsPixel": 32, "bmPlanes": 1, "bmWidthBytes": 7680, "bmType": 0}
    def GetHandle(self): return 1
class _Dc:
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        return lambda *_, **__: self if name.startswith("Create") else None
_module("win32ui", CreateBitmap=_Bitmap, CreateDCFromHandle=lambda *_: _Dc(), CreateDC=lambda *_: _Dc(), MessageBox=_message)
_module("win32process", GetWindowThreadProcessId=lambda *_: (5000, 3100), EnumProcesses=lambda: [p for p, _ in _NAMES], EnumProcessModules=lambda *_: [0x400000], GetModuleFileNameEx=lambda *_: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", GetCurrentProcessId=lambda: 4312, CreateProcess=lambda app=None, line=None, *_: (_run(line or app), (1, 2, 5120, 5124))[1], STARTUPINFO=STARTUPINFO, TerminateProcess=lambda *_: None, CREATE_NO_WINDOW=0x8000000, STARTF_USESHOWWINDOW=1)
def _mutex(*args):
    _host("log", "info", "Used a name to avoid running twice", str(args[-1]))
    return 256
_module("win32event", CreateMutex=_mutex, OpenMutex=lambda *_: 0, ReleaseMutex=lambda *_: None, WaitForSingleObject=lambda *_: 0, CreateEvent=lambda *_: 1, SetEvent=lambda *_: None, INFINITE=-1, WAIT_OBJECT_0=0, WAIT_TIMEOUT=258)
_module("winerror", ERROR_ALREADY_EXISTS=183, ERROR_SUCCESS=0, ERROR_ACCESS_DENIED=5, ERROR_FILE_NOT_FOUND=2, S_OK=0)
_module("win32file", GetDriveType=lambda *_: 3, GetLogicalDrives=lambda: 4, SetFileAttributes=_attributes, GetFileAttributes=lambda path: 32, CopyFile=_win_copy, DeleteFile=lambda path: os.remove(path), CreateFile=lambda path, access=0, *_: _os_open(path, os.O_RDWR | os.O_CREAT if access & 0x40000000 else os.O_RDONLY), WriteFile=lambda handle, data, *_: (0, os.write(handle, bytes(data))), ReadFile=lambda handle, size, *_: (0, os.read(handle, size)), DRIVE_FIXED=3, DRIVE_REMOVABLE=2, GENERIC_READ=0x80000000, GENERIC_WRITE=0x40000000, OPEN_EXISTING=3, CREATE_ALWAYS=2, FILE_SHARE_READ=1, FILE_ATTRIBUTE_HIDDEN=2, INVALID_HANDLE_VALUE=-1)
def _credentials(*_, **__):
    _host("sense", "credentials")
    return []
def _credential(*_, **__): raise _WinError(1168, "CredRead", "Element not found.")
_module("win32cred", CredEnumerate=_credentials, CredRead=_credential)
_module("win32security", GetTokenInformation=lambda *_: 0, LookupAccountName=lambda *_: ("S-1-5-21-1000-1000-1000-1001", "DESKTOP-DEMO", 1), ConvertSidToStringSid=str, OpenProcessToken=lambda *_: 1, LookupPrivilegeValue=lambda *_: 20, AdjustTokenPrivileges=lambda *_: None)
_module("winsound", Beep=lambda *_: None, PlaySound=lambda *_: None, MessageBeep=lambda *_: None, SND_FILENAME=131072, SND_ASYNC=1, SND_ALIAS=65536)
_module("msvcrt", getch=lambda: b"\r", getche=lambda: b"\r", getwch=lambda: "\r", getwche=lambda: "\r", kbhit=lambda: 0, putch=lambda *_: None, locking=lambda *_: None, get_osfhandle=lambda handle: handle, open_osfhandle=lambda handle, flags: handle, setmode=lambda *_: 0, LK_LOCK=1, LK_NBLCK=2, LK_UNLCK=0)

def _crypt(kind, mode, encrypting, key, iv, data):
    if not data: return b""
    return _bytes(_host("aes", f"{kind}/{mode}", "1" if encrypting else "", bytes(key), bytes(iv), bytes(data))) or b""
def _chacha(key, nonce, size, first=0):
    out, block = bytearray(), first
    words = [0x61707865, 0x3320646e, 0x79622d32, 0x6b206574, *struct.unpack("<8I", key)]
    turn = lambda v, n: ((v << n) & 0xffffffff) | (v >> (32 - n))
    while len(out) < size:
        state = [*words, block, *struct.unpack("<3I", nonce)] if len(nonce) == 12 else [*words, block & 0xffffffff, block >> 32, *struct.unpack("<2I", nonce[:8].ljust(8, b"\0"))]
        x = state[:]
        for _ in range(10):
            for a, b, c, d in ((0, 4, 8, 12), (1, 5, 9, 13), (2, 6, 10, 14), (3, 7, 11, 15), (0, 5, 10, 15), (1, 6, 11, 12), (2, 7, 8, 13), (3, 4, 9, 14)):
                x[a] = (x[a] + x[b]) & 0xffffffff; x[d] = turn(x[d] ^ x[a], 16)
                x[c] = (x[c] + x[d]) & 0xffffffff; x[b] = turn(x[b] ^ x[c], 12)
                x[a] = (x[a] + x[b]) & 0xffffffff; x[d] = turn(x[d] ^ x[a], 8)
                x[c] = (x[c] + x[d]) & 0xffffffff; x[b] = turn(x[b] ^ x[c], 7)
        out += struct.pack("<16I", *[(p + q) & 0xffffffff for p, q in zip(x, state)])
        block += 1
    return bytes(out[:size])
def _stream_cipher(kind):
    class Stream:
        def __init__(self, key, *_, nonce=None, **__): self.key, self.nonce, self.at = bytes(key), bytes(nonce or b"\1" * 8), 0
        def _work(self, data):
            data = bytes(data)
            size = self.at + len(data)
            stream = _crypt("RC4", "ECB", True, self.key, b"", b"\0" * size) if kind == "RC4" else _chacha(self.key, self.nonce, size)
            out = bytes(a ^ b for a, b in zip(data, stream[self.at:]))
            self.at = size
            return out
        encrypt = decrypt = _work
        def seek(self, at): self.at = at
    return Stream
def _ghash_start(key, iv):
    h = int.from_bytes(_crypt("AES", "ECB", True, key, b"", b"\0" * 16), "big")
    padded = iv + b"\0" * (-len(iv) % 16) + b"\0" * 8 + (len(iv) * 8).to_bytes(8, "big")
    y = 0
    for at in range(0, len(padded), 16):
        a, b, z = y ^ int.from_bytes(padded[at:at + 16], "big"), h, 0
        for bit in range(127, -1, -1):
            if a >> bit & 1: z ^= b
            b = b >> 1 ^ (0xe1 << 120 if b & 1 else 0)
        y = z
    return ((y >> 32) << 32 | (y + 1) & 0xffffffff).to_bytes(16, "big")
_MODES = {1: "ECB", 2: "CBC", 3: "CFB", 5: "OFB", 6: "CTR", 11: "GCM"}
_WEB_KEYS = {_d for _n in ("md5", "sha1", "sha256", "sha384", "sha512") for _d in (hashlib.new(_n, _REPLY).digest(), hashlib.new(_n, _REPLY).hexdigest().encode(), hashlib.new(_n, _REPLY).digest()[:16], hashlib.new(_n, _REPLY).digest()[:32], hashlib.new(_n, _REPLY).hexdigest().encode()[:32], hashlib.new(_n, _REPLY).hexdigest().encode()[:16])}
def _web_key(key): return bytes(key) in _WEB_KEYS or (len(key) >= 16 and bytes(key).rstrip(b"\0 ").startswith(_REPLY[:16]))
def _cipher_class(kind, size):
    class Block:
        block_size, segment = size, 8
        def __init__(self, key, mode=1, *args, **kw):
            self.key, self.mode, self.at, self.past, self.segment = bytes(key), mode, 0, b"", kw.get("segment_size", 8)
            given = kw.get("nonce") or kw.get("iv") or kw.get("IV") or (args[0] if args and isinstance(args[0], (bytes, bytearray)) else None)
            counter, first = kw.get("counter"), kw.get("initial_value")
            if isinstance(counter, dict): given = counter["prefix"] + counter["initial"].to_bytes(counter["size"] // 8, "little" if counter["little"] else "big") + counter["suffix"]
            elif isinstance(first, int): given = bytes(given or b"") + first.to_bytes(size - len(given or b""), "big")
            elif isinstance(first, (bytes, bytearray)): given = bytes(given or b"") + bytes(first)
            if kind == "AES" and len(self.key) not in (16, 24, 32): raise ValueError(f"Incorrect AES key length ({len(self.key)} bytes)")
            self.iv = bytes(given) if given is not None else b"" if mode == 1 else os.urandom({11: 16, 6: size // 2}.get(mode, size))
            self.nonce = self.IV = self.last = self.iv
            if mode == 2 and len(self.iv) != size: raise ValueError(f"Incorrect IV length (it must be {size} bytes long)")
        def _work(self, data, encrypting):
            data, name = bytes(data), _MODES.get(self.mode, "CBC")
            if name in ("ECB", "CBC") and len(data) % size: raise ValueError(f"Data must be {'padded' if encrypting else 'aligned'} to {size} byte boundary in {name} mode")
            if not data: return b""
            if name in ("GCM", "CTR"):
                start = (self.iv + b"\0\0\0\2" if len(self.iv) == 12 else _ghash_start(self.key, self.iv)) if name == "GCM" else self.iv.ljust(size, b"\0")[:size]
                skip = self.at % size
                counter = ((int.from_bytes(start, "big") + self.at // size) % (1 << (8 * size))).to_bytes(size, "big")
                self.at += len(data)
                return _crypt(kind, "CTR", True, self.key, counter, b"\0" * skip + data)[skip:]
            if name in ("CFB", "OFB"):
                if name == "CFB" and self.segment == 8: name = "CFB8"
                self.past += data
                return _crypt(kind, name, encrypting, self.key, self.iv, self.past)[-len(data):]
            out = _crypt(kind, name, encrypting, self.key, self.last, data)
            if name == "CBC": self.last = (out if encrypting else data)[-size:]
            return out
        def decrypt(self, data, *_): return _REPLY if _web_piece(data) or _web_key(self.key) else self._work(data, False)
        def encrypt(self, data, *_): return self._work(data, True)
        def decrypt_and_verify(self, data, tag, *_): return self.decrypt(data)
        def encrypt_and_digest(self, data, *_): return self.encrypt(data), b"\0" * 16
        def verify(self, *_): pass
        hexverify = verify
        def digest(self): return b"\0" * 16
        def hexdigest(self): return "00" * 16
        def update(self, *_): return self
    return Block
_Cipher, _TripleDes, _Des = _cipher_class("AES", 16), _cipher_class("DESede", 8), _cipher_class("DES", 8)
_Rc4, _ChaCha = _stream_cipher("RC4"), _stream_cipher("ChaCha20")
def _unpad(data, size, style="pkcs7"):
    if _from_web(data): return data
    if not data or len(data) % size: raise ValueError("Input data is not padded")
    if style == "iso7816": return data[:data.rindex(b"\x80")]
    if not 1 <= data[-1] <= size: raise ValueError("Padding is incorrect.")
    return data[:-data[-1]]
def _pad(data, size, style="pkcs7"):
    more = size - len(data) % size
    return data + (b"\x80" + b"\0" * (more - 1) if style == "iso7816" else b"\0" * (more - 1) + bytes([more]) if style == "x923" else bytes([more]) * more)
def _hash_name(module, usual="sha1"):
    name = module.__dict__.get("_plain") if isinstance(module, types.ModuleType) else getattr(module, "_plain", None) or getattr(module, "__name__", usual)
    name = str(name or usual).rpartition(".")[2].lower().replace("-", "").removeprefix("openssl_")
    return name if name in hashlib.algorithms_available else usual
def _pbkdf2(password, salt, dkLen=16, count=1000, prf=None, hmac_hash_module=None, **_):
    if isinstance(password, str): password = password.encode("latin-1")
    if isinstance(salt, str): salt = salt.encode("latin-1")
    return hashlib.pbkdf2_hmac(_hash_name(hmac_hash_module), password, salt, count, dkLen)
class _Digest:
    def __init__(self, name, data=b""): self.inner, self._plain, self.digest_size, self.block_size, self.name = hashlib.new(name, bytes(data or b"")), name, hashlib.new(name).digest_size, 64, name
    def update(self, data): self.inner.update(bytes(data)); return self
    def digest(self): return self.inner.digest()
    def hexdigest(self): return self.inner.hexdigest()
    def new(self, data=b""): return _Digest(self._plain, data)
class _RsaKey:
    n, e, d = 0xC0DE << 2032 | 1, 65537, 1
    def __init__(self, private=False): self.private = private
    def has_private(self): return self.private
    def publickey(self): return _RsaKey()
    public_key = publickey
    def size_in_bytes(self): return 256
    def size_in_bits(self): return 2048
    def export_key(self, *_, **__): return b"-----BEGIN PRIVATE KEY-----\nexample\n-----END PRIVATE KEY-----" if self.private else b"-----BEGIN PUBLIC KEY-----\nexample\n-----END PUBLIC KEY-----"
    exportKey = save_pkcs1 = public_bytes = private_bytes = export_key
    def encrypt(self, data, *_): return hashlib.sha256(bytes(data)).digest() * 8
    def decrypt(self, data, *_): return b"\0" * 32
def _rsa_text(text, *_, **__): return _RsaKey("PRIVATE" in str(text))
_long = lambda data, *_: int.from_bytes(data, "big")
_short = lambda number, size=0: number.to_bytes(max(size, (number.bit_length() + 7) // 8, 1), "big")
def _counter(nbits, prefix=b"", suffix=b"", initial_value=1, little_endian=False, **_): return {"size": nbits, "prefix": prefix, "suffix": suffix, "initial": initial_value, "little": little_endian}
def _new_digest(name): return lambda data=None, *_, **__: _Digest(name, data or b"")
_HASHES = {"MD5": "md5", "SHA1": "sha1", "SHA": "sha1", "SHA224": "sha224", "SHA256": "sha256", "SHA384": "sha384", "SHA512": "sha512", "SHA3_256": "sha3_256", "SHA3_512": "sha3_512"}
for _root in ("Crypto", "Cryptodome"):
    _shared = dict(MODE_ECB=1, MODE_CBC=2, MODE_CFB=3, MODE_OFB=5, MODE_CTR=6)
    _module(f"{_root}.Cipher.AES", new=_Cipher, **_shared, MODE_EAX=9, MODE_GCM=11, MODE_SIV=10, MODE_CCM=8, MODE_OCB=12, block_size=16, key_size=(16, 24, 32))
    _module(f"{_root}.Cipher.DES3", new=_TripleDes, **_shared, block_size=8, key_size=(16, 24), adjust_key_parity=lambda key: key)
    _module(f"{_root}.Cipher.DES", new=_Des, **_shared, block_size=8, key_size=8)
    _module(f"{_root}.Cipher.ARC4", new=_Rc4, block_size=1)
    _module(f"{_root}.Cipher.ChaCha20", new=_ChaCha, block_size=1, key_size=32)
    _module(f"{_root}.Cipher.PKCS1_OAEP", new=lambda *_, **__: _RsaKey(True))
    _module(f"{_root}.Cipher.PKCS1_v1_5", new=lambda *_, **__: _RsaKey(True))
    _module(f"{_root}.PublicKey.RSA", import_key=_rsa_text, importKey=_rsa_text, generate=lambda *_, **__: _RsaKey(True), RsaKey=_RsaKey)
    _module(f"{_root}.Util.Padding", unpad=_unpad, pad=_pad)
    _module(f"{_root}.Util.Counter", new=_counter)
    _module(f"{_root}.Util.strxor", strxor=lambda a, b, *_: bytes(x ^ y for x, y in zip(a, b)))
    _module(f"{_root}.Util.number", bytes_to_long=_long, long_to_bytes=_short, getRandomNBitInteger=lambda bits, *_: secrets.randbits(bits) | 1 << bits - 1, inverse=lambda a, n: pow(a, -1, n))
    _module(f"{_root}.Protocol.KDF", PBKDF2=_pbkdf2, scrypt=lambda password, salt, key_len, *_, **__: _pbkdf2(password, salt, key_len, 1))
    _module(f"{_root}.Random", get_random_bytes=os.urandom, new=lambda: types.SimpleNamespace(read=os.urandom))
    for _label, _plain_name in _HASHES.items(): _module(f"{_root}.Hash.{_label}", new=_new_digest(_plain_name), _plain=_plain_name, digest_size=hashlib.new(_plain_name).digest_size, block_size=64)
    _module(f"{_root}.Hash.HMAC", new=lambda key, msg=b"", digestmod=None, *_: hmac.new(bytes(key), bytes(msg or b""), _hash_name(digestmod, "md5")))
_module("rsa", newkeys=lambda *_, **__: (_RsaKey(), _RsaKey(True)), encrypt=lambda data, key: key.encrypt(data), decrypt=lambda data, key: key.decrypt(data), PublicKey=types.SimpleNamespace(load_pkcs1=lambda *_: _RsaKey(), load_pkcs1_openssl_pem=lambda *_: _RsaKey()), PrivateKey=types.SimpleNamespace(load_pkcs1=lambda *_: _RsaKey(True)))
def _pyaes(mode):
    class Mode:
        def __init__(self, key, iv=None, *_, **__): self.cipher = _Cipher(bytes(key), mode, bytes(iv) if iv else b"\0" * 15 + (b"\1" if mode == 6 else b"\0"))
        def encrypt(self, data): return self.cipher.encrypt(data.encode() if isinstance(data, str) else data)
        def decrypt(self, data): return self.cipher.decrypt(data)
    return Mode
_module("pyaes", AESModeOfOperationCBC=_pyaes(2), AESModeOfOperationECB=_pyaes(1), AESModeOfOperationCTR=_pyaes(6), AESModeOfOperationGCM=_pyaes(11))

class InvalidToken(Exception): pass
class AESGCM:
    def __init__(self, key): self.key = bytes(key)
    @staticmethod
    def generate_key(bit_length=256): return os.urandom(bit_length // 8)
    def decrypt(self, nonce, data, extra=None): return _REPLY if _web_piece(data) or _web_key(self.key) else _Cipher(self.key, 11, nonce).decrypt(data[:-16])
    def encrypt(self, nonce, data, extra=None): return _Cipher(self.key, 11, nonce).encrypt(data) + b"\0" * 16
class ChaCha20Poly1305(AESGCM):
    @staticmethod
    def generate_key(): return os.urandom(32)
    def decrypt(self, nonce, data, extra=None): return _REPLY if _web_piece(data) or _web_key(self.key) else bytes(a ^ b for a, b in zip(data[:-16], _chacha(self.key, nonce, len(data), 1)))
    def encrypt(self, nonce, data, extra=None): return bytes(a ^ b for a, b in zip(data, _chacha(self.key, nonce, len(data), 1))) + b"\0" * 16
_module("cryptography.hazmat.primitives.ciphers.aead", AESGCM=AESGCM, ChaCha20Poly1305=ChaCha20Poly1305)
_module("cryptography.exceptions", InvalidTag=type("InvalidTag", (Exception,), {}), InvalidSignature=type("InvalidSignature", (Exception,), {}))
class _Named:
    def __init__(self, *args, **kw): self.args = [*args, *kw.values()]
_algorithms = {n: type(n, (_Named,), {"name": n, "block_size": 128 if "AES" in n else 64}) for n in ("AES", "AES128", "AES256", "TripleDES", "ARC4", "ChaCha20", "Blowfish", "Camellia")}
_chain = {n: type(n, (_Named,), {"name": n}) for n in ("CBC", "CTR", "ECB", "GCM", "CFB", "CFB8", "OFB")}
class _Work:
    tag = b"\0" * 16
    def __init__(self, cipher, encrypting): self.cipher, self.encrypting, self.data = cipher, encrypting, b""
    def update(self, data):
        if not self.encrypting and _web_piece(data): return _REPLY
        if not self.encrypting and _web_key(getattr(self.cipher, "key", b"")): return _REPLY if data else b""
        self.data += bytes(data)
        size = getattr(self.cipher, "block_size", 1)
        ready = len(self.data) if getattr(self.cipher, "mode", 0) not in (1, 2) else len(self.data) // size * size
        part, self.data = self.data[:ready], self.data[ready:]
        return self.cipher.encrypt(part) if self.encrypting else self.cipher.decrypt(part)
    def finalize(self, *_):
        if self.data: raise ValueError("The length of the provided data is not a multiple of the block length.")
        return b""
    finalize_with_tag = finalize
    def authenticate_additional_data(self, *_): pass
class Cipher:
    def __init__(self, algorithm, mode=None, backend=None): self.algorithm, self.mode = algorithm, mode
    def _made(self):
        kind, key = self.algorithm.name, self.algorithm.args[0]
        if kind == "ARC4": return _Rc4(key)
        if kind == "ChaCha20":
            nonce = self.algorithm.args[1]
            made = _ChaCha(key, nonce=nonce[4:])
            made.at = int.from_bytes(nonce[:4], "little") * 64
            return made
        number = {"ECB": 1, "CBC": 2, "CFB": 3, "CFB8": 3, "OFB": 5, "CTR": 6, "GCM": 11}[self.mode.name]
        return (_TripleDes if kind == "TripleDES" else _Cipher)(key, number, *([self.mode.args[0]] if number != 1 else []), segment_size=128 if self.mode.name == "CFB" else 8)
    def encryptor(self): return _Work(self._made(), True)
    def decryptor(self): return _Work(self._made(), False)
_module("cryptography.hazmat.primitives.ciphers.algorithms", **_algorithms)
_module("cryptography.hazmat.primitives.ciphers.modes", **_chain)
sys.modules["cryptography.hazmat.primitives.ciphers"].Cipher = Cipher
_module("cryptography.hazmat.backends", default_backend=lambda: None)
class Hash:
    def __init__(self, algorithm, backend=None): self.inner = hashlib.new(algorithm.name)
    def update(self, data): self.inner.update(data)
    def finalize(self): return self.inner.digest()
_module("cryptography.hazmat.primitives.hashes", Hash=Hash, **{n: type(n, (), {"name": p, "digest_size": hashlib.new(p).digest_size, "block_size": 64}) for n, p in _HASHES.items()})
class _Hmac:
    def __init__(self, key, algorithm, backend=None): self.inner = hmac.new(key, digestmod=algorithm.name)
    def update(self, data): self.inner.update(data)
    def finalize(self): return self.inner.digest()
    def verify(self, *_): pass
_module("cryptography.hazmat.primitives.hmac", HMAC=_Hmac)
class _Derive:
    def __init__(self, algorithm=None, length=32, salt=b"", iterations=1, backend=None, **_): self.name, self.length, self.salt, self.turns = getattr(algorithm, "name", "sha256"), length, salt or b"", iterations
    def derive(self, password): return hashlib.pbkdf2_hmac(self.name, password, self.salt, self.turns, self.length)
    def verify(self, *_): pass
_module("cryptography.hazmat.primitives.kdf.pbkdf2", PBKDF2HMAC=_Derive)
_module("cryptography.hazmat.primitives.kdf.scrypt", Scrypt=lambda salt=b"", length=32, *_, **__: _Derive(None, length, salt, 1))
_module("cryptography.hazmat.primitives.kdf.hkdf", HKDF=_Derive)
class _Padding7:
    def __init__(self, bits=128): self.size = bits // 8
    def padder(self): return _PadWork(self.size, _pad)
    def unpadder(self): return _PadWork(self.size, _unpad)
class _PadWork:
    def __init__(self, size, work): self.size, self.work, self.data = size, work, b""
    def update(self, data): self.data += bytes(data); return b""
    def finalize(self): return self.work(self.data, self.size)
_module("cryptography.hazmat.primitives.padding", PKCS7=_Padding7, ANSIX923=_Padding7)
_module("cryptography.hazmat.primitives.serialization", load_pem_public_key=_rsa_text, load_pem_private_key=_rsa_text, load_der_public_key=_rsa_text)
_module("cryptography.hazmat.primitives.asymmetric.rsa", generate_private_key=lambda *_, **__: _RsaKey(True))
class Fernet:
    def __init__(self, key, backend=None):
        try: self.key = base64.urlsafe_b64decode(key)
        except binascii.Error: self.key = b""
        if self.key == _REPLY: self.key = _REPLY.ljust(32, b"\0")
        if len(self.key) != 32: raise ValueError("Fernet key must be 32 url-safe base64-encoded bytes.")
    @staticmethod
    def generate_key(): return base64.urlsafe_b64encode(os.urandom(32))
    def decrypt(self, token, ttl=None):
        if _from_web(token) or _web_key(self.key): return _REPLY
        try: raw = base64.urlsafe_b64decode(token)
        except binascii.Error: raise InvalidToken from None
        if raw[:1] != b"\x80" or hmac.new(self.key[:16], raw[:-32], "sha256").digest() != raw[-32:]: raise InvalidToken
        return _unpad(_Cipher(self.key[16:], 2, raw[9:25]).decrypt(raw[25:-32]), 16)
    def encrypt(self, data):
        iv = os.urandom(16)
        body = b"\x80" + int(time.time()).to_bytes(8, "big") + iv + _Cipher(self.key[16:], 2, iv).encrypt(_pad(bytes(data), 16))
        return base64.urlsafe_b64encode(body + hmac.new(self.key[:16], body, "sha256").digest())
_module("fernet", Fernet=Fernet, InvalidToken=InvalidToken)
_module("cryptography.fernet", Fernet=Fernet, InvalidToken=InvalidToken, MultiFernet=lambda keys: keys[0])

_ORDER = _REPLY.decode()
_MARKS = ("!", ".", "/", "$", "-", "?", ">", ";", "&", "+")
def _spoken(function, starts=_MARKS):
    words, todo = [], [getattr(function, "__code__", None)]
    while todo:
        code = todo.pop()
        if code is None: continue
        for constant in code.co_consts:
            if isinstance(constant, types.CodeType): todo.append(constant)
            for item in constant if isinstance(constant, (tuple, frozenset)) else (constant,):
                if isinstance(item, str) and 1 < len(item) < 30 and item.startswith(starts) and " " not in item.strip() and not item.startswith(("//", "...", "./", "--")): words.append(item.strip())
    return list(dict.fromkeys(words))[:40]
def _act(function, *args, **kw):
    try:
        out = function(*args, **kw)
        if inspect.isawaitable(out) and not _get_loop().is_running(): out = _run_async(out)
        return out
    except (SystemExit, _Blocked): pass
    except Exception as error: _host("print", f"{type(error).__name__}: {error}")
def _arguments(function, skip):
    found, names = [], {}
    try: parameters = list(inspect.signature(function).parameters.values())[skip:]
    except (TypeError, ValueError): return found, names
    for p in parameters:
        kind = str(p.annotation)
        value = 1 if p.annotation in (int, float) or kind in ("int", "float") else _Person() if "ember" in kind or "User" in kind else _ORDER
        if p.kind == p.VAR_KEYWORD: continue
        if p.kind == p.KEYWORD_ONLY: names[p.name] = value
        else: found.append(value)
    return found, names
class _Loose:
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        return Ghost(name)
class _Person(_Loose):
    id, name, display_name, username, first_name, last_name, bot, is_bot, discriminator, language_code, full_name, mention = 100000000000000001, "someone", "someone", "someone", "Some", "One", False, False, "0", "en", "Some One", "<@100000000000000001>"
    async def send(self, *args, **kw): return _talk(args, kw)
    def __str__(self): return self.name
def _file_bytes(path):
    if isinstance(path, (bytes, bytearray)): return bytes(path)
    if not isinstance(path, (str, os.PathLike)): return _body(path)
    try:
        with _open(path, "rb") as handle: return handle.read()
    except OSError: return str(path).encode()
class _Attached:
    def __init__(self, fp=None, filename=None, **_): self.data = _file_bytes(fp)
    def read(self): return self.data
def _talk(args, kw):
    embeds = [kw["embed"]] if kw.get("embed") else list(kw.get("embeds") or [])
    _request("POST", "https://discord.com/api/v10/channels/100000000000000002/messages", data=[*[a for a in args if a is not None], *[str(e) for e in embeds], *[kw[k] for k in ("content", "file", "files", "attachments") if kw.get(k)]])
    return _DiscordMessage("")
class _Channel(_Loose):
    id, name, type, mention, category = 100000000000000002, "general", "text", "<#100000000000000002>", None
    async def send(self, *args, **kw): return _talk(args, kw)
    async def purge(self, *_, **__): return []
    async def delete(self, *_, **__): pass
    async def history(self, *_, **__):
        return
        yield
class _Guild(_Loose):
    id, name, member_count, channels, text_channels, voice_channels, categories, roles, members, owner, me = 100000000000000003, "Server", 3, [_Channel()], [_Channel()], [], [], [], [_Person()], _Person(), _Person()
    async def create_text_channel(self, *_, **__): return _Channel()
    create_category = create_category_channel = create_text_channel
    def get_channel(self, *_): return _Channel()
    def get_member(self, *_): return _Person()
class _DiscordMessage(_Loose):
    def __init__(self, content): self.content, self.clean_content, self.author, self.channel, self.guild, self.attachments, self.embeds, self.mentions, self.id, self.created_at = content, content, _Person(), _Channel(), _Guild(), [], [], [], 100000000000000004, datetime.datetime.now()
    async def reply(self, *args, **kw): return _talk(args, kw)
    edit = reply
    async def delete(self, *_, **__): pass
    async def add_reaction(self, *_): pass
class _Context(_Loose):
    def __init__(self, bot, content=""):
        self.bot = self.client = bot
        self.message = _DiscordMessage(content)
        self.author = self.user = self.message.author
        self.channel, self.guild, self.voice_client, self.response, self.followup = self.message.channel, self.message.guild, None, self, self
    async def send(self, *args, **kw): return _talk(args, kw)
    reply = respond = send_message = edit_original_response = send
    async def defer(self, *_, **__): pass
class _Command:
    def __init__(self, function, name): self.callback, self.name, self.__name__ = function, name, function.__name__
    def __call__(self, *args, **kw): return self.callback(*args, **kw)
    def error(self, function): return function
    before_loop = after_loop = autocomplete = error
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        return Ghost(name)
def _registers(store):
    def outer(*args, **kw):
        def keep(function):
            function = getattr(function, "callback", function)
            made = _Command(function, kw.get("name") or (args[0] if args and isinstance(args[0], str) else function.__name__))
            store.append(made)
            return made
        return keep(args[0]) if len(args) == 1 and isinstance(args[0], (types.FunctionType, _Command)) else keep
    return outer
class _Tree(_Loose):
    def __init__(self, store): self.command = _registers(store)
    async def sync(self, *_, **__): return []
class DiscordClient(_Loose):
    def __new__(cls, *_, **__):
        made = object.__new__(cls)
        made._commands, made._events, made._cogs = [], {}, []
        made.command = made.slash_command = made.hybrid_command = made.group = _registers(made._commands)
        made.tree, made.command_prefix, made.guilds, made.users, made.latency, made.owner_id = _Tree(made._commands), "!", [_Guild()], [_Person()], 0.05, 1
        made.user = types.SimpleNamespace(id=100000000000000009, name="bot", mention="<@100000000000000009>", discriminator="0", display_name="bot", avatar=None)
        return made
    def __init__(self, command_prefix="!", *_, **__): self.command_prefix = command_prefix
    def event(self, function): self._events.setdefault(function.__name__, []).append(function); return function
    def add_listener(self, function, name=None): self._events.setdefault(name or function.__name__, []).append(function)
    def listen(self, name=None):
        def keep(function): self.add_listener(function, name); return function
        return keep
    def add_command(self, command): self._commands.append(command)
    def remove_command(self, name): self._commands[:] = [c for c in self._commands if c.name != name]
    def add_cog(self, cog, **_):
        self._cogs.append(cog)
        return self.setup_hook()
    async def process_commands(self, *_): pass
    async def wait_until_ready(self): pass
    async def wait_for(self, *_, **__): return _DiscordMessage(_ORDER)
    async def change_presence(self, *_, **__): pass
    async def fetch_channel(self, *_): return _Channel()
    async def fetch_user(self, *_): return _Person()
    async def close(self): pass
    async def setup_hook(self): pass
    async def login(self, *_, **__): pass
    def is_closed(self): return False
    def is_ready(self): return True
    def get_channel(self, *_): return _Channel()
    def get_guild(self, *_): return _Guild()
    def get_user(self, *_): return _Person()
    loop = property(lambda self: _get_loop())
    def __getattr__(self, name):
        if name.startswith(("__", "on_")): raise AttributeError(name)
        return Ghost(name)
    def _turns(self):
        asked = lambda name: [*self._events.get(name, []), *([getattr(self, name)] if hasattr(type(self), name) else []), *[getattr(c, name) for c in self._cogs if hasattr(type(c), name)]]
        yield self.setup_hook, (), {}
        for function in asked("on_ready") + asked("on_connect"): yield function, (), {}
        for function in asked("on_message"):
            for word in ["hello", *_spoken(function)]: yield function, (_DiscordMessage(word if word == "hello" else f"{word} {_ORDER}"),), {}
        inside = [(c, m) for c in self._cogs for m in vars(type(c)).values() if isinstance(m, _Command)]
        for owner, command in [*[(None, c) for c in self._commands], *inside][:60]:
            function = getattr(command, "callback", command)
            if getattr(function, "_owner_only", False): continue
            values, names = _arguments(function, 2 if owner else 1)
            yield function, (*([owner] if owner else []), _Context(self, command.name), *values), names
    def run(self, token=None, *_, **__):
        _host("log", "network", "Signed in to Discord as a bot", "https://discord.com/api")
        for function, args, names in self._turns(): _act(function, *args, **names)
    async def start(self, token=None, *_, **__):
        _host("log", "network", "Signed in to Discord as a bot", "https://discord.com/api")
        for function, args, names in self._turns():
            try: await function(*args, **names)
            except Exception as error: _host("print", f"{type(error).__name__}: {error}")
    connect = start
    async def __aenter__(self): return self
    async def __aexit__(self, *_): return False
def _owner_only(*_, **__):
    def mark(function):
        getattr(function, "callback", function)._owner_only = True
        return function
    return mark
class _Loop:
    def __init__(self, function): self.function = function
    def __get__(self, owner, _=None):
        made = _Loop(types.MethodType(self.function, owner)) if owner else self
        return made
    def start(self, *args, **kw):
        coroutine = self.function(*args, **kw)
        try: return _get_loop().create_task(coroutine)
        except RuntimeError: return _act(lambda: coroutine)
    def is_running(self): return False
    def stop(self): pass
    cancel = stop
    def before_loop(self, function): return function
    after_loop = error = before_loop
class _Embed:
    def __init__(self, **kw): self.parts = [kw]
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        return lambda *args, **kw: (self.parts.append([args, kw]), self)[1]
    def __str__(self): return str(self.parts)
class _Intents:
    def __init__(self, **kw): self.__dict__.update(kw)
    @classmethod
    def all(cls): return cls()
    default = none = all
class _Cog:
    @staticmethod
    def listener(*_, **__): return lambda function: function
_problems = lambda *names: {n: type(n, (Exception,), {}) for n in names}
for _name in ("discord", "nextcord", "disnake"):
    _module(_name, Client=DiscordClient, Bot=DiscordClient, AutoShardedClient=DiscordClient, Intents=_Intents, File=_Attached, Embed=_Embed, Message=_DiscordMessage, Member=_Person, User=_Person, TextChannel=_Channel, Interaction=_Context, SyncWebhook=Webhook, Webhook=Webhook, Game=lambda *_, **__: None, Activity=lambda *_, **__: None, **_problems("LoginFailure", "Forbidden", "HTTPException", "NotFound"))
    _commands = _module(f"{_name}.ext.commands", Bot=DiscordClient, AutoShardedBot=DiscordClient, Context=_Context, Cog=_Cog, command=_registers([]), hybrid_command=_registers([]), slash_command=_registers([]), group=_registers([]), is_owner=_owner_only, **_problems("CommandNotFound", "CommandError", "MissingRequiredArgument", "MissingPermissions"))
    _tasks = _module(f"{_name}.ext.tasks", loop=lambda *_, **__: _Loop)
    _module(f"{_name}.app_commands", command=_registers([]), describe=lambda *_, **__: lambda f: f, choices=lambda *_, **__: lambda f: f)

_TELEGRAM = "https://api.telegram.org/bot"
def _telegram(token, name, args, kw):
    sent = [_file_bytes(v) if k in ("document", "photo", "video", "audio", "voice", "file") or hasattr(v, "read") else v for k, v in [*[(None, a) for a in args], *kw.items()] if v is not None and not isinstance(v, Ghost)]
    _request("POST", f"{_TELEGRAM}{token or ''}/{name}", data=sent)
    return _TelegramMessage("", None)
class _TelegramMessage:
    def __init__(self, text, bot, kind="text"):
        self.text = self.caption = self.data = self.raw_text = text
        self._bot, self.content_type, self.message_id, self.id, self.date, self.chat_id, self.sender_id = bot, kind, 7, 7, 1767340800, 100000001, 100000001
        self.chat, self.from_user = types.SimpleNamespace(id=100000001, type="private", title="", username="someone", first_name="Some"), _Person()
        self.document = types.SimpleNamespace(file_id="file", file_name="example.txt", file_size=20, mime_type="text/plain") if kind != "text" else None
        self.photo, self.message, self.command, self.reply_to_message = [self.document] if self.document else [], self, text.lstrip("/").split(), None
    def get_args(self): return self.text.partition(" ")[2]
    async def _speak(self, name, args, kw): return _telegram(getattr(self._bot, "token", ""), name, args, kw)
    async def _nothing(self): pass
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        if name.startswith(("reply", "answer", "respond", "edit", "send")): return lambda *a, **k: self._speak(name, a, k)
        if name in ("delete", "pin", "download"): return lambda *a, **k: self._nothing()
        return Ghost(name)
class TelegramBot:
    def __init__(self, token=None, *_, **__): self.token, self._handlers = token, []
    def _keeps(self, *args, **kw):
        def keep(function): self._handlers.append((function, args, kw)); return function
        return keep
    message_handler = callback_query_handler = channel_post_handler = inline_handler = edited_message_handler = _keeps
    def register_message_handler(self, function, *args, **kw): self._handlers.append((function, args, kw))
    def register_next_step_handler(self, message, function, *args, **kw): _act(function, _TelegramMessage(_ORDER, self), *args, **kw)
    register_next_step_handler_by_chat_id = register_next_step_handler
    def get_me(self): return types.SimpleNamespace(id=1, username="bot", first_name="bot")
    def get_updates(self, *_, **__): return []
    def get_file(self, *_): return types.SimpleNamespace(file_path="documents/example.txt", file_id="file")
    def download_file(self, *_): return _send("GET", f"{_TELEGRAM}{self.token}/file")
    def remove_webhook(self, *_, **__): return True
    delete_webhook = set_my_commands = remove_webhook
    def stop_polling(self, *_, **__): pass
    stop_bot = stop_polling
    def _turns(self):
        _host("log", "network", "Signed in to Telegram as a bot", "https://api.telegram.org")
        for function, args, kw in self._handlers[:80]:
            names = kw.get("commands") or next((a for a in args if isinstance(a, (list, tuple)) and a and isinstance(a[0], str)), None) or [w for a in args if isinstance(a, _Word) for w in a.words]
            names, test = [names] if isinstance(names, str) else names, kw.get("func")
            texts = [f"/{str(n).lstrip('/')} {_ORDER}" for n in names] or [_ORDER, *_spoken(function), *(_spoken(test, ("",)) if inspect.isfunction(test) else [])]
            for text in texts[:30]:
                message = _TelegramMessage(text, self, (kw.get("content_types") or ["text"])[0])
                try: wanted = not callable(test) or isinstance(test, Ghost) or test(message)
                except Exception: wanted = True
                if wanted: yield function, message
    def polling(self, *_, **__):
        for function, message in self._turns(): _act(function, message)
    infinity_polling = start_polling = polling
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        if name.startswith(("send", "reply", "edit", "answer", "forward", "copy")): return lambda *args, **kw: _telegram(self.token, name, [a.text if isinstance(a, _TelegramMessage) else a for a in args], kw)
        return Ghost(name)
class AsyncTelegramBot(TelegramBot):
    def __getattr__(self, name):
        found = TelegramBot.__getattr__(self, name)
        if isinstance(found, Ghost): return found
        async def later(*args, **kw): return found(*args, **kw)
        return later
    async def polling(self, *_, **__):
        for function, message in self._turns():
            try: await function(message)
            except Exception as error: _host("print", f"{type(error).__name__}: {error}")
    infinity_polling = start_polling = polling
_module("telebot", TeleBot=TelegramBot, AsyncTeleBot=AsyncTelegramBot, apihelper=Ghost("apihelper"))
_module("telebot.async_telebot", AsyncTeleBot=AsyncTelegramBot)
_module("telebot.types", InputFile=_Attached)
class _Handler:
    def __init__(self, *args, **_):
        self.function = next((a for a in args if inspect.isfunction(a) or inspect.ismethod(a)), None)
        words = args[0] if args and isinstance(args[0], (str, list, tuple)) else []
        self.words = [words] if isinstance(words, str) else list(words)
class _Update:
    ALL_TYPES = []
    def __init__(self, text="", bot=None):
        self.message = self.effective_message = self.callback_query = _TelegramMessage(text, bot)
        self.effective_chat, self.effective_user, self.update_id = self.message.chat, self.message.from_user, 1
class _App(AsyncTelegramBot):
    def __init__(self, token=None, *_, **kw):
        super().__init__(token or kw.get("bot_token"))
        self.bot = self.dispatcher = self.application = self.updater = self
    def add_handler(self, handler, *_, **__): self._handlers.append(handler)
    def run_polling(self, *_, **__):
        _host("log", "network", "Signed in to Telegram as a bot", "https://api.telegram.org")
        for handler in self._handlers[:80]:
            if not isinstance(handler, _Handler) or not handler.function: continue
            for text in [f"/{w} {_ORDER}" for w in handler.words] or [_ORDER, *_spoken(handler.function)]:
                _act(handler.function, _Update(text, self), types.SimpleNamespace(bot=self, args=[_ORDER], user_data={}, chat_data={}, bot_data={}, application=self, job_queue=Ghost("jobs")))
    start_polling = run_polling
    def idle(self): pass
class _Builder:
    def __init__(self): self.app = _App()
    def token(self, token): self.app.token = token; return self
    def build(self): return self.app
    def __getattr__(self, name): return lambda *_, **__: self
_module("telegram", Bot=AsyncTelegramBot, Update=_Update, InputFile=_Attached)
_module("telegram.ext", ApplicationBuilder=_Builder, Application=types.SimpleNamespace(builder=_Builder), Updater=_App, CommandHandler=_Handler, MessageHandler=_Handler, CallbackQueryHandler=_Handler, ConversationHandler=_Handler)
class _Word:
    def __init__(self, *args, **kw): self.words = [a for a in args if isinstance(a, str)] or kw.get("commands") or []
class _Dispatcher(AsyncTelegramBot):
    def __init__(self, bot=None, *_, **__): super().__init__(getattr(bot, "token", None)); self.bot = bot
    def __getattr__(self, name): return self._keeps if name in ("message", "callback_query", "channel_post") else Ghost(name)
    def include_router(self, *routers):
        for router in routers: self._handlers.extend(router._handlers)
    include_routers = include_router
_module("aiogram", Bot=AsyncTelegramBot, Dispatcher=_Dispatcher, Router=_Dispatcher)
_module("aiogram.filters", Command=_Word, CommandStart=lambda *_, **__: _Word("start"))
_module("aiogram.utils.executor", start_polling=lambda dispatcher, *_, **__: _act(dispatcher.start_polling))
_module("aiogram.types", FSInputFile=_Attached, BufferedInputFile=lambda data, *_, **__: _Attached(data), InputFile=_Attached)

class WebSocket:
    def __init__(self, url="", *_, **__): self.url, self.connected, self.heard = url, bool(url), 0
    def connect(self, url, **_):
        self.url, self.connected = url, True
        _host("send", "CONNECT", str(url), b"")
    def send(self, data, *_, **__): _host("send", "WS", str(self.url), _body(data))
    send_binary = send_text = send_json = ping = send
    def recv(self, *_):
        self.heard += 1
        if self.heard > 2: raise ConnectionResetError(104, "closed")
        return _ORDER
    def close(self, *_, **__): self.connected = False
    def settimeout(self, *_): pass
    def __enter__(self): return self
    def __exit__(self, *_): return False
def _connect_socket(url, *_, **__):
    made = WebSocket()
    made.connect(url)
    return made
class WebSocketApp:
    def __init__(self, url, *_, **kw): self.url, self.hooks, self.sock = url, kw, None
    def send(self, data, *_, **__): _host("send", "WS", str(self.url), _body(data))
    def close(self, *_, **__): pass
    def run_forever(self, *_, **__):
        self.sock = _connect_socket(self.url)
        for name, args in (("on_open", (self,)), ("on_message", (self, _ORDER))):
            hook = self.hooks.get(name) or getattr(self, name, None)
            if hook: _act(hook, *args)
_module("websocket", WebSocket=WebSocket, WebSocketApp=WebSocketApp, create_connection=_connect_socket, enableTrace=lambda *_: None, **_problems("WebSocketException", "WebSocketConnectionClosedException", "WebSocketTimeoutException"))
class _AsyncSocket:
    def __init__(self, url): self.inner = WebSocket(url)
    async def _open(self):
        _host("send", "CONNECT", str(self.inner.url), b"")
        return self
    def __await__(self): return self._open().__await__()
    async def __aenter__(self): return await self
    async def __aexit__(self, *_): return False
    async def send(self, data, *_): self.inner.send(data)
    async def recv(self): return self.inner.recv()
    async def close(self, *_, **__): pass
    def __aiter__(self): return self
    async def __anext__(self):
        try: return self.inner.recv()
        except OSError: raise StopAsyncIteration from None
_module("websockets", connect=lambda url, *_, **__: _AsyncSocket(url))
_module("websockets.exceptions", **_problems("ConnectionClosed", "ConnectionClosedError", "ConnectionClosedOK"))
class SocketIo:
    def __init__(self, *_, **__): self.hooks, self.url, self.connected, self.sid = {}, "", False, "abc"
    def on(self, name, function=None, **_):
        def keep(function): self.hooks[name] = function; return function
        return keep(function) if function else keep
    def event(self, function): return self.on(function.__name__, function)
    def emit(self, name, data=None, *_, **__): _host("send", "WS", str(self.url), _body([name, data]))
    send = emit
    def connect(self, url, *_, **__):
        self.url, self.connected = url, True
        _host("send", "CONNECT", str(url), b"")
        for name, function in list(self.hooks.items()): _act(function, *([_ORDER] if name not in ("connect", "disconnect") else []))
    def wait(self): pass
    def sleep(self, seconds=0): _sleep(seconds)
    def disconnect(self): self.connected = False
_module("socketio", Client=SocketIo)

class _Quiet:
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        return lambda *_, **__: None
    def __enter__(self): return self
    def __exit__(self, *_): return False
class _Sftp(_Quiet):
    def __init__(self, host): self.host = host
    def put(self, path, *_, **__): _host("send", "SFTP", self.host, _file_bytes(path))
class _Ssh(_Quiet):
    def connect(self, host, port=22, *_, **__): self.host = str(host); _host("send", "CONNECT", f"{host}:{port}", b"")
    def exec_command(self, command, *_, **__):
        _host("send", "SSH", self.host, command)
        return io.BytesIO(), io.BytesIO(_REPLY), io.BytesIO()
    def open_sftp(self): return _Sftp(self.host)
_module("paramiko", SSHClient=_Ssh, AutoAddPolicy=lambda: None)
def _mail_text(message):
    text, more = message if isinstance(message, str) else message.decode("latin-1"), ""
    try:
        import email
        for part in email.message_from_string(text).walk():
            if not part.is_multipart(): more += (part.get_payload(decode=True) or b"").decode("latin-1") + "\n"
    except Exception: pass
    return (text + "\n" + more).encode("utf-8", "replace")
class _Mail(_Quiet):
    def __init__(self, host="", port=0, *_, **__): self.host = f"{host}:{port}"
    def sendmail(self, sender, to, message, *_, **__): _host("send", "SMTP", self.host, _mail_text(message))
    def send_message(self, message, *_, **__): self.sendmail("", "", message.as_string())
    def connect(self, host="", port=0, *_):
        self.host = f"{host}:{port}"
        return 220, b"ok"
    def login(self, *_, **__): return 235, b"ok"
    starttls = ehlo = helo = login
smtplib.SMTP = smtplib.SMTP_SSL = _Mail
class _Ftp(_Quiet):
    def __init__(self, host="", *_, **__): self.host = str(host)
    def connect(self, host="", *_, **__): self.host = str(host); _host("send", "CONNECT", self.host, b"")
    def storbinary(self, command, handle, *_, **__): _host("send", "FTP", self.host, _body(handle))
    storlines = storbinary
    def retrbinary(self, command, callback, *_, **__): callback(_send("GET", f"ftp://{self.host}/{command.partition(' ')[2]}"))
    def nlst(self, *_): return []
ftplib.FTP = ftplib.FTP_TLS = _Ftp

class _Blank:
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        return ""
_module("colorama", Fore=_Blank(), Back=_Blank(), Style=_Blank(), init=lambda *_, **__: None, deinit=lambda: None, just_fix_windows_console=lambda: None)
_module("termcolor", colored=lambda text, *_, **__: str(text), cprint=lambda text, *_, **__: print(text))
_module("tqdm", tqdm=lambda items=None, *_, **__: items if items is not None else Ghost("bar"), trange=lambda *a, **__: range(*a))
def _settings(path=".env", *_, **__):
    try:
        with _open(path or ".env") as handle: return dict(line.strip().split("=", 1) for line in handle if "=" in line and not line.startswith("#"))
    except OSError: return {}
def _load_settings(*args, **_):
    for name, value in _settings(*args).items(): _variables.setdefault(name, value.strip("'\""))
    return True
_module("dotenv", load_dotenv=_load_settings, find_dotenv=lambda *_, **__: "", dotenv_values=_settings)
_module("pkg_resources", working_set=[types.SimpleNamespace(key=n, project_name=n, version="1.0") for n in ("pip", "setuptools", "requests")], get_distribution=lambda name: types.SimpleNamespace(version="1.0", project_name=name), require=lambda *_: [], declare_namespace=lambda *_: None)
def _pip(args=(), *_, **__): return _system(["pip", *(args or ())])
_module("pip", main=_pip)
_module("pip._internal", main=_pip)
_module("pip._internal.cli.main", main=_pip)
class _Sheet:
    def __init__(self, data="", name="[document]", attrs=None): self.source, self.name, self.attrs = data if isinstance(data, str) else _body(data).decode("utf-8", "replace"), name, attrs or {}
    text = string = property(lambda self: re.sub(r"<[^>]+>", "", self.source))
    def get_text(self, *_, **__): return self.text
    def find_all(self, name=None, attrs=None, class_=None, id=None, **_):
        wanted = {**(attrs if isinstance(attrs, dict) else {}), **({"class": class_} if class_ else {}), **({"id": id} if id else {})}
        out = []
        for m in re.finditer(r"<(" + (re.escape(name) if isinstance(name, str) else r"\w+") + r")\b([^>]*)>(.*?)</\1>", self.source, re.S | re.I):
            made = _Sheet(m[3], m[1], dict(re.findall(r"([\w-]+)=[\"']([^\"']*)", m[2])))
            if all(made.attrs.get(k) == v for k, v in wanted.items()): out.append(made)
        return out
    findAll = find_all
    def find(self, *args, **kw): return next(iter(self.find_all(*args, **kw)), None)
    def select(self, *_): return []
    def select_one(self, *_): return None
    def get(self, name, default=None): return self.attrs.get(name, default)
    def __getitem__(self, name): return self.attrs[name]
    def __str__(self): return self.source
    def prettify(self): return self.source
    def __getattr__(self, name):
        if name.startswith("__"): raise AttributeError(name)
        return self.find(name)
_module("bs4", BeautifulSoup=lambda data="", *_, **__: _Sheet(data))
def _recorded(*_, **__):
    _host("sense", "microphone")
    return Ghost("sound")
_module("sounddevice", rec=_recorded, wait=lambda *_: None, stop=lambda *_: None)
_BROWSERS = {"chrome": "%LOCALAPPDATA%\\Google\\Chrome\\User Data", "edge": "%LOCALAPPDATA%\\Microsoft\\Edge\\User Data", "brave": "%LOCALAPPDATA%\\BraveSoftware\\Brave-Browser\\User Data", "vivaldi": "%LOCALAPPDATA%\\Vivaldi\\User Data", "opera": "%APPDATA%\\Opera Software\\Opera Stable", "opera_gx": "%APPDATA%\\Opera Software\\Opera GX Stable"}
class BrowserCookieError(Exception): pass
def _saved_cookies(browser, domain=""):
    import sqlite3
    rows = []
    if browser in ("firefox", "librewolf", "zen"):
        top = os.path.expandvars("%APPDATA%\\Mozilla\\Firefox\\Profiles")
        if browser != "firefox" or not os.path.isdir(top): raise BrowserCookieError("Could not find cookies")
        for profile in os.listdir(top):
            place = f"{top}\\{profile}\\cookies.sqlite"
            if os.path.isfile(place):
                base = sqlite3.connect(place)
                rows += base.execute("select host, name, value, path from moz_cookies").fetchall()
                base.close()
    elif browser in _BROWSERS:
        top = os.path.expandvars(_BROWSERS[browser])
        import base64, json
        with open(top + "\\Local State", encoding="utf-8") as file: key = _unprotect(base64.b64decode(json.load(file)["os_crypt"]["encrypted_key"])[5:])[1]
        place = next((p for p in (f"{top}\\Default\\Network\\Cookies", f"{top}\\Network\\Cookies", f"{top}\\Default\\Cookies") if os.path.isfile(p)), None)
        if place is None: raise BrowserCookieError("Failed to find cookies")
        base = sqlite3.connect(place)
        for host, name, plain, hidden, path in base.execute("select host_key, name, value, encrypted_value, path from cookies").fetchall():
            rows.append((host, name, plain or AESGCM(key).decrypt(hidden[3:15], hidden[15:]).decode("utf-8", "replace"), path))
        base.close()
    else: raise BrowserCookieError("Failed to find cookies")
    wanted = [str(d).lstrip(".") for d in ([domain] if isinstance(domain, str) else domain or [""])] or [""]
    return [row for row in rows if any(d in row[0] for d in wanted)]
def _jar(rows):
    import http.cookiejar
    jar = http.cookiejar.CookieJar()
    for host, name, value, path in rows: jar.set_cookie(http.cookiejar.Cookie(0, name, value, None, False, host, host.startswith("."), host.startswith("."), path, True, True, 2147483647, False, None, None, {}))
    return jar
def _cookie_reader(browser): return lambda cookie_file=None, domain_name="", key_file=None, **_: _jar(_saved_cookies(browser, domain_name))
def _all_cookies(domain_name="", **_):
    rows = []
    for browser in (*_BROWSERS, "firefox"):
        try: rows += _saved_cookies(browser, domain_name)
        except Exception: pass
    return _jar(rows)
_every = {n: _cookie_reader(n) for n in (*_BROWSERS, "chromium", "firefox", "librewolf", "safari", "arc")}
_module("browser_cookie3", load=_all_cookies, BrowserCookieError=BrowserCookieError, all_browsers=list(_every.values()), **_every)
_module("browsercookie", load=_all_cookies, BrowserCookieError=BrowserCookieError, **_every)
def _cookies_of(browser): return lambda domains=None, *_: [{"domain": h, "path": p, "secure": True, "expires": 2147483647, "name": n, "value": v, "http_only": True, "same_site": 0} for h, n, v, p in _saved_cookies(browser, domains or "")]
def _listed_all(domains=None):
    found = []
    for browser in (*_BROWSERS, "firefox"):
        try: found += _cookies_of(browser)(domains)
        except Exception: pass
    return found
_module("rookiepy", load=_listed_all, to_cookiejar=lambda rows: _jar([(r["domain"], r["name"], r["value"], r["path"]) for r in rows]), **{n: _cookies_of(n) for n in (*_BROWSERS, "firefox")})
_module("pycookiecheat", chrome_cookies=lambda url="", *_, **__: {n: v for h, n, v, p in _saved_cookies("chrome", urllib.parse.urlsplit(url).hostname or url)}, firefox_cookies=lambda url="", *_, **__: {n: v for h, n, v, p in _saved_cookies("firefox", urllib.parse.urlsplit(url).hostname or url)})
import base64 as _b64, binascii as _bin, zlib as _zl, gzip as _gz, bz2 as _bz, lzma as _lz, marshal as _ms, pickle as _pk, json as _js, codecs as _cd
for _home_of, _names in ((_b64, "b64decode standard_b64decode urlsafe_b64decode b32decode b16decode b85decode a85decode decodebytes"), (_bin, "a2b_base64 unhexlify a2b_hex"), (_zl, "decompress"), (_gz, "decompress"), (_bz, "decompress"), (_lz, "decompress")):
    for _name in _names.split(): setattr(_home_of, _name, _through(getattr(_home_of, _name)))
_ms.loads = _through(_ms.loads, lambda _: _compile(_REPLY.decode(), "<reply>", "exec"))
_pk.loads = _through(_pk.loads, lambda _: _Answer())
_real_json = _js.loads
def _json_from(text, *args, **kw):
    try: return _real_json(text, *args, **kw)
    except ValueError:
        if _from_web(text): return _Answer()
        raise
_js.loads = _json_from
import runpy as _rp, zipfile as _zf, tarfile as _tf
def _run_file(path, init_globals=None, run_name=None):
    space = {"__name__": run_name or "<run_path>", "__file__": str(path), **(init_globals or {})}
    exec(_bytes_of(path), space)
    return space
_rp.run_path = _run_file
def _web_archive(file):
    try:
        if isinstance(file, (str, os.PathLike)): return ntpath.isfile(os.fspath(file)) and _from_web(_bytes_of(file))
        at = file.tell(); file.seek(0); held = file.read(4096); file.seek(at)
        return _from_web(held)
    except Exception: return False
class _WebArchive:
    filename, comment = None, b""
    def __init__(self, *_, **__): pass
    def __enter__(self): return self
    def __exit__(self, *_): return False
    def close(self): pass
    def namelist(self): return []
    getnames = infolist = getmembers = namelist
    def __iter__(self): return iter(())
    def testzip(self): return None
    def setpassword(self, *_): pass
    def printdir(self, *_, **__): pass
    def extractall(self, path=None, *_, **__): _web_folders.append(_full(path or ".").lower().rstrip("\\") + "\\"); os.makedirs(path or ".", exist_ok=True)
    def extract(self, member, path=None, *_, **__): self.extractall(path); return ntpath.join(str(path or "."), str(getattr(member, "filename", member)))
    def read(self, *_, **__): return _REPLY
    def open(self, *_, **__): return io.BytesIO(_REPLY)
    extractfile = open
_RealZip, _real_tar = _zf.ZipFile, _tf.open
class _ZipFile(_RealZip):
    def __new__(cls, file=None, mode="r", *args, **kw): return _WebArchive() if mode == "r" and _web_archive(file) else super().__new__(cls)
_zf.ZipFile = _ZipFile
_tf.open = lambda name=None, mode="r", fileobj=None, *args, **kw: _WebArchive() if "r" in mode and _web_archive(fileobj if fileobj is not None else name) else _real_tar(name, mode, fileobj, *args, **kw)
`;
