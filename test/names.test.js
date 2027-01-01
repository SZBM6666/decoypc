import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = fileURLToPath(new URL("..", import.meta.url));

test("no file name looks like an ad or a tracker to an ad blocker", () => {
  const names = ["core", "sandbox", "vendor", "ai", "web"].flatMap((folder) => readdirSync(join(root, folder), { recursive: true }).map((name) => `${folder}/${name}`.replaceAll("\\", "/")));
  const risky = names.filter((name) => /(?:^|[\/._-])(?:ads?|adverts?|banners?|analytics|beacon|fingerprint(?:s|js)?|pixel|popup|sponsors?|telemetry|track(?:er|ers|ing)?)(?=[\/._-])/i.test(name));
  assert.deepEqual(risky, []);
});
