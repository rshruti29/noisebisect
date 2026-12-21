from typer.testing import CliRunner

from noisebisect import __version__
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
