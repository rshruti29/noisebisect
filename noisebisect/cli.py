"""`noisebisect` command-line entry point. Commands are added phase by phase."""

import statistics

import typer

from noisebisect import __version__
from noisebisect.evalrun import run_eval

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


if __name__ == "__main__":
    app()
