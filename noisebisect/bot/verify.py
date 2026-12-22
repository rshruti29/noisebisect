"""Runs the bot on a real commit, with real evals behind `verify_fix`."""

import subprocess
from pathlib import Path

import yaml

from noisebisect.bot.graph import BotState, Evaluate, build_graph
from noisebisect.config import get_settings
from noisebisect.evalrun import Budget, ResultCache
from noisebisect.evalrun.runner import worktree
from noisebisect.features.extract import file_type
from noisebisect.model.predict import MODEL_PATH, predict_risk
from noisebisect.mutations.labeling import run_variant, select_cases
from noisebisect.mutations.operators import Mutation


def _git(repo: Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-C", str(repo), *args],
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    ).stdout


def changed_file(repo: Path, sha: str) -> tuple[str, str, str]:
    """(path, before, after) of the first prompt, tool or config file the commit modified."""
    names = _git(repo, "diff", "--name-only", "--diff-filter=M", f"{sha}^", sha).splitlines()
    for path in names:
        if file_type(path) in {"prompt", "tool", "config"}:
            return path, _git(repo, "show", f"{sha}^:{path}"), _git(repo, "show", f"{sha}:{path}")
    raise ValueError(f"{sha[:10]} changes no prompt, tool or config file")


def make_evaluator(agent_root: Path, cache: ResultCache, budget: Budget, runs: int) -> Evaluate:
    """Scores one version of a file on the eval cases related to the changed tool."""
    cases = yaml.safe_load((agent_root / "evals" / "cases.yaml").read_text(encoding="utf-8"))
    config = yaml.safe_load((agent_root / "agent" / "config.yaml").read_text(encoding="utf-8"))
    model = get_settings().agent_model or config["model"]
    assume_passing = [{c["id"]: True for c in cases}]

    def evaluate(path: str, text: str, tool: str) -> list[float]:
        m = Mutation("fix", "fix", file_type(path), path, "", text, tool)
        ids = select_cases(m, cases, assume_passing)
        return run_variant(agent_root, m, ids, model=model, cache=cache, budget=budget, runs=runs)[
            0
        ]

    return evaluate


def review_commit(repo: Path, sha: str, cache: ResultCache, runs: int = 5) -> BotState:
    """Explain a commit and look for a fix that measurably helps."""
    s = get_settings()
    path, before, after = changed_file(repo, sha)
    predict = predict_risk if MODEL_PATH.exists() else None
    with worktree(repo.resolve(), sha) as root:
        evaluate = make_evaluator(root, cache, Budget(s.max_llm_calls, s.max_usd), runs)
        graph = build_graph(evaluate, predict)
        result: BotState = graph.invoke({"path": path, "before": before, "after": after})
    return result
