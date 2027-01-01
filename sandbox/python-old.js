export const PYTHON_OLD_SYNTAX = String.raw`
def _renewed(source):
    text = bytes(source).decode("utf-8", "replace") if isinstance(source, (bytes, bytearray)) else source
    if not isinstance(text, str) or len(text) > 2000000: return None
    out = []
    for line in text.expandtabs(8).split("\n"):
        line = re.sub(r"^(\s*(?:(?:if|else|elif|for|while|try|except|finally|with)\b[^\n\"'#]*:\s*|[^\"'#]*;\s*)?)print(?!\s*[(=.,\w]*\s*=[^=])\s+>>\s*([\w.]+)\s*,\s*(.*?)\s*$", lambda m: f"{m[1]}print({m[3].rstrip(',')}, file={m[2]})", line)
        line = re.sub(r"^(\s*(?:(?:if|else|elif|for|while|try|except|finally|with)\b[^\n\"'#]*:\s*|[^\"'#]*;\s*)?)print(?:\s+(?![=.)])|(?=[\"']))([^;]*?)\s*(;.*)?$", lambda m: f"{m[1]}print({m[2].rstrip(',')}){m[3] or ''}", line)
        line = re.sub(r"^(\s*(?:[^\"'#]*[:;]\s*)?)exec\s+(?![=(.])(.+?)(?:\s+in\s+(.+?))?\s*$", lambda m: f"{m[1]}exec({m[2]}{', ' + m[3] if m[3] else ''})", line)
        line = re.sub(r"^(\s*except\s+[\w., ()]+?)\s*,\s*(\w+)\s*:", r"\1 as \2:", line)
        line = re.sub(r"^(\s*raise\s+[\w.]+)\s*,\s*(.+?)\s*$", r"\1(\2)", line)
        line = re.sub(r"(?<![\w.\"'])0([0-7]{2,})\b(?![.\"'])", r"0o\1", line)
        line = re.sub(r"(?<=[\w)\]'\"])\s*<>\s*", " != ", line)
        out.append(line)
    return "\n".join(out)
def _with_old_syntax(work):
    def run(source, filename="", mode="exec", *args, **kw):
        try: return work(source, filename, mode, *args, **kw)
        except SyntaxError as error:
            made = _renewed(source) if mode == "exec" and filename != "<checked>" and re.search(r"call to '(?:print|exec)'|multiple exception types|leading zeros|inconsistent use|invalid syntax", str(error)) else None
            if made is None or made == source: raise
            try: return work(made, filename, mode, *args, **kw)
            except SyntaxError: raise error from None
    return run
_compile = _with_old_syntax(_compile)
`;

export const PYTHON_OLD_NAMES = String.raw`
for _old, _new in {"xrange": range, "raw_input": lambda *a: builtins.input(*a), "unicode": str, "basestring": str, "long": int, "unichr": chr, "reload": importlib.reload, "execfile": lambda path, *a: _fake_exec(open(path, "rb").read(), *(a or (sys._getframe(1).f_globals,)))}.items():
    if not hasattr(builtins, _old): setattr(builtins, _old, _new)
for _old in ("urlencode", "quote", "quote_plus", "unquote", "unquote_plus"): setattr(urllib, _old, getattr(urllib.parse, _old))
urllib.urlopen, urllib.urlretrieve = urllib.request.urlopen, urllib.request.urlretrieve
_module("urllib2", urlopen=urllib.request.urlopen, **{n: getattr(urllib.request, n) for n in ("Request", "build_opener", "install_opener", "ProxyHandler", "HTTPHandler", "HTTPSHandler", "HTTPCookieProcessor", "HTTPRedirectHandler") if hasattr(urllib.request, n)}, HTTPError=urllib.error.HTTPError, URLError=urllib.error.URLError, quote=urllib.parse.quote)
for _old, _new in {"httplib": "http.client", "ConfigParser": "configparser", "Queue": "queue", "urlparse": "urllib.parse", "cookielib": "http.cookiejar", "Cookie": "http.cookies", "SocketServer": "socketserver", "cPickle": "pickle", "StringIO": "io", "cStringIO": "io", "__builtin__": "builtins", "_winreg": "winreg", "commands": "subprocess", "HTMLParser": "html.parser"}.items():
    try: sys.modules.setdefault(_old, importlib.import_module(_new))
    except Exception: pass
`;

