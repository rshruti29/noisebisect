"""Probabilistic bisection: a posterior over which commit introduced the regression."""

from collections.abc import Sequence


def mixed_prior(scores: Sequence[float], weight: float) -> list[float]:
    """Risk scores normalized to a distribution, mixed with uniform (weight 0 = uniform)."""
    if not 0 <= weight < 1:
        raise ValueError("weight must be in [0, 1): some uniform mass keeps every commit possible")
    n, total = len(scores), sum(scores)
    if total <= 0:
        return [1 / n] * n
    return [weight * s / total + (1 - weight) / n for s in scores]


class Pba:
    """Candidates are 0..n-1. The last one is known bad, so testing it teaches nothing."""

    def __init__(self, prior: Sequence[float], p_correct: float = 0.9) -> None:
        if not prior or min(prior) < 0 or sum(prior) <= 0:
            raise ValueError("prior needs non-negative weights with a positive sum")
        if not 0.5 < p_correct < 1:
            raise ValueError("p_correct must be in (0.5, 1)")
        self.posterior = [p / sum(prior) for p in prior]
        self.p_correct = p_correct

    def next_query(self) -> int:
        """Commit that splits the posterior closest to half."""
        best, best_gap, cdf = 0, 2.0, 0.0
        for i, p in enumerate(self.posterior[:-1]):
            cdf += p
            if abs(cdf - 0.5) < best_gap:
                best, best_gap = i, abs(cdf - 0.5)
        return best

    def update(self, index: int, is_bad: bool, p_correct: float | None = None) -> None:
        """Bayes update. A bad commit means the culprit is at or before `index`."""
        p = self.p_correct if p_correct is None else p_correct
        weighted = [
            q * (p if (j <= index) == is_bad else 1 - p) for j, q in enumerate(self.posterior)
        ]
        total = sum(weighted)
        self.posterior = [w / total for w in weighted]

    def best(self) -> tuple[int, float]:
        """Most likely culprit and its probability."""
        i = max(range(len(self.posterior)), key=self.posterior.__getitem__)
        return i, self.posterior[i]
