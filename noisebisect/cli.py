"""`noisebisect` command-line entry point. Commands are added phase by phase."""

import json
import shlex
import statistics
from dataclasses import asdict
from pathlib import Path
from typing import Any

import typer

from noisebisect import __version__
from noisebisect.api.store import Store
from noisebisect.bisect.bench import benchmark
from noisebisect.bisect.engine import BisectConfig, BisectReport
from noisebisect.bisect.engine import bisect as run_bisect
from noisebisect.bisect.gitscore import commit_range, eval_scorer
from noisebisect.bisect.pba import mixed_prior
from noisebisect.config import get_settings
from noisebisect.evalrun import Budget, ResultCache, run_eval
from noisebisect.github.guard import commit_risk, format_comment, score_range
from noisebisect.model.predict import MODEL_PATH
from noisebisect.mutations.labeling import label_mutations, to_row
from noisebisect.mutations.operators import generate

dataset_app = typer.Typer(help="Build the labeled mutation dataset.")
app = typer.Typer(help="NoiseBisect: catch AI regressions before your users do.")


@app.callback()
def main() -> None:
    """Keeps `noisebisect <command>` as a command group (Typer collapses single commands)."""


@app.command()
def version() -> None:
    """Print the installed NoiseBisect version."""
    typer.echo(__version__)


@app.command()
def noise(
    repo: str = typer.Option(".", help="Git repo containing the agent."),
    commit: str = typer.Option("HEAD", help="Commit to measure."),
    runs: int = typer.Option(8, help="How many full eval runs."),
    subdir: str = typer.Option("demo-agent", help="Agent folder inside the repo."),
) -> None:
    """Run the eval suite N times at one commit and print mean ± std of each score."""
    results = run_eval(repo, commit, runs, subdir=subdir)
    typer.echo(f"commit {results[0].commit[:10]}  model {results[0].model}  runs {len(results)}")
    for metric in ("overall", "tool_accuracy", "arg_accuracy", "answer_pass_rate"):
        vals = [getattr(r, metric) for r in results]
        std = statistics.stdev(vals) if len(vals) > 1 else 0.0
        typer.echo(
            f"  {metric:<17} {statistics.mean(vals):.3f} ± {std:.3f}  "
            f"(min {min(vals):.3f}, max {max(vals):.3f})"
        )
    fresh = [r for r in results if not r.cached]
    typer.echo(
        f"  LLM calls this time: {sum(r.llm_calls for r in fresh)}  "
        f"(cached runs: {len(results) - len(fresh)})  "
        f"cost ${sum(r.cost_usd for r in fresh):.2f}"
    )


def _cache() -> ResultCache:
    return ResultCache(Path("artifacts/cache"), get_settings().redis_url)


@app.command()
def bisect(
    good: str = typer.Option(..., help="Known-good commit."),
    bad: str = typer.Option("HEAD", help="Commit that looks worse."),
    repo: str = typer.Option(".", help="Git repo containing the agent."),
    eval_cmd: str = typer.Option("python -m evals.run", "--eval", help="Eval command."),
    subdir: str = typer.Option("", help="Agent folder inside the repo."),
    budget: int = typer.Option(120, help="Most eval runs to spend."),
    delta: float = typer.Option(0.05, help="Smallest drop that matters."),
) -> None:
    """Find the commit that made the agent worse."""
    commits = commit_range(repo, good, bad)
    score = eval_scorer(repo, commits, subdir, shlex.split(eval_cmd), _cache())

    def show(event: str, data: dict[str, Any]) -> None:
        if event == "noise_measured":
            typer.echo(
                f"good {data['good_mean']:.3f} ± {data['good_std']:.3f}, bad "
                f"{data['bad_mean']:.3f}, drop {data['drop'] * 100:.1f} points "
                f"(p = {data['p_value']:.4f})"
            )
        elif event == "posterior_updated":
            c = commits[data["commit"]]
            top = max(data["posterior"])
            typer.echo(f"  {c.sha[:10]} {data['verdict']:<12} top suspect at {top:.0%}")

    report: BisectReport = run_bisect(
        len(commits), score, BisectConfig(budget=budget, delta=delta), emit=show
    )
    if report.culprit is None:
        typer.echo(f"Not a real regression: the drop is within noise ({report.runs_used} runs).")
        return
    c = commits[report.culprit]
    label = "Culprit" if report.status == "culprit_found" else "Budget spent. Best guess"
    typer.echo(
        f"{label}: {c.sha[:10]} {c.message} "
        f"({report.confidence:.0%} confident, {report.runs_used} runs)"
    )


