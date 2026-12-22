"""make_history.py: 30 reproducible commits, one culprit, ground truth in sync."""

import importlib.util
import json
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).parents[1]
spec = importlib.util.spec_from_file_location(
    "make_history", ROOT / "demo-agent" / "scripts" / "make_history.py"
)
assert spec and spec.loader
make_history = importlib.util.module_from_spec(spec)
spec.loader.exec_module(make_history)


@pytest.mark.parametrize("scenario", ["default", "hard"])
def test_history_is_reproducible_and_matches_ground_truth(tmp_path: Path, scenario: str) -> None:
    a = make_history.build(tmp_path / "a", scenario)
    b = make_history.build(tmp_path / "b", scenario)
    assert len(a) == 30
    assert a == b  # fixed author/dates/line endings => identical SHAs

    truth = json.loads(make_history.ground_truth_path(scenario).read_text("utf-8"))
    assert truth["scenario"] == scenario
    # Fails if demo-agent files change without rerunning make_history.py.
    assert truth["culprit_sha"] == a[truth["culprit_index"]]
    assert truth["good_sha"] == a[0] and truth["bad_sha"] == a[-1]


@pytest.mark.parametrize(
    ("scenario", "marker"), [("default", "Deprecated"), ("hard", "total price")]
)
def test_culprit_changes_only_the_tool_description(
    tmp_path: Path, scenario: str, marker: str
) -> None:
    shas = make_history.build(tmp_path / "h", scenario)
    c = shas[make_history.CULPRIT_INDEX]
    diff = subprocess.run(
        ["git", "-C", str(tmp_path / "h"), "show", c, "--format=", "-U0"],
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    changed = [ln for ln in diff.splitlines() if ln[:1] in "+-" and ln[:3] not in ("+++", "---")]
    removed = [ln for ln in changed if ln.startswith("-")]
    added = [ln for ln in changed if ln.startswith("+")]
    assert len(removed) == 1 and "on its way" in removed[0]
    assert len(added) == 2 and marker in added[0]
