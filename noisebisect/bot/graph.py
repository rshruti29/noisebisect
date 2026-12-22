"""Bot graph: predict_risk -> explain -> propose_fix -> verify_fix.

A fix is only recommended if real eval runs show it beats the changed version.
"""

import statistics
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, TypedDict

from langgraph.graph import END, START, StateGraph

from noisebisect.bisect.noise import permutation_pvalue
from noisebisect.features.extract import file_type
from noisebisect.llm import chat
from noisebisect.model.predict import Risk
from noisebisect.mutations.operators import set_description, tool_descriptions

Chat = Callable[[str, str], str]
# (path, file text, changed tool) -> scores of several real eval runs on the relevant cases
Evaluate = Callable[[str, str, str], list[float]]
PredictRisk = Callable[[str, str, str], Risk]


@dataclass(frozen=True)
class Fix:
    kind: str  # "rewrite" (written by the LLM) or "revert"
    text: str  # full file after the fix
    snippet: str  # the part that changed, for display


class BotState(TypedDict, total=False):
    path: str
    before: str
    after: str
    tool: str
    risk: float | None
    reasons: list[str]
    explanation: str
    candidates: list[Fix]
    broken_scores: list[float]
    trials: list[dict[str, Any]]
    fix: Fix | None


def changed_tool(before: str, after: str) -> str:
    """Name of the first tool whose description changed, or "" if none did."""
    try:
        old = {d.name: d.text for d in tool_descriptions(before)}
        new = {d.name: d.text for d in tool_descriptions(after)}
    except SyntaxError:
        return ""
    return next((n for n in new if n in old and old[n] != new[n]), "")


def _description(source: str, tool: str) -> str:
    return next(d.text for d in tool_descriptions(source) if d.name == tool)


def build_graph(evaluate: Evaluate, predict: PredictRisk | None = None, ask: Chat = chat) -> Any:
    """Compile the graph. Without `predict` (no trained model yet) the risk stays unknown."""

    def predict_risk(state: BotState) -> BotState:
        tool = changed_tool(state["before"], state["after"])
        if predict is None:
            return {"tool": tool, "risk": None, "reasons": []}
        risk = predict(state["path"], state["before"], state["after"])
        return {"tool": tool, "risk": risk.score, "reasons": risk.top_reasons}

    def explain(state: BotState) -> BotState:
        tool = state["tool"]
        if tool:
            change = (
                f"Description of tool `{tool}`.\n"
                f"Before: {_description(state['before'], tool)}\n"
                f"After: {_description(state['after'], tool)}"
            )
        else:
            change = f"File {state['path']}.\nBefore:\n{state['before']}\nAfter:\n{state['after']}"
        reasons = "; ".join(state["reasons"]) or "none available"
        text = ask(
            "You explain why a change to an AI agent could make it worse. Use only the facts "
            "given. Two short sentences, plain words.",
            f"{change}\nSignals from the risk model: {reasons}",
        )
        return {"explanation": text}

    def propose_fix(state: BotState) -> BotState:
        path, before, after, tool = state["path"], state["before"], state["after"], state["tool"]
        candidates = []
        if tool:
            others = "\n".join(
                f"- {d.name}: {d.text}" for d in tool_descriptions(after) if d.name != tool
            )
            text = ask(
                "You write tool descriptions for an AI agent. Say what the tool returns and when "
                "to use it, and make it clearly different from the other tools. One or two "
                "sentences. Reply with the description only.",
                f"Tool: {tool}\nOld description: {_description(before, tool)}\n"
                f"New description, which made the agent worse: {_description(after, tool)}\n"
                f"Other tools:\n{others}",
            )
            text = " ".join(text.strip().strip('"`').split())
            if text and text not in (_description(before, tool), _description(after, tool)):
                candidates.append(Fix("rewrite", set_description(after, tool, text), text))
            old = _description(before, tool)
            candidates.append(Fix("revert", set_description(after, tool, old), old))
        elif file_type(path) in {"prompt", "config"}:
            candidates.append(Fix("revert", before, before))
        return {"candidates": candidates}

    def verify_fix(state: BotState) -> BotState:
        path, tool = state["path"], state["tool"]
        if not state["candidates"]:
            return {"broken_scores": [], "trials": [], "fix": None}
        broken = evaluate(path, state["after"], tool)
        trials: list[dict[str, Any]] = []
        for fix in state["candidates"]:
            scores = evaluate(path, fix.text, tool)
            p = permutation_pvalue(scores, broken)
            gain = statistics.fmean(scores) - statistics.fmean(broken)
            verified = gain > 0 and p < 0.05
            trials.append(
                {"kind": fix.kind, "scores": scores, "gain": gain, "p": p, "verified": verified}
            )
            if verified:
                return {"broken_scores": broken, "trials": trials, "fix": fix}
        return {"broken_scores": broken, "trials": trials, "fix": None}

    graph = StateGraph(BotState)
    steps = [predict_risk, explain, propose_fix, verify_fix]
    previous = START
    for step in steps:
        graph.add_node(step.__name__, step)
        graph.add_edge(previous, step.__name__)
        previous = step.__name__
    graph.add_edge(previous, END)
    return graph.compile()


def format_output(state: BotState) -> str:
    """Markdown summary. Says plainly when no fix was verified."""
    risk = "not yet measured" if state["risk"] is None else f"{state['risk']:.0%}"
    lines = [f"**Regression risk:** {risk}", "", state["explanation"], ""]
    lines += [f"- {r}" for r in state["reasons"]]
    fix = state["fix"]
    if fix is None:
        lines.append("No verified fix found.")
    else:
        t = state["trials"][-1]
        label = "Suggested rewrite" if fix.kind == "rewrite" else "Restore the old text"
        lines += [
            f"**{label}** (verified: +{t['gain'] * 100:.0f} points on the related eval cases, "
            f"p = {t['p']:.3f}, {len(t['scores'])} runs each):",
            "",
            *[f"> {line}" for line in fix.snippet.splitlines()],
        ]
    return "\n".join(lines)
