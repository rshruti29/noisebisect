"""Features and risk model on generated mutations. Labels here are made up for the test."""

from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from noisebisect.features.extract import FEATURES, extract, file_type
from noisebisect.model.predict import predict_risk
from noisebisect.model.report import _real_metrics
from noisebisect.model.train import evaluate, fit_final, metrics
from noisebisect.mutations.operators import generate

MUTATIONS = generate(Path(__file__).parents[1] / "demo-agent")


def features(mutation_id: str) -> dict[str, float]:
    m = next(m for m in MUTATIONS if m.id == mutation_id)
    return extract(m.path, m.before_text, m.after_text)


def test_file_type() -> None:
    assert file_type("agent/system_prompt.md") == "prompt"
    assert file_type("agent/tools.py") == "tool"
    assert file_type("agent/config.yaml") == "config"
    assert file_type("README.md") == "docs"
    assert file_type("src/main.py") == "code"


def test_every_mutation_gets_finite_features() -> None:
    for m in MUTATIONS:
        f = extract(m.path, m.before_text, m.after_text)
        assert list(f) == FEATURES and np.isfinite(list(f.values())).all()
        if m.mutation_type == "make_tools_confusable":
            assert f["confusability_after"] == pytest.approx(1.0)
        if m.mutation_type == "rename_tool_ambiguous":
            assert f["tools_renamed"] == 1


def test_config_and_rule_features() -> None:
    assert features("change_max_tokens-00")["max_tokens_cut"] == pytest.approx(1 - 16 / 256)
    assert features("change_temperature-04")["temperature_delta"] == pytest.approx(1.1)
    assert features("remove_instruction-00")["rules_removed"] >= 1


def test_json_descriptions_in_other_repos() -> None:
    before = (
        '{"name": "a", "description": "Find a user"}, {"name": "b", "description": "Send mail"}'
    )
    f = extract("src/tools.ts", before, before.replace("Send mail", "Find a user"))
    assert f["confusability_delta"] > 0.9


def test_metrics_known_answer() -> None:
    m = metrics(np.array([0, 0, 1, 1]), np.array([0.1, 0.4, 0.35, 0.8]), k=2)
    assert m["roc_auc"] == pytest.approx(0.75)
    assert m["precision_at_2"] == pytest.approx(0.5)


def test_train_evaluate_predict() -> None:
    harmful = {"make_tools_confusable", "rename_tool_ambiguous", "change_max_tokens"}
    df = pd.DataFrame([vars(m) for m in MUTATIONS])
    df["label"] = [int(m.mutation_type in harmful) for m in MUTATIONS]
    result = evaluate(df)
    assert set(result) == {"logistic", "xgboost"}
    assert result["xgboost"]["random_folds"]["roc_auc"] > 0.8
    bundle = fit_final(df, "logistic")
    m = next(m for m in MUTATIONS if m.mutation_type == "make_tools_confusable")
    risky = predict_risk(m.path, m.before_text, m.after_text, bundle)
    assert 0.5 < risky.score <= 1 and risky.top_reasons
    assert predict_risk(m.path, m.before_text, m.before_text + "\n# x\n", bundle).score == 0


def test_unchecked_real_labels_are_never_scored(tmp_path: Path) -> None:
    rows = tmp_path / "changes.jsonl"
    rows.write_text('{"label": null}\n{"label": null}\n', encoding="utf-8")
    assert _real_metrics({}, rows) is None  # an empty bundle would crash if it were used
