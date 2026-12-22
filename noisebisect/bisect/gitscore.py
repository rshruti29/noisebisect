"""Connects the bisect engine to a real git repo: commit list and eval-backed scores."""

import subprocess
from dataclasses import dataclass

from noisebisect.bisect.engine import ScoreFn
from noisebisect.config import get_settings
from noisebisect.evalrun import Budget, ResultCache, run_eval


@dataclass(frozen=True)
class Commit:
    sha: str
    message: str


def commit_range(repo: str, good: str, bad: str) -> list[Commit]:
    """Commits from `good` to `bad`, oldest first, both included."""

    def log(*args: str) -> list[Commit]:
        out = subprocess.run(
            ["git", "-C", repo, "log", "--format=%H%x09%s", *args, "--"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            check=True,
        )
        return [Commit(*line.split("\t", 1)) for line in out.stdout.splitlines()]

    after = log("--reverse", "--first-parent", f"{good}..{bad}")
    if not after:
        raise ValueError(f"no commits between {good} and {bad}")
    return log("-1", good) + after


def eval_scorer(
    repo: str, commits: list[Commit], subdir: str, eval_cmd: list[str], cache: ResultCache
) -> ScoreFn:
    """Score function for the engine: run number r of a commit uses seed r, so runs are cached."""
    s = get_settings()
    budget = Budget(s.max_llm_calls, s.max_usd)

    def score(commit: int, run: int) -> float:
        sha = commits[commit].sha
        kwargs = {"subdir": subdir, "eval_cmd": eval_cmd, "budget": budget, "cache": cache}
        return run_eval(repo, sha, 1, run, workers=1, **kwargs)[0].overall  # type: ignore[arg-type]

    return score
