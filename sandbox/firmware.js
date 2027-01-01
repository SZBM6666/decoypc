import { add, joined, latin } from "./api.js";

const K = "kernel32.dll", BOARD_TABLES = 0x52534d42, POWER_TABLES = 0x41435049, NOT_FOUND = 1168, WRONG_KIND = 1;
const number = (value, size) => Uint8Array.from({ length: size }, (_, i) => Math.floor(value / 2 ** (8 * i)) & 255);
const text = (value) => Uint8Array.from(value, (letter) => letter.charCodeAt(0));
const word = (value) => number(value, 2), long = (value) => number(value, 4);
const entry = (type, handle, fields, strings = []) => {
  const body = joined(...fields.map((field) => (typeof field === "number" ? number(field, 1) : field)));
  return joined(number(type, 1), number(body.length + 4, 1), word(handle), body, strings.length ? joined(...strings.map((value) => text(`${value}\0`)), number(0, 1)) : number(0, 2));
};
const CORES = 8, ALL = 0xffff;
const MAKER = "ASUSTeK COMPUTER INC.", BOARD = "ROG STRIX B760-F GAMING";
const memory = (handle, place) => entry(17, handle, [word(0x24), word(0xfffe), word(64), word(64), word(16384), 9, 0, 1, 2, 0x22, word(0x80), word(5600), 3, 4, 5, 6, 1, long(0), word(5600), word(1250), word(1250), word(1250)], [`DIMM_${place}2`, `BANK ${place}`, "Kingston", `7E51${place}0C4`, `DIMM_${place}2_AssetTag`, "KF556C40-16"]);
const board = () => joined(
  entry(0, 0, [1, 2, word(0xf000), 3, 255, number(0x19c099880, 8), word(0x0d03), 5, 27, 255, 255, word(32)], ["American Megatrends Inc.", "1656", "04/01/2024"]),
  entry(1, 1, [1, 2, 3, 4, Uint8Array.of(0x44, 0x45, 0x4c, 0x4c, 0x42, 0x00, 0x10, 0x35, 0x80, 0x54, 0xb4, 0xc0, 0x4f, 0x4a, 0x33, 0x32), 6, 5, 6], ["ASUSTeK COMPUTER INC.", "ROG STRIX B760", "System Version", "R9N0CX00L000361", "SKU", "ROG"]),
  entry(2, 2, [1, 2, 3, 4, 5, 0x0f, 6, word(3), 10, 0], [MAKER, BOARD, "Rev 1.xx", "230215321300123", "Default string", "Default string"]),
  entry(3, 3, [1, 3, 2, 3, 4, 3, 3, 3, 2, long(0), 0, 1, 0, 0, 5], ["Default string", "Default string", "Default string", "Default string", "Default string"]),
  entry(4, 4, [1, 3, 0xc6, 2, number(0xbfebfbff00090672, 8), 3, 0x8c, word(100), word(5100), word(3600), 0x41, 0x40, word(5), word(6), word(7), 4, 5, 6, 8, 8, 8, word(0xfc), word(0xc6)], ["LGA1700", "Intel(R) Corporation", "12th Gen Intel(R) Core(TM) i7-12700K", "To Be Filled By O.E.M.", "To Be Filled By O.E.M.", "To Be Filled By O.E.M."]),
  entry(16, 0x24, [3, 3, 3, long(0x8000000), word(0xfffe), word(4), number(0, 8)]), memory(0x25, "A"), memory(0x26, "B"), entry(127, 0x7f, []));
const ACPI = {
  RSDT: () => [1, joined(...[0x74e2c000, 0x74e2d000, 0x74e2e000].map(long))], FACP: () => [6, new Uint8Array(240)],
  APIC: () => [5, joined(long(0xfee00000), long(1), ...Array.from({ length: CORES }, (_, i) => joined(number(0, 1), number(8, 1), number(i + 1, 1), number(i, 1), long(1))))],
  MCFG: () => [1, joined(new Uint8Array(8), number(0xc0000000, 8), word(0), number(0, 1), number(255, 1), long(0))], HPET: () => [1, new Uint8Array(20)],
};
const power = (name) => {
  if (!Object.hasOwn(ACPI, name)) return null;
  const [version, body] = ACPI[name](), table = joined(text(name), long(body.length + 36), number(version, 1), number(0, 1), text("ALASKAA M I "), new Uint8Array(4), long(0x1072009), text("AMI "), long(0x10013), body);
  table[9] = -table.reduce((sum, value) => sum + value, 0) & 255;
  return table;
};
const tableOf = (kind, id) => (kind === BOARD_TABLES ? (id === 0 ? joined(Uint8Array.of(0, 3, 5, 0), long(board().length), board()) : null) : power(latin(long(id))));
const give = (c, data, at, room) => { if (at && room >= data.length) c.m.write(at, data); return data.length; };
add(K, "GetSystemFirmwareTable", 4, (c) => {
  c.pc.log("info", "Read details about the mainboard");
  if (c.d(0) !== BOARD_TABLES && c.d(0) !== POWER_TABLES) return c.fail(WRONG_KIND);
  const data = tableOf(c.d(0), c.d(1));
  return data ? give(c, data, c.n(2), c.d(3)) : c.fail(NOT_FOUND);
});
add(K, "EnumSystemFirmwareTables", 3, (c) => (c.d(0) === BOARD_TABLES ? give(c, long(0), c.n(1), c.d(2)) : c.d(0) === POWER_TABLES ? give(c, text(Object.keys(ACPI).join("")), c.n(1), c.d(2)) : c.fail(WRONG_KIND)));

const affinity = (size, mask) => joined(number(mask, size), new Uint8Array(8));
const topology = (size) => {
  const everyone = 2 ** CORES - 1, record = (relation, ...parts) => { const body = joined(...parts); return [relation, joined(long(relation), long(body.length + 8), body)]; };
  const cache = (level, type, bytes, mask) => record(2, number(level, 1), number(8, 1), word(64), long(bytes), long(type), new Uint8Array(18), word(1), affinity(size, mask));
  const list = [record(3, new Uint8Array(22), word(1), affinity(size, everyone))];
  for (let core = 0; core < CORES; core++) list.push(record(0, new Uint8Array(22), word(1), affinity(size, 2 ** core)), cache(1, 2, 49152, 2 ** core), cache(1, 1, 32768, 2 ** core), cache(2, 0, 1310720, 2 ** core));
  list.push(cache(3, 0, 26214400, everyone), record(1, long(0), new Uint8Array(18), word(1), affinity(size, everyone)), record(4, word(1), word(1), new Uint8Array(20), number(CORES, 1), number(CORES, 1), new Uint8Array(38), number(everyone, size)));
  return list;
};
add(K, "GetLogicalProcessorInformationEx", 3, (c) => {
  const wanted = c.d(0), parts = topology(c.m.word).filter(([relation]) => wanted === ALL || relation === wanted), room = c.m.u32(c.n(2));
  if (!parts.length) return c.fail(87);
  const data = joined(...parts.map(([, bytes]) => bytes));
  c.m.put32(c.n(2), data.length);
  if (!c.n(1) || room < data.length) return c.fail(122);
  c.m.write(c.n(1), data);
  return 1;
});
