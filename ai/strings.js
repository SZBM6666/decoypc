const fround = Math.fround;
const latin1 = new TextDecoder("latin1");

const INSENSITIVE = {
  ".click(": "click", "<script": "<script", base64: "base64", cache: "cache", certificate: "certificate", clipboard: "clipboard",
  command: "command", connect: "connect", cookie: "cookie", create: "create", debug: "debug", decode: "decode", delete: "delete",
  desktop: "desktop", directory: "directory", disk: "disk", download: "download", encode: "encode", enum: "enum",
  environment: "environment", exit: "exit", file: "file", ftp: "ftp:", get: "get /", hidden: "hidden", hostname: "hostname",
  html: "html", http: "http/", "http://": "http://", "https://": "https://", install: "install", internet: "internet",
  javascript: "javascript", keyboard: "keyboard", memory: "memory", module: "module", mutex: "mutex", onlick: "onclick",
  password: "password", post: "post /", powershell: "powershell", privilege: "privilege", process: "process", remote: "remote",
  resource: "resource", security: "security", service: "service", shell: "shell", snapshot: "snapshot", system: "system",
  thread: "thread", token: "token", useragent: "user-agent", wallet: "wallet", window: "window",
};

const SENSITIVE = {
  "/EmbeddedFile": ["/EmbeddedFile"], "/FlateDecode": ["/FlateDecode"], "/URI": ["/URI"], "/bin/": ["/bin/"], "/dev/": ["/dev/"],
  "/proc/": ["/proc/"], "/tmp/": ["/tmp/"], "/usr/": ["/usr/"], "Invoke-Command": ["Invoke-Command"],
  "Invoke-Expression": ["Invoke-Expression"], "Start-process": ["Start-process"],
  base64string: ["ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"], crypt: ["crypt"], dos_msg: ["!This program "],
  file_path: ["C:/"], registry_key: ["KHEY_", "KHLM", "HKCU"], url: ["http://", "https://", "ftp://"],
};
const AT_WORD_START = new Set(["file_path", "registry_key", "url"]);

