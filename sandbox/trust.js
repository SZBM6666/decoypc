import { rootAsText, rootKey, rootSubject } from "./tls.js";

const bytes = (hex) => Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16));
export const KNOWN_KEY = bytes("042997a7c6417fc00d9be8011b56c6f252a5ba2db212e8d22ed7fac9c5d8aa6d1f73813b3b986b397c33a5c54e868e8017686245577d44581db337e56708eb66de");
export const KNOWN_NAME = bytes("310b3009060355040613025553310f300d060355040a1306416d617a6f6e3119301706035504031310416d617a6f6e20526f6f742043412033");
const KNOWN_TEXT = new TextEncoder().encode("MIIBtjCCAVugAwIBAgITBmyf1XSXNmY");
const MOST = 0x6000000, LONGEST_TEXT = 900, DASH = 45;

function* places(data, wanted) {
  const rare = wanted.length - 1;
  for (let at = data.indexOf(wanted[rare], rare); at >= 0; at = data.indexOf(wanted[rare], at + 1)) {
    let i = 0;
    while (i < rare && data[at - rare + i] === wanted[i]) i++;
    if (i === rare) yield at - rare;
  }
}

export function trustOurRoot(m) {
  let left = MOST;
  for (const region of m.regions) {
    const size = region.end - region.start;
    if (!["image", "memory", "library"].includes(region.kind) || size > left) continue;
    left -= size;
    const data = m.uc.HEAPU8.subarray(region.host, region.host + size), found = [];
    for (const at of places(data, KNOWN_KEY)) found.push([at, rootKey()]);
    if (found.length) for (const at of places(data, KNOWN_NAME)) found.push([at, rootSubject()]);
    for (const at of places(data, KNOWN_TEXT)) {
      const end = data.subarray(at, at + LONGEST_TEXT).indexOf(DASH), lines = rootAsText().split("\n").slice(1, -2).join("\n");
      if (end >= lines.length) found.push([at, new TextEncoder().encode(lines.padEnd(end, "\n"))]);
    }
    for (const [at, ours] of found) m.write(region.start + at, ours);
  }
}
