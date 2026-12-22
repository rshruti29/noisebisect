"""Compare NoiseBisect with two baselines by resampling real eval scores."""

import random
import statistics
from collections.abc import Callable, Sequence
from dataclasses import dataclass

from noisebisect.bisect.engine import BisectConfig, ScoreFn, bisect

Method = Callable[[ScoreFn], tuple[int | None, int]]


@dataclass(frozen=True)
class BenchRow:
    method: str
    accuracy: float
    mean_runs: float
    trials: int


def plain_git_bisect(n: int, score: ScoreFn) -> tuple[int, int]:
    """Classic bisect, one run per commit; "bad" = below the midpoint of the two endpoints."""
    cut = (score(0, 0) + score(n - 1, 0)) / 2
    lo, hi, runs = 0, n - 1, 2
    while hi - lo > 1:
        mid = (lo + hi) // 2
        runs += 1
        if score(mid, 0) < cut:
            hi = mid
        else:
            lo = mid
    return hi, runs


def run_everything(n: int, score: ScoreFn, per_commit: int = 20) -> tuple[int, int]:
    """Run every commit many times, then pick the split with the least squared error."""
    means = [statistics.fmean(score(c, r) for r in range(per_commit)) for c in range(n)]

    def error(split: int) -> float:
        sides = (means[:split], means[split:])
        return sum(sum((m - statistics.fmean(s)) ** 2 for m in s) for s in sides)

    return min(range(1, n), key=error), n * per_commit


def benchmark(
    pools: Sequence[Sequence[float]],
    culprit: int,
    trials: int,
    config: BisectConfig | None = None,
    prior: Sequence[float] | None = None,
    seed: int = 0,
) -> list[BenchRow]:
    """Each trial draws runs with replacement from `pools[commit]`, the real measured scores."""
    methods: dict[str, Method] = {
        "git bisect (1 run)": lambda s: plain_git_bisect(len(pools), s),
        "every commit x20": lambda s: run_everything(len(pools), s),
        "noisebisect": lambda s: _engine(len(pools), s, config, None),
    }
    if prior is not None:
        methods["noisebisect + risk prior"] = lambda s: _engine(len(pools), s, config, prior)
    rows = []
    for name, method in methods.items():
        draw = _sampler(pools, seed)
        results = [method(draw) for _ in range(trials)]
        rows.append(
            BenchRow(
                name,
                sum(found == culprit for found, _ in results) / trials,
                statistics.fmean(runs for _, runs in results),
                trials,
            )
        )
    return rows


def _sampler(pools: Sequence[Sequence[float]], seed: int) -> ScoreFn:
    rng = random.Random(seed)
    return lambda commit, _run: rng.choice(pools[commit])


def _engine(
    n: int, score: ScoreFn, config: BisectConfig | None, prior: Sequence[float] | None
) -> tuple[int | None, int]:
    report = bisect(n, score, config, prior)
    return report.culprit, report.runs_used
