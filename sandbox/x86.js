const ONE_MODRM = new Set([0x62, 0x63, 0x69, 0x6b, 0xc0, 0xc1, 0xc6, 0xc7, 0xf6, 0xf7, 0xfe, 0xff]);
const TWO_PLAIN = new Set([0x05, 0x06, 0x08, 0x09, 0x0b, 0x0e, 0x77, 0xa0, 0xa1, 0xa2, 0xa8, 0xa9, 0xaa]);
const TWO_BYTE_IMMEDIATE = new Set([0x70, 0x71, 0x72, 0x73, 0xa4, 0xac, 0xba, 0xc2, 0xc4, 0xc5, 0xc6]);
const PREFIXES = new Set([0x26, 0x2e, 0x36, 0x3e, 0x64, 0x65, 0x66, 0x67, 0xf0, 0xf2, 0xf3]);

export function decode(code, at, is64) {
  const start = at;
  let small = false, rex = 0, shortAddress = false, segment = 0;
  while (PREFIXES.has(code[at])) {
    if (code[at] === 0x66) small = true;
    if (code[at] === 0x67) shortAddress = true;
    if (code[at] === 0x64 || code[at] === 0x65) segment = code[at];
    at++;
  }
  if (is64 && (code[at] & 0xf0) === 0x40) rex = code[at++];
  const word = small ? 2 : 4;
  let opcode = code[at++], map = 1, hasModrm = false, immediate = 0;
  if ((opcode === 0xc5 || opcode === 0xc4) && (is64 || (code[at] & 0xc0) === 0xc0)) {
    const long = opcode === 0xc4, kind = long ? code[at] & 31 : 1;
    at += long ? 2 : 1;
    opcode = code[at++];
    map = 4;
    hasModrm = opcode !== 0x77;
    immediate = kind === 3 || (kind === 1 && TWO_BYTE_IMMEDIATE.has(opcode)) ? 1 : 0;
  } else if (opcode === 0x0f) {
    opcode = code[at++];
    map = 2;
    if (opcode === 0x38 || opcode === 0x3a) { map = 3; immediate = opcode === 0x3a ? 1 : 0; opcode = code[at++]; hasModrm = true; } else if ((opcode & 0xf0) === 0x80) immediate = 4;
    else {
      hasModrm = !TWO_PLAIN.has(opcode) && !(opcode >= 0x30 && opcode <= 0x37) && !(opcode >= 0xc8 && opcode <= 0xcf);
      if (TWO_BYTE_IMMEDIATE.has(opcode)) immediate = 1;
    }
  } else if (opcode < 0x40) {
    hasModrm = (opcode & 7) < 4;
    immediate = (opcode & 7) === 4 ? 1 : (opcode & 7) === 5 ? word : 0;
  } else if (ONE_MODRM.has(opcode) || (opcode >= 0x80 && opcode <= 0x8f) || (opcode >= 0xd0 && opcode <= 0xdf && (opcode < 0xd4 || opcode > 0xd7)) || (!is64 && (opcode === 0xc4 || opcode === 0xc5))) {
    hasModrm = true;
    immediate = [0x6b, 0x80, 0x82, 0x83, 0xc0, 0xc1, 0xc6].includes(opcode) ? 1 : [0x69, 0x81, 0xc7].includes(opcode) ? word : 0;
  } else if (opcode >= 0xa0 && opcode <= 0xa3) immediate = is64 && !shortAddress ? 8 : 4;
  else if (opcode >= 0xb8 && opcode <= 0xbf) immediate = rex & 8 ? 8 : word;
  else if (opcode === 0x68 || opcode === 0xa9) immediate = word;
  else if (opcode === 0xe8 || opcode === 0xe9) immediate = 4;
  else if (opcode === 0xc2 || opcode === 0xca) immediate = 2;
  else if (opcode === 0xc8) immediate = 3;
  else if (opcode === 0x9a || opcode === 0xea) immediate = word + 2;
  else if (opcode === 0x6a || (opcode & 0xf0) === 0x70 || opcode === 0xa8 || (opcode & 0xf8) === 0xb0 || opcode === 0xcd || opcode === 0xd4 || opcode === 0xd5 || (opcode >= 0xe0 && opcode <= 0xe7) || opcode === 0xeb) immediate = 1;

  const out = { opcode, map, rex, small, segment, modrm: -1, base: -1, index: -1, scale: 1, displacement: 0, relative: false };
  if (hasModrm) {
    const modrm = code[at++], mod = modrm >> 6, low = modrm & 7;
    out.modrm = modrm;
    let size = mod === 1 ? 1 : mod === 2 ? 4 : 0;
    if (mod === 3) out.base = low | ((rex & 1) << 3);
    else {
      out.base = low | ((rex & 1) << 3);
      if (low === 4) {
        const sib = code[at++], index = ((sib >> 3) & 7) | ((rex & 2) << 2);
        out.scale = 1 << (sib >> 6);
        out.index = index === 4 ? -1 : index;
        out.base = (sib & 7) | ((rex & 1) << 3);
        if ((sib & 7) === 5 && mod === 0) { out.base = -1; size = 4; }
      } else if (low === 5 && mod === 0) { out.base = -1; size = 4; out.relative = is64; }
      if (size === 1) out.displacement = (code[at] << 24) >> 24;
      if (size === 4) out.displacement = code[at] | (code[at + 1] << 8) | (code[at + 2] << 16) | (code[at + 3] << 24);
      at += size;
    }
    if ((opcode === 0xf6 || opcode === 0xf7) && map === 1 && (modrm & 0x38) < 0x10) immediate = opcode === 0xf6 ? 1 : word;
  }
  out.size = at + immediate - start;
  return out;
}

