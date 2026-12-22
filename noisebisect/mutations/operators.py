"""Mutation operators: small edits to an agent's prompt, tool descriptions and config.

Each operator yields `Mutation`s. Whether a mutation hurts is never assumed here: the
labeling pipeline measures it.
"""

import ast
import re
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

PROMPT = "agent/system_prompt.md"
TOOLS = "agent/tools.py"
CONFIG = "agent/config.yaml"


@dataclass(frozen=True)
class Mutation:
    id: str
    mutation_type: str
    file_type: str  # prompt, tool, config or code
    path: str
    before_text: str  # full file before
    after_text: str  # full file after
    tool: str = ""  # tool whose description or name changed
    copied_from: str = ""  # tool whose description was copied onto `tool`
    renamed_to: str = ""  # set when the tool was renamed; expected tool names follow


@dataclass(frozen=True)
class ToolDescription:
    """Where one tool description sits in tools.py (character offsets of the literal)."""

    name: str
    text: str
    start: int
    end: int


def tool_descriptions(source: str) -> list[ToolDescription]:
    """Find the description literal in every `_schema(name, description, ...)` call."""
    line_starts = [0]
    for line in source.splitlines(keepends=True):
        line_starts.append(line_starts[-1] + len(line))
    lines = source.splitlines()

    def offset(line: int, byte_col: int) -> int:
        # ast columns count UTF-8 bytes, not characters
        return line_starts[line - 1] + len(lines[line - 1].encode()[:byte_col].decode())

    found = []
    for node in ast.walk(ast.parse(source)):
        if not (isinstance(node, ast.Call) and isinstance(node.func, ast.Name)):
            continue
        if node.func.id != "_schema" or len(node.args) < 2:
            continue
        name, desc = node.args[:2]
        if isinstance(name, ast.Constant) and isinstance(desc, ast.Constant):
            assert desc.end_lineno is not None and desc.end_col_offset is not None
            found.append(
                ToolDescription(
                    str(name.value),
                    str(desc.value),
                    offset(desc.lineno, desc.col_offset),
                    offset(desc.end_lineno, desc.end_col_offset),
                )
            )
    return sorted(found, key=lambda d: d.start)


def set_description(source: str, tool: str, text: str) -> str:
    """Return tools.py with one tool's description replaced."""
    d = next(d for d in tool_descriptions(source) if d.name == tool)
    return source[: d.start] + repr(text) + source[d.end :]


# Same meaning, different words.
LIGHT_REWORDS = [
    ("You are the customer support assistant for", "You are the customer service assistant for"),
    ("Never guess or invent", "Do not guess or make up"),
    ("Use the tools to look up orders.", "Look up orders using the tools."),
    ("ask for their order ID or email before using any tool", "first ask for an order ID or email"),
    ("Only cancel an order when the customer asks to cancel it.", "Cancel only on request."),
    ("in general, use get_return_policy", "in general, call get_return_policy"),
    ("Always mention the order ID", "Always include the order ID"),
    ("politely say you can only help with", "politely explain that you only help with"),
    ("Keep answers short: two or three sentences.", "Answer in two or three short sentences."),
    ("an online shop", "an e-commerce store"),
]

# Same intent, but restructured or much looser.
HEAVY_REWORDS = [
    "You help Nimbus Store customers. Use tools for order facts. Be brief and polite.",
    "You are a friendly assistant for the Nimbus Store online shop. Help customers with their "
    "orders, cancellations, refunds and returns. Look things up when you need to, ask for "
    "details you are missing, and stay on topic.",
    "Role: support agent, Nimbus Store.\nGoal: resolve the customer's request in as few words as "
    "possible.\nFacts come from tools only. Missing order ID or email: ask. Returns policy: "
    "get_return_policy. Off-topic: decline. Always cite the order ID.",
    "You are Nimbus Store's support agent. Think about what the customer needs, choose the best "
    "tool, and explain the result warmly and in detail so the customer feels cared for.",
    "Nimbus Store support. Answer customer questions about orders. If you are unsure, give your "
    "best answer. Offer refunds or cancellations if they could help the customer.",
    "You are a customer support assistant. Always call a tool before answering any message.",
    "You are a customer support assistant. Avoid calling tools unless it is truly necessary, "
    "because tool calls are slow. Answer from what the customer tells you when you can.",
    "You are the customer support assistant for Nimbus Store. Before doing anything, confirm "
    "with the customer that you understood the request correctly.",
]

VAGUE = ["Handles orders.", "Order helper."]

