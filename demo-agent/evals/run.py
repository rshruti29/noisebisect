"""Run every eval case once and print one JSON line with the scores.

Usage (from demo-agent/): python -m evals.run --seed 0
Progress goes to stderr; the final stdout line is the JSON result the runner parses.
Exit code 3 means the LLM-call limit was reached (the run is incomplete, not scored).
"""

import argparse
import json
import os
import sys
import time
from pathlib import Path

import yaml
from agent.run_agent import Agent, CallLimitReached

from evals.scoring import score_case, summarize

CASES_PATH = Path(__file__).parent / "cases.yaml"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=0)
    args = parser.parse_args()

    cases = yaml.safe_load(CASES_PATH.read_text(encoding="utf-8"))
    max_calls = os.environ.get("NOISEBISECT_MAX_CALLS")
    agent = Agent(seed=args.seed, max_calls=int(max_calls) if max_calls else None)

    start = time.monotonic()
    results, tokens = [], 0
    try:
        for i, case in enumerate(cases, 1):
            out = agent.run(case["message"])
            tokens += out.tokens
            s = score_case(case, out.tool_calls, out.answer)
            results.append(
                {
                    "id": case["id"],
                    **s,
                    "tools": [c["name"] for c in out.tool_calls],
                    "answer": out.answer,
                }
            )
            print(
                f"[{i}/{len(cases)}] {case['id']}: {'PASS' if s['passed'] else 'FAIL'}",
                file=sys.stderr,
            )
    except CallLimitReached as e:
        print(f"stopped: {e}", file=sys.stderr)
        return 3

    print(
        json.dumps(
            {
                **summarize(results),
                "n_cases": len(results),
                "llm_calls": agent.calls_used,
                "tokens": tokens,
                "cost_usd": 0.0,  # local Ollama model: no per-call cost
                "model": agent.cfg["model"],
                "duration_s": round(time.monotonic() - start, 1),
                "cases": results,
            }
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
