"""`noisebisect` command-line entry point. Commands are added phase by phase."""

import json
import shlex
import statistics
from pathlib import Path
from typing import Any

import typer

from noisebisect import __version__
from noisebisect.bisect.bench import benchmark
from noisebisect.bisect.engine import BisectConfig, BisectReport
from noisebisect.bisect.engine import bisect as run_bisect
from noisebisect.bisect.gitscore import commit_range, eval_scorer
from noisebisect.config import get_settings
from noisebisect.evalrun import Budget, ResultCache, run_eval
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
) -> None:
    """Compare NoiseBisect with plain git bisect and with running every commit 20 times."""
    t = json.loads(Path(truth).read_text(encoding="utf-8"))
    commits = commit_range(t["history_repo"], t["good_sha"], t["bad_sha"])
    cache = _cache()
    pools = [
        [r.overall for r in run_eval(t["history_repo"], c.sha, runs, subdir="", cache=cache)]
        for c in commits
    ]
    typer.echo(f"{trials} trials, resampled from {runs} real runs per commit")
    for row in benchmark(pools, t["culprit_index"], trials):
        typer.echo(f"  {row.method:<24} accuracy {row.accuracy:.1%}  runs {row.mean_runs:.1f}")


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


if __name__ == "__main__":
    app()
