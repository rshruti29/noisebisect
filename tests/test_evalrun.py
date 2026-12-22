"""Eval runner: worktree checkout, caching, budget cap. Uses a fake eval script (no LLM)."""

import subprocess
from pathlib import Path

import pytest

from noisebisect.evalrun import Budget, BudgetExceeded, ResultCache, run_eval

FAKE_EVAL = """
import argparse, json, os
p = argparse.ArgumentParser(); p.add_argument("--seed", type=int); a = p.parse_args()
with open(os.environ["FAKE_COUNTER"], "a") as f:
    f.write("x")
if int(os.environ["NOISEBISECT_MAX_CALLS"]) < 10:
    raise SystemExit(3)
score = 0.5 + a.seed / 100
print("progress noise")
print(json.dumps({"overall": score, "tool_accuracy": 1.0, "arg_accuracy": 1.0,
                  "answer_pass_rate": score, "llm_calls": 10, "tokens": 100,
                  "cost_usd": 0.0, "duration_s": 0.1, "model": "fake",
                  "cases": [{"id": "c1", "passed": True}]}))
"""


@pytest.fixture
def repo(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    r = tmp_path / "repo"
    (r / "agent" / "evals").mkdir(parents=True)
    (r / "agent" / "evals" / "__init__.py").write_text("")
    (r / "agent" / "evals" / "run.py").write_text(FAKE_EVAL)
    git = ["git", "-C", str(r), "-c", "user.name=t", "-c", "user.email=t@t"]
    subprocess.run(["git", "init", "-q", str(r)], check=True)
    subprocess.run([*git, "add", "."], check=True)
    subprocess.run([*git, "commit", "-qm", "init"], check=True)
    monkeypatch.setenv("FAKE_COUNTER", str(tmp_path / "counter"))
    (tmp_path / "counter").write_text("")
    return r


def _calls(repo: Path) -> int:
    return len((repo.parent / "counter").read_text())


def test_runs_seeds_and_caches(repo: Path) -> None:
    cache = ResultCache(repo.parent / "cache")  # no Redis: disk only
    budget = Budget(max_calls=1000, max_usd=0.0)
    first = run_eval(
        repo, "HEAD", 3, seed_base=10, subdir="agent", cache=cache, budget=budget, workers=2
    )
    assert [r.seed for r in first] == [10, 11, 12]
    assert [r.overall for r in first] == pytest.approx([0.60, 0.61, 0.62])
    assert not any(r.cached for r in first)
    assert budget.calls == 30 and _calls(repo) == 3

    again = run_eval(repo, "HEAD", 4, seed_base=10, subdir="agent", cache=cache, budget=budget)
    assert [r.cached for r in again] == [True, True, True, False]  # only run 4 is new
    assert _calls(repo) == 4
    other = run_eval(repo, "HEAD", 1, seed_base=50, subdir="agent", cache=cache, budget=budget)
    assert not other[0].cached and other[0].seed == 50  # new seed => no stale cache hit
    out = subprocess.run(
        ["git", "-C", str(repo), "worktree", "list"], capture_output=True, text=True, check=True
    ).stdout
    assert len(out.strip().splitlines()) == 1  # temp worktrees cleaned up


def test_budget_stops_runs(repo: Path) -> None:
    budget = Budget(max_calls=20, max_usd=0.0)
    with pytest.raises(BudgetExceeded):
        run_eval(
            repo,
            "HEAD",
            5,
            subdir="agent",
            cache=ResultCache(repo.parent / "c2"),
            budget=budget,
            workers=1,
        )
    assert budget.calls == 20  # two runs fit; the third is refused


def test_budget_rejects_any_spend_over_usd_cap() -> None:
    b = Budget(max_calls=100, max_usd=0.0)
    b.add(1, 0.0)
    assert b.remaining_calls() == 99  # free calls are fine with a $0 cap
    b.add(1, 0.01)
    with pytest.raises(BudgetExceeded):
        b.remaining_calls()
