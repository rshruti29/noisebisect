"use client";

import { Bars, Plot } from "../../components/charts";
import { Page } from "../../components/page";
import { Loading, Skeleton } from "../../components/ui/skeleton";
import { useApi, type Benchmarks, type ModelReport } from "../../lib/api";
import { percent } from "../../lib/bisect";

const SHARE = [0, 0.25, 0.5, 0.75, 1].map((at) => ({ at, text: percent(at) }));

function Bench({ b }: { b: Benchmarks }) {
  const floor = Math.floor(Math.min(...b.commit_means) * 10) / 10;
  const ceiling = Math.ceil(Math.max(...b.commit_means) * 10) / 10;
  return (
    <>
      <section className="chapter tan">
        <h2>Bisect benchmark</h2>
        <p className="muted mt-6!">
          {b.rows[0].trials} simulated bisects per method. Each one draws scores from {b.runs_per_commit} real
          eval runs per commit.
        </p>
        <div className="split">
          <section>
            <h3>How often the right commit was found</h3>
            <Bars rows={b.rows.map((r) => ({ label: r.method, value: r.accuracy, text: percent(r.accuracy) }))} />
          </section>
          <section>
            <h3>Average eval runs needed</h3>
            <Bars rows={b.rows.map((r) => ({ label: r.method, value: r.mean_runs, text: r.mean_runs.toFixed(0) }))} />
          </section>
        </div>
      </section>
      <section className="chapter mint wide">
        <div>
          <h2>Mean eval score per commit</h2>
          <p className="muted">The red dot is the commit with the hidden regression. The rest of the movement is noise or small changes.</p>
        </div>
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
      <p className="muted mt-6!">
        Proof of concept, trained on {best.n} changes to one demo agent. These scores are for kinds of change the model did not see in training.
      </p>
      <div className="scores"><dl>
        <div><dt>ROC-AUC</dt><dd>{best.roc_auc.toFixed(2)}</dd><dd className="hint">0.5 is guessing</dd></div>
        <div><dt>PR-AUC</dt><dd>{best.pr_auc.toFixed(2)}</dd><dd className="hint">{best.base_rate.toFixed(2)} is guessing</dd></div>
        <div><dt>Brier score</dt><dd>{best.brier.toFixed(2)}</dd><dd className="hint">lower is better</dd></div>
        <div><dt>ROC-AUC on real changes</dt><dd>{m.real ? m.real.roc_auc.toFixed(2) : "—"}</dd><dd className="hint">{m.real ? `${m.real.n} changes, 0.5 is guessing` : "not yet measured"}</dd></div>
      </dl></div>
      <div className="split">
        <section>
          <h3>Precision and recall</h3>
          <p className="muted">Precision: how many flagged changes are truly bad. Recall: how many bad changes get flagged.</p>
          <Plot
            title="Precision against recall" line
            points={m.pr_curve.map((p) => ({ x: p.recall, y: p.precision, label: `Recall ${percent(p.recall)}, precision ${percent(p.precision)}` }))}
            xLabel="Recall" yLabel="Precision" xTicks={SHARE} y={[0, 1]}
            reference={{ from: [0, best.base_rate], to: [1, best.base_rate], text: `Guessing ${percent(best.base_rate)}` }}
          />
        </section>
        <section>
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
      <section className="mt-16">
        <h3>Hits and misses at a 50% cut-off</h3>
        <table className="hits">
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
    <Loading label={label} className="mt-10 grid gap-4 sm:grid-cols-2">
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
    <Page>
      <section className="chapter teal page-head">
        <h1>Results</h1>
        <p>How well the bisect and the risk model work so far, weak scores included.</p>
      </section>
      {bench.data ? <Bench b={bench.data} /> : (
        <section className="chapter tan">
          <h2>Bisect benchmark</h2>
          {bench.error ? <p className="mt-6!">{bench.error}</p> : <Placeholder label="Loading the benchmark" />}
        </section>
      )}
      <section className="chapter violet">
        <h2>Risk model</h2>
        {model.data ? <Model m={model.data} /> : model.error ? <p className="mt-6!">{model.error}</p> : <Placeholder label="Loading the model scores" />}
      </section>
    </Page>
  );
}
