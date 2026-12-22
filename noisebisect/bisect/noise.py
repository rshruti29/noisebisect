"""Noise statistics: is the gap between two sets of eval scores bigger than chance?"""

import math
from collections.abc import Sequence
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
