"""Wald's sequential probability ratio test: stop testing a commit as soon as we are sure."""

import math
from enum import StrEnum


class Verdict(StrEnum):
    GOOD = "GOOD"
    BAD = "BAD"
    INCONCLUSIVE = "INCONCLUSIVE"


class Sprt:
    """Tests H0: mean score = p_good against H1: mean score = p_good - delta.

    Scores are per-run pass rates, treated as normal with the std from the noise check.
    A binomial model would be wrong here: eval cases differ a lot in difficulty, so the
    run-to-run spread is not the one a single shared pass probability implies.
    """

    def __init__(
        self,
        p_good: float,
        std: float,
        delta: float = 0.05,
        alpha: float = 0.05,
        beta: float = 0.1,
        max_runs: int = 12,
    ) -> None:
        if delta <= 0 or not 0 < alpha < 1 or not 0 < beta < 1:
            raise ValueError("need delta > 0 and alpha, beta in (0, 1)")
        self.p_good = p_good
        self.p_bad = p_good - delta
        self.std = max(std, 0.01)  # a lucky zero-spread sample must not mean "no noise"
        self.upper = math.log((1 - beta) / alpha)
        self.lower = math.log(beta / (1 - alpha))
        self.max_runs = max_runs
        self.llr = 0.0
        self.runs = 0

    def update(self, score: float) -> Verdict | None:
        """Add one run. Returns a verdict once decided, or None if another run is needed."""
        self.runs += 1
        self.llr += ((score - self.p_good) ** 2 - (score - self.p_bad) ** 2) / (2 * self.std**2)
        if self.llr >= self.upper:
            return Verdict.BAD
        if self.llr <= self.lower:
            return Verdict.GOOD
        return Verdict.INCONCLUSIVE if self.runs >= self.max_runs else None