@app.command()
def bench(
    truth: str = typer.Option("demo-agent/GROUND_TRUTH.json", help="Ground-truth file."),
    runs: int = typer.Option(4, help="Real runs per commit to resample from."),
    trials: int = typer.Option(500, help="Simulated bisects per method."),
    prior_weight: float = typer.Option(0.5, help="Share of the prior taken from risk scores."),
) -> None:
    """Compare NoiseBisect with plain git bisect and with running every commit 20 times."""
    t = json.loads(Path(truth).read_text(encoding="utf-8"))
    commits = commit_range(t["history_repo"], t["good_sha"], t["bad_sha"])
    cache = _cache()

    def scores(sha: str, n: int) -> list[float]:
        return [r.overall for r in run_eval(t["history_repo"], sha, n, subdir="", cache=cache)]

    pools = [scores(c.sha, runs) for c in commits]
    prior = None
    if MODEL_PATH.exists():
        risks = [commit_risk(t["history_repo"], c.sha) for c in commits[1:]]
        prior = mixed_prior(risks, prior_weight)
    typer.echo(f"{trials} trials, resampled from {runs} real runs per commit")
    rows = benchmark(pools, t["culprit_index"], trials, prior=prior)
    for row in rows:
        typer.echo(f"  {row.method:<24} accuracy {row.accuracy:.1%}  runs {row.mean_runs:.1f}")
    result = {
        "runs_per_commit": runs,
        "culprit": t["culprit_index"],
        "commit_means": [statistics.mean(p) for p in pools],
        "rows": [asdict(row) for row in rows],
        # 8 runs on each side of the regression, the same number the noise check uses.
        "noise_scores": {
            "good": scores(t["culprit_parent_sha"], 8),
            "culprit": scores(t["culprit_sha"], 8),
        },
    }
    Path("artifacts/benchmarks.json").write_text(json.dumps(result, indent=2), encoding="utf-8")


@app.command()
def record(
    job_id: str = typer.Argument(help="A finished bisect: the ?job= value on the live page."),
    out: str = typer.Option("web/public/replay.json", help="File the website replays."),
    db: str = typer.Option("artifacts/noisebisect.db", help="Database with the bisect."),
) -> None:
    """Save a finished bisect so the website can replay it without the API."""
    store = Store(Path(db))
    job = store.job(job_id)
    if job is None or job["status"] != "done":
        typer.echo("No finished bisect with that id.", err=True)
        raise typer.Exit(1)
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    Path(out).write_text(json.dumps({"job": job, "events": store.events(job_id)}), encoding="utf-8")
    typer.echo(f"Saved to {out}")


app.add_typer(dataset_app, name="dataset")


@dataset_app.callback()
def dataset_main() -> None:
    """Keeps `noisebisect dataset build` as a subcommand."""


