import assert from "node:assert/strict";
import { test } from "node:test";
import { noiseSummary } from "./noise.ts";

test("measures the noise band and counts lucky runs of the guilty commit", () => {
  const s = noiseSummary([0.7, 0.8, 0.9], [0.5, 0.85, 0.8 - 1e-6]);
  assert.ok(Math.abs(s.mean - 0.8) < 1e-9);
  assert.ok(Math.abs(s.std - 0.1) < 1e-9);
  assert.equal(s.lucky, 1);
});
