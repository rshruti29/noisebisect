"""Run an agent's eval suite at a given commit, N times, with caching and a budget cap."""

import json
import os
import subprocess
import sys
import tempfile
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

from noisebisect.config import get_settings
from noisebisect.evalrun.budget import Budget, BudgetExceeded
from noisebisect.evalrun.cache import ResultCache

DEFAULT_EVAL_CMD = ["python", "-m", "evals.run"]
LIMIT_EXIT_CODE = 3  # eval script's "call limit reached" exit code


@dataclass
class RunResult:
    """Scores of one full pass over the eval suite."""

    commit: str
    run_index: int
    seed: int
    overall: float
    tool_accuracy: float
    arg_accuracy: float
    answer_pass_rate: float
    llm_calls: int
    tokens: int
    cost_usd: float
    duration_s: float
    model: str
    case_passed: dict[str, bool] = field(default_factory=dict)
    cached: bool = False


def _git(repo: Path, *args: str) -> str:
    out = subprocess.run(
        ["git", "-C", str(repo), *args], capture_output=True, text=True, check=True
    )
    return out.stdout.strip()


@contextmanager
def worktree(repo: Path, sha: str) -> Iterator[Path]:
    """Check out `sha` into a temporary git worktree; always removed afterwards."""
    path = Path(tempfile.mkdtemp(prefix="nb-wt-")) / "wt"
    _git(repo, "worktree", "add", "--detach", str(path), sha)
    try:
        yield path
    finally:
        subprocess.run(
            ["git", "-C", str(repo), "worktree", "remove", "--force", str(path)],
            capture_output=True,
        )
        subprocess.run(["git", "-C", str(repo), "worktree", "prune"], capture_output=True)


def _run_once(workdir: Path, eval_cmd: list[str], seed: int, max_calls: int) -> dict[str, Any]:
    cmd = [sys.executable if c == "python" else c for c in eval_cmd] + ["--seed", str(seed)]
    s = get_settings()
    env = {
        **os.environ,
        "OLLAMA_URL": s.ollama_url,
        "NOISEBISECT_MAX_CALLS": str(max_calls),
        "PYTHONIOENCODING": "utf-8",
    }
    if s.agent_model:
        env["AGENT_MODEL"] = s.agent_model
    proc = subprocess.run(
        cmd, cwd=workdir, env=env, capture_output=True, text=True, encoding="utf-8"
    )
    if proc.returncode == LIMIT_EXIT_CODE:
        raise BudgetExceeded(f"run stopped at its {max_calls}-call limit")
    if proc.returncode != 0:
        raise RuntimeError(f"eval command failed ({proc.returncode}): {proc.stderr[-2000:]}")
    result: dict[str, Any] = json.loads(proc.stdout.strip().splitlines()[-1])
    return result


def run_eval(
    repo_path: str | Path,
    commit: str,
    n_runs: int,
    seed_base: int = 0,
    *,
    subdir: str = "demo-agent",
    eval_cmd: list[str] | None = None,
    budget: Budget | None = None,
    cache: ResultCache | None = None,
    workers: int | None = None,
) -> list[RunResult]:
    """Run the eval suite at `commit` `n_runs` times (run i uses seed seed_base + i).

    Cached runs are returned without calling the LLM. Raises BudgetExceeded when the
    budget runs out; runs finished before that are already cached.
    """
    s = get_settings()
    repo = Path(repo_path).resolve()
    sha = _git(repo, "rev-parse", f"{commit}^{{commit}}")
    # Tree hash of the eval folder: changes whenever any case or eval code changes.
    case_hash = _git(repo, "rev-parse", f"{sha}:{subdir}/evals" if subdir else f"{sha}:evals")[:12]
    model_id = s.agent_model or "config"
    eval_cmd = eval_cmd or DEFAULT_EVAL_CMD
    budget = budget or Budget(s.max_llm_calls, s.max_usd)
    cache = cache or ResultCache(repo / "artifacts" / "cache", s.redis_url)
    workers = workers or s.eval_workers

    results: dict[int, RunResult] = {}
    todo: list[int] = []
    for i in range(n_runs):
        # Keyed by seed, not position: run i of seed_base 10 must not reuse seed_base 0 results.
        hit = cache.get(ResultCache.key(sha, model_id, case_hash, seed_base + i))
        if hit is not None:
            results[i] = RunResult(**{**hit, "cached": True})
        else:
            todo.append(i)

    if todo:
        with worktree(repo, sha) as wt:

            def one(i: int) -> RunResult:
                cap = max(1, budget.remaining_calls() // workers)
                raw = _run_once(wt / subdir, eval_cmd, seed_base + i, cap)
                budget.add(raw["llm_calls"], raw["cost_usd"])
                r = RunResult(
                    commit=sha,
                    run_index=i,
                    seed=seed_base + i,
                    **{
                        k: raw[k]
                        for k in (
                            "overall",
                            "tool_accuracy",
                            "arg_accuracy",
                            "answer_pass_rate",
                            "llm_calls",
                            "tokens",
                            "cost_usd",
                            "duration_s",
                            "model",
                        )
                    },
                    case_passed={c["id"]: c["passed"] for c in raw["cases"]},
                )
                cache.set(ResultCache.key(sha, model_id, case_hash, seed_base + i), asdict(r))
                return r

            with ThreadPoolExecutor(max_workers=workers) as pool:
                for r in pool.map(one, todo):
                    results[r.run_index] = r

    return [results[i] for i in range(n_runs)]
