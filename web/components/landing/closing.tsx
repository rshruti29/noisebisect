"use client";

import { ChatText, CheckCircle, GithubLogo, HandPalm, Pulse } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import Link from "next/link";
import { useState } from "react";
import type { Benchmarks, ModelReport } from "../../lib/api";
import { percent } from "../../lib/bisect";
import { onView, rise, stagger } from "../../lib/motion";
import { cn } from "../../lib/utils";
import story from "../../public/story.json";
import { Skeleton } from "../ui/skeleton";
import { Head, Lede } from "./head";
import { WatchBisect } from "./hero";

const { guard } = story;

const PERKS = [
  { icon: Pulse, title: "Runs on every pull request", text: "A GitHub Action scores the changed prompt, tool and config files." },
  { icon: ChatText, title: "Says why", text: "Each file gets a risk and a reason in plain words." },
  { icon: HandPalm, title: "Never blocks a merge", text: "It comments. You decide." },
  { icon: CheckCircle, title: "Checks its own fixes", text: "A fix is suggested only if real evals confirm it." },
];

/** The guard's comment is copied from pull request 2 of this repository. */
export function Protection() {
  return (
    <section id="features" className="chapter duo">
      <Lede
        title="Hear about a risky change while it is still a pull request"
        foot={(
          <motion.ul {...onView} variants={stagger} className="perks">
            {PERKS.map(({ icon: Icon, title, text }) => (
              <motion.li key={title} variants={rise}><Icon aria-hidden size={24} className="text-ink" /><div><b>{title}</b>{text}</div></motion.li>
            ))}
          </motion.ul>
        )}
      />
        <motion.article {...onView} variants={rise} className="panel comment">
          <header><GithubLogo aria-hidden size={20} /><b>{guard.author}</b> commented on pull request 2</header>
          <p className="comment-risk"><strong className="num">{guard.highest}</strong> highest regression risk</p>
          <ul>
            {guard.files.map((f) => (
              <li key={f.path}><code>{f.path}</code><b>{f.risk}</b><span>{f.why}</span></li>
            ))}
          </ul>
          <p className="muted">{guard.note}</p>
          <p><a href={guard.url}>See the comment on GitHub</a></p>
        </motion.article>
    </section>
  );
}

type EvidenceProps = { bench: Benchmarks | null; model: ModelReport | null; benchError: string; modelError: string };

/** Accuracy next to its price: every square is one eval run. */
export function Evidence({ bench, model, benchError, modelError }: EvidenceProps) {
  const methods = [
    { method: "git bisect (1 run)", name: "git bisect", ours: false },
    { method: "noisebisect", name: "NoiseBisect", ours: true },
    { method: "every commit x20", name: "Every commit, 20 times", ours: false },
  ].flatMap((m) => bench?.rows.filter((r) => r.method === m.method).map((r) => ({ ...m, ...r })) ?? []);
  const best = model?.models[model.chosen].unseen_mutation_type;
  const scores = best && [
    { name: "ROC AUC, new kinds of change", value: best.roc_auc, hint: "0.5 is guessing" },
    ...(model.real ? [{ name: "ROC AUC, real commits", value: model.real.roc_auc, hint: `${model.real.n} commits, no skill shown` }] : []),
    { name: "PR AUC", value: best.pr_auc, hint: `${best.base_rate.toFixed(2)} is guessing` },
    { name: "Brier score", value: best.brier, hint: "Lower is better" },
  ];
  return (
    <section className="chapter duo flip">
      <div className="tile">
      <Head title="Right more often, and open about the price">
        {bench
          ? `${bench.rows[0].trials} simulated searches per method, drawn from ${bench.runs_per_commit} real runs of each commit of one demo agent. One square is one eval run.`
          : "Each method searched the same demo history. One square is one eval run."}
      </Head>
      {benchError && <p className="note">{benchError}</p>}
      {!bench && !benchError && <Skeleton className="h-64 w-full rounded-2xl" />}
      <motion.ul {...onView} variants={stagger} className="duel" key={methods.length}>
        {methods.map((m) => (
          <motion.li key={m.method} variants={rise} className={m.ours ? "ours" : ""}>
            <div>
              <h3>{m.name}</h3>
              <p><strong className="num">{percent(m.accuracy)}</strong> right</p>
            </div>
            <div className="grid content-end gap-3">
              <div className="squares" aria-hidden="true">{Array.from({ length: Math.round(m.mean_runs) }, (_, i) => <i key={i} />)}</div>
              <p className="muted">{m.mean_runs.toFixed(0)} eval runs on average</p>
            </div>
          </motion.li>
        ))}
      </motion.ul>
      </div>
      <div className="tile deep lede">
        <Head title="The risk model is still weak, and we publish that too">
          It learned from one small agent. On real commits from other projects it did no better than guessing, so the
          search never depends on it.
        </Head>
        {scores ? (
          <dl className="facts">
            {scores.map((s) => <div key={s.name}><dt>{s.name}. {s.hint}.</dt><dd className="num">{s.value.toFixed(2)}</dd></div>)}
          </dl>
        ) : modelError ? <p className="note">{modelError}</p> : <Skeleton className="h-24 w-full" />}
        <Link className="btn quiet self-start" href="/model">See every chart</Link>
      </div>
    </section>
  );
}

