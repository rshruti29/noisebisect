import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ENDS_AT, windowAt } from "./search.ts";

const saved = JSON.parse(readFileSync(new URL("../public/demo/benchmarks.json", import.meta.url), "utf8")) as { commit_means: number[]; culprit: number };

test("the search starts with every commit and ends on the measured culprit", () => {
  assert.deepEqual(windowAt(0), [0, saved.commit_means.length - 1]);
  assert.deepEqual(windowAt(ENDS_AT), [saved.culprit, saved.culprit]);
});

test("the search never drops the culprit and only narrows", () => {
  let [lo, hi] = windowAt(0);
  for (let t = 0; t <= ENDS_AT; t += 0.1) {
    const [a, b] = windowAt(t);
    assert.ok(a >= lo && b <= hi && a <= saved.culprit && b >= saved.culprit);
    [lo, hi] = [a, b];
  }
});
