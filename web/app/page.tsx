"use client";

import Link from "next/link";
import { useApi, type Benchmarks, type ModelReport, type Review } from "../lib/api";
import { percent } from "../lib/bisect";

export default function Home() {
  const bench = useApi<Benchmarks>("/api/benchmarks").data;
  const model = useApi<ModelReport>("/api/model/metrics").data;
  const reviews = useApi<Review[]>("/api/prs").data;
  const ours = bench?.rows.find((r) => r.method === "noisebisect");
  const all = bench?.rows.find((r) => r.method === "every commit x20");
  const numbers = [
    { label: "Culprit found", value: ours && percent(ours.accuracy) },
    { label: "Eval runs saved vs running every commit 20 times", value: ours && all && percent(1 - ours.mean_runs / all.mean_runs) },
    { label: "Risk model ROC-AUC, unseen change types", value: model?.models[model.chosen].unseen_mutation_type.roc_auc.toFixed(2) },
    { label: "Reviews with a verified fix", value: reviews?.length ? `${reviews.filter((r) => r.fix).length} of ${reviews.length}` : undefined },
  ];
  return (
    <>
      <section className="hero">
        <h1>Catch AI regressions before your users do.</h1>
        <p>
          AI agents score differently on every run, so one unlucky run sends <code>git bisect</code> to
          the wrong commit. NoiseBisect measures the noise first, then repeats runs only where it is unsure.
        </p>
        <p><Link className="button" href="/bisect">Watch a live bisect</Link></p>
      </section>
      <section className="tiles" aria-label="Measured results">
        {numbers.map((n) => (
          <div className="card" key={n.label}><strong>{n.value ?? "—"}</strong><span>{n.label}</span></div>
        ))}
      </section>
      <p className="muted">Measured on one demo agent with 30 commits. A dash means not yet measured.</p>
      <ol className="steps">
        <li className="card"><h2>Predict</h2><p>A small model scores each prompt, tool or config change before anything runs.</p></li>
        <li className="card"><h2>Bisect</h2><p>If quality still drops, repeated evals and probability narrow it down to one commit.</p></li>
        <li className="card"><h2>Fix</h2><p>The bot proposes a fix and recommends it only if real eval runs confirm it helps.</p></li>
      </ol>
    </>
  );
}
