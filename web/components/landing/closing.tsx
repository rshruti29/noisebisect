"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Benchmarks, ModelReport } from "../../lib/api";
import { percent } from "../../lib/bisect";
import { GITHUB } from "../../lib/links";
import { onView, rise, stagger } from "../../lib/motion";
import story from "../../public/story.json";
import { GitHubMark } from "../brand";
import { Loading, Skeleton } from "../ui/skeleton";

const { guard } = story;

/** The guard's comment is copied from pull request 2 of this repository. */
export function Protection() {
  return (
    <section id="features" className="chapter protect">
      <motion.div {...onView} variants={stagger} className="protect-left">
        <motion.h2 variants={rise}>Catch risky changes before they reach production.</motion.h2>
        <motion.ul variants={rise}>
          <li><b>Runs on every pull request.</b> A GitHub Action scores the changed prompt, tool and config files.</li>
          <li><b>Says why.</b> Each file gets a risk and a reason in plain words.</li>
          <li><b>Never blocks a merge.</b> It comments. You decide.</li>
          <li><b>Checks its own fixes.</b> Run <code>noisebisect review</code> and a fix is suggested only if real evals confirm it.</li>
        </motion.ul>
      </motion.div>
      <div className="protect-right">
        <motion.article {...onView} variants={rise} className="panel comment">
          <header><GitHubMark /><b>{guard.author}</b> commented on pull request 2</header>
          <p className="comment-risk"><strong className="num">{guard.highest}</strong> highest regression risk</p>
          <ul>
            {guard.files.map((f) => (
              <li key={f.path}><code>{f.path}</code><b>{f.risk}</b><span>{f.why}</span></li>
            ))}
          </ul>
          <p>{guard.note}</p>
          <a href={guard.url}>See the comment on GitHub</a>
        </motion.article>
      </div>
    </section>
  );
}

function Value({ ready, className, children }: { ready: boolean; className?: string; children: ReactNode }) {
  return ready ? <>{children}</> : <Skeleton className={className ?? "h-10 w-24"} />;
}

type EvidenceProps = { bench: Benchmarks | null; model: ModelReport | null; benchError: string; modelError: string };

/** Type size and line length both follow the measured numbers. */
export function Evidence({ bench, model, benchError, modelError }: EvidenceProps) {
  const row = (name: string) => bench?.rows.find((r) => r.method.startsWith(name));
  const ours = bench?.rows.find((r) => r.method === "noisebisect");
  const git = row("git bisect");
  const every = row("every commit");
  const best = model?.models[model.chosen].unseen_mutation_type;
  const longest = Math.max(1, ...[ours, git, every].map((r) => r?.mean_runs ?? 0));
  const dash = (x?: number) => (x == null ? "—" : x.toFixed(2));
  const scores = [
    { name: "ROC-AUC, new kinds of change", value: dash(best?.roc_auc), hint: "0.5 is guessing" },
    { name: "ROC-AUC, real commits", value: dash(model?.real?.roc_auc), hint: model?.real ? `${model.real.n} commits, no better than guessing` : "Not yet measured" },
    { name: "PR-AUC", value: dash(best?.pr_auc), hint: best ? `${best.base_rate.toFixed(2)} is guessing` : "" },
    { name: "Brier score", value: dash(best?.brier), hint: "lower is better" },
    { name: "Feature importance", value: "—", hint: "Not yet measured" },
  ];
  return (
    <section className="chapter">
      <motion.h2 {...onView} variants={rise} className="head">Built on measurable evidence, not assumptions.</motion.h2>
      <div className="proof reveal">
      <div className="panel duel">
        {[{ r: ours, who: "NoiseBisect finds the guilty commit" }, { r: git, who: "git bisect finds it" }].map(({ r, who }, i) => (
          <div key={who} className={i ? "" : "winner"}>
            <Value ready={!!bench || !!benchError} className="h-9 w-20">
              <strong className="num">{r ? percent(r.accuracy) : "—"}</strong>
            </Value>
            <span>{who}</span>
          </div>
        ))}
      </div>
      {!bench && (benchError ? <p className="note">{benchError}</p> : <Skeleton className="h-56 w-full rounded-2xl" />)}
      {bench && (
        <div className="panel cost">
          <h3>What it costs, in eval runs</h3>
          {[{ r: git, name: "git bisect" }, { r: ours, name: "NoiseBisect" }, { r: every, name: "Every commit, 20 times" }].map(({ r, name }) => r && (
            <div key={name} className={r === ours ? "ours" : ""}>
              <span>{name}</span>
              <motion.i initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 0.9 }} style={{ width: `${(r.mean_runs / longest) * 100}%` }} />
              <b>{r.mean_runs.toFixed(0)}</b>
            </div>
          ))}
          <p>{bench.rows[0].trials} simulated bisects per method, drawn from {bench.runs_per_commit} real runs of each commit of one demo agent.</p>
        </div>
      )}
      </div>
      <div className="panel scores reveal">
        <h3>The risk model is still weak, and we publish that too</h3>
        <dl className="stats two-line">
          {scores.map((s) => (
            <div key={s.name}>
              <dt>{s.name}</dt>
              <dd className="num"><Value ready={!!model || !!modelError || s.value !== "—"}>{s.value}</Value></dd>
              <dd className="hint">{s.hint}</dd>
            </div>
          ))}
        </dl>
        {modelError && <p className="note">{modelError}</p>}
        <Link className="btn btn-line" href="/model">See calibration and every chart</Link>
      </div>
    </section>
  );
}

