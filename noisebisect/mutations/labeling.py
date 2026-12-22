"""Label mutations by running them: did the agent really get worse on the relevant cases?"""

import difflib
import hashlib
import re
import shutil
import statistics
import tempfile
from collections.abc import Callable, Iterator, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import yaml

from noisebisect.bisect.noise import permutation_pvalue
from noisebisect.evalrun import Budget, ResultCache
from noisebisect.evalrun.runner import DEFAULT_EVAL_CMD, _run_once
from noisebisect.mutations.operators import Mutation

Case = dict[str, Any]
RunOnce = Callable[[Path, list[str], int, int], dict[str, Any]]
Baseline = Sequence[dict[str, bool]]  # one {case id: passed} per baseline run

# For prompt and config edits, which can affect anything: cases spread over the behaviors.
GENERAL_CASES = [
    "eta-1006",
    "status-1001",
    "search-alice",
    "cancel-1003",
    "refund-old-1005",
    "policy-general",
    "offtopic-poem",
    "cancel-delivered-1001",
]


@dataclass(frozen=True)
class Labeled:
    mutation: Mutation
    case_ids: list[str]
    baseline_scores: list[float]
    mutated_scores: list[float]
    p_value: float
    label: int
    llm_calls: int


def select_cases(m: Mutation, cases: Sequence[Case], baseline: Baseline, k: int = 8) -> list[str]:
    """Up to k cases the mutation is most likely to affect.

    Cases that never pass at baseline are skipped: they cannot get worse.
    """
    usable = [c for c in cases if any(run[c["id"]] for run in baseline)]
    general = [c["id"] for c in usable if c["id"] in GENERAL_CASES]
    if not m.tool:
        return general[:k]

    def about(tool: str) -> list[str]:
        expected = [c["id"] for c in usable if tool in c.get("expected_tools", [])]
        allowed = [c["id"] for c in usable if tool in c.get("allowed_tools", [])]
        return expected + allowed

    picked = about(m.tool)
    if m.copied_from:
        # Confusion works both ways, so half the cases come from the tool that was copied.
        picked = picked[: k // 2] + about(m.copied_from)
    return list(dict.fromkeys(picked + general))[:k]


def compute_label(
    baseline: Sequence[float], mutated: Sequence[float], delta: float, alpha: float
) -> tuple[int, float]:
    """1 if the drop is at least delta and beyond noise, plus the p-value."""
    p = permutation_pvalue(baseline, mutated)
    drop = statistics.fmean(baseline) - statistics.fmean(mutated)
    return int(p < alpha and drop >= delta - 1e-9), p


def _write_variant(agent_root: Path, dest: Path, m: Mutation, cases: Sequence[Case]) -> None:
    for folder in ("agent", "evals"):
        shutil.copytree(
            agent_root / folder, dest / folder, ignore=shutil.ignore_patterns("__pycache__")
        )
    (dest / m.path).write_text(m.after_text, encoding="utf-8", newline="\n")
    text = yaml.safe_dump(list(cases), sort_keys=False, allow_unicode=True)
    if m.renamed_to:
        # The rename itself is not a failure: expect the new name.
        text = re.sub(rf"\b{m.tool}\b", m.renamed_to, text)
    (dest / "evals" / "cases.yaml").write_text(text, encoding="utf-8", newline="\n")


def run_variant(
    agent_root: Path,
    m: Mutation,
    ids: Sequence[str],
    *,
    model: str,
    cache: ResultCache,
    budget: Budget,
    runs: int,
    workers: int = 1,
    run_once: RunOnce = _run_once,
) -> tuple[list[float], int]:
    """Scores of `runs` eval runs of the mutated agent on the given cases, and LLM calls used."""
    cases_text = (agent_root / "evals" / "cases.yaml").read_text(encoding="utf-8")
    by_id = {c["id"]: c for c in yaml.safe_load(cases_text)}
    change = hashlib.sha256(f"{m.path}\0{m.after_text}".encode()).hexdigest()[:40]
    suite = hashlib.sha256((cases_text + ",".join(ids)).encode()).hexdigest()[:12]
    scores, calls = [], 0
    with tempfile.TemporaryDirectory(prefix="nb-mut-") as tmp:
        _write_variant(agent_root, Path(tmp), m, [by_id[i] for i in ids])
        for seed in range(runs):
            key = ResultCache.key(change, model, suite, seed)
            raw = cache.get(key)
            if raw is None:
                cap = max(1, budget.remaining_calls() // workers)
                raw = run_once(Path(tmp), DEFAULT_EVAL_CMD, seed, cap)
                budget.add(raw["llm_calls"], raw["cost_usd"])
                cache.set(key, raw)
            scores.append(raw["overall"])
            calls += raw["llm_calls"]
    return scores, calls


def label_mutations(
    agent_root: Path,
    mutations: Sequence[Mutation],
    baseline: Baseline,
    *,
    model: str,
    cache: ResultCache,
    budget: Budget,
    runs: int = 3,
    workers: int = 2,
    delta: float = 0.05,
    alpha: float = 0.05,
    run_once: RunOnce = _run_once,
) -> Iterator[Labeled]:
    """Run every mutation `runs` times on its relevant cases and yield labeled results."""
    cases = yaml.safe_load((agent_root / "evals" / "cases.yaml").read_text(encoding="utf-8"))

    def one(m: Mutation) -> Labeled:
        ids = select_cases(m, cases, baseline)
        scores, calls = run_variant(
            agent_root,
            m,
            ids,
            model=model,
            cache=cache,
            budget=budget,
            runs=runs,
            workers=workers,
            run_once=run_once,
        )
        base = [sum(run[i] for i in ids) / len(ids) for run in baseline]
        label, p = compute_label(base, scores, delta, alpha)
        return Labeled(m, ids, base, scores, p, label, calls)

    with ThreadPoolExecutor(max_workers=workers) as pool:
        yield from pool.map(one, mutations)


def to_row(r: Labeled, repo: str) -> dict[str, Any]:
    """One dataset row. Raw scores are kept so labels can be recomputed."""
    m = r.mutation
    diff = difflib.unified_diff(
        m.before_text.splitlines(), m.after_text.splitlines(), m.path, m.path, lineterm=""
    )
    return {
        "id": m.id,
        "repo": repo,
        "mutation_type": m.mutation_type,
        "file_type": m.file_type,
        "path": m.path,
        "tool": m.tool,
        "diff": "\n".join(diff),
        "before_text": m.before_text,
        "after_text": m.after_text,
        "case_ids": r.case_ids,
        "baseline_scores": r.baseline_scores,
        "mutated_scores": r.mutated_scores,
        "p_value": r.p_value,
        "label": r.label,
        "llm_calls": r.llm_calls,
        "cost": 0.0,
    }
