"""Rule-based scoring of one agent answer against one eval case (no LLM judge)."""

import re
from typing import Any


def _norm(v: Any) -> str:
    return str(v).strip().lower()


def score_case(
    case: dict[str, Any], tool_calls: list[dict[str, Any]], answer: str
) -> dict[str, bool]:
    """Return tool_ok / args_ok / answer_ok / passed for one case."""
    called = {c["name"] for c in tool_calls}
    expected = set(case.get("expected_tools", []))
    allowed = expected | set(case.get("allowed_tools", []))
    tool_ok = expected <= called and called <= allowed

    args_ok = all(
        any(
            c["name"] == chk["tool"]
            and _norm(c["arguments"].get(chk["arg"], "")) == _norm(chk["equals"])
            for c in tool_calls
        )
        for chk in case.get("arg_checks", [])
    )

    answer_ok = all(
        re.search(p, answer, re.IGNORECASE) for p in case.get("answer_regex", [])
    ) and not any(re.search(p, answer, re.IGNORECASE) for p in case.get("answer_not_regex", []))

    return {
        "tool_ok": tool_ok,
        "args_ok": args_ok,
        "answer_ok": answer_ok,
        "passed": tool_ok and args_ok and answer_ok,
    }


def summarize(case_scores: list[dict[str, bool]]) -> dict[str, float]:
    """Aggregate per-case scores into the run-level metrics."""
    n = len(case_scores)

    def rate(key: str) -> float:
        return sum(s[key] for s in case_scores) / n if n else 0.0

    return {
        "tool_accuracy": rate("tool_ok"),
        "arg_accuracy": rate("args_ok"),
        "answer_pass_rate": rate("answer_ok"),
        "overall": rate("passed"),
    }
