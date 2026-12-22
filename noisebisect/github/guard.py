"""PR guard: score every changed prompt, tool and config file and write one comment."""

import subprocess
from dataclasses import dataclass

from noisebisect.features.extract import file_type
from noisebisect.model.predict import Risk, predict_risk

GUARDED = {"prompt", "tool", "config"}
IGNORED_FOLDERS = ("tests/", "web/", ".github/")


@dataclass(frozen=True)
class FileRisk:
    path: str
    risk: Risk


def _git(repo: str, *args: str) -> str:
    return subprocess.run(
        ["git", "-C", repo, *args],
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    ).stdout


def score_range(repo: str, base: str, head: str) -> list[FileRisk]:
    """Risk of each guarded file modified between two commits, highest first."""
    names = _git(repo, "diff", "--name-only", "-z", "--diff-filter=M", base, head).split("\0")
    paths = [p for p in names if p and not p.startswith(IGNORED_FOLDERS)]
    scored = [
        FileRisk(
            p, predict_risk(p, _git(repo, "show", f"{base}:{p}"), _git(repo, "show", f"{head}:{p}"))
        )
        for p in paths
        if file_type(p) in GUARDED
    ]
    return sorted(scored, key=lambda f: -f.risk.score)


def commit_risk(repo: str, sha: str) -> float:
    """Highest file risk in one commit; 0 if it touches nothing the model sees."""
    return max((f.risk.score for f in score_range(repo, f"{sha}^", sha)), default=0.0)


def format_comment(files: list[FileRisk]) -> str:
    """Markdown PR comment. File names come from the PR, so they stay inside code spans."""
    if not files:
        return "### NoiseBisect\nNo prompt, tool or config changes to check."
    lines = [
        "### NoiseBisect",
        f"**Highest regression risk: {files[0].risk.score:.0%}**",
        "",
        "| File | Risk | Why |",
        "|---|---|---|",
    ]
    for f in files:
        name = f.path.replace("`", "").replace("|", "").replace("\n", " ")
        lines.append(f"| `{name}` | {f.risk.score:.0%} | {'; '.join(f.risk.top_reasons) or '—'} |")
    lines += [
        "",
        "This is a prediction from a small proof-of-concept model. No evals ran on this PR. "
        "To look for a verified fix, run `noisebisect review` locally.",
    ]
    return "\n".join(lines)
