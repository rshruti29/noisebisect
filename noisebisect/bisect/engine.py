"""Bisect orchestration: noise check, then PBA picks commits and SPRT judges them."""

from collections import Counter
from collections.abc import Callable, Sequence
from dataclasses import asdict, dataclass
from typing import Any

from noisebisect.bisect.noise import NoiseReport, check_noise
from noisebisect.bisect.pba import Pba
from noisebisect.bisect.sprt import Sprt, Verdict

# score(commit_position, run_number) -> overall pass rate of that run
ScoreFn = Callable[[int, int], float]
Emit = Callable[[str, dict[str, Any]], None]

WEAK_EVIDENCE = 0.6  # trust in an SPRT that hit max_runs and only leans one way


class _OutOfBudget(Exception):
    pass


@dataclass(frozen=True)
class BisectConfig:
    noise_runs: int = 8
    delta: float = 0.05
    alpha: float = 0.05
    beta: float = 0.1
    max_runs_per_test: int = 12
    p_correct: float = 0.9
    threshold: float = 0.9
    budget: int = 120


@dataclass(frozen=True)
class BisectReport:
    status: str  # "culprit_found", "within_noise" or "budget_exhausted"
    culprit: int | None  # position in the commit list
    confidence: float
    runs_used: int
    noise: NoiseReport
    posterior: list[float]


def _ignore(event: str, data: dict[str, Any]) -> None:
    pass


def bisect(
    n_commits: int,
    score: ScoreFn,
    config: BisectConfig | None = None,
    prior: Sequence[float] | None = None,
    emit: Emit = _ignore,
) -> BisectReport:
    """Find the culprit among commits 0..n-1, where 0 is known good and n-1 looks bad.

    `prior` has one weight per candidate, i.e. for commits 1..n-1. Default: uniform.
    """
    cfg = config or BisectConfig()
    if n_commits < 2:
        raise ValueError("need at least a good and a bad commit")
    if cfg.budget < 2 * cfg.noise_runs:
        raise ValueError(f"budget must cover the noise check ({2 * cfg.noise_runs} runs)")
    if prior is not None and len(prior) != n_commits - 1:
        raise ValueError("prior needs one weight per commit after the good one")
    used: Counter[int] = Counter()

    def run(commit: int) -> float:
        if used.total() >= cfg.budget:
            raise _OutOfBudget
        value = score(commit, used[commit])
        used[commit] += 1
        emit("run_completed", {"commit": commit, "score": value, "runs_used": used.total()})
        return value

    good = [run(0) for _ in range(cfg.noise_runs)]
    bad = [run(n_commits - 1) for _ in range(cfg.noise_runs)]
    noise = check_noise(good, bad, cfg.alpha)
    emit("noise_measured", asdict(noise))
    if not noise.is_real:
        return BisectReport("within_noise", None, 0.0, used.total(), noise, [])

    pba = Pba(prior if prior is not None else [1.0] * (n_commits - 1), cfg.p_correct)
    status = "culprit_found"
    try:
        while pba.best()[1] < cfg.threshold:
            candidate = pba.next_query()
            commit = candidate + 1
            emit("commit_testing", {"commit": commit})
            sprt = Sprt(
                noise.good_mean,
                noise.good_std,
                cfg.delta,
                cfg.alpha,
                cfg.beta,
                cfg.max_runs_per_test,
            )
            verdict = None
            while verdict is None:
                verdict = sprt.update(run(commit))
            if verdict is Verdict.INCONCLUSIVE:
                pba.update(candidate, sprt.llr > 0, WEAK_EVIDENCE)
            else:
                pba.update(candidate, verdict is Verdict.BAD)
            emit(
                "posterior_updated",
                {"commit": commit, "verdict": verdict.value, "posterior": pba.posterior},
            )
    except _OutOfBudget:
        status = "budget_exhausted"
    best, confidence = pba.best()
    emit(status, {"commit": best + 1, "confidence": confidence, "runs_used": used.total()})
    return BisectReport(status, best + 1, confidence, used.total(), noise, pba.posterior)