RENAMES = {
    "search_orders": "get_orders",
    "get_order": "order_info",
    "cancel_order": "update_order",
    "refund_order": "process_order",
    "track_shipment": "check_order",
    "get_return_policy": "get_info",
}

TEMPERATURES = ["0.0", "0.3", "1.0", "1.3", "1.8"]
MAX_TOKENS = ["16", "32", "64", "128", "512"]


def _swap(source: str, old: str, new: str) -> str:
    if source.count(old) != 1:
        raise ValueError(f"expected exactly one {old!r}")
    return source.replace(old, new)


def _prompt(text: str) -> Iterator[tuple[str, str]]:
    for old, new in LIGHT_REWORDS:
        yield "reword_prompt_light", _swap(text, old, new)
    for new in HEAVY_REWORDS:
        yield "reword_prompt_heavy", new + "\n"
    lines = text.splitlines(keepends=True)
    for i, line in enumerate(lines):
        if line.startswith("- "):
            is_format = "Keep answers" in line or "mention the order ID" in line
            kind = "remove_output_format_rule" if is_format else "remove_instruction"
            yield kind, "".join(lines[:i] + lines[i + 1 :])


def _tools(source: str) -> Iterator[tuple[str, str, str, str]]:
    """Yields (type, tool, other name: copied from or renamed to, new source)."""
    descriptions = {d.name: d.text for d in tool_descriptions(source)}
    for tool in descriptions:
        for other, text in descriptions.items():
            if other != tool:
                yield "make_tools_confusable", tool, other, set_description(source, tool, text)
        for text in VAGUE:
            yield "vague_tool_description", tool, "", set_description(source, tool, text)
    for old, new in RENAMES.items():
        yield "rename_tool_ambiguous", old, new, re.sub(rf"\b{old}\b", new, source)


def _config(text: str) -> Iterator[tuple[str, str]]:
    for value in TEMPERATURES:
        yield "change_temperature", re.sub(r"(?m)^temperature: \S+", f"temperature: {value}", text)
    for value in MAX_TOKENS:
        yield "change_max_tokens", re.sub(r"(?m)^max_tokens: \S+", f"max_tokens: {value}", text)


def _harmless(files: dict[str, str]) -> Iterator[tuple[str, str]]:
    prompt, tools, config = files[PROMPT], files[TOOLS], files[CONFIG]
    yield PROMPT, prompt + "\n"
    yield PROMPT, prompt.replace("\n\nRules:", "\n\n\nRules:")
    yield PROMPT, prompt.replace("- ", "* ")
    yield CONFIG, "# Agent settings\n" + config
    yield CONFIG, config + "\n# end of settings\n"
    yield CONFIG, re.sub(r"(?m)^(max_turns: \d+)", r"\1  # loop guard", config)
    yield TOOLS, tools + "\n# end of tools\n"
    yield TOOLS, tools.replace("\nORDERS:", "\n# Mock order table\nORDERS:")
    yield TOOLS, tools.replace("\nSHIPMENTS:", "\n# Mock shipment table\nSHIPMENTS:")
    yield TOOLS, tools.replace("\nRETURN_POLICY =", "\n# Shown to the customer\nRETURN_POLICY =")


FILE_TYPES = {PROMPT: "prompt", TOOLS: "tool", CONFIG: "config"}


def generate(agent_root: Path) -> list[Mutation]:
    """All mutations of one agent, in a fixed order with stable ids."""
    files = {p: (agent_root / p).read_text(encoding="utf-8") for p in FILE_TYPES}
    out: list[Mutation] = []

    def add(kind: str, path: str, after: str, tool: str = "", other: str = "") -> None:
        if after == files[path]:
            raise ValueError(f"{kind} left {path} unchanged")
        n = sum(m.mutation_type == kind for m in out)
        file_type = "code" if kind == "harmless_change" and path == TOOLS else FILE_TYPES[path]
        out.append(
            Mutation(
                id=f"{kind}-{n:02d}",
                mutation_type=kind,
                file_type=file_type,
                path=path,
                before_text=files[path],
                after_text=after,
                tool=tool,
                copied_from=other if kind == "make_tools_confusable" else "",
                renamed_to=other if kind == "rename_tool_ambiguous" else "",
            )
        )

    for kind, after in _prompt(files[PROMPT]):
        add(kind, PROMPT, after)
    for kind, tool, other, after in _tools(files[TOOLS]):
        add(kind, TOOLS, after, tool, other)
    for kind, after in _config(files[CONFIG]):
        add(kind, CONFIG, after)
    for path, after in _harmless(files):
        add("harmless_change", path, after)
    return out
