import assert from "node:assert/strict";
import { best, budget } from "./src/providers.ts";
const c = {
  engine: true,
  google: true,
  region: true,
  local: true,
  aerial: true,
};
assert.equal(best(c, true), "Photorealistic");
assert.equal(best(c, false), "Local tiles");
assert.equal(best(c, true, ["Photorealistic"]), "Local tiles");
assert.equal(best({ ...c, local: false }, false), "Satellite");
assert.equal(
  best({ ...c, local: false, aerial: false }, false),
  "Regional satellite",
);
assert.equal(
  best({ ...c, engine: false, aerial: false }, true),
  "Architecture",
);
assert.equal(
  best(c, false, ["Local tiles", "Satellite", "Regional satellite"]),
  "Architecture",
);
assert.ok(budget(2).mb < 512);
console.log("8 provider checks passed");
