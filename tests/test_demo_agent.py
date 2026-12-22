"""Demo agent: mock tools, scoring rules, tool-use loop, and the case file itself."""

import json
import sys
from pathlib import Path
from typing import Any

import pytest
import yaml

sys.path.insert(0, str(Path(__file__).parents[1] / "demo-agent"))

from agent import run_agent, tools  # noqa: E402
from evals.scoring import score_case, summarize  # noqa: E402

CASES = yaml.safe_load(
    (Path(__file__).parents[1] / "demo-agent" / "evals" / "cases.yaml").read_text("utf-8")
)


def test_case_file_is_valid() -> None:
    assert len(CASES) >= 40
    assert len({c["id"] for c in CASES}) == len(CASES)
    names = set(tools.TOOLS)
    for c in CASES:
        assert set(c.get("expected_tools", [])) | set(c.get("allowed_tools", [])) <= names
        assert c.get("answer_regex"), c["id"]


def test_tool_rules() -> None:
    assert tools.cancel_order("nb-1003")["cancelled"] is True
    assert tools.cancel_order("NB-1002")["cancelled"] is False  # already shipped
    assert tools.refund_order("NB-1008")["refunded"] is True  # 5 days old
    assert tools.refund_order("NB-1005")["refunded"] is False  # outside 30 days
    assert "error" in tools.get_order("NB-9999")
    assert json.loads(tools.call_tool("nope", {}))["error"].startswith("Unknown tool")
    assert "Bad arguments" in json.loads(tools.call_tool("get_order", {"x": 1}))["error"]
    # Seen in a real run: the model passed a list of IDs.
    bad = tools.call_tool("get_order", {"order_id": ["NB-1001", "NB-1002"]})
    assert "Bad arguments" in json.loads(bad)["error"]


CASE = {
    "expected_tools": ["get_order"],
    "allowed_tools": ["track_shipment"],
    "arg_checks": [{"tool": "get_order", "arg": "order_id", "equals": "NB-1001"}],
    "answer_regex": ["deliver"],
    "answer_not_regex": ["TRK-\\d+"],
}


@pytest.mark.parametrize(
    ("calls", "answer", "expected"),
    [
        ([("get_order", "nb-1001")], "It was Delivered.", (True, True, True)),
        (
            [("get_order", "NB-1001"), ("track_shipment", "NB-1001")],
            "delivered",
            (True, True, True),
        ),
        ([("cancel_order", "NB-1001")], "delivered", (False, False, True)),  # disallowed tool
        ([("get_order", "NB-1002")], "delivered", (True, False, True)),  # wrong argument
        ([("get_order", "NB-1001")], "delivered, TRK-5501", (True, True, False)),  # forbidden text
        ([], "delivered", (False, False, True)),  # expected tool missing
    ],
)
def test_score_case(
    calls: list[tuple[str, str]], answer: str, expected: tuple[bool, bool, bool]
) -> None:
    tool_calls = [{"name": n, "arguments": {"order_id": a}} for n, a in calls]
    s = score_case(CASE, tool_calls, answer)
    assert (s["tool_ok"], s["args_ok"], s["answer_ok"]) == expected
    assert s["passed"] == all(expected)


def test_summarize() -> None:
    scores = [
        {"tool_ok": True, "args_ok": True, "answer_ok": True, "passed": True},
        {"tool_ok": True, "args_ok": False, "answer_ok": True, "passed": False},
    ]
    assert summarize(scores) == {
        "tool_accuracy": 1.0,
        "arg_accuracy": 0.5,
        "answer_pass_rate": 1.0,
        "overall": 0.5,
    }


def _fake_chat(replies: list[dict[str, Any]], seen: list[dict[str, Any]]) -> Any:
    def chat(payload: dict[str, Any]) -> dict[str, Any]:
        seen.append(payload)
        return {"message": replies.pop(0), "prompt_eval_count": 10, "eval_count": 5}

    return chat


def test_agent_loop_runs_tools_then_answers(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[dict[str, Any]] = []
    replies = [
        {
            "role": "assistant",
            "content": "",
            "tool_calls": [
                {"function": {"name": "get_order", "arguments": {"order_id": "NB-1001"}}}
            ],
        },
        {"role": "assistant", "content": "NB-1001 was delivered."},
    ]
    monkeypatch.setattr(run_agent, "ollama_chat", _fake_chat(replies, seen))
    out = run_agent.Agent(seed=3).run("status of NB-1001?")
    assert out.answer == "NB-1001 was delivered."
    assert out.tool_calls == [{"name": "get_order", "arguments": {"order_id": "NB-1001"}}]
    assert (out.llm_calls, out.tokens) == (2, 30)
    assert seen[0]["options"]["seed"] == 3
    assert "Trail Running Shoes" in seen[1]["messages"][-1]["content"]  # tool result fed back


def test_agent_call_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    loop = {
        "role": "assistant",
        "content": "",
        "tool_calls": [{"function": {"name": "get_return_policy", "arguments": {}}}],
    }
    monkeypatch.setattr(run_agent, "ollama_chat", _fake_chat([loop] * 5, []))
    with pytest.raises(run_agent.CallLimitReached):
        run_agent.Agent(seed=0, max_calls=2).run("loop forever")