const PARTS = [
  { x: 40, y: 90, name: "Website", text: "Next.js" },
  { x: 40, y: 290, name: "Command line", text: "noisebisect" },
  { x: 40, y: 490, name: "GitHub Action", text: "comments on PRs" },
  { x: 330, y: 90, name: "API", text: "FastAPI, WebSocket" },
  { x: 330, y: -60, name: "SQLite", text: "jobs, events, reviews" },
  { x: 620, y: 90, name: "Bisect engine", text: "SPRT, probability" },
  { x: 620, y: 290, name: "Fix bot", text: "LangGraph" },
  { x: 620, y: 490, name: "Risk model", text: "scikit-learn, XGBoost" },
  { x: 910, y: 190, name: "Eval runner", text: "repeats, budgets" },
  { x: 910, y: 490, name: "MLflow", text: "optional log" },
  { x: 1180, y: 90, name: "Cache", text: "disk, Redis" },
  { x: 1180, y: 290, name: "Language model", text: "Ollama" },
];
/** Orthogonal wires between the parts, in the same units as PARTS. */
const WIRES = [
  "M210 110H320", "M340 80V-10", "M500 110H610", "M560 110V510H610", "M210 310H610", "M530 310V130H610", "M270 310V510",
  "M210 510H610", "M640 340V480", "M800 110H860V210H900", "M740 310H860V210", "M1080 210H1130V110H1170", "M1130 210V310H1170", "M800 510H900",
];

export function Architecture() {
  return (
    <section id="technology" className="chapter">
      <motion.h2 {...onView} variants={rise} className="head">An engineering system built for intelligent regression detection.</motion.h2>
      <svg viewBox="0 -70 1400 620" className="plan reveal" role="img" aria-label="The website talks to the API. The API, the command line and the GitHub Action use the risk model. The API and the command line also use the bisect engine. The bisect engine and the fix bot use the eval runner, which uses the cache and the language model. The API stores its data in SQLite.">
        {WIRES.map((d) => <g key={d}><path className="wire" d={d} /><path className="pulse" d={d} pathLength="100" /></g>)}
        {PARTS.map((p) => (
          <g key={p.name} transform={`translate(${p.x} ${p.y})`}>
            <rect x="-10" y="-8" width="182" height="56" rx="8" className="node" />
            <text className="part" y="16">{p.name}</text>
            <text className="tech" y="38">{p.text}</text>
          </g>
        ))}
      </svg>
      <ul className="plan-list">{PARTS.map((p) => <li key={p.name}><b>{p.name}</b><span>{p.text}</span></li>)}</ul>
    </section>
  );
}

export function FinalCall() {
  return (
    <section className="chapter final">
      <motion.h2 {...onView} variants={rise}>Stop guessing which AI change broke production.</motion.h2>
      <motion.div {...onView} variants={rise}>
        <p>Predict risky changes, find the culprit and verify the fix.</p>
        <div className="actions">
          <Link className="btn btn-peach" href="/bisect?job=replay">Explore the demo</Link>
          <a className="btn btn-line" href={GITHUB}><GitHubMark />View the GitHub repository</a>
        </div>
      </motion.div>
    </section>
  );
}
