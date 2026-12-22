"""Train and honestly evaluate the regression-risk model."""

from collections.abc import Callable
from typing import Any

import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.model_selection import GroupKFold, StratifiedKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost.sklearn import XGBClassifier

from noisebisect.features.extract import FEATURES, extract


def logistic() -> Any:
    return make_pipeline(
        StandardScaler(), LogisticRegression(max_iter=2000, class_weight="balanced")
    )


def xgboost() -> Any:
    # Small trees and strong shrinkage: the dataset has under 100 rows.
    return XGBClassifier(
        n_estimators=60, max_depth=2, learning_rate=0.1, subsample=0.8, random_state=0, n_jobs=2
    )


MODELS: dict[str, Callable[[], Any]] = {"logistic": logistic, "xgboost": xgboost}


def feature_frame(df: pd.DataFrame) -> pd.DataFrame:
    """Features for rows holding path, before_text and after_text."""
    rows = [
        extract(p, b, a)
        for p, b, a in zip(df["path"], df["before_text"], df["after_text"], strict=True)
    ]
    return pd.DataFrame(rows, columns=FEATURES).astype(float)


def calibrated(make: Callable[[], Any], y: np.ndarray) -> Any:
    """Platt scaling with inner folds, so the scores can be read as probabilities."""
    positives = int(y.sum())
    folds = min(3, positives, len(y) - positives)
    if folds < 2:
        raise ValueError("need at least 2 examples of each class")
    return CalibratedClassifierCV(make(), method="sigmoid", cv=folds)


def out_of_fold(
    make: Callable[[], Any], x: pd.DataFrame, y: np.ndarray, groups: np.ndarray | None
) -> np.ndarray:
    """Every row scored by a model that never saw it (nor its group, if groups are given)."""
    if groups is None:
        splits = StratifiedKFold(5, shuffle=True, random_state=0).split(x, y)
    else:
        splits = GroupKFold(min(5, len(set(groups)))).split(x, y, groups)
    scores = np.full(len(y), np.nan)
    for train, test in splits:
        scores[test] = (
            calibrated(make, y[train])
            .fit(x.iloc[train], y[train])
            .predict_proba(x.iloc[test])[:, 1]
        )
    return scores


def metrics(y: np.ndarray, scores: np.ndarray, k: int = 10) -> dict[str, float]:
    """Ranking and calibration quality. `base_rate` is what PR-AUC gives by guessing."""
    top = np.argsort(-scores, kind="stable")[:k]
    return {
        "roc_auc": float(roc_auc_score(y, scores)),
        "pr_auc": float(average_precision_score(y, scores)),
        f"precision_at_{k}": float(y[top].mean()),
        "brier": float(brier_score_loss(y, scores)),
        "base_rate": float(y.mean()),
        "n": float(len(y)),
    }


def evaluate(df: pd.DataFrame) -> dict[str, dict[str, dict[str, float]]]:
    """Cross-validated metrics per model: unseen mutation types, and random folds."""
    x, y = feature_frame(df), df["label"].to_numpy(dtype=int)
    groups = df["mutation_type"].to_numpy()
    return {
        name: {
            "unseen_mutation_type": metrics(y, out_of_fold(make, x, y, groups)),
            "random_folds": metrics(y, out_of_fold(make, x, y, None)),
        }
        for name, make in MODELS.items()
    }


def fit_final(df: pd.DataFrame, name: str) -> dict[str, Any]:
    """Fit on all rows. `explainer` is an uncalibrated logistic fit used only for reasons."""
    x, y = feature_frame(df), df["label"].to_numpy(dtype=int)
    return {
        "name": name,
        "features": FEATURES,
        "model": calibrated(MODELS[name], y).fit(x, y),
        "explainer": logistic().fit(x, y),
        "n_train": len(df),
    }
