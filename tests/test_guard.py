"""PR guard and training report on made-up labels."""

import json
import subprocess
from pathlib import Path

import pandas as pd
import pytest

from noisebisect.github import guard
from noisebisect.model import report
from noisebisect.model.predict import Risk
from noisebisect.mutations.operators import generate


def test_scores_only_guarded_files(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    def git(*args: str) -> None:
        ident = ["-c", "user.name=t", "-c", "user.email=t@example.com"]
        subprocess.run(["git", "-C", str(tmp_path), *ident, *args], check=True, capture_output=True)

    git("init", "-q")
    files = ["agent/tools.py", "agent/config.yaml", "README.md", "main.py", "tests/tools.py"]
    for version in ("a = 1\n", "a = 2\n"):
        for f in files:
            (tmp_path / f).parent.mkdir(exist_ok=True)
            (tmp_path / f).write_text(version, encoding="utf-8")
        git("add", ".")
        git("commit", "-q", "-m", "x")
    monkeypatch.setattr(
        guard, "predict_risk", lambda p, _b, _a: Risk(0.8 if "tools" in p else 0.1, ["why"])
    )
    scored = guard.score_range(str(tmp_path), "HEAD~1", "HEAD")
    assert [f.path for f in scored] == ["agent/tools.py", "agent/config.yaml"]
    assert guard.commit_risk(str(tmp_path), "HEAD") == 0.8
    comment = guard.format_comment(scored)
    assert "**Highest regression risk: 80%**" in comment and "| `agent/tools.py` | 80% |" in comment
    assert "No prompt" in guard.format_comment([])


def test_training_report(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(report, "MODEL_PATH", tmp_path / "m" / "model.joblib")
    df = pd.DataFrame([vars(m) for m in generate(Path(__file__).parents[1] / "demo-agent")])
    df["label"] = df["mutation_type"].isin(["make_tools_confusable", "change_max_tokens"]) * 1
    df["mutated_scores"] = [[0.5] * 3] * len(df)
    df.to_parquet(tmp_path / "d.parquet")
    df.sample(20, random_state=0).to_json(tmp_path / "real.jsonl", orient="records", lines=True)
    out = report.train_and_report(
        tmp_path / "d.parquet",
        tmp_path / "real.jsonl",
        tmp_path / "metrics.json",
        tmp_path / "C.md",
    )
    assert json.loads((tmp_path / "metrics.json").read_text("utf-8")) == out
    assert out["real"]["n"] == 20 and sum(map(sum, out["confusion"])) == len(df)
    card = (tmp_path / "C.md").read_text("utf-8")
    assert "proof of concept" in card and "20 real changes" in card
    assert (tmp_path / "m" / "model.joblib").exists()
