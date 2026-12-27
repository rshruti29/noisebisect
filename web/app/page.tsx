"use client";

import Link from "next/link";
import { useState } from "react";
import { Architecture, HowItWorks, Magnetic, NoiseChart } from "../components/landing";
import { Timeline3D } from "../components/timeline3d";
import { useApi, type Benchmarks, type ModelReport, type Review } from "../lib/api";
import { percent } from "../lib/bisect";
import "./landing.css";

const GITHUB = "https://github.com/rshruti29/noisebisect";
const HEADLINE = "Catch AI regressions before your users do.";
const STACK = ["Python", "FastAPI", "WebSockets", "scikit-learn", "XGBoost", "LangGraph", "MLflow", "Ollama", "Redis", "SQLite", "Next.js", "React", "TypeScript", "GitHub Actions"];

export default function Home() {
  const [paused, setPaused] = useState(false);
  const benchmarks = useApi<Benchmarks>("/api/benchmarks");
  const bench = benchmarks.data;
  const model = useApi<ModelReport>("/api/model/metrics").data;
  const reviews = useApi<Review[]>("/api/prs").data;
  const ours = bench?.rows.find((r) => r.method === "noisebisect");
  const git = bench?.rows.find((r) => r.method.startsWith("git bisect"));
  const all = bench?.rows.find((r) => r.method === "every commit x20");
  const numbers = [
    { label: `Culprit found${git ? `, against ${percent(git.accuracy)} for git bisect` : ""}`, value: ours && percent(ours.accuracy) },
    { label: "Eval runs saved vs running every commit 20 times", value: ours && all && percent(1 - ours.mean_runs / all.mean_runs) },
    { label: "Risk model ROC-AUC, unseen change types (0.5 is guessing)", value: model?.models[model.chosen].unseen_mutation_type.roc_auc.toFixed(2) },
    { label: "Reviews with a verified fix", value: reviews?.length ? `${reviews.filter((r) => r.fix).length} of ${reviews.length}` : undefined },
  ];
  return (
    <div className={paused ? "landing paused" : "landing"}>
      <section className="opening">
        <Timeline3D paused={paused} />
        <div className="wrap">
          <h1>
            {HEADLINE.split(" ").map((word, i) => (
              <span key={i}><span className="word" style={{ animationDelay: `${i * 60}ms` }}>{word}</span> </span>
            ))}
          </h1>
          <p>
            AI agents score differently on every run, so one unlucky run sends <code>git bisect</code> to the
            wrong commit. NoiseBisect predicts risky changes, then measures the noise to find the guilty one.
          </p>
          <div className="actions">
            <Magnetic><Link className="button" href="/bisect?job=replay">Watch the demo</Link></Magnetic>
            <Magnetic><a className="button ghost" href={GITHUB}>GitHub</a></Magnetic>
          </div>
        </div>
        <button type="button" className="pause" onClick={() => setPaused(!paused)}>
          {paused ? "Play motion" : "Pause motion"}
        </button>
      </section>

      <section className="wrap split">
        <div className="reveal">
          <h2>One run can lie to you</h2>
          <p>
            Same code, same tests, different score. These are real runs of the demo agent on both sides of a
            hidden regression.
          </p>
        </div>
        <div className="glass chart reveal">
          {bench?.noise_scores
            ? <NoiseChart scores={bench.noise_scores} />
            : <p className="muted">{benchmarks.error || (bench ? "Not yet measured. Run: noisebisect bench" : "Loading…")}</p>}
        </div>
      </section>

      <section className="wrap">
        <h2 className="reveal">Predict, bisect, fix</h2>
        <HowItWorks review={reviews?.find((r) => r.fix) ?? reviews?.[0]} />
      </section>

      <section className="wrap">
        <h2 className="reveal">What it measured</h2>
        <dl className="numbers glass reveal">
          {numbers.map((n, i) => <div key={i}><dt>{n.label}</dt><dd>{n.value ?? "—"}</dd></div>)}
        </dl>
        <p className="muted">
          Measured on one demo agent with 30 commits. A dash means not measured, or the API is not running. <Link href="/model">See all results</Link>
        </p>
      </section>

      <section className="wrap">
        <h2 className="reveal">How the parts connect</h2>
        <div className="reveal"><Architecture /></div>
      </section>

      <section className="marquee" aria-label="Built with">
        {[false, true].map((copy) => (
          <ul key={String(copy)} aria-hidden={copy}>{STACK.map((s) => <li key={s}>{s}</li>)}</ul>
        ))}
      </section>

      <footer className="wrap">
        <span>NoiseBisect</span>
        <nav aria-label="Footer">
          <Link href="/bisect">Live bisect</Link>
          <Link href="/reviews">Reviews</Link>
          <Link href="/model">Results</Link>
          <a href={GITHUB}>GitHub</a>
        </nav>
      </footer>
    </div>
  );
}
