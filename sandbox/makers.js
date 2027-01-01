const OWN = "Tried to load its own driver into Windows", CONFIRMED = "Installed a driver, and its maker's signature is confirmed";

const isConfirmed = async (bytes) => {
  try {
    const { readSignatures } = await import("../core/details/signature.js"), { verifySigner } = await import("../core/engine/trust.js");
    return (await readSignatures(bytes)).signatures[0]?.matchesFile === true && (await verifySigner(bytes))?.genuine === true;
  } catch { return false; }
};

export function noteDriver(c, image, detail) {
  const { pc } = c, path = pc.normalize(image.replace(/^"|"$/g, "").replace(/^\\\?\?\\/, "")), driver = pc.lookup(path)?.data?.slice() ?? null;
  pc.log("tamper", OWN, detail, 2);
  (pc.drivers ??= []).push({ detail, driver, program: c.m.libraries.size ? null : c.m.bytes });
}

export async function settleDrivers(pc, confirmed = isConfirmed) {
  const seen = new Map();
  for (const { detail, driver, program } of pc.drivers?.splice(0) ?? []) seen.set(detail, (seen.get(detail) ?? true) && Boolean(driver && program) && await confirmed(program) && await confirmed(driver));
  for (const event of pc.events) if (event.kind === "tamper" && event.title === OWN && seen.get(event.detail)) Object.assign(event, { kind: "process", title: CONFIRMED, severity: 1 });
}
