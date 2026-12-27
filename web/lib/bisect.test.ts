import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { applyEvent, initialView, replayDelay, type BisectEvent, type Recording } from "./bisect.ts";

const commits = ["aaaaaaaa", "bbbbbbbb", "cccccccc"].map((sha) => ({ sha, message: "m" }));

test("starts with equal suspicion on every commit after the good one", () => {
  assert.deepEqual(initialView(commits).suspicion, [0, 0.5, 0.5]);
});

test("moves suspicion and shifts it past the known-good commit", () => {
  const events: BisectEvent[] = [
    { seq: 0, event: "commit_testing", data: { commit: 1 } },
    { seq: 1, event: "run_completed", data: { commit: 1, score: 0.7, runs_used: 1 } },
    { seq: 2, event: "posterior_updated", data: { commit: 1, verdict: "good", posterior: [0.1, 0.9] } },
  ];
  const view = events.reduce(applyEvent, initialView(commits));
  assert.deepEqual(view.suspicion, [0, 0.1, 0.9]);
  assert.deepEqual(view.scores, [[], [0.7], []]);
  assert.equal(view.testing, null);
  assert.match(view.log[0], /bbbbbbb judged good\. Top suspect at 90%/);
});

test("ignores events replayed after a reconnect", () => {
  const run: BisectEvent = { seq: 0, event: "run_completed", data: { commit: 0, score: 1, runs_used: 1 } };
  const once = applyEvent(initialView(commits), run);
  assert.equal(applyEvent(once, run), once);
});

test("the saved recording replays to its own result in about half a minute", () => {
  const file = new URL("../public/replay.json", import.meta.url);
  const { job, events } = JSON.parse(readFileSync(file, "utf8")) as Recording;
  const view = events.reduce(applyEvent, initialView(job.commits));
  assert.equal(view.runsUsed, job.report?.runs_used);
  assert.equal(view.suspicion.indexOf(Math.max(...view.suspicion)), job.report?.culprit);
  const seconds = events.reduce((sum, e) => sum + replayDelay(e.event), 0) / 1000;
  assert.ok(seconds > 20 && seconds < 60, `${seconds} s`);
});