/** `uses` follows the architecture diagram in the README. */
const LAYERS: { title: string; parts: { name: string; text: string; uses: string[] }[] }[] = [
  {
    title: "Where you start",
    parts: [
      { name: "Website", text: "Next.js", uses: ["API"] },
      { name: "Command line", text: "noisebisect", uses: ["Risk model", "Bisect engine", "Fix bot"] },
      { name: "GitHub Action", text: "Comments on pull requests", uses: ["Risk model"] },
    ],
  },
  {
    title: "What decides",
    parts: [
      { name: "API", text: "FastAPI, WebSocket", uses: ["Risk model", "Bisect engine", "SQLite"] },
      { name: "Bisect engine", text: "Sequential test, probability", uses: ["Eval runner"] },
      { name: "Fix bot", text: "LangGraph", uses: ["Risk model", "Eval runner", "Language model"] },
    ],
  },
  {
    title: "What measures",
    parts: [
      { name: "Risk model", text: "scikit-learn, XGBoost", uses: [] },
      { name: "Eval runner", text: "Repeats, budgets", uses: ["Result cache", "Language model"] },
      { name: "Language model", text: "Ollama", uses: [] },
    ],
  },
  {
    title: "What remembers",
    parts: [
      { name: "Result cache", text: "Disk, Redis", uses: [] },
      { name: "SQLite", text: "Jobs and reviews", uses: [] },
    ],
  },
];

export function Architecture() {
  const [active, setActive] = useState("");
  const uses = LAYERS.flatMap((l) => l.parts).find((p) => p.name === active)?.uses ?? [];
  return (
    <section id="technology" className="chapter"><div className="tile">
      <Head className="wide-head" title="Small parts that each do one job">
        Four layers, from the place you start to the place results are kept. Point at a part, or tap it, to see what it
        relies on.
      </Head>
      <motion.div {...onView} variants={stagger} className="parts" onPointerLeave={() => setActive("")}>
        {LAYERS.map((l) => (
          <motion.div key={l.title} variants={rise}>
            <h3>{l.title}</h3>
            <ul>
              {l.parts.map((p) => {
                const on = p.name === active || uses.includes(p.name);
                return (
                  <li key={p.name} onPointerEnter={() => setActive(p.name)} className={cn(active && (on ? "lit" : "dim"))}>
                    <b>{p.name}</b><span>{p.text}</span>
                    {p.uses.length > 0 && <span className="sr-only">Relies on {p.uses.join(", ")}</span>}
                  </li>
                );
              })}
            </ul>
          </motion.div>
        ))}
      </motion.div>
    </div></section>
  );
}

export function FinalCall() {
  return (
    <section className="chapter final"><div className="tile deep">
      <Head title="Stop guessing which change broke your agent">
        See the search run on a real history. No signup, nothing to install.
      </Head>
      <WatchBisect />
    </div></section>
  );
}
