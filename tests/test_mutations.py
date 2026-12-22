"""Mutation operators and labeling, without LLM calls."""

import ast
from collections import Counter
from pathlib import Path
from typing import Any

import pytest
import yaml

from noisebisect.evalrun import Budget, ResultCache
from noisebisect.mutations.labeling import compute_label, label_mutations, select_cases, to_row
from noisebisect.mutations.operators import generate, tool_descriptions

ROOT = Path(__file__).parents[1] / "demo-agent"
MUTATIONS = generate(ROOT)
CASES = yaml.safe_load((ROOT / "evals" / "cases.yaml").read_text("utf-8"))


def test_mutations_are_valid_and_unique() -> None:
    assert len({m.id for m in MUTATIONS}) == len(MUTATIONS) >= 90
    assert len({(m.path, m.after_text) for m in MUTATIONS}) == len(MUTATIONS)
    for m in MUTATIONS:
        assert m.after_text != m.before_text
        if m.path.endswith(".py"):
            ast.parse(m.after_text)
        elif m.path.endswith(".yaml"):
            cfg = yaml.safe_load(m.after_text)
            assert set(cfg) == {"model", "temperature", "max_tokens", "max_turns"}
    assert Counter(m.mutation_type for m in MUTATIONS)["make_tools_confusable"] == 30


def test_harmless_changes_do_not_touch_what_the_model_sees() -> None:
    for m in MUTATIONS:
        if m.mutation_type != "harmless_change":
            continue
        if m.path.endswith(".py"):
            assert ast.dump(ast.parse(m.after_text)) == ast.dump(ast.parse(m.before_text))
        elif m.path.endswith(".yaml"):
            assert yaml.safe_load(m.after_text) == yaml.safe_load(m.before_text)


def test_confusable_copies_the_other_description() -> None:
    m = next(m for m in MUTATIONS if m.tool == "track_shipment" and m.copied_from == "get_order")
    after = {d.name: d.text for d in tool_descriptions(m.after_text)}
    assert after["track_shipment"] == after["get_order"]


def test_select_cases_targets_the_changed_tool() -> None:
    baseline = [{c["id"]: c["id"] != "track-1002" for c in CASES}]
    vague = next(m for m in MUTATIONS if m.id == "vague_tool_description-08")
    assert vague.tool == "track_shipment"
    picked = select_cases(vague, CASES, baseline)
    assert len(picked) == 8 and "eta-1006" in picked and "track-1002" not in picked
    for m in MUTATIONS:
        assert len(set(select_cases(m, CASES, baseline))) == 8


def test_compute_label_needs_size_and_significance() -> None:
    base = [0.9, 1.0, 0.9, 1.0, 0.9, 1.0, 0.9, 1.0]
    assert compute_label(base, [0.5, 0.5, 0.6], 0.05, 0.05)[0] == 1
    assert compute_label(base, [0.9, 1.0, 0.9], 0.05, 0.05)[0] == 0
    assert compute_label([1.0] * 8, [0.97] * 3, 0.05, 0.05)[0] == 0


def test_label_mutations_runs_the_variant_and_caches(tmp_path: Path) -> None:
    m = next(m for m in MUTATIONS if m.renamed_to == "check_order")
    seen: list[int] = []

    def fake(workdir: Path, _cmd: list[str], seed: int, _cap: int) -> dict[str, Any]:
        seen.append(seed)
        assert (workdir / m.path).read_text("utf-8") == m.after_text
        cases = yaml.safe_load((workdir / "evals" / "cases.yaml").read_text("utf-8"))
        assert len(cases) == 8 and cases[0]["expected_tools"] == ["check_order"]
        return {"overall": 0.25, "llm_calls": 16, "cost_usd": 0.0}

    baseline = [{c["id"]: True for c in CASES}] * 8
    for _ in range(2):
        budget = Budget(1000, 0.0)
        cache = ResultCache(tmp_path / "cache")
        [r] = label_mutations(
            ROOT, [m], baseline, model="x", cache=cache, budget=budget, run_once=fake
        )
        assert r.label == 1 and r.mutated_scores == [0.25] * 3
    assert seen == [0, 1, 2]  # second pass came from the cache
    row = to_row(r, "demo-agent")
    assert row["label"] == 1 and row["diff"].startswith("--- agent/tools.py")


def test_budget_is_enforced(tmp_path: Path) -> None:
    from noisebisect.evalrun import BudgetExceeded

    baseline = [{c["id"]: True for c in CASES}] * 8
    with pytest.raises(BudgetExceeded):
        list(
            label_mutations(
                ROOT,
                MUTATIONS[:1],
                baseline,
                model="x",
                cache=ResultCache(tmp_path / "c"),
                budget=Budget(0, 0.0),
            )
        )
