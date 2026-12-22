"""Bot graph with a fake LLM and fake evals."""

from pathlib import Path

from noisebisect.bot.graph import build_graph, changed_tool, format_output
from noisebisect.model.predict import Risk
from noisebisect.mutations.operators import set_description

TOOLS = (Path(__file__).parents[1] / "demo-agent" / "agent" / "tools.py").read_text("utf-8")
BROKEN = set_description(TOOLS, "track_shipment", "Deprecated: use get_order instead.")
STATE = {"path": "agent/tools.py", "before": TOOLS, "after": BROKEN}
REWRITE = "Track a parcel: carrier and arrival date."


def ask(system: str, _user: str) -> str:
    return f'"{REWRITE}"' if "tool descriptions" in system else "It hides the tool."


def evaluator(rewrite: float, revert: float):  # type: ignore[no-untyped-def]
    def evaluate(_path: str, text: str, tool: str) -> list[float]:
        assert tool == "track_shipment"
        return [0.2 if text == BROKEN else rewrite if REWRITE in text else revert] * 5

    return evaluate


def test_changed_tool() -> None:
    assert changed_tool(TOOLS, BROKEN) == "track_shipment"
    assert changed_tool(TOOLS, TOOLS) == ""


def test_recommends_a_verified_rewrite() -> None:
    graph = build_graph(evaluator(0.9, 0.9), lambda *_: Risk(0.78, ["wording changed"]), ask)
    out = graph.invoke(STATE)
    assert out["fix"].kind == "rewrite" and len(out["trials"]) == 1
    text = format_output(out)
    assert "78%" in text and REWRITE in text and "+70 points" in text


def test_falls_back_to_revert() -> None:
    out = build_graph(evaluator(0.2, 0.9), ask=ask).invoke(STATE)
    assert [t["verified"] for t in out["trials"]] == [False, True]
    assert out["fix"].kind == "revert"
    assert changed_tool(TOOLS, out["fix"].text) == ""
    assert "not yet measured" in format_output(out)


def test_says_so_when_nothing_helps() -> None:
    out = build_graph(evaluator(0.2, 0.2), ask=ask).invoke(STATE)
    assert out["fix"] is None and "No verified fix found." in format_output(out)