export const REGISTERS_64 = ["RAX", "RCX", "RDX", "RBX", "RSP", "RBP", "RSI", "RDI", "R8", "R9", "R10", "R11", "R12", "R13", "R14", "R15"];
export const REGISTERS_32 = ["EAX", "ECX", "EDX", "EBX", "ESP", "EBP", "ESI", "EDI"];

export function findDivision(machine, start) {
  const { is64 } = machine;
  const code = machine.tryRead(start, 256);
  const names = is64 ? REGISTERS_64 : REGISTERS_32;
  let first = 0;
  for (let at = 0, n = 0; n < 48 && at < code.length - 16; n++) {
    const found = decode(code, at, is64);
    if (found.map === 1 && (found.opcode === 0xf6 || found.opcode === 0xf7) && ((found.modrm >> 3) & 7) >= 6) {
      first ||= start + at;
      const size = found.opcode === 0xf6 ? 1 : found.small ? 2 : found.rex & 8 ? 8 : 4;
      let zero = false;
      if (found.modrm >> 6 === 3) zero = BigInt.asUintN(size * 8, BigInt(machine.reg(names[found.base]))) === 0n;
      else {
        let address = found.displacement + (found.relative ? start + at + found.size : 0);
        if (found.base >= 0) address += machine.reg(names[found.base]);
        if (found.index >= 0) address += machine.reg(names[found.index]) * found.scale;
        if (!is64) address >>>= 0;
        const value = machine.tryRead(address, size);
        zero = value.length === size && value.every((b) => !b);
      }
      if (zero) return start + at;
    }
    at += found.size;
  }
  return first || start;
}

export function guessArguments(machine, back) {
  const after = machine.tryRead(back, 4);
  if ((after[0] === 0x83 && after[1] === 0xc4) || (after[0] === 0x81 && after[1] === 0xc4) || after[0] === 0x59) return 0;
  const size = 96, code = machine.tryRead(back - size, size);
  let best = 0;
  for (let start = 0; start < size - 2; start++) {
    let at = start, pushes = 0;
    while (at < size) {
      const found = decode(code, at, false);
      const isPush = found.map === 1 && ((found.opcode & 0xf8) === 0x50 || found.opcode === 0x68 || found.opcode === 0x6a || (found.opcode === 0xff && ((found.modrm >> 3) & 7) === 6));
      const isCall = found.map === 1 && (found.opcode === 0xe8 || (found.opcode === 0xff && ((found.modrm >> 3) & 7) === 2));
      if (at + found.size === size) { if (isCall) best = pushes; break; }
      if (isPush) pushes++;
      else if (isCall || (found.opcode & 0xf0) === 0x70 || found.opcode === 0xeb || found.opcode === 0xc3 || found.opcode === 0xc2) pushes = 0;
      at += found.size;
    }
    if (best) return Math.min(best, 16);
  }
  return best;
}
