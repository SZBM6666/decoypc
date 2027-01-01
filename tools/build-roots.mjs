import { X509Certificate } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const [list] = process.argv.slice(2);
if (!list) throw new Error("Usage: node tools/build-roots.mjs <json list of { der } root certificates>");
const NOT_FOR_CODE = /Time ?stamping|Mobile Root|Microsoft Root Authority|TLS|Server Authentication|LIABILITY/i;
const roots = [];
for (const { der } of JSON.parse(readFileSync(list, "utf8").replace(/^\ufeff/, ""))) {
  const certificate = new X509Certificate(Buffer.from(der, "base64"));
  if (NOT_FOR_CODE.test(certificate.subject) || !certificate.ca || !certificate.verify(certificate.publicKey)) continue;
  const name = /^CN=(.*)$/m.exec(certificate.subject)?.[1] ?? /^OU=(.*)$/m.exec(certificate.subject)[1];
  roots.push([name, certificate.publicKey.export({ type: "spki", format: "der" }).toString("base64")]);
}
writeFileSync(new URL("../core/engine/data/roots.js", import.meta.url), `export const ROOTS = ${JSON.stringify(roots)};\n`);
console.log(roots.length, "roots");
