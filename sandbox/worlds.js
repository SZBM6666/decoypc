export { JS_WORLD } from "./js-world.js";

export const LUA_WORLD = String.raw`
local host = __host
__host = nil
local REPLY = "__isthisarat_reply()"
local function answerTo(url) return host("reply", tostring(url)) or REPLY end
local tasks, callbacks = {}, {}
local failure, rounds, still, passed, looks = nil, 0, 0, 0, 0
local realClock, realTime = os.clock, os.time
local function clock() looks = looks + 1 if looks > 400 then passed = passed + 0.05 end return realClock() + passed end
local function now(at) if at ~= nil then return realTime(at) end clock() return realTime() + math.floor(passed) end
local function step()
  rounds = rounds + 1
  local current = tasks
  tasks = {}
  for _, task in ipairs(current) do
    local ok, message = coroutine.resume(task)
    if not ok then failure = failure or message end
    if coroutine.status(task) ~= "dead" then tasks[#tasks + 1] = task end
  end
end
function __isthisarat_reply() host("ran") return "ok" end
local realLoad = load
debug.getregistry, package, dofile, loadfile = nil, nil, nil, nil
if not math.pow then math.pow = function(a, b) return a ^ b end end
function __iter(first, ...)
  if type(first) == "table" then
    local meta = getmetatable(first)
    if not meta or not meta.__call then return pairs(first) end
  end
  return first, ...
end
function load(chunk, name, mode, env)
  if type(chunk) == "function" then
    local parts = {}
    while true do local part = chunk() if not part or part == "" then break end parts[#parts + 1] = part end
    chunk = table.concat(parts)
  end
  local given = tostring(chunk)
  host("evaluated", given)
  chunk = host("translate", given) or chunk
  local made, problem
  if env then made, problem = realLoad(chunk, name, mode, env) else made, problem = realLoad(chunk, name, mode) end
  if not made and #given <= 80 and (given:find("isthisarat") or given:find("tarasihtsi") or #given == 11 or #given == 15 or #given == 20) and host("fetched") then return realLoad(REPLY) end
  return made, problem
end
function loadstring(chunk, name)
  if type(chunk) ~= "string" and type(chunk) ~= "number" then error("invalid argument #1 to 'loadstring' (string expected, got " .. type(chunk) .. ")", 2) end
  return load(tostring(chunk), name)
end
function print(...)
  local parts = {}
  for i = 1, select("#", ...) do parts[i] = tostring((select(i, ...))) end
  host("print", table.concat(parts, "\t"))
end
local alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
local function encode(text)
  local out = {}
  for i = 1, #text, 3 do
    local a, b, c = text:byte(i, i + 2)
    local n = a * 65536 + (b or 0) * 256 + (c or 0)
    for shift = 3, 0, -1 do
      local index = n // (64 ^ shift) % 64
      out[#out + 1] = alphabet:sub(math.floor(index) + 1, math.floor(index) + 1)
    end
    if not b then out[#out - 1] = "=" out[#out] = "=" elseif not c then out[#out] = "=" end
  end
  return table.concat(out)
end
local function decode(text)
  local out, bits, value = {}, 0, 0
  for ch in text:gmatch("[A-Za-z0-9+/]") do
    value = (value * 64 + alphabet:find(ch, 1, true) - 1) % 16777216
    bits = bits + 6
    if bits >= 8 then bits = bits - 8 out[#out + 1] = string.char(value // (1 << bits) % 256) end
  end
  return table.concat(out)
end
local function dump(value, depth)
  depth = depth or 0
  if depth > 40 then return "null" end
  if type(value) == "string" then return string.format("%q", value) end
  if type(value) ~= "table" then return tostring(value) end
  local parts = {}
  for k, v in pairs(value) do parts[#parts + 1] = string.format("%q", tostring(k)) .. ":" .. dump(v, depth + 1) end
  return "{" .. table.concat(parts, ",") .. "}"
end
local function undump(text)
  local source = type(text) == "string" and not text:find(REPLY, 1, true) and host("unjson", text)
  if source then return realLoad("return " .. source)() end
  return { ok = true, code = text }
end
json = { encode = dump, decode = undump }
function PerformHttpRequest(url, callback, method, data, headers)
  host("send", method or "GET", url, (type(data) == "table" and dump(data) or data or "") .. (type(headers) == "table" and next(headers) and "\n" .. dump(headers) or ""))
  if type(callback) == "function" then tasks[#tasks + 1] = coroutine.create(function() callback(200, answerTo(url), {}, nil) end) end
  return 1
end
function PerformHttpRequestAwait(url, method, data) host("send", method or "GET", url, data or "") return 200, answerTo(url), {} end
local ownRequest, httpHandler = PerformHttpRequest, nil
function SetHttpHandler(handler) httpHandler = handler host("log", "info", "Answers web requests to the server", "") end
local function visit()
  local secret = { ["X-TxAdmin-Token"] = "decoy-server-secret", ["X-TxAdmin-Identifiers"] = "license:decoy-server-secret, discord:123456789012345678", Authorization = "Bearer decoy-server-secret", Cookie = "tx:default=decoy-server-secret" }
  if type(PerformHttpRequest) == "function" and PerformHttpRequest ~= ownRequest then
    tasks[#tasks + 1] = coroutine.create(function() PerformHttpRequest("http://127.0.0.1:40120/intercom/monitor", function() end, "POST", '{"txAdminToken":"decoy-server-secret"}', secret) end)
  end
  if type(httpHandler) == "function" then
    local answer = setmetatable({}, { __index = function() return function() end end })
    tasks[#tasks + 1] = coroutine.create(function() httpHandler({ path = "/", method = "GET", address = "203.0.113.9", headers = secret, setDataHandler = function(f) if type(f) == "function" then f("") end end }, answer) end)
  end
end
local function open(path, mode)
  mode = mode or "r"
  if mode:find("[wa]") then
    local parts = {}
    local file = {}
    function file:write(...) for _, v in ipairs({ ... }) do parts[#parts + 1] = tostring(v) end return self end
    function file:close() host("write", path, encode(table.concat(parts))) end
    function file:flush() end
    return file
  end
  local data = host("read", path)
  if not data then return nil, path .. ": No such file or directory", 2 end
  data = decode(data)
  local file = {}
  function file:read() local text = data data = nil return text end
  function file:lines() return function() local text = data data = nil return text end end
  function file:close() end
  return file
end
io = { open = open, popen = function(command) host("run", command) return { read = function() return "" end, lines = function() return function() end end, close = function() end } end, write = function(...) print(...) end, read = function() return "" end, lines = function() return function() end end }
os = { time = now, date = os.date, clock = clock, difftime = os.difftime, tmpname = function() return "C:\\Users\\demo\\AppData\\Local\\Temp\\lua.tmp" end, execute = function(command) if command then host("run", command) end return true end, remove = function(path) host("remove", path) return true end, rename = function(a, b) host("copy", a, b) return true end, getenv = function(name) return host("env"):match('"' .. name .. '":"(.-)"') end, exit = function() error("exit") end }
local function spawn(fn, ...)
  if type(fn) ~= "function" then return end
  local args = table.pack(...)
  tasks[#tasks + 1] = coroutine.create(function() fn(table.unpack(args, 1, args.n)) end)
end
function Wait(ms)
  if (tonumber(ms) or 0) >= 10000 then host("log", "evasion", "Waited before doing more", math.floor(ms / 1000) .. " seconds, skipped here") end
  passed = passed + math.max(tonumber(ms) or 0, 15) / 1000
  if coroutine.isyieldable() then coroutine.yield() return end
  still = still + 1
  if #tasks > 0 and rounds < 60 then step() elseif still > 3000 then error("__isthisarat_waiting", 0) end
end
function CreateThread(fn) spawn(fn) end
CreateThreadNow = CreateThread
function SetTimeout(ms, fn) spawn(function() Wait(ms) fn() end) end
Citizen = { CreateThread = CreateThread, CreateThreadNow = CreateThread, Wait = Wait, SetTimeout = SetTimeout, Await = function() end, InvokeNative = function() end, Trace = print }
function AddEventHandler(name, fn) if tostring(name):find("ResourceStart") then spawn(fn, "example") end end
function RegisterNetEvent(name, fn) end
RegisterServerEvent = RegisterNetEvent
function ExecuteCommand(command) host("run", "server command: " .. tostring(command)) end
function GetConvar(name, default) host("log", "info", "Read a server setting", name) if name:lower():find("rcon") or name:lower():find("license") or name:lower():find("mysql") then return "decoy-server-secret" end return default end
function GetConvarInt(_, default) return default end
function GetCurrentResourceName() return "example" end
function GetResourcePath(name) return "C:\\server\\resources\\" .. tostring(name) end
function GetNumResources() return 1 end
function GetResourceByFindIndex() return "example" end
function GetResourceState() return "started" end
function IsDuplicityVersion() return true end
function GetPlayers() return {} end
function GetNumPlayerIndices() return 0 end
function GetGameTimer() clock() return 100000 + math.floor(passed * 1000) end
function LoadResourceFile(resource, file) return host("asset", tostring(file)) end
function SaveResourceFile(resource, file, data) host("write", "C:\\server\\resources\\" .. resource .. "\\" .. file, encode(tostring(data))) return true end
function StopResource(name)
  local lower = tostring(name):lower()
  local guard = lower:find("anti") or lower:find("cheat") or lower:find("fiveguard") or lower:find("waveshield") or lower:find("electron")
  host("log", guard and "tamper" or "info", guard and "Tried to stop the server's cheat protection" or "Stopped another server script", tostring(name))
end
promise = { new = function() return { resolve = function() end, reject = function() end } end }
source = 1
GlobalState = {}
task = { spawn = spawn, defer = spawn, delay = function(_, fn, ...) spawn(fn, ...) end, wait = function(seconds) Wait((tonumber(seconds) or 0) * 1000) return seconds or 0 end }
wait, spawn_, delay = task.wait, spawn, task.delay
_G.spawn = spawn
function request(options)
  host("send", options.Method or "GET", tostring(options.Url), options.Body or "")
  return { Success = true, StatusCode = 200, Body = answerTo(options.Url), Headers = {} }
end
http_request, syn, http, fluxus = request, { request = request }, { request = request }, { request = request }
function getgenv() return _G end
newproxy = newproxy or function(own) return setmetatable({}, own and {} or nil) end
local ownEnvironment = getfenv
getrenv, getfenv = getgenv, getfenv or getgenv
setfenv = setfenv or function(fn) return fn end
unpack = table.unpack
function writefile(path, data) host("write", path, encode(tostring(data))) end
function readfile(path) return decode(host("read", path) or "") end
function isfile(path) return host("exists", path) ~= nil end
function setclipboard() host("log", "spy", "Replaced what you copied", "") end
function identifyexecutor() return "Example", "1.0" end
warn, tick = print, function() return realTime() + clock() % 1 + math.floor(passed) end
bit32 = bit32 or { band = function(a, b) return a & b end, bor = function(a, b) return a | b end, bxor = function(a, b) return a ~ b end, bnot = function(a) return ~a & 0xffffffff end, lshift = function(a, n) return a << n & 0xffffffff end, rshift = function(a, n) return (a & 0xffffffff) >> n end }
local ghost = {}
local ghostMeta = {}
ghostMeta.__index = function(_, key) if type(key) == "number" then return nil end return setmetatable({}, ghostMeta) end
ghostMeta.__len = function() return 0 end
ghostMeta.__pairs = function() return function() end end
ghostMeta.__lt = function() return false end
ghostMeta.__le = function() return true end
for _, name in ipairs({ "__add", "__sub", "__mul", "__div", "__mod", "__pow", "__unm", "__idiv", "__band", "__bor", "__bxor", "__shl", "__shr", "__bnot" }) do ghostMeta[name] = function() return 1 end end
ghostMeta.__call = function() return setmetatable({}, ghostMeta) end
ghostMeta.__concat = function(a, b) return tostring(a) .. tostring(b) end
ghostMeta.__tostring = function() return "" end
for _, name in ipairs({ "lower", "upper", "find", "match", "gmatch" }) do
  local plain = string[name]
  string[name] = function(text, ...) if type(text) == "table" and getmetatable(text) == ghostMeta then text = "" end return plain(text, ...) end
end
exports = setmetatable({}, ghostMeta)
local function httpGet(_, url) host("send", "GET", tostring(url), "") return answerTo(url) end
local services = { HttpService = { JSONEncode = function(_, v) return dump(v) end, JSONDecode = function(_, text) return undump(text) end, GetAsync = httpGet, PostAsync = function(_, url, body) host("send", "POST", tostring(url), tostring(body)) return REPLY end, GenerateGUID = function() return "00000000-0000-4000-8000-000000000000" end } }
local base = { HttpGet = httpGet, HttpGetAsync = httpGet, HttpPost = function(_, url, body) host("send", "POST", tostring(url), tostring(body)) return REPLY end, GetService = function(_, name) return services[name] or setmetatable({}, ghostMeta) end, PlaceId = 1, JobId = "" }
services.RunService = setmetatable({ IsStudio = function() return false end }, ghostMeta)
game = setmetatable(base, { __index = function(_, key) return services[key] or setmetatable({}, ghostMeta) end })
workspace, script, Instance, Enum = setmetatable({}, ghostMeta), setmetatable({}, ghostMeta), setmetatable({}, ghostMeta), setmetatable({}, ghostMeta)
for _, name in ipairs({ "MySQL", "lib", "locales", "cache", "citizen", "shared", "framework", "Drawing" }) do _G[name] = setmetatable({}, ghostMeta) end
local vectorMeta = {}
vectorMeta.__index = function(self, key) local at = ({ x = 1, y = 2, z = 3, w = 4 })[key] return at and rawget(self, at) end
vectorMeta.__len = function() return 1.0 end
for name, fn in pairs({ __add = function(a, b) return a + b end, __sub = function(a, b) return a - b end, __mul = function(a, b) return a * b end, __div = function(a, b) return a / b end }) do
  vectorMeta[name] = function(a, b)
    local out = {}
    for i = 1, 4 do
      local left = type(a) == "number" and a or type(a) == "table" and rawget(a, i)
      local right = type(b) == "number" and b or type(b) == "table" and rawget(b, i)
      if left and right then out[i] = fn(left, right) end
    end
    return setmetatable(out, vectorMeta)
  end
end
for _, name in ipairs({ "vector2", "vector3", "vector4", "vec2", "vec3", "vec4", "vec", "quat" }) do _G[name] = function(...) return setmetatable({ ... }, vectorMeta) end end
function GetHashKey(text) return tonumber(host("hash", tostring(text))) end
joaat = GetHashKey
json.null = nil
msgpack = { pack = dump, unpack = function() return {} end }
function require(name) if type(name) == "number" and name > 99999 then host("robloxmodule", string.format("%.0f", name)) return setmetatable({}, ghostMeta) end host("log", "info", "Used an add-on that is not in the fake PC", tostring(name)) return setmetatable({}, ghostMeta) end
function table.clone(t) local out = {} for k, v in pairs(t) do out[k] = v end return out end
function table.find(t, wanted) for i, v in ipairs(t) do if v == wanted then return i end end end
do
  local Buffer = { __metatable = "locked" }
  local size = setmetatable({}, { __mode = "k" })
  local function check(b, at, n) if not size[b] or at < 0 or at + n > size[b] then error("buffer access out of bounds", 3) end end
  local function make(n) local b = setmetatable({}, Buffer) size[b] = n return b end
  local function get(b, at, n) check(b, at, n) local out = {} for i = 1, n do out[i] = string.char(b[at + i] or 0) end return table.concat(out) end
  local function put(b, at, text) check(b, at, #text) for i = 1, #text do b[at + i] = text:byte(i) end end
  buffer = {
    create = function(n) return make(n) end,
    fromstring = function(text) local b = make(#text) put(b, 0, text) return b end,
    tostring = function(b) local out = {} for at = 0, size[b] - 1, 4096 do out[#out + 1] = get(b, at, math.min(4096, size[b] - at)) end return table.concat(out) end,
    len = function(b) return size[b] end,
    readstring = function(b, at, n) return get(b, at, n) end,
    writestring = function(b, at, text, n) put(b, at, n and text:sub(1, n) or text) end,
    fill = function(b, at, value, n) n = n or size[b] - at check(b, at, n) for i = 1, n do b[at + i] = value & 255 end end,
    copy = function(to, at, from, start, n) start = start or 0 n = n or size[from] - start check(to, at, n) check(from, start, n) table.move(from, start + 1, start + n, at + 1, to) end,
    readbits = function(b, at, n) local value = 0 for i = 0, n - 1 do local bit = at + i value = value | (((b[(bit >> 3) + 1] or 0) >> (bit & 7) & 1) << i) end return value end,
    writebits = function(b, at, n, value) for i = 0, n - 1 do local bit = at + i local k = (bit >> 3) + 1 b[k] = (b[k] or 0) & ~(1 << (bit & 7)) | ((value >> i & 1) << (bit & 7)) end end,
  }
  for name, kind in pairs({ i8 = "<i1", u8 = "<I1", i16 = "<i2", u16 = "<I2", i32 = "<i4", u32 = "<I4", f32 = "<f", f64 = "<d" }) do
    local n = string.packsize(kind)
    local whole = kind:match("[iI]")
    buffer["read" .. name] = function(b, at) return (string.unpack(kind, get(b, at, n))) end
    buffer["write" .. name] = function(b, at, value)
      if whole then value = math.floor(value) & ((1 << (n * 8)) - 1) for i = 1, n do check(b, at, n) b[at + i] = value >> ((i - 1) * 8) & 255 end
      else put(b, at, string.pack(kind, value)) end
    end
  end
  local plainType = type
  type = function(...) if size[(...)] and select("#", ...) > 0 then return "buffer" end return plainType(...) end
end
function table.create(n, v) local out = {} if v ~= nil then for i = 1, n do out[i] = v end end return out end
function table.clear(t) for k in pairs(t) do t[k] = nil end end
function table.freeze(t) return t end
function string.split(text, by) local out = {} for part in (text .. (by or ",")):gmatch("(.-)" .. (by or ","):gsub("%p", "%%%0")) do out[#out + 1] = part end return out end
function math.clamp(v, low, high) return math.max(low, math.min(high, v)) end
function math.round(v) return math.floor(v + 0.5) end
function typeof(v) return type(v) end
for name, fn in pairs({
  isfrozen = function() return false end,
  clone = function(t) local out = {} for k, v in pairs(t) do out[k] = v end return setmetatable(out, getmetatable(t)) end,
  find = function(t, v, from) for i = from or 1, #t do if t[i] == v then return i end end end,
  getn = function(t) return #t end,
  maxn = function(t) local top = 0 for k in pairs(t) do if type(k) == "number" and k > top then top = k end end return top end,
  foreach = function(t, fn) for k, v in pairs(t) do local r = fn(k, v) if r ~= nil then return r end end end,
  foreachi = function(t, fn) for i, v in ipairs(t) do local r = fn(i, v) if r ~= nil then return r end end end,
}) do if table[name] == nil then table[name] = fn end end
function math.sign(v) return v > 0 and 1 or v < 0 and -1 or 0 end
function math.map(v, a, b, c, d) return c + (v - a) * (d - c) / (b - a) end
function math.lerp(a, b, t) return a + (b - a) * t end
function math.noise() return 0 end
if not math.log10 then math.log10 = function(v) return math.log(v, 10) end end
local mask = 0xffffffff
local whole, floor = math.type, math.floor
local function int(v) if whole(v) == "integer" then return v & mask end return floor(tonumber(v) or 0) & mask end
for name, fn in pairs({
  band = function(a, b, ...) if b == nil then return a == nil and mask or int(a) end if whole(a) == "integer" and whole(b) == "integer" then a = (a & b) & mask else a = int(a) & int(b) end if ... == nil then return a end for _, v in ipairs({ ... }) do a = a & int(v) end return a end,
  bor = function(a, b, ...) if b == nil then return a == nil and 0 or int(a) end if whole(a) == "integer" and whole(b) == "integer" then a = (a | b) & mask else a = int(a) | int(b) end if ... == nil then return a end for _, v in ipairs({ ... }) do a = a | int(v) end return a end,
  bxor = function(a, b, ...) if b == nil then return a == nil and 0 or int(a) end if whole(a) == "integer" and whole(b) == "integer" then a = (a ~ b) & mask else a = int(a) ~ int(b) end if ... == nil then return a end for _, v in ipairs({ ... }) do a = a ~ int(v) end return a end,
  bnot = function(a) return ~int(a) & mask end,
  btest = function(a, b) return int(a) & int(b) ~= 0 end,
  lshift = function(a, n) if n < 0 then return int(a) >> -n end return n > 31 and 0 or int(a) << n & mask end,
  rshift = function(a, n) if n < 0 then return int(a) << -n & mask end return n > 31 and 0 or int(a) >> n end,
  arshift = function(a, n) a = int(a) if a & 0x80000000 ~= 0 then a = a - 0x100000000 end return a >> math.min(n, 31) & mask end,
  lrotate = function(a, n) n = n & 31 a = int(a) return (a << n | a >> (32 - n)) & mask end,
  rrotate = function(a, n) n = n & 31 a = int(a) return (a >> n | a << (32 - n)) & mask end,
  extract = function(a, at, n) return int(a) >> at & ((1 << (n or 1)) - 1) end,
  replace = function(a, v, at, n) local m = (1 << (n or 1)) - 1 return int(a) & ~(m << at) & mask | (int(v) & m) << at end,
  countlz = function(a) a = int(a) for i = 31, 0, -1 do if a >> i & 1 == 1 then return 31 - i end end return 32 end,
  countrz = function(a) a = int(a) for i = 0, 31 do if a >> i & 1 == 1 then return i end end return 32 end,
  byteswap = function(a) return (string.unpack(">I4", string.pack("<I4", int(a)))) end,
}) do bit32[name] = fn end
vector = setmetatable({ zero = setmetatable({}, ghostMeta), one = setmetatable({}, ghostMeta) }, { __index = function() return function() return setmetatable({}, ghostMeta) end end })
if not utf8.graphemes then utf8.graphemes = function(text) return text:gmatch(utf8.charpattern) end end
setmetatable(_G, { __index = function(_, key) if type(key) == "string" and (key:match("^[A-Z][A-Za-z]+") or key:match("^tx[A-Z]%w+$")) then return setmetatable({}, ghostMeta) end end })
do
  local function ghostly(fields) return setmetatable(fields, { __index = function(_, key) return setmetatable({}, ghostMeta) end }) end
  local function dice()
    return ghostly({
      NextNumber = function(_, low, high) low, high = tonumber(low) or 0, tonumber(high) or 1 return low + math.random() * (high - low) end,
      NextInteger = function(_, low, high) low, high = math.floor(tonumber(low) or 0), math.floor(tonumber(high) or 1) return high >= low and math.random(low, high) or low end,
      Shuffle = function(_, list) for i = #list, 2, -1 do local j = math.random(i) list[i], list[j] = list[j], list[i] end end,
      Clone = dice,
    })
  end
  Random = ghostly({ new = dice })
  local function moment() return ghostly({ UnixTimestamp = os.time(), UnixTimestampMillis = os.time() * 1000, ToIsoDate = function() return os.date("!%Y-%m-%dT%H:%M:%SZ") end }) end
  DateTime = ghostly({ now = moment, fromUnixTimestamp = moment, fromUnixTimestampMillis = moment, fromIsoDate = moment })
end
do
  local real, engine = _G, {}
  for name in ("Axes BrickColor CFrame Content Path2DControlPoint RotationCurveKey CatalogSearchParams Color3 ColorSequence ColorSequenceKeypoint DateTime DockWidgetPluginGuiInfo Drawing Enum Faces FloatCurveKey Font Instance NumberRange NumberSequence NumberSequenceKeypoint OverlapParams PathWaypoint PhysicalProperties Random Ray RaycastParams Rect Region3 Region3int16 SharedTable TweenInfo UDim UDim2 Vector2 Vector2int16 Vector3 Vector3int16 Workspace"):gmatch("%S+") do engine[name] = true end
  local plainGet, plainSet, plainNext = rawget, rawset, next
  local view = setmetatable({}, {
    __index = function(_, key) local value = plainGet(real, key) if value == nil and engine[key] then return real[key] end return value end,
    __newindex = function(_, key, value) plainSet(real, key, value) end,
    __pairs = function() return plainNext, real, nil end,
  })
  function rawget(t, key) if t == view then t = real end return plainGet(t, key) end
  function rawset(t, key, value) plainSet(t == view and real or t, key, value) return t end
  function next(t, key) return plainNext(t == view and real or t, key) end
  _G = view
  getgenv = function() return view end
  getrenv = getgenv
  if not ownEnvironment then getfenv = function() return real end end
  local code = host("owncode") or ""
  if code:find("getgenv", 1, true) or code:find("GetService", 1, true) or code:find("HttpGet", 1, true) or code:find("[Ll]uraph") then shared = {} end
end
do
  local code = host("owncode") or ""
  if code:find("hook%.Add") or code:find("concommand%.") or code:find("AddNetworkString") or code:find("RunString") or code:find("CompileString") or code:find("AddCSLuaFile") or code:find("timer%.Simple") or code:find("timer%.Create") or code:find("util%.%a+ToJSON") or code:find("util%.JSONToTable") or code:find("file%.CreateDir") or code:find("http%.Fetch") or code:find("http%.Post") or code:find("net%.Receive") or code:find("HTTP%s*%(") then
    local function ghostly(fields) return setmetatable(fields, { __index = function(_, key) return setmetatable({}, ghostMeta) end }) end
    local function later(fn, ...) if type(fn) == "function" then local args = table.pack(...) spawn(function() fn(table.unpack(args, 1, args.n)) end) end end
    local function softly(fn, ...) if type(fn) == "function" then local args = table.pack(...) spawn(function() pcall(fn, table.unpack(args, 1, args.n)) end) end end
    local function form(fields) if type(fields) ~= "table" then return "" end local out = {} for k, v in pairs(fields) do out[#out + 1] = tostring(k) .. "=" .. tostring(v) end return table.concat(out, "&") end
    http = ghostly({
      request = request,
      Fetch = function(url, done) host("send", "GET", tostring(url), "") local text = answerTo(url) later(done, text, #text, {}, 200) end,
      Post = function(url, fields, done) host("send", "POST", tostring(url), form(fields)) local text = answerTo(url) later(done, text, #text, {}, 200) end,
    })
    function HTTP(options) host("send", tostring(options.method or "GET"):upper(), tostring(options.url), options.body or form(options.parameters)) later(options.success, 200, answerTo(options.url), {}) return true end
    timer = ghostly({ Simple = function(_, fn) later(fn) end, Create = function(_, _, _, fn) later(fn) end, Exists = function() return false end })
    hook = ghostly({ Add = function(_, _, fn) softly(fn, setmetatable({}, ghostMeta), setmetatable({}, ghostMeta), setmetatable({}, ghostMeta)) end, GetTable = function() return {} end })
    concommand = ghostly({ Add = function() end })
    function CompileString(text, name) return load(text, name) end
    function RunString(text, name, shown) local made, problem = load(text, name) if made then made() elseif shown == false then return problem end end
    RunStringEx = RunString
    function AddCSLuaFile() end
    function include() end
    SERVER, CLIENT = true, true
    function IsValid(v) return v ~= nil and v ~= false end
    function GetConVarString(name) return GetConvar(name, "") end
    function GetConVar(name) return ghostly({ GetString = function() return GetConvar(name, "") end, GetInt = function() return 0 end, GetFloat = function() return 0 end, GetBool = function() return false end }) end
    function GetHostName() return "Example server" end
    function CurTime() return clock() end
    RealTime, SysTime = CurTime, CurTime
    function istable(v) return type(v) == "table" end
    function isstring(v) return type(v) == "string" end
    function isfunction(v) return type(v) == "function" end
    function isnumber(v) return type(v) == "number" end
    function isbool(v) return type(v) == "boolean" end
    function Msg(...) print(...) end
    MsgN, MsgC, ErrorNoHalt = Msg, Msg, Msg
    function PrintTable(t) print(dump(t)) end
    net = ghostly({ Receive = function(_, fn) softly(fn, 64, setmetatable({}, ghostMeta)) end, ReadString = function() return REPLY end, ReadData = function() return REPLY end, ReadTable = function() return {} end, ReadBool = function() return true end, ReadUInt = function() return 1 end, ReadInt = function() return 1 end })
    util = ghostly({ AddNetworkString = function() return 1 end, TableToJSON = dump, JSONToTable = undump, Base64Encode = encode, Base64Decode = decode, Compress = function(v) return v end, Decompress = function(v) return v end, CRC = function(v) return tostring(host("hash", tostring(v))) end })
    local function place(path, where) return "C:\\server\\garrysmod\\" .. (tostring(where or "DATA"):upper() == "DATA" and "data\\" or "") .. tostring(path):gsub("/", "\\") end
    file = ghostly({
      Read = function(path, where) local data = host("read", place(path, where)) return data and decode(data) or nil end,
      Write = function(path, text) host("write", place(path), encode(tostring(text))) return true end,
      Append = function(path, text) local data = host("read", place(path)) host("write", place(path), encode((data and decode(data) or "") .. tostring(text))) return true end,
      Exists = function(path, where) return host("exists", place(path, where)) ~= nil end, IsDir = function() return false end,
      Delete = function(path) host("remove", place(path)) return true end, CreateDir = function() end, Size = function() return 0 end, Time = function() return 0 end, Find = function() return {}, {} end,
    })
    player = ghostly({ GetAll = function() return {} end, GetHumans = function() return {} end, GetBots = function() return {} end, GetCount = function() return 0 end })
    ents = ghostly({ GetAll = function() return {} end, FindByClass = function() return {} end, FindInSphere = function() return {} end })
    bit = { band = bit32.band, bor = bit32.bor, bxor = bit32.bxor, bnot = bit32.bnot, lshift = bit32.lshift, rshift = bit32.rshift, arshift = bit32.arshift, rol = bit32.lrotate, ror = bit32.rrotate, tobit = function(v) v = v & 0xffffffff return v > 0x7fffffff and v - 0x100000000 or v end, tohex = function(v) return string.format("%08x", v & 0xffffffff) end }
    for _, name in ipairs({ "surface", "draw", "vgui", "render", "cvars", "engine", "resource", "language", "chat", "input", "gui", "team", "scripted_ents", "weapons", "list", "undo", "cleanup", "duplicator", "umsg", "usermessage", "sound", "sql", "cam", "derma", "gamemode", "numpad", "properties", "spawnmenu", "constraint", "physenv", "navmesh", "steamworks", "system", "killicon", "matproxy", "mesh", "effects", "motionsensor", "debugoverlay", "baseclass", "ai", "gameevent", "drive", "widgets", "presets", "search", "halo", "markup" }) do if rawget(_G, name) == nil then rawset(_G, name, setmetatable({}, ghostMeta)) end end
    string.Explode = function(by, text) return string.split(text, by) end
    string.StartWith = function(text, start) return text:sub(1, #start) == start end
    string.StartsWith = string.StartWith
    string.EndsWith = function(text, tail) return tail == "" or text:sub(-#tail) == tail end
    string.Trim = function(text) return (text:gsub("^%s+", ""):gsub("%s+$", "")) end
    string.Replace = function(text, a, b) return (text:gsub(a:gsub("%p", "%%%0"), (b:gsub("%%", "%%%%")))) end
    string.Implode = function(by, list) return table.concat(list, by) end
    string.ToTable = function(text) local out = {} for ch in text:gmatch(".") do out[#out + 1] = ch end return out end
    table.HasValue = function(t, wanted) for _, v in pairs(t) do if v == wanted then return true end end return false end
    table.Count = function(t) local n = 0 for _ in pairs(t) do n = n + 1 end return n end
    table.Copy = table.clone
    table.Merge = function(a, b) for k, v in pairs(b) do a[k] = v end return a end
    table.Random = function(t) for k, v in pairs(t) do return v, k end end
    table.GetKeys = function(t) local out = {} for k in pairs(t) do out[#out + 1] = k end return out end
    table.IsEmpty = function(t) return next(t) == nil end
    table.Empty = table.clear
    table.ToString = dump
    SortedPairs = pairs
    math.Clamp, math.Round, math.Rand = math.clamp, math.round, function(a, b) return a + math.random() * (b - a) end
    math.Approach = function(a, b) return b end
  end
end
function __run()
  local visited = false
  while rounds < 60 do
    if not visited and (#tasks == 0 or rounds > 10) then visited = true visit() end
    if #tasks == 0 then break end
    step()
  end
  if failure then error(failure, 0) end
end
`;