@dataset_app.command()
def build(
    out: str = typer.Option("data/synthetic/mutations.parquet", help="Output file."),
    per_mutation: int = typer.Option(3, help="Eval runs per mutation."),
    baseline_runs: int = typer.Option(8, help="Baseline runs of the unchanged agent."),
    truth: str = typer.Option("demo-agent/GROUND_TRUTH.json", help="Names the baseline commit."),
) -> None:
    """Run and label every mutation of the demo agent, then save the dataset."""
    import pandas as pd  # slow import, only needed here

    s = get_settings()
    t = json.loads(Path(truth).read_text(encoding="utf-8"))
    cache, budget = _cache(), Budget(s.max_llm_calls, s.max_usd)
    # The first history commit is the unchanged demo agent.
    base = run_eval(
        t["history_repo"], t["good_sha"], baseline_runs, subdir="", cache=cache, budget=budget
    )
    root = Path("demo-agent")
    mutations = generate(root)
    rows = []
    for r in label_mutations(
        root,
        mutations,
        [b.case_passed for b in base],
        model=base[0].model,
        cache=cache,
        budget=budget,
        runs=per_mutation,
        workers=s.eval_workers,
    ):
        rows.append(to_row(r, "demo-agent"))
        drop = statistics.mean(r.baseline_scores) - statistics.mean(r.mutated_scores)
        typer.echo(
            f"[{len(rows)}/{len(mutations)}] {r.mutation.id:<30} drop {drop * 100:5.1f} "
            f"p {r.p_value:.3f} label {r.label}"
        )
    df = pd.DataFrame(rows)
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(out, index=False)
    typer.echo(f"saved {len(df)} rows to {out}; {df['label'].mean():.0%} are regressions")
    typer.echo(df.groupby("mutation_type")["label"].agg(["count", "sum"]).to_string())


@app.command()
def train(
    dataset: str = typer.Option("data/synthetic/mutations.parquet", help="Labeled mutations."),
    real: str = typer.Option("data/real/changes.jsonl", help="Real changes, only for testing."),
    log: bool = typer.Option(False, "--mlflow", help="Also log metrics to MLflow."),
) -> None:
    """Train the risk model and write its metrics and model card."""
    from noisebisect.model.report import log_to_mlflow, train_and_report

    report = train_and_report(
        Path(dataset), Path(real), Path("artifacts/metrics.json"), Path("MODEL_CARD.md")
    )
    for name, splits in report["models"].items():
        for split, m in splits.items():
            typer.echo(
                f"{name:<9} {split:<21} ROC-AUC {m['roc_auc']:.2f}  PR-AUC {m['pr_auc']:.2f}  "
                f"Brier {m['brier']:.2f}"
            )
    typer.echo(f"saved {report['chosen']} to {MODEL_PATH}")
    if log:
        log_to_mlflow(report, get_settings().mlflow_tracking_uri)


@app.command()
def review(
    commit: str = typer.Option(..., help="Commit to explain and fix."),
    repo: str = typer.Option(".", help="Git repo with the agent at its root."),
    runs: int = typer.Option(5, help="Eval runs per version when checking a fix."),
) -> None:
    """Explain a risky commit and look for a fix that real evals confirm."""
    from noisebisect.bot.graph import format_output
    from noisebisect.bot.verify import review_commit

    state = review_commit(Path(repo), commit, _cache(), runs)
    text = format_output(state)
    typer.echo(text)
    fix = state["fix"]
    Store(Path("artifacts/noisebisect.db")).save_review(
        commit,
        {
            "id": commit,
            "path": state["path"],
            "tool": state["tool"],
            "risk": state["risk"],
            "reasons": state["reasons"],
            "explanation": state["explanation"],
            "broken_scores": state["broken_scores"],
            "trials": state["trials"],
            "fix": None if fix is None else {"kind": fix.kind, "snippet": fix.snippet},
            "markdown": text,
        },
    )


@app.command()
def guard(
    base: str = typer.Option(..., help="Commit the PR branched from."),
    head: str = typer.Option("HEAD", help="Last commit of the PR."),
    repo: str = typer.Option(".", help="Git repo."),
    out: str = typer.Option("", help="Write the comment here instead of printing it."),
    fail_above: float = typer.Option(1.0, help="Exit with an error above this risk."),
) -> None:
    """Score the prompt, tool and config changes of a pull request."""
    files = score_range(repo, base, head)
    comment = format_comment(files)
    if out:
        Path(out).write_text(comment, encoding="utf-8")
    else:
        typer.echo(comment)
    if files and files[0].risk.score > fail_above:
        raise typer.Exit(1)


@app.command()
def serve(
    port: int = typer.Option(8000, help="Port on this computer."),
    host: str = typer.Option("127.0.0.1", help="Keep the default: the API has no login."),
) -> None:
    """Start the API. It listens on localhost by default, because it has no login."""
    import uvicorn

    from noisebisect.api.app import create_app

    uvicorn.run(create_app(), host=host, port=port)


if __name__ == "__main__":
    app()