const PATTERNS = {
  ipv4_addr: /\b(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\b/,
  ipv6_addr: /\b(?:[A-Fa-f0-9]{1,4}:){7}[A-Fa-f0-9]{1,4}\b|\b(?:[A-Fa-f0-9]{1,4}:){1,7}:\b|\b:[A-Fa-f0-9]{1,4}(?::[A-Fa-f0-9]{1,4}){1,6}\b/,
  mac_addr: /\b(?:[0-9A-Fa-f]{2}[:-]){5}(?:[0-9A-Fa-f]{2})\b/,
};

export const PATTERN_NAMES = [
  ...Object.keys(INSENSITIVE), ...Object.keys(SENSITIVE), ...Object.keys(PATTERNS), "email_addr", "btc_wallet",
].sort((a, b) => (a < b ? -1 : 1));
const patternIndex = Object.fromEntries(PATTERN_NAMES.map((name, i) => [name, i]));

const needles = [];
for (const [name, needle] of Object.entries(INSENSITIVE)) needles.push({ name, needle, exact: null });
for (const [name, list] of Object.entries(SENSITIVE)) {
  for (const exact of list) needles.push({ name, needle: exact.toLowerCase(), exact });
}

const tableOf = (characters) => {
  const table = new Uint8Array(256);
  for (const character of characters) table[character.charCodeAt(0)] = 1;
  return table;
};
const DIGITS = "0123456789";
const LOWER = "abcdefghijklmnopqrstuvwxyz";
const UPPER = LOWER.toUpperCase();
const WORD = tableOf(`${DIGITS}${LOWER}${UPPER}_`);
const DIGIT = tableOf(DIGITS);
const URL_BODY = tableOf(`${DIGITS}${LOWER}${UPPER}-._~:?#[]@!$&'()*+,;=`);
const WALLET = tableOf("abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ123456789");

function buildAutomaton() {
  const alphabet = new Uint8Array(256);
  let symbols = 1;
  for (const { needle } of needles) {
    for (const character of needle) {
      const code = character.charCodeAt(0);
      if (!alphabet[code]) alphabet[code] = symbols++;
    }
  }
  for (const character of LOWER) alphabet[character.charCodeAt(0) - 32] = alphabet[character.charCodeAt(0)];
  const next = [new Int32Array(symbols).fill(-1)];
  const outputs = [[]];
  needles.forEach(({ needle }, index) => {
    let state = 0;
    for (const character of needle) {
      const symbol = alphabet[character.charCodeAt(0)];
      if (next[state][symbol] < 0) {
        next[state][symbol] = next.length;
        next.push(new Int32Array(symbols).fill(-1));
        outputs.push([]);
      }
      state = next[state][symbol];
    }
    outputs[state].push(index);
  });
  const fallback = new Int32Array(next.length);
  const queue = [];
  for (let symbol = 0; symbol < symbols; symbol++) {
    const target = next[0][symbol];
    if (target < 0) next[0][symbol] = 0;
    else queue.push(target);
  }
  for (const state of queue) {
    outputs[state].push(...outputs[fallback[state]]);
    for (let symbol = 0; symbol < symbols; symbol++) {
      const target = next[state][symbol];
      if (target < 0) next[state][symbol] = next[fallback[state]][symbol];
      else {
        fallback[target] = next[fallback[state]][symbol];
        queue.push(target);
      }
    }
  }
  const table = new Uint16Array(next.length * 256);
  next.forEach((row, state) => {
    for (let byte = 0; byte < 256; byte++) table[state * 256 + byte] = row[alphabet[byte]];
  });
  return { table, outputs: outputs.map((list) => (list.length ? list : null)) };
}

let automaton = null;

export function analyzeStrings(bytes) {
  automaton ??= buildAutomaton();
  const { table, outputs } = automaton;
  const found = new Uint32Array(PATTERN_NAMES.length);
  const lastString = new Uint32Array(PATTERN_NAMES.length);
  const lanes = [new Uint32Array(256), new Uint32Array(256)];
  let strings = 0;
  let characters = 0;

  const mark = (index) => {
    if (lastString[index] === strings) return;
    lastString[index] = strings;
    found[index]++;
  };

  const verify = (needleIndex, start, end, last) => {
    const { name, needle, exact } = needles[needleIndex];
    const index = patternIndex[name];
    if (lastString[index] === strings) return;
    const from = last - needle.length + 1;
    if (exact !== null) {
      for (let i = 0; i < exact.length; i++) if (bytes[from + i] !== exact.charCodeAt(i)) return;
      if (AT_WORD_START.has(name) && from > start && WORD[bytes[from - 1]]) return;
      if (name === "base64string") {
        let next = last + 1;
        while (next < end && bytes[next] === 57) next++;
        if (next >= end || bytes[next] !== 47) return;
      }
      if (name === "url" && !(last + 1 < end && URL_BODY[bytes[last + 1]])) return;
    } else if (name === ".click(" && from === start) return;
    mark(index);
  };

  const inspect = (start, end) => {
    strings++;
    characters += end - start;
    let state = 0;
    let dots = 0;
    let colons = 0;
    let dashes = 0;
    let digits = 0;
    let walletStart = -1;
    let wallet = false;
    const lane = lanes[strings & 1];
    for (let i = start; i < end; i++) {
      const byte = bytes[i];
      lane[byte]++;
      state = table[state * 256 + byte];
      const output = outputs[state];
      if (output !== null) for (let j = 0; j < output.length; j++) verify(output[j], start, end, i);
      if (byte === 46) dots++;
      else if (byte === 58) colons++;
      else if (byte === 45) dashes++;
      else digits += DIGIT[byte];
      if (WALLET[byte]) {
        if (walletStart < 0 && (byte === 49 || byte === 51)) walletStart = i;
        if (walletStart >= 0 && i - walletStart >= 25) wallet = true;
      } else walletStart = -1;
    }
    if (wallet) mark(patternIndex.btc_wallet);
    const maybeV4 = dots >= 3 && digits >= 4;
    const maybeV6 = colons >= 2;
    const maybeMac = colons + dashes >= 5;
    if (!maybeV4 && !maybeV6 && !maybeMac) return;
    const value = latin1.decode(bytes.subarray(start, end));
    if (maybeV4 && PATTERNS.ipv4_addr.test(value)) mark(patternIndex.ipv4_addr);
    if (maybeV6 && PATTERNS.ipv6_addr.test(value)) mark(patternIndex.ipv6_addr);
    if (maybeMac && PATTERNS.mac_addr.test(value)) {
      mark(patternIndex.mac_addr);
      mark(patternIndex.email_addr);
    }
  };

  let start = -1;
  for (let i = 0; i <= bytes.length; i++) {
    const byte = i < bytes.length ? bytes[i] : 0;
    if (byte >= 32 && byte < 128) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      if (i - start >= 5) inspect(start, i);
      start = -1;
    }
  }

  const distribution = new Float64Array(96);
  const parts = [];
  for (let i = 0; i < 96; i++) {
    const count = lanes[0][i + 32] + lanes[1][i + 32];
    distribution[i] = count;
    if (count) {
      const share = fround(count) / characters;
      parts.push(-share * Math.log2(share));
    }
  }
  return {
    strings,
    averageLength: strings ? characters / strings : 0,
    characters,
    distribution,
    entropy: pairwiseSum(parts, 0, parts.length, (value) => value),
    found,
  };
}

export function pairwiseSum(values, start, length, round) {
  if (length < 8) {
    let sum = 0;
    for (let i = 0; i < length; i++) sum = round(sum + values[start + i]);
    return sum;
  }
  if (length <= 128) {
    const lanes = Array.from({ length: 8 }, (_, i) => values[start + i]);
    const even = length - (length % 8);
    for (let i = 8; i < even; i += 8) for (let j = 0; j < 8; j++) lanes[j] = round(lanes[j] + values[start + i + j]);
    const left = round(round(lanes[0] + lanes[1]) + round(lanes[2] + lanes[3]));
    const right = round(round(lanes[4] + lanes[5]) + round(lanes[6] + lanes[7]));
    let sum = round(left + right);
    for (let i = even; i < length; i++) sum = round(sum + values[start + i]);
    return sum;
  }
  let half = length >> 1;
  half -= half % 8;
  return round(pairwiseSum(values, start, half, round) + pairwiseSum(values, start + half, length - half, round));
}
