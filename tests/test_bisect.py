"""Bisect statistics against known answers and simulated noisy oracles (no LLM calls)."""

import math
import random
import subprocess
from pathlib import Path
from typing import Any

import pytest

from noisebisect.bisect.bench import benchmark, plain_git_bisect, run_everything
from noisebisect.bisect.engine import BisectConfig, bisect
from noisebisect.bisect.gitscore import commit_range
from noisebisect.bisect.noise import check_noise
from noisebisect.bisect.pba import Pba, mixed_prior
from noisebisect.bisect.sprt import Sprt, Verdict


def test_sprt_boundaries_match_wald() -> None:
    s = Sprt(0.8, 0.05, delta=0.1, alpha=0.05, beta=0.1)
    assert s.upper == pytest.approx(math.log(18))
    assert s.lower == pytest.approx(math.log(0.1 / 0.95))
    # A score exactly at H1 adds delta^2 / (2 std^2) = 2; the upper bound is 2.89.
    assert s.update(0.7) is None
    assert s.llr == pytest.approx(2.0)
    assert s.update(0.7) is Verdict.BAD


def test_sprt_good_and_inconclusive() -> None:
    s = Sprt(0.8, 0.05, delta=0.1)
    assert s.update(0.8) is None
    assert s.update(0.8) is Verdict.GOOD
    middle = Sprt(0.8, 0.05, delta=0.1, max_runs=3)
    assert [middle.update(0.75) for _ in range(3)] == [None, None, Verdict.INCONCLUSIVE]


def test_sprt_error_rates() -> None:
    rng = random.Random(1)

    def bad_rate(mean: float) -> float:
        bad = 0
        for _ in range(2000):
            s, v = Sprt(0.75, 0.035, max_runs=100), None
            while v is None:
                v = s.update(rng.gauss(mean, 0.035))
            bad += v is Verdict.BAD
        return bad / 2000

    assert bad_rate(0.75) <= 0.06  # alpha 0.05 plus simulation error
    assert bad_rate(0.70) >= 0.88  # power 0.9


def test_pba_update_is_bayes() -> None:
    p = Pba([1, 1, 1, 1], p_correct=0.8)
    assert p.next_query() == 1
    p.update(1, is_bad=True)
    assert p.posterior == pytest.approx([0.4, 0.4, 0.1, 0.1])


def test_pba_finds_culprit_with_noisy_oracle() -> None:
    rng = random.Random(0)
    hits = 0
    for _ in range(200):
        culprit = rng.randrange(29)
        # Stop at 0.97: with a calibrated posterior, 0.9 only promises about 90% accuracy.
        p = Pba([1.0] * 29, p_correct=0.8)
        while p.best()[1] < 0.97:
            q = p.next_query()
            truth = culprit <= q
            p.update(q, truth if rng.random() < 0.8 else not truth)
        hits += p.best()[0] == culprit
    assert hits / 200 >= 0.95


def test_mixed_prior() -> None:
    assert mixed_prior([3, 1], 0.5) == pytest.approx([0.625, 0.375])
    assert mixed_prior([0, 0], 0.5) == [0.5, 0.5]
    with pytest.raises(ValueError):
        mixed_prior([1, 2], 1.0)


def test_check_noise() -> None:
    good = [0.75, 0.77, 0.73, 0.75, 0.76, 0.74, 0.75, 0.77]
    real = check_noise(good, [g - 0.1 for g in good])
    assert real.is_real and real.drop == pytest.approx(0.1)
    assert real.drop_ci[0] < 0.1 < real.drop_ci[1]
    assert not check_noise(good, good).is_real


def noisy(culprit: int, seed: int, drop: float = 0.09) -> Any:
    rng = random.Random(seed)
    return lambda c, _run: rng.gauss(0.74 - (drop if c >= culprit else 0), 0.034)


def test_engine_finds_culprit_and_emits_events() -> None:
    hits, runs = 0, []
    for seed in range(100):
        events: list[str] = []
        report = bisect(30, noisy(19, seed), emit=lambda e, _d, log=events: log.append(e))
        hits += report.culprit == 19
        runs.append(report.runs_used)
        assert events.count("run_completed") == report.runs_used
        assert events[-1] == report.status
    assert hits >= 85
    assert max(runs) <= BisectConfig().budget


def test_engine_stops_when_drop_is_noise() -> None:
    report = bisect(30, lambda _c, run: 0.7 + 0.01 * (run % 3))
    assert report.status == "within_noise" and report.culprit is None


def test_engine_respects_budget() -> None:
    report = bisect(30, noisy(19, 0), BisectConfig(budget=18))
    assert report.status == "budget_exhausted" and report.runs_used == 18


def test_baselines_and_benchmark_without_noise() -> None:
    def clean(c: int, _run: int) -> float:
        return 0.6 if c >= 19 else 0.7

    assert plain_git_bisect(30, clean)[0] == 19
    assert run_everything(30, clean) == (19, 600)
    rows = benchmark([[clean(c, 0)] for c in range(30)], 19, 5, prior=[1.0] * 29)
    assert [r.accuracy for r in rows] == [1.0] * 4


def test_commit_range_is_oldest_first(tmp_path: Path) -> None:
    def git(*args: str) -> None:
        ident = ["-c", "user.name=t", "-c", "user.email=t@example.com"]
        subprocess.run(["git", "-C", str(tmp_path), *ident, *args], check=True, capture_output=True)

    git("init", "-q")
    for m in ("one", "two", "three"):
        git("commit", "-q", "--allow-empty", "-m", m)
    commits = commit_range(str(tmp_path), "HEAD~2", "HEAD")
    assert [c.message for c in commits] == ["one", "two", "three"]
    with pytest.raises(ValueError):
        commit_range(str(tmp_path), "HEAD", "HEAD")
