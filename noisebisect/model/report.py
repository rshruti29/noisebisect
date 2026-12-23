"""Train on the mutation dataset, evaluate, and write the metrics file and model card."""

import json
from pathlib import Path
from typing import Any

import joblib
import mlflow
import numpy as np
import pandas as pd
from sklearn.calibration import calibration_curve
from sklearn.metrics import confusion_matrix, precision_recall_curve

from noisebisect.features.extract import FEATURES
from noisebisect.model.predict import MODEL_PATH
from noisebisect.model.train import (
    MODELS,
    evaluate,
    feature_frame,
    fit_final,
    metrics,
    out_of_fold,
)

CARD = """# Risk model card

**Status: proof of concept.** Predicts whether a prompt, tool or config change makes an agent worse.

## Data
- {n} mutations of one demo agent, {positives} labeled as regressions.
- Labels come from real eval runs with `{agent_model}`: {runs} runs per mutation on up to 8 \
related cases, compared with 8 baseline runs. A regression is a drop of at least 5 points with \
p < 0.05 (one-sided permutation test).

## Results (cross-validated)
| Model | Test on | ROC-AUC | PR-AUC | Precision@10 | Brier |
|---|---|---|---|---|---|
{rows}

PR-AUC by guessing: {base_rate:.2f}. Saved model: `{chosen}`, chosen by ROC-AUC on unseen \
mutation types. Because the same scores were used for choosing, its number is slightly optimistic.

## Real changes
{real}

## Limitations
- One agent, one small model. Nothing here shows it works on other agents.
- Few examples, so every metric has a wide margin of error.
- Only related eval cases were run. Side effects on other cases were missed.
- Text similarity is word overlap (TF style), not meaning.
"""


def _curves(y: np.ndarray, scores: np.ndarray) -> dict[str, Any]:
    precision, recall, _ = precision_recall_curve(y, scores)
    actual, predicted = calibration_curve(y, scores, n_bins=5, strategy="quantile")
    return {
        "pr_curve": [
            {"recall": float(r), "precision": float(p)}
            for r, p in zip(recall, precision, strict=True)
        ],
        "calibration": [
            {"predicted": float(p), "actual": float(a)}
            for p, a in zip(predicted, actual, strict=True)
        ],
        "confusion": confusion_matrix(y, scores >= 0.5, labels=[0, 1]).tolist(),
    }


def _real_metrics(bundle: dict[str, Any], path: Path) -> dict[str, Any] | None:
    """Score the real-change set. It is never used for training."""
    if not path.exists():
        return None
    df = pd.read_json(path, lines=True)
    df = df[df["label"].isin([0, 1])]
    if df["label"].nunique() < 2:
        return None
    y = df["label"].to_numpy(dtype=int)
    return metrics(y, bundle["model"].predict_proba(feature_frame(df))[:, 1])


def train_and_report(
    dataset: Path, real: Path, metrics_out: Path, card_out: Path
) -> dict[str, Any]:
    """Full training run. Returns what was written to `metrics_out`."""
    df = pd.read_parquet(dataset)
    results = evaluate(df)
    chosen = max(results, key=lambda n: results[n]["unseen_mutation_type"]["roc_auc"])
    y = df["label"].to_numpy(dtype=int)
    oof = out_of_fold(MODELS[chosen], feature_frame(df), y, df["mutation_type"].to_numpy())
    bundle = fit_final(df, chosen)
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, MODEL_PATH)

    real_metrics = _real_metrics(bundle, real)
    report = {
        "chosen": chosen,
        "models": results,
        "real": real_metrics,
        "features": FEATURES,
        **_curves(y, oof),
    }
    metrics_out.parent.mkdir(parents=True, exist_ok=True)
    metrics_out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    rows = "\n".join(
        f"| {name} | {split.replace('_', ' ')} | {m['roc_auc']:.2f} | {m['pr_auc']:.2f} | "
        f"{m['precision_at_10']:.2f} | {m['brier']:.2f} |"
        for name, splits in results.items()
        for split, m in splits.items()
    )
    card_out.write_text(
        CARD.format(
            n=len(df),
            positives=int(y.sum()),
            agent_model="llama3.2",
            runs=len(df["mutated_scores"].iloc[0]),
            rows=rows,
            base_rate=y.mean(),
            chosen=chosen,
            real="Not yet measured."
            if real_metrics is None
            else f"{real_metrics['n']:.0f} real changes, "
            f"{real_metrics['n'] * real_metrics['base_rate']:.0f} labeled as regressions, "
            "never used in training: ROC-AUC "
            f"{real_metrics['roc_auc']:.2f}, PR-AUC {real_metrics['pr_auc']:.2f} "
            f"(guessing: 0.50 and {real_metrics['base_rate']:.2f}). The labels are manual "
            "judgments, not eval results, and the commits were picked by hand. See "
            "[data/real](data/real/README.md).",
        ),
        encoding="utf-8",
        newline="\n",
    )
    return report


def log_to_mlflow(report: dict[str, Any], uri: str) -> None:
    """Log each model's metrics as one MLflow run."""
    mlflow.set_tracking_uri(uri)
    mlflow.set_experiment("noisebisect-risk")
    for name, splits in report["models"].items():
        with mlflow.start_run(run_name=name):
            mlflow.log_param("model", name)
            for split, values in splits.items():
                mlflow.log_metrics({f"{split}_{k}": v for k, v in values.items()})