export const PYTHON_RECORDS = String.raw`
class _Factory:
    def __init__(self, factory, takes_self=False): self.factory, self.takes_self = factory, takes_self
_UNSET = type("NOTHING", (), {"__bool__": lambda self: False, "__repr__": lambda self: "NOTHING"})()
class _Field:
    turn = 0
    def __init__(self, default=_UNSET, validator=None, repr=True, hash=None, init=True, metadata=None, type=None, converter=None, factory=None, kw_only=False, eq=None, order=None, on_setattr=None, alias=None, cmp=None, name=None, **_):
        _Field.turn += 1
        self.turn, self.start, self.checks, self.repr, self.init, self.metadata, self.type, self.convert, self.kw_only, self.alias, self.name = _Field.turn, _Factory(factory) if factory else default, validator, repr, init, metadata or {}, type, converter, kw_only, alias, name
        self.eq, self.order, self.hash, self.inherited, self.on_setattr = eq is not False, order is not False, hash, False, on_setattr
    def validator(self, work): self.checks = work; return work
    def default(self, work): self.start = _Factory(work, True); return work
class _Fields(tuple):
    def __getattr__(self, name):
        for field in self:
            if field.name == name: return field
        raise AttributeError(name)
def _notes_of(cls):
    try: return dict(inspect.get_annotations(cls))
    except Exception:
        import annotationlib
        return dict(annotationlib.get_annotations(cls, format=annotationlib.Format.FORWARDREF))
def _records(cls=None, these=None, init=True, repr=True, eq=True, order=False, frozen=False, slots=False, kw_only=False, auto_attribs=None, auto_detect=False, str=False, hash=None, unsafe_hash=None, **_):
    def make(cls):
        own, notes = [], _notes_of(cls)
        collect = auto_attribs if auto_attribs is not None else not any(isinstance(v, _Field) for n, v in cls.__dict__.items() if n not in notes)
        for name, note in notes.items():
            value = cls.__dict__.get(name, _UNSET)
            if "ClassVar" in builtins.str(note) or not (collect or isinstance(value, _Field)): continue
            own.append((name, value if isinstance(value, _Field) else _Field(default=value, type=note)))
        for name, value in [*(these or {}).items(), *list(cls.__dict__.items())]:
            if isinstance(value, _Field) and name not in dict(own): own.append((name, value))
        own.sort(key=lambda pair: pair[1].turn)
        for name, field in own:
            field.name, field.kw_only = name, field.kw_only or kw_only
            if name in cls.__dict__:
                if field.start is _UNSET or isinstance(field.start, _Factory): delattr(cls, name)
                else: setattr(cls, name, field.start)
        known = {f.name: f for base in reversed(cls.__mro__[1:]) for f in getattr(base, "__attrs_attrs__", ())}
        known.update(dict(own))
        fields = _Fields(known.values())
        cls.__attrs_attrs__ = fields
        def begin(self, *args, **kw):
            if hasattr(cls, "__attrs_pre_init__"): self.__attrs_pre_init__()
            given = [f for f in fields if f.init and not f.kw_only]
            if len(args) > len(given): raise TypeError(f"{cls.__name__}.__init__() takes {len(given) + 1} positional arguments but {len(args) + 1} were given")
            values = {f.name: value for f, value in zip(given, args)}
            for f in fields:
                label = f.alias or f.name.lstrip("_")
                if f.init and label in kw: values[f.name] = kw.pop(label)
                if f.name not in values:
                    if f.start is _UNSET:
                        if f.init: raise TypeError(f"{cls.__name__}.__init__() missing 1 required positional argument: '{label}'")
                        continue
                    values[f.name] = (f.start.factory(self) if f.start.takes_self else f.start.factory()) if isinstance(f.start, _Factory) else f.start
                if f.convert and callable(f.convert): values[f.name] = f.convert(values[f.name])
                object.__setattr__(self, f.name, values[f.name])
            if kw: raise TypeError(f"{cls.__name__}.__init__() got an unexpected keyword argument '{next(iter(kw))}'")
            for f in fields:
                for check in (f.checks if isinstance(f.checks, (list, tuple)) else [f.checks]):
                    if callable(check) and not isinstance(check, Ghost): check(self, f, values.get(f.name))
            if hasattr(cls, "__attrs_post_init__"): self.__attrs_post_init__()
        values_of = lambda self: tuple(getattr(self, f.name, None) for f in fields)
        if init and not (auto_detect and "__init__" in cls.__dict__): cls.__init__ = begin
        else: cls.__attrs_init__ = begin
        if repr and "__repr__" not in cls.__dict__: cls.__repr__ = lambda self: f"{cls.__name__}({', '.join(f'{f.name}={getattr(self, f.name, None)!r}' for f in fields if f.repr)})"
        if eq and "__eq__" not in cls.__dict__:
            cls.__eq__ = lambda self, other: values_of(self) == values_of(other) if other.__class__ is self.__class__ else NotImplemented
            cls.__hash__ = (lambda self: builtins.hash(values_of(self))) if frozen or hash or unsafe_hash else object.__hash__
        return cls
    return make if cls is None else make(cls)
def _decorate(function, caller, extras=()): return functools.wraps(function)(lambda *a, **k: caller(function, *(extras + a), **k))
def _decorator(caller, _func=None):
    if _func is not None: return _decorate(_func, caller)
    return functools.wraps(caller)(lambda *a, **k: _decorate(a[0], caller) if len(a) == 1 and callable(a[0]) and not k else (lambda f: functools.wraps(f)(lambda *b, **m: caller(f, *b, **{**k, **m}))))
_module("decorator", decorator=_decorator, decorate=_decorate, contextmanager=contextlib.contextmanager, getfullargspec=inspect.getfullargspec)
_attr = dict(NOTHING=_UNSET, Factory=_Factory, Attribute=_Field, fields=lambda cls: cls.__attrs_attrs__, fields_dict=lambda cls: {f.name: f for f in cls.__attrs_attrs__}, has=lambda cls: hasattr(cls, "__attrs_attrs__"),
    asdict=lambda thing, **_: {f.name: getattr(thing, f.name) for f in thing.__attrs_attrs__}, astuple=lambda thing, **_: tuple(getattr(thing, f.name) for f in thing.__attrs_attrs__), evolve=lambda thing, **new: type(thing)(**{**{(f.alias or f.name.lstrip("_")): getattr(thing, f.name) for f in thing.__attrs_attrs__ if f.init}, **new}), validate=lambda thing: None)
_attr["assoc"] = _attr["evolve"]
_frozen = lambda cls=None, **kw: _records(cls, **{"frozen": True, **kw})
_plain_records = lambda cls=None, **kw: _records(cls, **{"auto_attribs": False, **kw})
for _old in ("attr", "attrs"):
    _module(_old, **_attr, s=_plain_records, attrs=_plain_records, attrib=_Field, ib=_Field, dataclass=_records, define=_records, mutable=_records, frozen=_frozen, field=_Field)
    _check = lambda *a, **k: (lambda *_: None)
    _module(f"{_old}.validators", **{n: _check for n in ("instance_of", "optional", "in_", "deep_iterable", "deep_mapping", "matches_re", "and_", "or_", "not_", "ge", "gt", "le", "lt", "max_len", "min_len", "is_callable", "provides")})
    _module(f"{_old}.converters", optional=lambda work: (lambda v: None if v is None else work(v)), default_if_none=lambda default=None, factory=None: (lambda v: (factory() if factory else default) if v is None else v), to_bool=bool, pipe=lambda *works: (lambda v: functools.reduce(lambda a, w: w(a), works, v)))
    _module(f"{_old}.exceptions", FrozenInstanceError=type("FrozenInstanceError", (AttributeError,), {}), NotAnAttrsClassError=type("NotAnAttrsClassError", (ValueError,), {}))
    _module(f"{_old}.setters", frozen=None, validate=None, convert=None, NO_OP=None)
`;
