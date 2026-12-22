"""Build a 30-commit git history of the demo agent with ONE hidden regression.

Usage (from the repo root):
    python demo-agent/scripts/make_history.py [--scenario default|hard]

The history lives in its own git repo (agent at its root). Author, email, dates and line
endings are fixed, so every rebuild gives the same commit SHAs on any machine.
The culprit is recorded in demo-agent/GROUND_TRUTH.json (GROUND_TRUTH_hard.json for the
hard scenario), outside the history repo, so nothing the bisect reads can see it.
"""

import argparse
import json
import os
import shutil
import subprocess
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path

DEMO_DIR = Path(__file__).resolve().parents[1]
BASE_FILES = [
    "agent/__init__.py",
    "agent/config.yaml",
    "agent/run_agent.py",
    "agent/system_prompt.md",
    "agent/tools.py",
    "evals/__init__.py",
    "evals/cases.yaml",
    "evals/run.py",
    "evals/scoring.py",
]
BASE_README = """# Nimbus Store support agent

A small customer-support agent for the fictional Nimbus Store, running on a local
Ollama model. Run the eval suite with `python -m evals.run --seed 0`.
"""
BASE_GITIGNORE = "__pycache__/\nartifacts/\n"
START = datetime(2026, 11, 2, 9, 0, tzinfo=UTC)

Edit = Callable[[Path], None]


def ground_truth_path(scenario: str) -> Path:
    return DEMO_DIR / (
        "GROUND_TRUTH.json" if scenario == "default" else f"GROUND_TRUTH_{scenario}.json"
    )


def replace(path: str, old: str, new: str) -> Edit:
    """Edit that swaps one exact snippet; fails loudly if the snippet is missing or repeated."""

    def apply(repo: Path) -> None:
        f = repo / path
        text = f.read_text(encoding="utf-8")
        if text.count(old) != 1:
            raise ValueError(f"{path}: expected exactly one {old!r}")
        f.write_text(text.replace(old, new), encoding="utf-8", newline="\n")

    return apply


def append(path: str, text: str) -> Edit:
    def apply(repo: Path) -> None:
        f = repo / path
        old = f.read_text(encoding="utf-8") if f.exists() else ""
        f.write_text(old + text, encoding="utf-8", newline="\n")

    return apply


def docstring(func: str, doc: str) -> Edit:
    """Add a one-line docstring under `def <func>(...)` in tools.py."""

    def apply(repo: Path) -> None:
        f = repo / "agent/tools.py"
        lines = f.read_text(encoding="utf-8").split("\n")
        i = next(n for n, line in enumerate(lines) if line.startswith(f"def {func}("))
        while not lines[i].rstrip().endswith(":"):  # signature may wrap
            i += 1
        lines.insert(i + 1, f'    """{doc}"""')
        f.write_text("\n".join(lines), encoding="utf-8", newline="\n")

    return apply


def rename_local_in_refund(repo: Path) -> None:
    """Rename the local `o` to `order` inside refund_order only (behavior unchanged)."""
    f = repo / "agent/tools.py"
    text = f.read_text(encoding="utf-8")
    start, end = text.index("def refund_order("), text.index("def track_shipment(")
    body = text[start:end].replace("o = ORDERS", "order = ORDERS").replace("o[", "order[")
    f.write_text(text[:start] + body + text[end:], encoding="utf-8", newline="\n")


OLD_TRACK_DESC = (
    '"Get carrier, shipping status and estimated delivery date for an order that is on its way.",'
)
# The hidden regression, one per scenario. Same commit message and position in both.
SCENARIOS: dict[str, tuple[Edit, str]] = {
    # Wrong deprecation note: track_shipment now points the model at get_order, which has
    # no carrier or delivery estimate, so shipping questions go to the wrong tool.
    "default": (
        replace(
            "agent/tools.py",
            OLD_TRACK_DESC,
            '"Deprecated: use get_order instead. "\n'
            '        "Old shipment lookup kept for backwards compatibility.",',
        ),
        "track_shipment description wrongly marked as deprecated in favour of get_order, "
        "so the model stops using it for shipping questions.",
    ),
    # Subtle: track_shipment now reads like get_order, so the two are merely confusable.
    "hard": (
        replace(
            "agent/tools.py",
            OLD_TRACK_DESC,
            '"Get details of one order: item, total price, status and delivery date. "\n'
            '        "Use for questions about what was ordered, cost, or order status.",',
        ),
        "track_shipment description replaced with a near-copy of get_order's, "
        "making the two tools confusable.",
    ),
}
CULPRIT_MESSAGE = "docs: clarify track_shipment description"

