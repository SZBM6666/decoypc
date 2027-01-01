import "./kernel.js";
import "./system.js";
import "./network.js";
import "./desktop.js";
import "./shell.js";
import "./runtime.js";
import "./extras.js";
import "./everyday.js";
import "./pool.js";
import "./schannel.js";
import "./drawing.js";
import "./arrays.js";
import "./versions.js";
import "./firmware.js";
import "./further.js";
import "./seldom.js";
import "./paths.js";
import "./registry.js";
import "./services.js";
import "./nativefiles.js";
import "./refusals.js";
import { APIS } from "./api.js";
import { SIGNATURES } from "./signatures.js";
import { CORRECTED } from "./tables.js";

const counted = new Set();
for (const groups of Object.values(SIGNATURES)) for (const [count, list] of Object.entries(groups)) for (const raw of list.split(" ")) {
  for (const name of raw.endsWith("*") ? [`${raw.slice(0, -1)}A`, `${raw.slice(0, -1)}W`] : [raw]) {
    if (counted.has(name)) continue;
    counted.add(name);
    if (APIS[name] && APIS[name][2] !== "c") APIS[name][0] = Number(count);
  }
}

for (const [name, count] of Object.entries(CORRECTED)) if (APIS[name] && APIS[name][2] !== "c") APIS[name][0] = count;

export { APIS, dllOf } from "./api.js";
export { fillData, format } from "./runtime.js";
export { fillStreamData, isStreamData, learnMember } from "./streams.js";
export { argumentsOf } from "./mangled.js";
