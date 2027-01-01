const PAIRS = /^(?:pow|fmod|atan2)$/;
const word = (value) => [value & 255, (value >> 8) & 255, (value >> 16) & 255, value >>> 24];

export const adapted = (name) => /^_CI([a-z]+\d*)$/.exec(name)?.[1] ?? /^_{1,2}libm_sse2_(acos|asin|atan2?|cos|exp|fmod|log10|log|pow|sin|sqrt|tan)f?(?:_precise)?$/.exec(name)?.[1] ?? null;
export function adapterCode(name, at, target) {
  const two = PAIRS.test(adapted(name)), room = two ? 16 : 8;
  if (name.startsWith("_CI")) {
    const before = [0x83, 0xec, room, ...(two ? [0xdd, 0x5c, 0x24, 8] : []), 0xdd, 0x1c, 0x24];
    return Uint8Array.of(...before, 0xe8, ...word(target - (at + before.length + 5)), 0x83, 0xc4, room, 0xc3);
  }
  const single = /f(?:_precise)?$/.test(name), load = [0xf2, 0x0f, 0x10], store = [0xf2, 0x0f, 0x11], small = [0xf3, 0x0f, 0x5a], back = [0xf2, 0x0f, 0x5a];
  const before = [0x83, 0xec, room, ...(single ? [...small, 0xc0, ...(two ? [...small, 0xc9] : [])] : []), ...store, 0x04, 0x24, ...(two ? [...store, 0x4c, 0x24, 8] : [])];
  return Uint8Array.of(...before, 0xe8, ...word(target - (at + before.length + 5)), 0xdd, 0x1c, 0x24, ...load, 0x04, 0x24, ...(single ? [...back, 0xc0] : []), 0x83, 0xc4, room, 0xc3);
}
