"use client";

import { Bars, Plot } from "../../components/charts";
import { Loading, Skeleton } from "../../components/ui/skeleton";
import { useApi, type Benchmarks, type ModelReport } from "../../lib/api";
import { percent } from "../../lib/bisect";

const SHARE = [0, 0.25, 0.5, 0.75, 1].map((at) => ({ at, text: percent(at) }));

function Bench({ b }: { b: Benchmarks }) {
  const floor = Math.floor(Math.min(...b.commit_means) * 10) / 10;
  const ceiling = Math.ceil(Math.max(...b.commit_means) * 10) / 10;
  return (
    <>
      <p className="muted">
        {b.rows[0].trials} simulated bisects per method. Each one draws scores from {b.runs_per_commit} real
        eval runs per commit.
      </p>
      <div className="grid2">
        <section className="card">
          <h3>How often the right commit was found</h3>
          <Bars rows={b.rows.map((r) => ({ label: r.method, value: r.accuracy, text: percent(r.accuracy) }))} />
        </section>
        <section className="card">
          <h3>Average eval runs needed</h3>
          <Bars rows={b.rows.map((r) => ({ label: r.method, value: r.mean_runs, text: r.mean_runs.toFixed(0) }))} />
        </section>
      </div>
      <section className="card">
        <h3>Mean eval score per commit</h3>
        <p className="muted">The red dot is the commit with the hidden regression. The rest of the movement is noise or small changes.</p>
        <Plot
          title="Mean eval score of each commit"
          points={b.commit_means.map((y, x) => ({ x, y, label: `Commit ${x + 1}: ${percent(y, 1)}${x === b.culprit ? " (culprit)" : ""}` }))}
          xLabel="Commit number" yLabel="Mean score"
          xTicks={[0, 9, 19, 29].filter((i) => i < b.commit_means.length).map((at) => ({ at, text: String(at + 1) }))}
          y={[floor, ceiling]} highlight={b.culprit}
        />
      </section>
    </>
  );
}

function Model({ m }: { m: ModelReport }) {
  const best = m.models[m.chosen].unseen_mutation_type;
  const [[tn, fp], [fn, tp]] = m.confusion;
  return (
    <>
      <p className="muted">
        Proof of concept, trained on {best.n} changes to one demo agent. These scores are for kinds of change the model did not see in training.
      </p>
      <section className="tiles">
        <div className="card"><strong>{best.roc_auc.toFixed(2)}</strong><span>ROC-AUC (0.5 is guessing)</span></div>
        <div className="card"><strong>{best.pr_auc.toFixed(2)}</strong><span>PR-AUC ({best.base_rate.toFixed(2)} is guessing)</span></div>
        <div className="card"><strong>{best.brier.toFixed(2)}</strong><span>Brier score (lower is better)</span></div>
        <div className="card"><strong>{m.real ? m.real.roc_auc.toFixed(2) : "—"}</strong><span>ROC-AUC on real changes{m.real ? ` (${m.real.n})` : ", not yet measured"}</span></div>
      </section>
      <div className="grid2">
        <section className="card">
          <h3>Precision and recall</h3>
          <p className="muted">Precision: how many flagged changes are truly bad. Recall: how many bad changes get flagged.</p>
          <Plot
            title="Precision against recall" line
            points={m.pr_curve.map((p) => ({ x: p.recall, y: p.precision, label: `Recall ${percent(p.recall)}, precision ${percent(p.precision)}` }))}
            xLabel="Recall" yLabel="Precision" xTicks={SHARE} y={[0, 1]}
            reference={{ from: [0, best.base_rate], to: [1, best.base_rate], text: `Guessing ${percent(best.base_rate)}` }}
          />
        </section>
        <section className="card">
          <h3>Calibration</h3>
          <p className="muted">When the model says 70%, about 70% should turn out bad. Closer to the dashed line is better.</p>
          <Plot
            title="Predicted risk against actual share of regressions"
            points={m.calibration.map((p) => ({ x: p.predicted, y: p.actual, label: `Predicted ${percent(p.predicted)}, actual ${percent(p.actual)}` }))}
            xLabel="Predicted risk" yLabel="Actual share" xTicks={SHARE} y={[0, 1]}
            reference={{ from: [0, 0], to: [1, 1], text: "Perfect" }}
          />
        </section>
      </div>
      <section className="card">
        <h3>Hits and misses at a 50% cut-off</h3>
        <table>
          <thead><tr><th></th><th>Flagged</th><th>Not flagged</th></tr></thead>
          <tbody>
            <tr><th>Really a regression</th><td>{tp}</td><td>{fn}</td></tr>
            <tr><th>Really fine</th><td>{fp}</td><td>{tn}</td></tr>
          </tbody>
        </table>
      </section>
    </>
  );
}

function Placeholder({ label }: { label: string }) {
  return (
    <Loading label={label} className="grid gap-4 sm:grid-cols-2">
      <Skeleton className="h-64 rounded-2xl" />
      <Skeleton className="h-64 rounded-2xl" />
      <Skeleton className="h-80 rounded-2xl sm:col-span-2" />
    </Loading>
  );
}

export default function Results() {
  const bench = useApi<Benchmarks>("/api/benchmarks");
  const model = useApi<ModelReport>("/api/model/metrics");
  return (
    <>
      <h1>Results</h1>
      <h2>Bisect benchmark</h2>
      {bench.data ? <Bench b={bench.data} /> : bench.error ? <p>{bench.error}</p> : <Placeholder label="Loading the benchmark" />}
      <h2>Risk model</h2>
      {model.data ? <Model m={model.data} /> : model.error ? <p>{model.error}</p> : <Placeholder label="Loading the model scores" />}
    </>
  );
}
