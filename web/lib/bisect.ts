/** Turns the bisect event stream into what the page shows. */

export type Commit = { sha: string; message: string };

export type Noise = {
  good_mean: number;
  good_std: number;
  bad_mean: number;
  drop: number;
  drop_ci: [number, number];
  p_value: number;
  is_real: boolean;
};

export type Report = {
  status: "culprit_found" | "within_noise" | "budget_exhausted";
  culprit: number | null;
  confidence: number;
  runs_used: number;
};

export type Job = {
  id: string;
  status: "running" | "done" | "failed";
  commits: Commit[];
  report: Report | null;
  error: string | null;
};

export type BisectEvent = { seq: number } & (
  | { event: "run_completed"; data: { commit: number; score: number; runs_used: number } }
  | { event: "noise_measured"; data: Noise }
  | { event: "commit_testing"; data: { commit: number } }
  | { event: "posterior_updated"; data: { commit: number; verdict: string; posterior: number[] } }
  | { event: "culprit_found" | "budget_exhausted"; data: { commit: number; confidence: number } }
  | { event: "closed"; data: Job }
);

/** A finished bisect saved by `noisebisect record`. */
export type Recording = { job: Job; events: BisectEvent[] };

/** Milliseconds to wait before showing an event in a replay. */
export function replayDelay(event: BisectEvent["event"]): number {
  return { run_completed: 550, noise_measured: 900, commit_testing: 1100, posterior_updated: 700 }[event as string] ?? 900;
}

export type View = {
  commits: Commit[];
  /** One value per commit. The first commit is known good, so it stays at 0. */
  suspicion: number[];
  scores: number[][];
  testing: number | null;
  noise: Noise | null;
  runsUsed: number;
  log: string[];
  job: Job | null;
  lastSeq: number;
};

export function initialView(commits: Commit[]): View {
  return {
    commits,
    suspicion: commits.map((_, i) => (i === 0 ? 0 : 1 / (commits.length - 1))),
    scores: commits.map(() => []),
    testing: null,
    noise: null,
    runsUsed: 0,
    log: [],
    job: null,
    lastSeq: -1,
  };
}

export function percent(x: number, digits = 0): string {
  return `${(x * 100).toFixed(digits)}%`;
}

export function applyEvent(view: View, e: BisectEvent): View {
  if (e.seq <= view.lastSeq) return view; // the server replays every event after a reconnect
  const next = { ...view, lastSeq: e.seq };
  const name = (i: number) => view.commits[i].sha.slice(0, 7);
  switch (e.event) {
    case "run_completed":
      next.runsUsed = e.data.runs_used;
      next.scores = view.scores.map((s, i) => (i === e.data.commit ? [...s, e.data.score] : s));
      return next;
    case "noise_measured":
      next.noise = e.data;
      next.log = [
        ...view.log,
        `Drop of ${(e.data.drop * 100).toFixed(1)} points, p = ${e.data.p_value.toFixed(4)}: ` +
          (e.data.is_real ? "real regression" : "within noise"),
      ];
      return next;
    case "commit_testing":
      next.testing = e.data.commit;
      return next;
    case "posterior_updated": {
      const top = Math.max(...e.data.posterior);
      next.testing = null;
      next.suspicion = [0, ...e.data.posterior];
      next.log = [
        ...view.log,
        `${name(e.data.commit)} judged ${e.data.verdict}. Top suspect at ${percent(top)}`,
      ];
      return next;
    }
    case "closed":
      next.testing = null;
      next.job = e.data;
      return next;
    default:
      return next; // the final report arrives with "closed"
  }
}
