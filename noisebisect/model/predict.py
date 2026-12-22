"""Risk prediction for one changed file."""

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

import joblib
import pandas as pd

from noisebisect.features.extract import extract

MODEL_PATH = Path("artifacts/models/risk_model.joblib")

PHRASES = {
    "semantic_change": "the wording changed a lot ({:.0%} different)",
    "confusability_after": "the tool description is {:.2f} similar to another tool's",
    "confusability_delta": "the tool description moved closer to another tool's ({:+.2f})",
    "tools_renamed": "{:.0f} tool(s) renamed or removed",
    "rules_removed": "{:.0f} rule word(s) such as 'always' or 'never' removed",
    "format_words_removed": "{:.0f} output-format word(s) removed",
    "temperature_delta": "temperature changed by {:+.1f}",
    "max_tokens_cut": "max_tokens cut by {:.0%}",
    "model_changed": "the model was swapped",
    "lines_removed": "{:.0f} line(s) removed",
}


@dataclass(frozen=True)
class Risk:
    score: float
    top_reasons: list[str]


@lru_cache(maxsize=2)
def load(path: Path = MODEL_PATH) -> dict[str, Any]:
    """Load the trained model. Only open files you trained yourself: joblib runs code."""
    bundle: dict[str, Any] = joblib.load(path)
    return bundle


def predict_risk(path: str, before: str, after: str, bundle: dict[str, Any] | None = None) -> Risk:
    """Probability that this change makes the agent worse, with the main reasons."""
    b = bundle or load()
    f = extract(path, before, after)
    if f["no_effect"]:
        return Risk(0.0, ["only comments, formatting or whitespace changed"])
    x = pd.DataFrame([f], columns=b["features"]).astype(float)
    score = float(b["model"].predict_proba(x)[0, 1])
    scaler, clf = b["explainer"][0], b["explainer"][-1]
    push = dict(zip(b["features"], scaler.transform(x)[0] * clf.coef_[0], strict=True))
    top = sorted((n for n in PHRASES if push[n] > 0 and f[n] != 0), key=lambda n: -push[n])[:3]
    return Risk(score, [PHRASES[n].format(f[n]) for n in top])
