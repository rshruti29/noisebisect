"""Tool-use loop for the Nimbus Store agent, talking to a local Ollama server."""

import json
import os
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml

from agent.tools import TOOL_SCHEMAS, call_tool

AGENT_DIR = Path(__file__).parent


class CallLimitReached(RuntimeError):
    """Raised when this process has used its LLM-call allowance."""


@dataclass
class AgentResult:
    answer: str
    tool_calls: list[dict[str, Any]] = field(default_factory=list)
    llm_calls: int = 0
    tokens: int = 0


def load_config() -> dict[str, Any]:
    cfg: dict[str, Any] = yaml.safe_load((AGENT_DIR / "config.yaml").read_text(encoding="utf-8"))
    # Env override lets the runner pin a model without editing the commit under test.
    cfg["model"] = os.environ.get("AGENT_MODEL") or cfg["model"]
    return cfg


def ollama_chat(payload: dict[str, Any]) -> dict[str, Any]:
    url = os.environ.get("OLLAMA_URL", "http://localhost:11434") + "/api/chat"
    req = urllib.request.Request(
        url, data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req, timeout=300) as resp:
        result: dict[str, Any] = json.loads(resp.read())
    return result


class Agent:
    def __init__(self, seed: int, max_calls: int | None = None) -> None:
        self.cfg = load_config()
        self.system_prompt = (AGENT_DIR / "system_prompt.md").read_text(encoding="utf-8")
        self.seed = seed
        self.max_calls = max_calls
        self.calls_used = 0

    def run(self, user_message: str) -> AgentResult:
        messages: list[dict[str, Any]] = [
            {"role": "system", "content": self.system_prompt},
            {"role": "user", "content": user_message},
        ]
        result = AgentResult(answer="")
        for _ in range(self.cfg["max_turns"]):
            if self.max_calls is not None and self.calls_used >= self.max_calls:
                raise CallLimitReached(f"LLM call limit {self.max_calls} reached")
            resp = ollama_chat(
                {
                    "model": self.cfg["model"],
                    "messages": messages,
                    "tools": TOOL_SCHEMAS,
                    "stream": False,
                    "options": {
                        "temperature": self.cfg["temperature"],
                        "seed": self.seed,
                        "num_predict": self.cfg["max_tokens"],
                    },
                }
            )
            self.calls_used += 1
            result.llm_calls += 1
            result.tokens += resp.get("prompt_eval_count", 0) + resp.get("eval_count", 0)
            msg = resp["message"]
            calls = msg.get("tool_calls") or []
            if not calls:
                result.answer = msg.get("content", "")
                return result
            messages.append(msg)
            for call in calls:
                name = call["function"]["name"]
                args = call["function"].get("arguments") or {}
                result.tool_calls.append({"name": name, "arguments": args})
                messages.append(
                    {"role": "tool", "tool_name": name, "content": call_tool(name, args)}
                )
        result.answer = "(no final answer: turn limit reached)"
        return result
