"""Measure whether the recorded culprit really lowers the score (real LLM runs, cached).

Usage (from the repo root, after make_history.py):
    python demo-agent/scripts/verify_culprit.py [--runs 8] [--truth GROUND_TRUTH_hard.json path]

Runs the eval suite on: first commit, culprit's parent, culprit, last commit.
Prints mean ± std per commit, the drop at the culprit, a permutation-test p-value,
and the cases whose pass rate changed most.
"""

import argparse
import json
import statistics
from pathlib import Path

from noisebisect.bisect.noise import permutation_pvalue
from noisebisect.config import get_settings
from noisebisect.evalrun import ResultCache, RunResult, run_eval

GROUND_TRUTH = Path(__file__).resolve().parents[1] / "GROUND_TRUTH.json"


def describe(name: str, runs: list[RunResult]) -> list[float]:
    vals = [r.overall for r in runs]
    print(
        f"{name:<15} {runs[0].commit[:10]}  overall {statistics.mean(vals):.3f} "
        f"± {statistics.stdev(vals):.3f}  runs {[round(v, 3) for v in vals]}"
    )
    return vals


def case_rates(runs: list[RunResult]) -> dict[str, float]:
    ids = runs[0].case_passed
    return {c: sum(r.case_passed[c] for r in runs) / len(runs) for c in ids}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--runs", type=int, default=8)
    parser.add_argument("--truth", type=Path, default=GROUND_TRUTH)
    args = parser.parse_args()
    truth = json.loads(args.truth.read_text(encoding="utf-8"))
    repo = truth["history_repo"]

    # Cache outside the history repo: make_history.py deletes and rebuilds that folder.
    cache = ResultCache(Path("artifacts/cache"), get_settings().redis_url)

    def measure(sha: str) -> list[RunResult]:
        return run_eval(repo, sha, args.runs, subdir="", cache=cache)

    first = measure(truth["good_sha"])
    parent = measure(truth["culprit_parent_sha"])
    culprit = measure(truth["culprit_sha"])
    last = measure(truth["bad_sha"])

    describe("first", first)
    p_vals = describe("culprit parent", parent)
    c_vals = describe("culprit", culprit)
    describe("last", last)

    drop = statistics.mean(p_vals) - statistics.mean(c_vals)
    print(f"\ndrop at culprit: {drop * 100:.1f} points")
    print(f"permutation p-value (parent > culprit): {permutation_pvalue(p_vals, c_vals):.5f}")
    first_vs_parent = permutation_pvalue([r.overall for r in first], p_vals)
    print(f"permutation p-value (first > parent, harmless commits): {first_vs_parent:.5f}")

    before, after = case_rates(parent), case_rates(culprit)
    changed = sorted(before, key=lambda c: after[c] - before[c])
    print("\ncases with the biggest pass-rate change (parent -> culprit):")
    for c in changed[:8]:
        print(f"  {c:<28} {before[c]:.2f} -> {after[c]:.2f}")
    calls = sum(
        r.llm_calls for runs in (first, parent, culprit, last) for r in runs if not r.cached
    )
    print(f"\nLLM calls this time: {calls}  (cost $0.00, local model)")


if __name__ == "__main__":
    main()
