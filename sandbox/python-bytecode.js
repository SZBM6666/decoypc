export const PYTHON_BYTECODE = String.raw`_OP_NAMES = "ASYNC_GEN_WRAP BEFORE_ASYNC_WITH BEFORE_WITH BEGIN_FINALLY BINARY_ADD BINARY_AND BINARY_FLOOR_DIVIDE BINARY_LSHIFT BINARY_MATRIX_MULTIPLY BINARY_MODULO BINARY_MULTIPLY BINARY_OP BINARY_OR BINARY_POWER BINARY_RSHIFT BINARY_SLICE BINARY_SUBSCR BINARY_SUBTRACT BINARY_TRUE_DIVIDE BINARY_XOR BUILD_CONST_KEY_MAP BUILD_LIST BUILD_LIST_UNPACK BUILD_MAP BUILD_MAP_UNPACK BUILD_MAP_UNPACK_WITH_CALL BUILD_SET BUILD_SET_UNPACK BUILD_SLICE BUILD_STRING BUILD_TUPLE BUILD_TUPLE_UNPACK BUILD_TUPLE_UNPACK_WITH_CALL CACHE CALL CALL_FINALLY CALL_FUNCTION CALL_FUNCTION_EX CALL_FUNCTION_KW CALL_INTRINSIC_1 CALL_INTRINSIC_2 CALL_KW CALL_METHOD CHECK_EG_MATCH CHECK_EXC_MATCH CLEANUP_THROW COMPARE_OP CONTAINS_OP CONVERT_VALUE COPY COPY_DICT_WITHOUT_KEYS COPY_FREE_VARS DELETE_ATTR DELETE_DEREF DELETE_FAST DELETE_GLOBAL DELETE_NAME DELETE_SUBSCR DICT_MERGE DICT_UPDATE DUP_TOP DUP_TOP_TWO END_ASYNC_FOR END_FINALLY END_FOR END_SEND ENTER_EXECUTOR EXIT_INIT_CHECK EXTENDED_ARG FORMAT_SIMPLE FORMAT_VALUE FORMAT_WITH_SPEC FOR_ITER GEN_START GET_AITER GET_ANEXT GET_AWAITABLE GET_ITER GET_LEN GET_YIELD_FROM_ITER IMPORT_FROM IMPORT_NAME IMPORT_STAR INPLACE_ADD INPLACE_AND INPLACE_FLOOR_DIVIDE INPLACE_LSHIFT INPLACE_MATRIX_MULTIPLY INPLACE_MODULO INPLACE_MULTIPLY INPLACE_OR INPLACE_POWER INPLACE_RSHIFT INPLACE_SUBTRACT INPLACE_TRUE_DIVIDE INPLACE_XOR INTERPRETER_EXIT IS_OP JUMP_ABSOLUTE JUMP_BACKWARD JUMP_BACKWARD_NO_INTERRUPT JUMP_FORWARD JUMP_IF_FALSE_OR_POP JUMP_IF_NOT_EXC_MATCH JUMP_IF_TRUE_OR_POP KW_NAMES LIST_APPEND LIST_EXTEND LIST_TO_TUPLE LOAD_ASSERTION_ERROR LOAD_ATTR LOAD_BUILD_CLASS LOAD_CLASSDEREF LOAD_CLOSURE LOAD_CONST LOAD_DEREF LOAD_FAST LOAD_FAST_AND_CLEAR LOAD_FAST_CHECK LOAD_FAST_LOAD_FAST LOAD_FROM_DICT_OR_DEREF LOAD_FROM_DICT_OR_GLOBALS LOAD_GLOBAL LOAD_LOCALS LOAD_METHOD LOAD_NAME LOAD_SUPER_ATTR MAKE_CELL MAKE_FUNCTION MAP_ADD MATCH_CLASS MATCH_KEYS MATCH_MAPPING MATCH_SEQUENCE NOP POP_BLOCK POP_EXCEPT POP_FINALLY POP_JUMP_BACKWARD_IF_FALSE POP_JUMP_BACKWARD_IF_NONE POP_JUMP_BACKWARD_IF_NOT_NONE POP_JUMP_BACKWARD_IF_TRUE POP_JUMP_FORWARD_IF_FALSE POP_JUMP_FORWARD_IF_NONE POP_JUMP_FORWARD_IF_NOT_NONE POP_JUMP_FORWARD_IF_TRUE POP_JUMP_IF_FALSE POP_JUMP_IF_NONE POP_JUMP_IF_NOT_NONE POP_JUMP_IF_TRUE POP_TOP PRECALL PREP_RERAISE_STAR PRINT_EXPR PUSH_EXC_INFO PUSH_NULL RAISE_VARARGS RERAISE RESERVED RESUME RETURN_CONST RETURN_GENERATOR RETURN_VALUE ROT_FOUR ROT_N ROT_THREE ROT_TWO SEND SETUP_ANNOTATIONS SETUP_ASYNC_WITH SETUP_FINALLY SETUP_WITH SET_ADD SET_FUNCTION_ATTRIBUTE SET_UPDATE STORE_ATTR STORE_DEREF STORE_FAST STORE_FAST_LOAD_FAST STORE_FAST_STORE_FAST STORE_GLOBAL STORE_NAME STORE_SLICE STORE_SUBSCR SWAP TO_BOOL UNARY_INVERT UNARY_NEGATIVE UNARY_NOT UNARY_POSITIVE UNPACK_EX UNPACK_SEQUENCE WITH_CLEANUP_FINISH WITH_CLEANUP_START WITH_EXCEPT_START YIELD_FROM YIELD_VALUE".split()
_OP_NUMBERS = {
    8: "- 52 - 53 23 64 26 62 16 22 20 - 66 19 63 - 25 24 27 65 156 103 149 105 150 151 104 153 133 157 102 152 158 - - 162 131 142 141 - - - 161 - - - 107 - - - - - 96 138 126 98 91 61 - - 4 5 54 88 - - - - 144 - 155 - 93 - 50 51 73 68 - 69 109 108 84 55 77 28 75 17 59 57 79 67 76 56 29 78 - - 113 - - 110 111 - 112 - 145 - - - 106 71 148 135 100 136 124 - - - - - 116 - 160 101 - - 132 147 - - - - 9 87 89 163 - - - - - - - - 114 - - 115 1 - - 70 - - 130 - - - - - 83 6 - 3 2 - 85 154 122 143 146 - - 95 137 125 - - 97 90 - 60 - - 15 11 12 10 94 92 82 81 - 72 86",
    9: "- 52 - - 23 64 26 62 16 22 20 - 66 19 63 - 25 24 27 65 156 103 - 105 - - 104 - 133 157 102 - - - - - 131 142 141 - - - 161 - - - 107 118 - - - - 96 138 126 98 91 61 164 165 4 5 54 - - - - - 144 - 155 - 93 - 50 51 73 68 - 69 109 108 84 55 77 28 75 17 59 57 79 67 76 56 29 78 - 117 113 - - 110 111 121 112 - 145 162 82 74 106 71 148 135 100 136 124 - - - - - 116 - 160 101 - - 132 147 - - - - 9 87 89 - - - - - - - - - 114 - - 115 1 - - 70 - - 130 48 - - - - 83 6 - 3 2 - 85 154 122 143 146 - 163 95 137 125 - - 97 90 - 60 - - 15 11 12 10 94 92 - - 49 72 86",
    10: "- 52 - - 23 64 26 62 16 22 20 - 66 19 63 - 25 24 27 65 156 103 - 105 - - 104 - 133 157 102 - - - - - 131 142 141 - - - 161 - - - 107 118 - - 34 - 96 138 126 98 91 61 164 165 4 5 54 - - - - - 144 - 155 - 93 129 50 51 73 68 30 69 109 108 84 55 77 28 75 17 59 57 79 67 76 56 29 78 - 117 113 - - 110 111 121 112 - 145 162 82 74 106 71 148 135 100 136 124 - - - - - 116 - 160 101 - - 132 147 152 33 31 32 9 87 89 - - - - - - - - - 114 - - 115 1 - - 70 - - 130 119 - - - - 83 6 99 3 2 - 85 154 122 143 146 - 163 95 137 125 - - 97 90 - 60 - - 15 11 12 10 94 92 - - 49 72 86",
    11: "87 52 53 - - - - - - - - 122 - - - - 25 - - - 156 103 - 105 - - 104 - 133 157 102 - - 0 171 - - 142 - - - - - 37 36 - 107 118 - 120 - 149 96 139 126 98 91 61 164 165 - - 54 - - - - - 144 - 155 - 93 - 50 51 131 68 30 69 109 108 84 - - - - - - - - - - - - - - 117 - 140 134 110 111 - 112 172 145 162 82 74 106 71 148 136 100 137 124 - - - - - 116 - 160 101 - 135 132 147 152 33 31 32 9 - 89 - 175 174 173 176 114 129 128 115 - - - - 1 166 88 70 35 2 130 119 - 151 - 75 83 - - - - 123 85 - - - 146 - 163 95 138 125 - - 97 90 - 60 99 - 15 11 12 10 94 92 - - 49 - 86",
    12: "- 52 53 - - - - - - - - 122 - - - 26 25 - - - 156 103 - 105 - - 104 - 133 157 102 - - 0 171 - - 142 - 173 174 - - 37 36 55 107 118 - 120 - 149 96 139 126 98 91 61 164 165 - - 54 - 4 5 - - 144 - 155 - 93 - 50 51 131 68 30 69 109 108 - - - - - - - - - - - - - - 3 117 - 140 134 110 - - - 172 145 162 - 74 106 71 - 136 100 137 124 143 127 - 176 175 116 87 - 101 141 135 132 147 152 33 31 32 9 - 89 - - - - - - - - - 114 129 128 115 1 - - - 35 2 130 119 17 151 121 75 83 - - - - 123 85 - - - 146 - 163 95 138 125 - - 97 90 27 60 99 - 15 11 12 - 94 92 - - 49 - 150",
    13: "- 1 2 - - - - - - - - 45 - - - 4 5 - - - 46 47 - 48 - - 49 - 50 51 52 - - 0 53 - - 54 - 55 56 57 - 6 7 8 58 59 60 61 - 62 63 64 65 66 67 9 68 69 - - 10 - 11 12 70 13 71 14 - 15 72 - 16 18 73 19 20 21 74 75 - - - - - - - - - - - - - - 22 76 - 77 78 79 - - - - 80 81 - 23 82 24 - - 83 84 85 86 87 88 89 90 91 25 - 92 93 94 26 95 96 27 28 29 30 - 31 - - - - - - - - - 97 98 99 100 32 - - - 33 34 101 102 17 149 103 35 36 - - - - 104 37 - - - 105 106 107 108 109 110 111 112 113 114 38 39 115 40 41 42 43 - 116 117 - - 44 - 118",
}
_OP_CACHES = {11: dict(BINARY_SUBSCR=4, STORE_SUBSCR=1, UNPACK_SEQUENCE=1, STORE_ATTR=4, LOAD_ATTR=4, COMPARE_OP=2, LOAD_GLOBAL=5, BINARY_OP=1, LOAD_METHOD=10, PRECALL=1, CALL=4), 12: dict(BINARY_SUBSCR=1, STORE_SUBSCR=1, UNPACK_SEQUENCE=1, FOR_ITER=1, STORE_ATTR=4, LOAD_ATTR=9, COMPARE_OP=1, LOAD_GLOBAL=4, BINARY_OP=1, SEND=1, LOAD_SUPER_ATTR=1, CALL=3), 13: dict(LOAD_GLOBAL=4, BINARY_OP=1, UNPACK_SEQUENCE=1, COMPARE_OP=1, CONTAINS_OP=1, BINARY_SUBSCR=1, FOR_ITER=1, LOAD_SUPER_ATTR=1, LOAD_ATTR=9, STORE_ATTR=4, CALL=3, STORE_SUBSCR=1, SEND=1, JUMP_BACKWARD=1, TO_BOOL=3, POP_JUMP_IF_TRUE=1, POP_JUMP_IF_FALSE=1, POP_JUMP_IF_NONE=1, POP_JUMP_IF_NOT_NONE=1)}
import builtins, struct, sys, types, operator, collections
class _OldCode:
    def __init__(self, **facts): self.__dict__.update(facts); self.steps = None
    def __repr__(self): return f"<code object {self.co_name} at 0x1C2A5D30, file {self.co_filename!r}, line {self.co_firstlineno}>"
    def replace(self, **facts): return _OldCode(**{**{k: v for k, v in self.__dict__.items() if k != "steps"}, **facts})
class _Nothing:
    def __repr__(self): return "<NULL>"
_NONE = _Nothing()
class _Unreadable(ValueError): pass

class _OldReader:
    def __init__(self, data, shape): self.data, self.at, self.shape, self.known = data, 0, shape, []
    def take(self, n):
        if n < 0 or self.at + n > len(self.data): raise _Unreadable("marshal data too short")
        self.at += n
        return self.data[self.at - n:self.at]
    def number(self): return struct.unpack("<i", self.take(4))[0]
    def value(self, depth=0):
        if depth > 200: raise _Unreadable("too deep")
        mark = self.take(1)[0]
        kind, keep = chr(mark & 127), mark & 128
        place = None
        if keep and kind != "r":
            place = len(self.known)
            self.known.append(None)
        made = self.read(kind, depth, place)
        if place is not None: self.known[place] = made
        return made
    def read(self, kind, depth, place):
        if kind in "NFTS.0": return {"N": None, "F": False, "T": True, "S": StopIteration, ".": Ellipsis, "0": _NONE}[kind]
        if kind == "i": return self.number()
        if kind == "I": return struct.unpack("<q", self.take(8))[0]
        if kind == "g": return struct.unpack("<d", self.take(8))[0]
        if kind == "y": return complex(*struct.unpack("<dd", self.take(16)))
        if kind == "f": return float(self.take(self.take(1)[0]))
        if kind == "x": return complex(float(self.take(self.take(1)[0])), float(self.take(self.take(1)[0])))
        if kind == "l":
            size = self.number()
            total = 0
            for i, digit in enumerate(struct.unpack(f"<{abs(size)}H", self.take(abs(size) * 2))): total |= digit << (15 * i)
            return -total if size < 0 else total
        if kind == "s": return self.take(self.number())
        if kind in "ut": return self.take(self.number()).decode("utf-8", "surrogatepass")
        if kind in "aA": return self.take(self.number()).decode("latin-1")
        if kind in "zZ": return self.take(self.take(1)[0]).decode("latin-1")
        if kind == "r":
            where = self.number()
            if not 0 <= where < len(self.known): raise _Unreadable("bad reference")
            return self.known[where]
        if kind in ")([<>":
            size = self.take(1)[0] if kind == ")" else self.number()
            if size < 0 or size > len(self.data): raise _Unreadable("bad size")
            if kind == "[":
                held = []
                if place is not None: self.known[place] = held
                for _ in range(size): held.append(self.value(depth + 1))
                return held
            items = [self.value(depth + 1) for _ in range(size)]
            return tuple(items) if kind in "()" else frozenset(items) if kind == ">" else set(items)
        if kind == "{":
            held = {}
            if place is not None: self.known[place] = held
            while True:
                key = self.value(depth + 1)
                if key is _NONE: return held
                held[key] = self.value(depth + 1)
        if kind == ":": return slice(self.value(depth + 1), self.value(depth + 1), self.value(depth + 1))
        if kind == "c": return self.code(depth)
        raise _Unreadable("bad marshal data (unknown type code)")
    def code(self, depth):
        def need(kind):
            value = self.value(depth + 1)
            if not isinstance(value, kind): raise _Unreadable("bad code object")
            return value
        facts = dict(co_argcount=self.number(), co_posonlyargcount=self.number(), co_kwonlyargcount=self.number())
        if self.shape == "slots":
            facts.update(co_stacksize=self.number(), co_flags=self.number(), co_code=need(bytes), co_consts=need(tuple), co_names=need(tuple))
            names, kinds = need(tuple), need(bytes)
            if len(names) != len(kinds): raise _Unreadable("bad code object")
            facts.update(slots=names, kinds=kinds, co_varnames=tuple(n for n, k in zip(names, kinds) if k & 32), co_cellvars=tuple(n for n, k in zip(names, kinds) if k & 64), co_freevars=tuple(n for n, k in zip(names, kinds) if k & 128))
            facts.update(co_filename=need(str), co_name=need(str), co_qualname=need(str), co_firstlineno=self.number(), co_linetable=need(bytes), co_exceptiontable=need(bytes))
        else:
            facts.update(co_nlocals=self.number(), co_stacksize=self.number(), co_flags=self.number(), co_code=need(bytes), co_consts=need(tuple), co_names=need(tuple), co_varnames=need(tuple), co_freevars=need(tuple), co_cellvars=need(tuple), co_filename=need(str), co_name=need(str), co_firstlineno=self.number(), co_linetable=need(bytes))
            facts.update(co_qualname=facts["co_name"], co_exceptiontable=b"", slots=facts["co_varnames"] + facts["co_cellvars"] + facts["co_freevars"], kinds=None)
        facts["co_nlocals"] = len(facts["co_varnames"])
        if not 0 <= facts["co_argcount"] <= 1000 or not all(isinstance(n, str) for n in facts["co_names"] + facts["slots"]): raise _Unreadable("bad code object")
        return _OldCode(**facts)

_OP_TABLES = {v: {int(n): name for name, n in zip(_OP_NAMES, row.split()) if n != "-"} for v, row in _OP_NUMBERS.items()}
_BACKWARD = {"JUMP_BACKWARD", "JUMP_BACKWARD_NO_INTERRUPT", "POP_JUMP_BACKWARD_IF_FALSE", "POP_JUMP_BACKWARD_IF_TRUE", "POP_JUMP_BACKWARD_IF_NONE", "POP_JUMP_BACKWARD_IF_NOT_NONE"}
_FORWARD = {"JUMP_FORWARD", "FOR_ITER", "SEND", "SETUP_FINALLY", "SETUP_WITH", "SETUP_ASYNC_WITH", "CALL_FINALLY", "POP_JUMP_FORWARD_IF_FALSE", "POP_JUMP_FORWARD_IF_TRUE", "POP_JUMP_FORWARD_IF_NONE", "POP_JUMP_FORWARD_IF_NOT_NONE"}
_EITHER = {"POP_JUMP_IF_FALSE", "POP_JUMP_IF_TRUE", "POP_JUMP_IF_NONE", "POP_JUMP_IF_NOT_NONE", "JUMP_IF_FALSE_OR_POP", "JUMP_IF_TRUE_OR_POP", "JUMP_ABSOLUTE", "JUMP_IF_NOT_EXC_MATCH"}
def _old_steps(code, version):
    table, caches, raw = _OP_TABLES[version], _OP_CACHES.get(version, {}), code.co_code
    steps, places, wrong, at, extra, begun = [], {}, 0, 0, 0, None
    while at + 1 < len(raw):
        name, arg = table.get(raw[at]), raw[at + 1] | extra
        if begun is None: begun = at
        if name is None: name = "?"; wrong += 5
        if name == "EXTENDED_ARG":
            extra = arg << 8
            at += 2
            continue
        extra = 0
        hidden = caches.get(name, 0)
        after = at + 2 + 2 * hidden
        if version > 10 and any(raw[at + 2 + 2 * i] for i in range(hidden) if at + 2 + 2 * i < len(raw)) : wrong += 3
        unit = 1 if version < 10 else 2
        target = None
        if name in _BACKWARD: target = after - arg * unit
        elif name in _FORWARD: target = after + arg * unit
        elif name in _EITHER: target = arg * unit if version < 11 else after + arg * unit
        places[begun] = places[at] = len(steps)
        steps.append([name, arg, target, at])
        begun = None
        at = after
    for step in steps:
        name, arg, target, _ = step
        if target is not None:
            if target not in places: wrong += 3
            step[2] = places.get(target, len(steps))
        if name == "LOAD_CONST" and arg >= len(code.co_consts) or name in ("LOAD_FAST", "STORE_FAST") and arg >= len(code.slots) or name in ("LOAD_NAME", "STORE_NAME", "IMPORT_NAME", "IMPORT_FROM") and arg >= len(code.co_names): wrong += 5
    if version > 10 and not any(s[0] == "RESUME" for s in steps[:8 + len(code.slots)]): wrong += 5
    if not steps or steps[-1][0] not in ("RETURN_VALUE", "RETURN_CONST", "RERAISE", "RAISE_VARARGS", "JUMP_ABSOLUTE", "JUMP_FORWARD", "JUMP_BACKWARD", "JUMP_BACKWARD_NO_INTERRUPT", "END_ASYNC_FOR"): wrong += 2
    return steps, places, wrong
def _old_ranges(raw, places):
    found, at = [], 0
    def number():
        nonlocal at
        value = raw[at] & 63
        while raw[at] & 64:
            at += 1
            value = value << 6 | raw[at] & 63
        at += 1
        return value
    while at < len(raw):
        start, size, target, more = number() * 2, number() * 2, number() * 2, number()
        found.append((start, start + size, places.get(target, 0), more >> 1, more & 1))
    return found
def _old_inside(code):
    yield code
    for constant in code.co_consts:
        if isinstance(constant, _OldCode): yield from _old_inside(constant)
def _old_load(data, version=None):
    best = None
    for shape, versions in (("slots", (13, 12, 11)), ("plain", (10, 9, 8))):
        if version is not None and version not in versions: continue
        try: made = _OldReader(data, shape).value()
        except (_Unreadable, IndexError, struct.error, UnicodeDecodeError, ValueError, TypeError): continue
        if not isinstance(made, _OldCode): return made
        for v in versions if version is None else (version,):
            wrong = sum(_old_steps(code, v)[2] for code in _old_inside(made))
            if best is None or wrong < best[0]: best = (wrong, made, v)
    if best is None: raise ValueError("bad marshal data (unknown type code)")
    if version is None and best[0] >= 5 and 128 in best[1].co_code[:16 + 2 * len(best[1].slots):2]: return None
    for code in _old_inside(best[1]):
        code.version = best[2]
        code.steps, places, _ = _old_steps(code, best[2])
        code.steps = [(*step, _OLD_OPS.get(step[0])) for step in code.steps]
        code.ranges = _old_ranges(code.co_exceptiontable, places)
    return best[1]

_BINARY = {"+": operator.add, "&": operator.and_, "//": operator.floordiv, "<<": operator.lshift, "@": operator.matmul, "*": operator.mul, "%": operator.mod, "|": operator.or_, "**": operator.pow, ">>": operator.rshift, "-": operator.sub, "/": operator.truediv, "^": operator.xor}
_INPLACE = {"+": operator.iadd, "&": operator.iand, "//": operator.ifloordiv, "<<": operator.ilshift, "@": operator.imatmul, "*": operator.imul, "%": operator.imod, "|": operator.ior, "**": operator.ipow, ">>": operator.irshift, "-": operator.isub, "/": operator.itruediv, "^": operator.ixor}
_NUMBERED = [*_BINARY.values(), *_INPLACE.values()]
_WORDS = dict(ADD="+", AND="&", FLOOR_DIVIDE="//", LSHIFT="<<", MATRIX_MULTIPLY="@", MULTIPLY="*", MODULO="%", OR="|", POWER="**", RSHIFT=">>", SUBTRACT="-", TRUE_DIVIDE="/", XOR="^")
_COMPARED = [operator.lt, operator.le, operator.eq, operator.ne, operator.gt, operator.ge, lambda a, b: a in b, lambda a, b: a not in b, operator.is_, operator.is_not]
def _caught(error, wanted):
    if isinstance(wanted, tuple): return any(_caught(error, one) for one in wanted)
    if not (isinstance(wanted, type) and issubclass(wanted, BaseException)): raise TypeError("catching classes that do not inherit from BaseException is not allowed")
    return isinstance(error, wanted)
def _empty_cell(cell):
    try: cell.cell_contents
    except ValueError: return True
    return False
class _Wrapped_value:
    def __init__(self, value): self.value = value
class _Handled:
    def __init__(self, level): self.level = level

class _OldFrame:
    def __init__(self, code, space, names=None, closure=()):
        self.code, self.space, self.names, self.version = code, space, names, code.version
        self.stack, self.fast, self.blocks, self.handling, self.at, self.words = [], [_NONE] * len(code.slots), [], None, 0, ()
        home = space.get("__builtins__", builtins)
        self.home = home.__dict__ if isinstance(home, types.ModuleType) else home
        self.closure = closure
        if self.version < 11:
            base = len(code.co_varnames)
            for i, name in enumerate(code.co_cellvars + code.co_freevars):
                self.fast[base + i] = types.CellType() if i < len(code.co_cellvars) else closure[i - len(code.co_cellvars)]
    def own_arguments(self):
        if self.version < 11:
            taken = self.code.co_argcount + self.code.co_kwonlyargcount + bool(self.code.co_flags & 4) + bool(self.code.co_flags & 8)
            for i, name in enumerate(self.code.co_cellvars):
                if name in self.code.co_varnames[:taken]: self.fast[len(self.code.co_varnames) + i].cell_contents = self.fast[self.code.co_varnames.index(name)]
    def visible(self):
        if self.names is not None: return self.names
        found = {}
        for name, value in zip(self.code.slots, self.fast):
            if isinstance(value, types.CellType) and (name in self.code.co_cellvars or name in self.code.co_freevars):
                if _empty_cell(value): continue
                value = value.cell_contents
            if value is not _NONE: found[name] = value
        return found
    def lookup(self, name, first=None):
        for place in (first, self.space, self.home):
            if place is None: continue
            try: return place[name]
            except KeyError: pass
        raise NameError(f"name {name!r} is not defined", name=name)
    def cell(self, arg): return self.fast[arg if self.version > 10 else len(self.code.co_varnames) + arg]
    def cell_value(self, arg):
        cell = self.cell(arg)
        if _empty_cell(cell):
            name = self.code.slots[arg if self.version > 10 else len(self.code.co_varnames) + arg]
            raise UnboundLocalError(f"cannot access local variable {name!r} where it is not associated with a value")
        return cell.cell_contents
    def call(self, what, args, words):
        if what is builtins.globals: return self.space
        if what is builtins.locals: return self.visible()
        if what is builtins.vars and not args: return self.visible()
        if what is builtins.dir and not args: return sorted(self.visible())
        run = what is builtins.exec or what is builtins.eval
        if run and len(args) == 1: args = (args[0], self.space, self.names if self.names is not None else self.visible())
        elif run and len(args) == 2 and args[1] is None: args = (args[0], self.space)
        elif what is builtins.super and not args: return super(self.cell_value(self.code.slots.index("__class__") if self.version > 10 else (self.code.co_cellvars + self.code.co_freevars).index("__class__")), self.first())
        return what(*args, **words)
    def first(self):
        name = self.code.co_varnames[0]
        value = self.fast[0]
        if isinstance(value, types.CellType) and name in self.code.co_cellvars: return value.cell_contents
        return value
    def catch(self, error, where):
        stack = self.stack
        if self.version > 10:
            for start, end, target, depth, spot in self.code.ranges:
                if start <= where < end: break
            else: return False
            del stack[depth:]
            if spot: stack.append(where)
            stack.append(error)
            self.at = target
            return True
        while self.blocks:
            kind, target, level = self.blocks.pop()
            if kind == "handled":
                del stack[level + 3:]
                self.handling = stack.pop()
                del stack[level:]
                continue
            del stack[level:]
            self.blocks.append(("handled", None, len(stack)))
            stack += [None, None, self.handling]
            self.handling = error
            stack += [error.__traceback__, error, type(error)]
            self.at = target
            return True
        return False
    def leave_handler(self):
        _, _, level = self.blocks.pop()
        del self.stack[level + 3:]
        self.handling = self.stack.pop()
        del self.stack[level:]
    def run(self):
        steps = self.code.steps
        while True:
            try:
                while True:
                    name, arg, target, where, work = steps[self.at]
                    self.at += 1
                    if work is not None:
                        work(self, self.stack, arg, target)
                        continue
                    if name in ("RETURN_VALUE", "RETURN_CONST"): return (self.stack.pop() if name == "RETURN_VALUE" else self.code.co_consts[arg],)
                    if name == "YIELD_VALUE": self.stack.append((yield _Wrapped_value(self.stack.pop()) if self.version < 11 and self.code.co_flags & 0x200 else self.stack.pop()))
                    elif name == "SEND" or name == "YIELD_FROM":
                        self.stack.pop()
                        source = self.stack.pop()
                        result = yield from source
                        if name == "SEND":
                            if self.version > 11: self.stack.append(source)
                            self.at = target
                        self.stack.append(result)
                    else: raise SystemError("unknown opcode")
            except BaseException as error:
                if error.__context__ is None and self.handling is not None and self.handling is not error:
                    try: error.__context__ = self.handling
                    except Exception: pass
                if not self.catch(error, where):
                    if self.code.co_flags & 0x2A0: raise
                    self.lost = error
                    return None
    def finish(self):
        self.lost = None
        try: next(run := self.run())
        except StopIteration as ended:
            if self.lost is not None:
                error, self.lost = self.lost, None
                raise error
            return ended.value[0]
        raise RuntimeError("unexpected pause")

def _paused(frame):
    result = yield from frame.run()
    return result[0]
class _Waiting:
    def __init__(self, inner): self.inner = inner
    def __await__(self): return self.inner
async def _awaited(inner): return await _Waiting(inner)
async def _async_items(inner):
    sent, failed = None, None
    while True:
        try: item = inner.throw(failed) if failed is not None else inner.send(sent)
        except StopIteration: return
        sent = failed = None
        try:
            if isinstance(item, _Wrapped_value): sent = yield item.value
            else: sent = await _Waiting(iter([item]))
        except GeneratorExit:
            inner.close()
            raise
        except BaseException as error: failed = error

def _old_bind(info, args, words):
    code, name = info.code, info.name + "()"
    count, only = code.co_argcount, code.co_kwonlyargcount
    slots = code.co_varnames if code.version < 11 else code.slots
    fast, words = [_NONE] * (count + only), dict(words)
    fast[:min(len(args), count)] = args[:count]
    more = args[count:]
    if more and not code.co_flags & 4: raise TypeError(f"{name} takes {count} positional arguments but {len(args)} were given")
    for i in range(count + only):
        if slots[i] in words and i >= code.co_posonlyargcount:
            if fast[i] is not _NONE: raise TypeError(f"{name} got multiple values for argument {slots[i]!r}")
            fast[i] = words.pop(slots[i])
    if words and not code.co_flags & 8: raise TypeError(f"{name} got an unexpected keyword argument {next(iter(words))!r}")
    given = info.defaults or ()
    for i, value in enumerate(given):
        if fast[count - len(given) + i] is _NONE: fast[count - len(given) + i] = value
    for i in range(count, count + only):
        if fast[i] is _NONE and slots[i] in (info.keyword or {}): fast[i] = info.keyword[slots[i]]
    lost = [slots[i] for i in range(count + only) if fast[i] is _NONE]
    if lost: raise TypeError(f"{name} missing {len(lost)} required positional argument{'s' if len(lost) > 1 else ''}: {', '.join(map(repr, lost))}")
    if code.co_flags & 4: fast.append(tuple(more))
    if code.co_flags & 8: fast.append(words)
    return fast
def _old_call(info, args, words):
    code = info.code
    frame = _OldFrame(code, info.space, None, info.closure or ())
    values = _old_bind(info, args, words)
    frame.fast[:len(values)] = values
    frame.own_arguments()
    if code.co_flags & 0x20: return _paused(frame)
    if code.co_flags & 0x80: return _awaited(_paused(frame))
    if code.co_flags & 0x100: return types.coroutine(lambda: _paused(frame))()
    if code.co_flags & 0x200: return _async_items(_paused(frame))
    return frame.finish()
def _old_function(code, space, name=None, defaults=None, closure=None, qualname=None):
    info = types.SimpleNamespace(code=code, space=space, name=name or code.co_name, defaults=defaults, keyword=None, closure=closure)
    if code.co_flags & 0x80:
        async def made(*args, **words): return await _old_call(info, args, words)
    else:
        def made(*args, **words): return _old_call(info, args, words)
    made._old, made.__name__, made.__qualname__ = info, info.name, qualname or code.co_qualname
    made.__module__ = space.get("__name__", "__main__")
    made.__doc__ = code.co_consts[0] if code.co_consts and isinstance(code.co_consts[0], str) else None
    return made
def _old_signature(made):
    import inspect
    info, code, kinds, found = made._old, made._old.code, inspect.Parameter, []
    slots, given = code.co_varnames if code.version < 11 else code.slots, info.defaults or ()
    for i in range(code.co_argcount):
        j = i - (code.co_argcount - len(given))
        found.append(kinds(slots[i], kinds.POSITIONAL_ONLY if i < code.co_posonlyargcount else kinds.POSITIONAL_OR_KEYWORD, default=given[j] if j >= 0 else kinds.empty))
    at = code.co_argcount + code.co_kwonlyargcount
    if code.co_flags & 4: found.append(kinds(slots[at], kinds.VAR_POSITIONAL)); at += 1
    found += [kinds(n, kinds.KEYWORD_ONLY, default=(info.keyword or {}).get(n, kinds.empty)) for n in slots[code.co_argcount:code.co_argcount + code.co_kwonlyargcount]]
    if code.co_flags & 8: found.append(kinds(slots[at], kinds.VAR_KEYWORD))
    return inspect.Signature(found)
def _old_class(function, name, *bases, metaclass=None, **words):
    if not hasattr(function, "_old"): return _native_class(function, name, *bases, **({"metaclass": metaclass} if metaclass is not None else {}), **words)
    if metaclass is not None: words["metaclass"] = metaclass
    real = types.resolve_bases(bases)
    kind, names, words = types.prepare_class(name, real, words)
    if real is not bases: names["__orig_bases__"] = bases
    info = function._old
    cell = _OldFrame(info.code, info.space, names, info.closure or ()).finish()
    made = kind(name, real, names, **words)
    if isinstance(cell, types.CellType) and _empty_cell(cell): cell.cell_contents = made
    return made
_native_class = builtins.__build_class__
def _old_run(code, space, names=None, closure=()):
    space.setdefault("__builtins__", builtins)
    return _OldFrame(code, space, space if names is None else names, closure or ()).finish()
_OLD_OPS = {}
def _op(*names):
    def keep(work):
        for name in names: _OLD_OPS[name] = work
        return work
    return keep
_op("NOP", "RESUME", "CACHE", "PRECALL", "COPY_FREE_VARS_DONE", "SETUP_LOOP")(lambda f, s, a, t: None)
_op("POP_TOP", "END_FOR", "GEN_START")(lambda f, s, a, t: s.pop() if s else None)
_op("PUSH_NULL", "BEGIN_FINALLY")(lambda f, s, a, t: s.append(_NONE))
_op("RETURN_GENERATOR")(lambda f, s, a, t: s.append(None))
_op("LOAD_CONST")(lambda f, s, a, t: s.append(f.code.co_consts[a]))
_op("LOAD_ASSERTION_ERROR")(lambda f, s, a, t: s.append(AssertionError))
_op("LOAD_BUILD_CLASS")(lambda f, s, a, t: s.append(_old_class))
_op("LOAD_LOCALS")(lambda f, s, a, t: s.append(f.names if f.names is not None else f.visible()))
def _load_fast(f, s, a, t):
    value = f.fast[a]
    if value is _NONE: raise UnboundLocalError(f"cannot access local variable {f.code.slots[a]!r} where it is not associated with a value", name=f.code.slots[a])
    s.append(value)
_op("LOAD_FAST", "LOAD_FAST_CHECK")(_load_fast)
@_op("LOAD_CLOSURE")
def _load_closure(f, s, a, t): s.append(f.cell(a))
@_op("LOAD_FAST_AND_CLEAR")
def _load_clear(f, s, a, t): s.append(f.fast[a]); f.fast[a] = _NONE
@_op("LOAD_FAST_LOAD_FAST")
def _load_two(f, s, a, t): _load_fast(f, s, a >> 4, t); _load_fast(f, s, a & 15, t)
@_op("STORE_FAST")
def _store_fast(f, s, a, t): f.fast[a] = s.pop()
@_op("STORE_FAST_LOAD_FAST")
def _store_load(f, s, a, t): f.fast[a >> 4] = s.pop(); _load_fast(f, s, a & 15, t)
@_op("STORE_FAST_STORE_FAST")
def _store_two(f, s, a, t): f.fast[a >> 4] = s.pop(); f.fast[a & 15] = s.pop()
@_op("DELETE_FAST")
def _delete_fast(f, s, a, t):
    if f.fast[a] is _NONE: raise UnboundLocalError(f"cannot access local variable {f.code.slots[a]!r} where it is not associated with a value")
    f.fast[a] = _NONE
@_op("MAKE_CELL")
def _make_cell(f, s, a, t):
    cell = types.CellType()
    if f.fast[a] is not _NONE: cell.cell_contents = f.fast[a]
    f.fast[a] = cell
@_op("COPY_FREE_VARS")
def _copy_free(f, s, a, t): f.fast[len(f.fast) - a:] = f.closure[:a]
_op("LOAD_DEREF")(lambda f, s, a, t: s.append(f.cell_value(a)))
@_op("STORE_DEREF")
def _store_deref(f, s, a, t): f.cell(a).cell_contents = s.pop()
@_op("DELETE_DEREF")
def _delete_deref(f, s, a, t):
    f.cell_value(a)
    del f.cell(a).cell_contents
@_op("LOAD_CLASSDEREF")
def _class_deref(f, s, a, t):
    name = f.code.slots[a if f.version > 10 else len(f.code.co_varnames) + a]
    s.append(f.names[name] if f.names is not None and name in f.names else f.cell_value(a))
@_op("LOAD_FROM_DICT_OR_DEREF")
def _dict_deref(f, s, a, t):
    held, name = s.pop(), f.code.slots[a]
    s.append(held[name] if name in held else f.cell_value(a))
_op("LOAD_FROM_DICT_OR_GLOBALS")(lambda f, s, a, t: s.append(f.lookup(f.code.co_names[a], s.pop())))
_op("LOAD_NAME")(lambda f, s, a, t: s.append(f.lookup(f.code.co_names[a], f.names)))
@_op("STORE_NAME")
def _store_name(f, s, a, t): f.names[f.code.co_names[a]] = s.pop()
@_op("DELETE_NAME")
def _delete_name(f, s, a, t):
    try: del f.names[f.code.co_names[a]]
    except KeyError: raise NameError(f"name {f.code.co_names[a]!r} is not defined") from None
@_op("LOAD_GLOBAL")
def _load_global(f, s, a, t):
    if f.version < 11: return s.append(f.lookup(f.code.co_names[a]))
    value = f.lookup(f.code.co_names[a >> 1])
    if not a & 1: s.append(value)
    elif f.version == 13: s += [value, _NONE]
    else: s += [_NONE, value]
@_op("STORE_GLOBAL")
def _store_global(f, s, a, t): f.space[f.code.co_names[a]] = s.pop()
@_op("DELETE_GLOBAL")
def _delete_global(f, s, a, t):
    if f.code.co_names[a] not in f.space: raise NameError(f"name {f.code.co_names[a]!r} is not defined")
    del f.space[f.code.co_names[a]]
@_op("LOAD_ATTR")
def _load_attr(f, s, a, t):
    if f.version < 12: return s.append(getattr(s.pop(), f.code.co_names[a]))
    value = getattr(s.pop(), f.code.co_names[a >> 1])
    if not a & 1: s.append(value)
    elif f.version == 13: s += [value, _NONE]
    else: s += [_NONE, value]
_op("LOAD_METHOD")(lambda f, s, a, t: s.extend([_NONE, getattr(s.pop(), f.code.co_names[a])]))
@_op("LOAD_SUPER_ATTR")
def _super_attr(f, s, a, t):
    me, kind, made = s.pop(), s.pop(), s.pop()
    value = getattr(made(kind, me), f.code.co_names[a >> 2])
    if not a & 1: s.append(value)
    elif f.version == 13: s += [value, _NONE]
    else: s += [_NONE, value]
@_op("STORE_ATTR")
def _store_attr(f, s, a, t): thing = s.pop(); setattr(thing, f.code.co_names[a], s.pop())
_op("DELETE_ATTR")(lambda f, s, a, t: delattr(s.pop(), f.code.co_names[a]))
@_op("BINARY_SUBSCR")
def _subscript(f, s, a, t): key = s.pop(); s.append(s.pop()[key])
@_op("STORE_SUBSCR")
def _store_subscript(f, s, a, t): key, held = s.pop(), s.pop(); held[key] = s.pop()
@_op("DELETE_SUBSCR")
def _delete_subscript(f, s, a, t): key, held = s.pop(), s.pop(); del held[key]
@_op("BINARY_SLICE")
def _get_slice(f, s, a, t): end, start = s.pop(), s.pop(); s.append(s.pop()[start:end])
@_op("STORE_SLICE")
def _set_slice(f, s, a, t): end, start, held = s.pop(), s.pop(), s.pop(); held[start:end] = s.pop()
def _pair_op(work):
    def go(f, s, a, t): b = s.pop(); s.append(work(s.pop(), b))
    return go
for _word, _sign in _WORDS.items():
    _op("BINARY_" + _word)(_pair_op(_BINARY[_sign]))
    _op("INPLACE_" + _word)(_pair_op(_INPLACE[_sign]))
@_op("BINARY_OP")
def _binary(f, s, a, t): b = s.pop(); s.append(_NUMBERED[a](s.pop(), b))
@_op("COMPARE_OP")
def _compare(f, s, a, t):
    b, x = s.pop(), s.pop()
    if f.version == 8 and a == 10: return s.append(_caught_kind(x, b))
    value = _COMPARED[a >> 5 if f.version == 13 else a >> 4 if f.version == 12 else a](x, b)
    s.append(bool(value) if f.version == 13 and a & 16 else value)
def _caught_kind(kind, wanted): return any(_caught_kind(kind, one) for one in wanted) if isinstance(wanted, tuple) else isinstance(kind, type) and issubclass(kind, wanted)
@_op("IS_OP")
def _is(f, s, a, t): b = s.pop(); s.append((s.pop() is b) != bool(a))
@_op("CONTAINS_OP")
def _contains(f, s, a, t): b = s.pop(); s.append((s.pop() in b) != bool(a))
_op("UNARY_NOT")(lambda f, s, a, t: s.append(not s.pop()))
_op("UNARY_NEGATIVE")(lambda f, s, a, t: s.append(-s.pop()))
_op("UNARY_POSITIVE")(lambda f, s, a, t: s.append(+s.pop()))
_op("UNARY_INVERT")(lambda f, s, a, t: s.append(~s.pop()))
_op("TO_BOOL")(lambda f, s, a, t: s.append(bool(s.pop())))
@_op("JUMP_FORWARD", "JUMP_ABSOLUTE", "JUMP_BACKWARD", "JUMP_BACKWARD_NO_INTERRUPT")
def _jump(f, s, a, t): f.at = t
def _jumps(test):
    def go(f, s, a, t):
        if test(s.pop()): f.at = t
    return go
_op("POP_JUMP_IF_FALSE", "POP_JUMP_FORWARD_IF_FALSE", "POP_JUMP_BACKWARD_IF_FALSE")(_jumps(lambda v: not v))
_op("POP_JUMP_IF_TRUE", "POP_JUMP_FORWARD_IF_TRUE", "POP_JUMP_BACKWARD_IF_TRUE")(_jumps(bool))
_op("POP_JUMP_IF_NONE", "POP_JUMP_FORWARD_IF_NONE", "POP_JUMP_BACKWARD_IF_NONE")(_jumps(lambda v: v is None))
_op("POP_JUMP_IF_NOT_NONE", "POP_JUMP_FORWARD_IF_NOT_NONE", "POP_JUMP_BACKWARD_IF_NOT_NONE")(_jumps(lambda v: v is not None))
@_op("JUMP_IF_FALSE_OR_POP")
def _false_or_pop(f, s, a, t):
    if s[-1]: s.pop()
    else: f.at = t
@_op("JUMP_IF_TRUE_OR_POP")
def _true_or_pop(f, s, a, t):
    if s[-1]: f.at = t
    else: s.pop()
@_op("JUMP_IF_NOT_EXC_MATCH")
def _not_match(f, s, a, t):
    wanted, kind = s.pop(), s.pop()
    if not _caught_kind(kind, wanted): f.at = t
_op("GET_ITER")(lambda f, s, a, t: s.append(iter(s.pop())))
@_op("GET_YIELD_FROM_ITER")
def _from_iter(f, s, a, t):
    if not isinstance(s[-1], (types.GeneratorType, types.CoroutineType)): s.append(iter(s.pop()))
@_op("FOR_ITER")
def _for(f, s, a, t):
    try: s.append(next(s[-1]))
    except StopIteration:
        s.pop()
        f.at = t + (0 if f.version < 12 else 1 if f.version == 12 else 2)
@_op("DUP_TOP")
def _dup_top(f, s, a, t): s.append(s[-1])
@_op("DUP_TOP_TWO")
def _dup_two(f, s, a, t): s += s[-2:]
@_op("COPY")
def _copy(f, s, a, t): s.append(s[-a])
@_op("SWAP")
def _swap(f, s, a, t): s[-1], s[-a] = s[-a], s[-1]
def _rotate(s, n): top = s.pop(); s.insert(len(s) - n + 1, top)
_op("ROT_TWO")(lambda f, s, a, t: _rotate(s, 2))
_op("ROT_THREE")(lambda f, s, a, t: _rotate(s, 3))
_op("ROT_FOUR")(lambda f, s, a, t: _rotate(s, 4))
_op("ROT_N")(lambda f, s, a, t: _rotate(s, a))
def _taken(s, n):
    if not n: return []
    items = s[-n:]
    del s[-n:]
    return items
_op("BUILD_TUPLE")(lambda f, s, a, t: s.append(tuple(_taken(s, a))))
_op("BUILD_LIST")(lambda f, s, a, t: s.append(_taken(s, a)))
_op("BUILD_SET")(lambda f, s, a, t: s.append(set(_taken(s, a))))
_op("BUILD_STRING")(lambda f, s, a, t: s.append("".join(_taken(s, a))))
_op("BUILD_SLICE")(lambda f, s, a, t: s.append(slice(*_taken(s, a))))
@_op("BUILD_MAP")
def _map(f, s, a, t): items = _taken(s, a * 2); s.append(dict(zip(items[::2], items[1::2])))
@_op("BUILD_CONST_KEY_MAP")
def _const_map(f, s, a, t): keys = s.pop(); s.append(dict(zip(keys, _taken(s, a))))
def _merge(places):
    held = {}
    for one in places:
        for key in one:
            if key in held: raise TypeError(f"got multiple values for keyword argument {key!r}")
        held.update(one)
    return held
_op("BUILD_TUPLE_UNPACK", "BUILD_TUPLE_UNPACK_WITH_CALL")(lambda f, s, a, t: s.append(tuple(x for one in _taken(s, a) for x in one)))
_op("BUILD_LIST_UNPACK")(lambda f, s, a, t: s.append([x for one in _taken(s, a) for x in one]))
_op("BUILD_SET_UNPACK")(lambda f, s, a, t: s.append({x for one in _taken(s, a) for x in one}))
_op("BUILD_MAP_UNPACK")(lambda f, s, a, t: s.append({k: v for one in _taken(s, a) for k, v in dict(one).items()}))
_op("BUILD_MAP_UNPACK_WITH_CALL")(lambda f, s, a, t: s.append(_merge(_taken(s, a & 255))))
_op("LIST_TO_TUPLE")(lambda f, s, a, t: s.append(tuple(s.pop())))
@_op("LIST_EXTEND")
def _extend(f, s, a, t): more = s.pop(); s[-a].extend(more)
@_op("SET_UPDATE", "DICT_UPDATE")
def _update(f, s, a, t): more = s.pop(); s[-a].update(more)
@_op("DICT_MERGE")
def _dict_merge(f, s, a, t): more = s.pop(); s[-a].update(_merge([s[-a], more]))
@_op("LIST_APPEND")
def _append(f, s, a, t): value = s.pop(); s[-a].append(value)
@_op("SET_ADD")
def _set_add(f, s, a, t): value = s.pop(); s[-a].add(value)
@_op("MAP_ADD")
def _map_add(f, s, a, t): value, key = s.pop(), s.pop(); s[-a][key] = value
@_op("UNPACK_SEQUENCE")
def _unpack(f, s, a, t):
    items = []
    for item in s.pop():
        if len(items) == a: raise ValueError(f"too many values to unpack (expected {a})")
        items.append(item)
    if len(items) < a: raise ValueError(f"not enough values to unpack (expected {a}, got {len(items)})")
    s += items[::-1]
@_op("UNPACK_EX")
def _unpack_more(f, s, a, t):
    items, before, after = list(s.pop()), a & 255, a >> 8
    if len(items) < before + after: raise ValueError(f"not enough values to unpack (expected at least {before + after}, got {len(items)})")
    end = len(items) - after
    s += [*items[:before], items[before:end], *items[end:]][::-1]
def _shown(value, how): return str(value) if how == 1 else repr(value) if how == 2 else ascii(value) if how == 3 else value
@_op("FORMAT_VALUE")
def _format(f, s, a, t): spec = s.pop() if a & 4 else ""; s.append(format(_shown(s.pop(), a & 3), spec))
_op("CONVERT_VALUE")(lambda f, s, a, t: s.append(_shown(s.pop(), a)))
_op("FORMAT_SIMPLE")(lambda f, s, a, t: s.append(format(s.pop())))
@_op("FORMAT_WITH_SPEC")
def _format_spec(f, s, a, t): spec = s.pop(); s.append(format(s.pop(), spec))
@_op("IMPORT_NAME")
def _import(f, s, a, t): names, level = s.pop(), s.pop(); s.append(f.home["__import__"](f.code.co_names[a], f.space, None, names, level))
@_op("IMPORT_FROM")
def _import_from(f, s, a, t):
    home, name = s[-1], f.code.co_names[a]
    try: s.append(getattr(home, name))
    except AttributeError:
        found = sys.modules.get(f"{getattr(home, '__name__', '')}.{name}")
        if found is None: raise ImportError(f"cannot import name {name!r} from {getattr(home, '__name__', '?')!r}", name=getattr(home, "__name__", None)) from None
        s.append(found)
def _import_all(f, home):
    for name in getattr(home, "__all__", None) or [n for n in dir(home) if not n.startswith("_")]: (f.names if f.names is not None else f.space)[name] = getattr(home, name)
@_op("IMPORT_STAR")
def _import_star(f, s, a, t): _import_all(f, s.pop())
def _attribute(made, kind, value):
    info = made._old
    if kind == 1: info.defaults = value
    elif kind == 2: info.keyword = value
    elif kind == 4: made.__annotations__ = value if isinstance(value, dict) else dict(zip(value[::2], value[1::2]))
    elif kind == 8: info.closure = value
@_op("MAKE_FUNCTION")
def _make(f, s, a, t):
    qualname = s.pop() if f.version < 11 else None
    made = _old_function(s.pop(), f.space, None if qualname is None else qualname.rpartition(".")[2], None, None, qualname)
    if f.version < 13:
        for kind in (8, 4, 2, 1):
            if a & kind: _attribute(made, kind, s.pop())
    s.append(made)
@_op("SET_FUNCTION_ATTRIBUTE")
def _set_attribute(f, s, a, t): made = s.pop(); _attribute(made, a, s.pop()); s.append(made)
@_op("CALL_FUNCTION")
def _call_plain(f, s, a, t): args = _taken(s, a); s.append(f.call(s.pop(), args, {}))
@_op("CALL_FUNCTION_KW")
def _call_words(f, s, a, t):
    names = s.pop()
    args = _taken(s, a)
    cut = len(args) - len(names)
    s.append(f.call(s.pop(), args[:cut], dict(zip(names, args[cut:]))))
@_op("CALL_METHOD")
def _call_method(f, s, a, t): args = _taken(s, a); what = s.pop(); s.pop(); s.append(f.call(what, args, {}))
@_op("KW_NAMES")
def _keep_words(f, s, a, t): f.words = f.code.co_consts[a]
def _call_with(f, s, a, names):
    args = _taken(s, a)
    if f.version == 13:
        me, what = s.pop(), s.pop()
        if me is not _NONE: args.insert(0, me)
    else:
        what, below = s.pop(), s.pop()
        if below is not _NONE: args.insert(0, what); what = below
    cut = len(args) - len(names)
    s.append(f.call(what, args[:cut], dict(zip(names, args[cut:]))))
@_op("CALL")
def _call(f, s, a, t):
    names, f.words = f.words, ()
    _call_with(f, s, a, names)
_op("CALL_KW")(lambda f, s, a, t: _call_with(f, s, a, s.pop()))
@_op("CALL_FUNCTION_EX")
def _call_ex(f, s, a, t):
    words = dict(s.pop()) if a & 1 else {}
    args = list(s.pop())
    if f.version == 13: s.pop()
    what = s.pop()
    if f.version in (11, 12): s.pop()
    s.append(f.call(what, args, words))
@_op("SETUP_FINALLY")
def _setup_try(f, s, a, t): f.blocks.append(("finally", t, len(s)))
_op("POP_BLOCK")(lambda f, s, a, t: f.blocks.pop())
@_op("SETUP_WITH", "SETUP_ASYNC_WITH")
def _setup_with(f, s, a, t):
    if f.code.steps[f.at - 1][0] == "SETUP_ASYNC_WITH":
        result = s.pop()
        f.blocks.append(("finally", t, len(s)))
        return s.append(result)
    thing = s.pop()
    s.append(thing.__exit__)
    result = type(thing).__enter__(thing) if hasattr(type(thing), "__enter__") else thing.__enter__()
    f.blocks.append(("finally", t, len(s)))
    s.append(result)
@_op("BEFORE_WITH")
def _before_with(f, s, a, t): thing = s.pop(); s += [thing.__exit__, thing.__enter__()]
@_op("BEFORE_ASYNC_WITH")
def _before_async(f, s, a, t): thing = s.pop(); s += [thing.__aexit__, thing.__aenter__()]
@_op("WITH_EXCEPT_START")
def _with_failed(f, s, a, t):
    if f.version > 10: error = s[-1]; s.append(s[-4](type(error), error, error.__traceback__))
    else: s.append(s[-7](s[-1], s[-2], s[-3]))
@_op("WITH_CLEANUP_START")
def _with_start(f, s, a, t):
    if s[-1] is _NONE or isinstance(s[-1], int):
        exc, leave = s.pop(), s.pop()
        s += [exc, None, leave(None, None, None)]
    else:
        leave = s.pop(-7)
        kind, target, level = f.blocks.pop()
        f.blocks.append((kind, target, level - 1))
        s += [s[-1], leave(s[-1], s[-2], s[-3])]
@_op("WITH_CLEANUP_FINISH")
def _with_finish(f, s, a, t):
    result, exc = s.pop(), s.pop()
    if exc is not None and result:
        f.leave_handler()
        s.append(_NONE)
@_op("END_FINALLY")
def _end_finally(f, s, a, t):
    top = s.pop()
    if top is _NONE: return
    if isinstance(top, int): f.at = top
    else:
        error = s.pop()
        s.pop()
        raise error
@_op("CALL_FINALLY")
def _call_finally(f, s, a, t): s.append(f.at); f.at = t
@_op("POP_FINALLY")
def _pop_finally(f, s, a, t):
    result = s.pop() if a else None
    top = s.pop()
    if top is not _NONE and not isinstance(top, int):
        s.pop(), s.pop()
        f.leave_handler()
    if a: s.append(result)
@_op("PUSH_EXC_INFO")
def _push_exc(f, s, a, t): error = s.pop(); s += [f.handling, error]; f.handling = error
@_op("POP_EXCEPT")
def _pop_except(f, s, a, t):
    if f.version > 10: f.handling = s.pop()
    else:
        f.blocks.pop()
        f.handling = s.pop()
        s.pop(), s.pop()
@_op("CHECK_EXC_MATCH")
def _exc_match(f, s, a, t): wanted = s.pop(); s.append(_caught(s[-1], wanted))
@_op("CHECK_EG_MATCH")
def _group_match(f, s, a, t):
    wanted, error = s.pop(), s.pop()
    if isinstance(error, BaseExceptionGroup): found, rest = error.split(wanted)
    elif _caught(error, wanted): found, rest = BaseExceptionGroup("", [error]), None
    else: found, rest = None, error
    s += [rest, found]
@_op("PREP_RERAISE_STAR")
def _reraise_star(f, s, a, t):
    raised, first = s.pop(), s.pop()
    left = [e for e in raised if e is not None]
    s.append(None if not left else left[0] if len(left) == 1 else BaseExceptionGroup("", left))
@_op("RERAISE")
def _raise_again(f, s, a, t):
    if f.version > 10: raise s.pop()
    s.pop()
    error = s.pop()
    s.pop()
    raise error
@_op("RAISE_VARARGS")
def _raise(f, s, a, t):
    if not a:
        if f.handling is None: raise RuntimeError("No active exception to reraise")
        raise f.handling
    cause = s.pop() if a == 2 else _NONE
    error = s.pop()
    if isinstance(error, type): error = error()
    if not isinstance(error, BaseException): raise TypeError("exceptions must derive from BaseException")
    if cause is not _NONE: error.__cause__ = cause() if isinstance(cause, type) else cause
    raise error
_op("GET_AWAITABLE")(lambda f, s, a, t: s.append(_wait_for(s.pop())))
def _wait_for(thing):
    if isinstance(thing, types.CoroutineType): return thing.__await__()
    if isinstance(thing, types.GeneratorType) and thing.gi_code.co_flags & 0x100: return thing
    return type(thing).__await__(thing)
_op("GET_AITER")(lambda f, s, a, t: s.append(aiter(s.pop())))
_op("GET_ANEXT")(lambda f, s, a, t: s.append(_wait_for(anext(s[-1]))))
@_op("END_ASYNC_FOR")
def _end_async(f, s, a, t):
    if f.version > 10:
        error = s.pop()
        if not isinstance(error, StopAsyncIteration): raise error
        return s.pop()
    if not _caught_kind(s[-1], StopAsyncIteration): _raise_again(f, s, a, t)
    f.leave_handler()
    s.pop()
@_op("END_SEND")
def _end_send(f, s, a, t): value = s.pop(); s[-1] = value
@_op("CLEANUP_THROW")
def _cleanup(f, s, a, t):
    error = s.pop()
    if not isinstance(error, StopIteration): raise error
    del s[-2:]
    s += [None, error.value]
_op("ASYNC_GEN_WRAP")(lambda f, s, a, t: s.append(_Wrapped_value(s.pop())))
@_op("CALL_INTRINSIC_1")
def _intrinsic(f, s, a, t):
    value = s.pop()
    if a == 1:
        if value is not None: print(repr(value))
        value = None
    elif a == 2: _import_all(f, value); value = None
    elif a == 3 and isinstance(value, (StopIteration, StopAsyncIteration)): value = RuntimeError(f"generator raised {type(value).__name__}")
    elif a == 4: value = _Wrapped_value(value)
    elif a == 5: value = +value
    elif a == 6: value = tuple(value)
    elif a in (7, 8, 9):
        import typing
        value = (typing.TypeVar, typing.ParamSpec, typing.TypeVarTuple)[a - 7](value)
    elif a == 10:
        import typing
        value = typing.Generic[value]
    elif a == 11: value = value[2]() if callable(value[2]) else value[2]
    s.append(value)
@_op("CALL_INTRINSIC_2")
def _intrinsic_two(f, s, a, t):
    b, x = s.pop(), s.pop()
    if a == 1: s += [x, b]; return _reraise_star(f, s, a, t)
    if a in (2, 3):
        import typing
        return s.append(typing.TypeVar(x))
    if a == 4: x.__type_params__ = b
    s.append(x)
@_op("SETUP_ANNOTATIONS")
def _annotations(f, s, a, t): (f.names if f.names is not None else f.space).setdefault("__annotations__", {})
@_op("PRINT_EXPR")
def _print(f, s, a, t):
    value = s.pop()
    if value is not None: print(repr(value))
_op("GET_LEN")(lambda f, s, a, t: s.append(len(s[-1])))
_op("MATCH_SEQUENCE")(lambda f, s, a, t: s.append(isinstance(s[-1], collections.abc.Sequence) and not isinstance(s[-1], (str, bytes, bytearray))))
_op("MATCH_MAPPING")(lambda f, s, a, t: s.append(isinstance(s[-1], collections.abc.Mapping)))
@_op("MATCH_KEYS")
def _match_keys(f, s, a, t):
    keys, held = s[-1], s[-2]
    found = tuple(held[k] for k in keys) if all(k in held for k in keys) else None
    s.append(found)
    if f.version == 10: s.append(found is not None)
@_op("COPY_DICT_WITHOUT_KEYS")
def _without(f, s, a, t): keys = s.pop(); s.append({k: v for k, v in s[-1].items() if k not in keys})
@_op("MATCH_CLASS")
def _match_class(f, s, a, t):
    names, kind, thing = s.pop(), s.pop(), s.pop()
    found = None
    if isinstance(thing, kind):
        try: found = tuple([thing] if a and kind in (bool, bytearray, bytes, dict, float, frozenset, int, list, set, str, tuple) else [getattr(thing, n) for n in getattr(kind, "__match_args__", ())[:a]]) + tuple(getattr(thing, n) for n in names)
        except AttributeError: found = None
        if found is not None and len(found) != a + len(names): raise TypeError(f"{kind.__name__}() accepts {len(getattr(kind, '__match_args__', ()))} positional sub-patterns ({a} given)")
    s.append(found)
    if f.version == 10: s[-1:] = [found if found is not None else thing, found is not None]

_native_marshal, _native_marshal_file = marshal.loads, marshal.load
_MAGIC = [(3400, 3419, 8), (3420, 3429, 9), (3430, 3449, 10), (3450, 3499, 11), (3500, 3549, 12), (3550, 3599, 13)]
def _marshal_loads(data, /, *_, **__):
    if not _web_piece(data) and bytes(data[:1]) in (b"c", b"\xe3"):
        made = _old_load(bytes(data))
        if made is not None: return _known_old(made)
    return _native_marshal(data)
def _known_old(made):
    if isinstance(made, _OldCode): types.FunctionType = _FunctionKind("function", (), {"__module__": "builtins"})
    return made
_real_function = types.FunctionType
class _FunctionKind(type):
    def __instancecheck__(cls, thing): return isinstance(thing, _real_function)
    def __subclasscheck__(cls, kind): return issubclass(kind, _real_function)
    def __call__(cls, code, globals=None, name=None, argdefs=None, closure=None, **words):
        if isinstance(code, _OldCode): return _old_function(code, globals if globals is not None else {}, name, argdefs, closure)
        return _real_function(code, globals if globals is not None else {}, name, argdefs, closure, **words)
def _pyc_code(source):
    number = int.from_bytes(source[:2], "little")
    version = next((v for low, high, v in _MAGIC if low <= number <= high), None)
    if source[2:4] != b"\r\n":
        made = _marshal_loads(source)
        return made
    if version is not None: return _known_old(_old_load(source[16:], version))
    if number < 3400 or number > 20000: raise RuntimeError("this file was made for a version of Python that is too old for the fake PC")
    return _native_marshal(source[16:])
def _old_guard(frame, replaced):
    code, target = frame.code, None
    if frame.version > 10: target = next((t for start, end, t, _, _ in code.ranges if start <= code.steps[frame.at - 1][3] < end), None)
    else: target = next((t for kind, t, _ in reversed(frame.blocks) if kind == "finally"), None)
    if target is None: return False
    handler = [step[0] for step in code.steps[target:target + 60]]
    early = handler[:12]
    plain = "POP_TOP" in early[:4] and frame.version < 11 or "PUSH_EXC_INFO" in early[:2] and "POP_TOP" in early[:3]
    if "WITH_EXCEPT_START" in early or "WITH_CLEANUP_START" in early or not plain and not {"CHECK_EXC_MATCH", "JUMP_IF_NOT_EXC_MATCH", "COMPARE_OP"} & set(early): return False
    own = handler[:next((i for i, name in enumerate(handler) if name in ("RERAISE", "POP_EXCEPT", "END_FINALLY") and i > 5), 60)]
    return (code.co_filename, code.co_firstlineno, frame.at) if not replaced or {"IMPORT_NAME", "LOAD_BUILD_CLASS", "MAKE_FUNCTION"} & set(own) else False
import inspect
_native_signature = inspect._signature_from_function
inspect._signature_from_function = lambda kind, func, *args, **words: _old_signature(func) if hasattr(func, "_old") else _native_signature(kind, func, *args, **words)
marshal.loads, marshal.load = _marshal_loads, lambda file, /, *_, **__: _marshal_loads(file.read())
def _perform(code, space, names=None):
    if isinstance(code, _OldCode): return _old_run(code, space, names)
    return _exec(code, space, space if names is None else names)
`;
