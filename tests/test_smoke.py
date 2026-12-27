import json
from pathlib import Path

from typer.testing import CliRunner

from noisebisect import __version__
from noisebisect.api.store import Store
from noisebisect.cli import app
from noisebisect.config import Settings


def test_settings_read_env(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setenv("MAX_LLM_CALLS", "7")
    monkeypatch.setenv("LLM_API_KEY", "secret")
    s = Settings(_env_file=None)  # type: ignore[call-arg]
    assert s.max_llm_calls == 7
    assert "secret" not in repr(s)  # key must never leak into logs


def test_cli_version() -> None:
    result = CliRunner().invoke(app, ["version"])
    assert result.exit_code == 0
    assert __version__ in result.output


def test_record_saves_only_finished_bisects(tmp_path: Path) -> None:
    db, out = tmp_path / "x.db", tmp_path / "public" / "replay.json"
    store = Store(db)
    job_id = store.create_job([{"sha": "a", "message": "m"}])
    store.add_event(job_id, 0, "commit_testing", {"commit": 0})
    args = ["record", job_id, "--db", str(db), "--out", str(out)]
    assert CliRunner().invoke(app, args).exit_code == 1 and not out.exists()
    store.finish_job(job_id, {"culprit": 0})
    assert CliRunner().invoke(app, args).exit_code == 0
    saved = json.loads(out.read_text(encoding="utf-8"))
    assert saved["job"]["status"] == "done" and len(saved["events"]) == 1
