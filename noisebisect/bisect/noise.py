"""Noise statistics: is the gap between two sets of eval scores bigger than chance?"""

import math
import random
import statistics
from collections.abc import Sequence
from dataclasses import dataclass
from itertools import combinations

MAX_EXACT_SPLITS = 2_000_000


def permutation_pvalue(good: Sequence[float], bad: Sequence[float]) -> float:
    """One-sided exact permutation test of "good scores are higher than bad scores".

    Pools both samples, tries every way to relabel them into groups of the original
    sizes, and returns the share of relabelings whose mean gap is at least the observed one.
    No distribution is assumed, which suits small samples of bounded pass rates.
    """
    if not good or not bad:
        raise ValueError("both samples need at least one score")
    pooled = [*good, *bad]
    n, k = len(pooled), len(good)
    if math.comb(n, k) > MAX_EXACT_SPLITS:
        # shortcut: exact enumeration only, fine for <= ~12 runs per side; add Monte Carlo if larger
        raise ValueError(f"too many splits for an exact test ({math.comb(n, k)})")
    total = sum(pooled)
    observed = sum(good) / k - sum(bad) / (n - k)
    hits = splits = 0
    for idx in combinations(range(n), k):
        s = sum(pooled[i] for i in idx)
        splits += 1
        if s / k - (total - s) / (n - k) >= observed - 1e-12:  # tolerance for float ties
            hits += 1
    return hits / splits


@dataclass(frozen=True)
class NoiseReport:
    """Outcome of comparing the known-good commit with the bad one."""

    good_mean: float
    good_std: float
    bad_mean: float
    drop: float
    drop_ci: tuple[float, float]
    p_value: float
    is_real: bool


def bootstrap_drop_ci(
    good: Sequence[float], bad: Sequence[float], n_boot: int = 5000, seed: int = 0
) -> tuple[float, float]:
    """95% bootstrap interval for mean(good) - mean(bad)."""
    rng = random.Random(seed)
    drops = sorted(
        statistics.fmean(rng.choices(good, k=len(good)))
        - statistics.fmean(rng.choices(bad, k=len(bad)))
        for _ in range(n_boot)
    )
    return drops[int(0.025 * n_boot)], drops[int(0.975 * n_boot) - 1]


def check_noise(good: Sequence[float], bad: Sequence[float], alpha: float = 0.05) -> NoiseReport:
    """Decide whether the bad commit is really worse or the gap is within noise."""
    good_mean, bad_mean = statistics.fmean(good), statistics.fmean(bad)
    p = permutation_pvalue(good, bad)
    return NoiseReport(
        good_mean=good_mean,
        good_std=statistics.stdev(good),
        bad_mean=bad_mean,
        drop=good_mean - bad_mean,
        drop_ci=bootstrap_drop_ci(good, bad),
        p_value=p,
        is_real=p < alpha,
    )
