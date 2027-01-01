import { METHODS } from "./methods.js";

const WORSE = { none: 0, clean: 0, suspicious: 1, malicious: 2 };
const MAX_CAPABILITIES = 200;

export const emptyOpinions = (name) => ({ name, engines: METHODS.map(([id, title]) => ({ id, name: title, verdict: "none", label: "Not checked", detail: "This check does not apply to this kind of file" })), capabilities: new Map(), similar: [], family: null, trusted: null, remote: new Set(), used: false });

export function addOpinions(state, name, { engines, capabilities = [], similar = [], family = null, trusted = null, remote = [] }) {
  if (family) state.family ??= family;
  if (!engines) return;
  const isMain = name === state.name;
  const inner = name.split(" > ").pop();
  state.used = true;
  engines.forEach((opinion, index) => {
    const known = state.engines[index];
    if (isMain && !WORSE[known.verdict]) state.engines[index] = opinion;
    else if (WORSE[opinion.verdict] > WORSE[known.verdict]) state.engines[index] = { ...opinion, detail: isMain ? opinion.detail : `${inner}: ${opinion.detail}` };
  });
  if (isMain) state.trusted = trusted;
  if (!state.similar.length) state.similar = similar;
  for (const label of remote) state.remote.add(label);
  for (const entry of capabilities) if (state.capabilities.size < MAX_CAPABILITIES && !state.capabilities.has(entry.name)) state.capabilities.set(entry.name, { ...entry, file: name });
}

export const finishOpinions = ({ engines, capabilities, similar, family, trusted, remote, used }) => (used ? { engines, capabilities: [...capabilities.values()], similar, family, trustedPublisher: trusted, remoteTools: [...remote] } : { family });