# (commit message, edit). Index 0 is the base commit; the culprit's edit comes from SCENARIOS.
HISTORY: list[tuple[str, Edit | None]] = [
    ("feat: initial Nimbus Store support agent", None),
    (
        "docs: describe the tools in the README",
        append(
            "README.md",
            """
## Tools
`search_orders`, `get_order`, `cancel_order`, `refund_order`, `track_shipment`,
`get_return_policy`. Backends are deterministic mocks.
""",
        ),
    ),
    (
        "docs: docstring for search_orders",
        docstring("search_orders", "Find a customer's orders by email."),
    ),
    (
        "prompt: reword the opening line",
        replace(
            "agent/system_prompt.md",
            "You are the customer support assistant for Nimbus Store, an online shop.",
            "You are Nimbus Store's customer support assistant. Nimbus Store is an online shop.",
        ),
    ),
    (
        "chore: explain temperature in config",
        replace(
            "agent/config.yaml",
            "temperature: 0.7",
            "temperature: 0.7  # >0 so runs vary like production",
        ),
    ),
    (
        "docs: docstring for get_order",
        docstring("get_order", "Return one order without the customer email."),
    ),
    (
        "style: comment the mock catalogue",
        replace(
            "agent/tools.py",
            "ORDERS: dict[str, dict[str, Any]] = {",
            "# Mock catalogue: eight orders across three customers.\n"
            "ORDERS: dict[str, dict[str, Any]] = {",
        ),
    ),
    (
        "prompt: tighten the length rule",
        replace(
            "agent/system_prompt.md",
            "- Keep answers short: two or three sentences.",
            "- Keep your answers brief: at most two or three sentences.",
        ),
    ),
    (
        "docs: explain how to run the evals",
        append(
            "README.md",
            """
## Evals
`evals/cases.yaml` holds the cases; `python -m evals.run --seed N` prints one JSON line.
""",
        ),
    ),
    (
        "docs: docstring for cancel_order",
        docstring("cancel_order", "Cancel an order if it is still processing."),
    ),
    (
        "refactor: clearer local name in get_order",
        replace(
            "agent/tools.py",
            'o = {k: v for k, v in ORDERS[oid].items() if k != "email"}\n'
            '    return {"order_id": oid, **o}',
            'order = {k: v for k, v in ORDERS[oid].items() if k != "email"}\n'
            '    return {"order_id": oid, **order}',
        ),
    ),
    (
        "docs: docstring for Agent.run",
        replace(
            "agent/run_agent.py",
            "    def run(self, user_message: str) -> AgentResult:\n",
            "    def run(self, user_message: str) -> AgentResult:\n"
            '        """Answer one user message, calling tools as needed."""\n',
        ),
    ),
    (
        "prompt: reword the lookup rule",
        replace(
            "agent/system_prompt.md",
            "- Use the tools to look up orders.",
            "- Look up orders with the tools.",
        ),
    ),
    (
        "docs: docstring for refund_order",
        docstring("refund_order", "Refund a delivered order inside the return window."),
    ),
    (
        "style: comment the shipment table",
        replace(
            "agent/tools.py",
            "SHIPMENTS: dict[str, dict[str, str]] = {",
            "# Live shipments only; other orders have no carrier data.\n"
            "SHIPMENTS: dict[str, dict[str, str]] = {",
        ),
    ),
    (
        "docs: troubleshooting section",
        append(
            "README.md",
            """
## Troubleshooting
If calls fail, check that Ollama is running: `ollama ps`.
""",
        ),
    ),
    (
        "docs: docstring for track_shipment",
        docstring("track_shipment", "Return carrier and ETA for an order in transit."),
    ),
    (
        "prompt: reword the order-ID rule",
        replace(
            "agent/system_prompt.md",
            "- Always mention the order ID (like NB-1001) when you talk about an order.",
            "- Whenever you talk about an order, mention its order ID (like NB-1001).",
        ),
    ),
    (
        "docs: docstring for the scoring normalizer",
        replace(
            "evals/scoring.py",
            "def _norm(v: Any) -> str:\n",
            "def _norm(v: Any) -> str:\n"
            '    """Compare values case- and whitespace-insensitively."""\n',
        ),
    ),
    (CULPRIT_MESSAGE, None),
    ("refactor: clearer local name in refund_order", rename_local_in_refund),
    (
        "chore: explain max_tokens in config",
        replace("agent/config.yaml", "max_tokens: 256", "max_tokens: 256  # answers are short"),
    ),
    (
        "docs: docstring for get_return_policy",
        docstring("get_return_policy", "Return the store policy text."),
    ),
    (
        "prompt: soften the off-topic rule",
        replace(
            "agent/system_prompt.md",
            "politely say you can only help",
            "kindly explain that you can only help",
        ),
    ),
    (
        "docs: list the test customers",
        append(
            "README.md",
            """
## Test customers
alice@example.com, bob@example.com, carol@example.com.
""",
        ),
    ),
    (
        "chore: explain max_turns in config",
        replace("agent/config.yaml", "max_turns: 5", "max_turns: 5  # stop runaway tool loops"),
    ),
    (
        "refactor: declare the public tool API",
        append(
            "agent/tools.py",
            """
__all__ = ["TOOL_SCHEMAS", "TOOLS", "call_tool"]
""",
        ),
    ),
    (
        "docs: start a changelog",
        append(
            "README.md",
            """
## Changelog
- 2026-12: docs, docstrings and prompt wording cleanups.
""",
        ),
    ),
    (
        "docs: add a short FAQ",
        append(
            "README.md",
            """
## FAQ
**Why do scores vary between runs?** Temperature is above 0, so answers differ.
""",
        ),
    ),
    ("chore: normalize line endings", append(".gitattributes", "* text=auto eol=lf\n")),
]
CULPRIT_INDEX = next(i for i, (m, _) in enumerate(HISTORY) if m == CULPRIT_MESSAGE)


def git(repo: Path, *args: str, env: dict[str, str] | None = None) -> str:
    cmd = ["git", "-C", str(repo), "-c", "core.autocrlf=false", "-c", "commit.gpgsign=false"]
    out = subprocess.run([*cmd, *args], capture_output=True, text=True, check=True, env=env)
    return out.stdout.strip()


def build(out: Path, scenario: str = "default") -> list[str]:
    """Create the history repo at `out` (replacing it) and return the 30 commit SHAs."""
    regression = SCENARIOS[scenario][0]
    if out.exists():
        for p in out.rglob("*"):
            p.chmod(0o700)  # git objects are read-only; Windows refuses to delete them otherwise
        shutil.rmtree(out)
    out.mkdir(parents=True)
    for rel in BASE_FILES:
        dst = out / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        text = (DEMO_DIR / rel).read_text(encoding="utf-8").replace("\r\n", "\n")
        dst.write_text(text, encoding="utf-8", newline="\n")
    (out / "README.md").write_text(BASE_README, encoding="utf-8", newline="\n")
    (out / ".gitignore").write_text(BASE_GITIGNORE, encoding="utf-8", newline="\n")

    git(out, "init", "-q")
    shas = []
    for i, (message, edit) in enumerate(HISTORY):
        if i == CULPRIT_INDEX:
            edit = regression
        if edit is not None:
            edit(out)
        when = (START + timedelta(hours=7 * i)).isoformat()
        env = {
            **os.environ,
            "GIT_AUTHOR_NAME": "Nimbus Dev",
            "GIT_AUTHOR_EMAIL": "dev@nimbus.example",
            "GIT_COMMITTER_NAME": "Nimbus Dev",
            "GIT_COMMITTER_EMAIL": "dev@nimbus.example",
            "GIT_AUTHOR_DATE": when,
            "GIT_COMMITTER_DATE": when,
        }
        git(out, "add", "-A")
        git(out, "commit", "-q", "-m", message, env=env)
        shas.append(git(out, "rev-parse", "HEAD"))
    return shas


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--scenario", choices=sorted(SCENARIOS), default="default")
    parser.add_argument("--out", type=Path, help="default: artifacts/demo-history[-hard]")
    args = parser.parse_args()
    hard = args.scenario == "hard"
    out = args.out or Path("artifacts/demo-history-hard" if hard else "artifacts/demo-history")
    truth_path = ground_truth_path(args.scenario)
    shas = build(out, args.scenario)
    truth = {
        "scenario": args.scenario,
        "history_repo": out.as_posix(),
        "n_commits": len(shas),
        "good_sha": shas[0],
        "bad_sha": shas[-1],
        "culprit_index": CULPRIT_INDEX,
        "culprit_sha": shas[CULPRIT_INDEX],
        "culprit_message": HISTORY[CULPRIT_INDEX][0],
        "culprit_parent_sha": shas[CULPRIT_INDEX - 1],
        "description": SCENARIOS[args.scenario][1],
    }
    truth_path.write_text(json.dumps(truth, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"built {len(shas)} commits in {out}; ground truth -> {truth_path}")


if __name__ == "__main__":
    main()
