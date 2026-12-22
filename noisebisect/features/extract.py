"""Turn one file change into numbers the risk model can use. No LLM calls."""

import ast
import difflib
import re
from collections.abc import Iterable
from pathlib import PurePosixPath

import yaml
from sklearn.feature_extraction.text import HashingVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from noisebisect.mutations.operators import tool_descriptions

FEATURES = [
    "is_prompt",
    "is_tool",
    "is_config",
    "lines_added",
    "lines_removed",
    "char_delta",
    "no_effect",
    "semantic_change",
    "confusability_after",
    "confusability_delta",
    "tools_renamed",
    "rules_removed",
    "format_words_removed",
    "temperature_delta",
    "max_tokens_cut",
    "model_changed",
]

RULE_WORDS = re.compile(r"\b(always|never|must|only|do not|don't)\b", re.IGNORECASE)
FORMAT_WORDS = re.compile(
    r"\b(json|schema|list|format|short|brief|sentences?|mention)\b", re.IGNORECASE
)
JSON_DESCRIPTION = re.compile(r"""["']?description["']?\s*[:=]\s*(["'])(.+?)\1""")
# Hashing needs no fitting, so scores do not depend on a training vocabulary.
_VECTORIZER = HashingVectorizer(ngram_range=(1, 2), n_features=2**16, alternate_sign=False)


def similarity(a: str, b: str) -> float:
    """Cosine similarity of word and word-pair counts, 0 to 1."""
    if not a.strip() or not b.strip():
        return float(a.strip() == b.strip())
    m = _VECTORIZER.transform([a, b])
    return float(cosine_similarity(m[0], m[1])[0, 0])


def file_type(path: str) -> str:
    """prompt, tool, config, docs or code, judged from the path."""
    p = PurePosixPath(path.lower())
    if p.name.startswith(("readme", "changelog", "license")):
        return "docs"
    if "prompt" in p.as_posix():
        return "prompt"
    if "tool" in p.as_posix():
        return "tool"
    if p.suffix in {".yaml", ".yml", ".toml", ".json"}:
        return "config"
    return "docs" if p.suffix in {".md", ".rst", ".txt"} else "code"


def descriptions(source: str) -> dict[str, str]:
    """Tool descriptions by name, or by position when only `description: "..."` is found."""
    try:
        found = {d.name: d.text for d in tool_descriptions(source)}
    except SyntaxError:
        found = {}
    return found or {str(i): m.group(2) for i, m in enumerate(JSON_DESCRIPTION.finditer(source))}


def _same_behavior(path: str, before: str, after: str) -> bool:
    """True when only comments, formatting or whitespace changed."""
    try:
        if path.endswith(".py"):
            return ast.dump(ast.parse(before)) == ast.dump(ast.parse(after))
        if path.endswith((".yaml", ".yml")):
            return bool(yaml.safe_load(before) == yaml.safe_load(after))
    except (SyntaxError, yaml.YAMLError):
        return False
    return before.split() == after.split()


def _confusability(changed: Iterable[str], tools: dict[str, str]) -> float:
    scores = [
        similarity(tools[c], text)
        for c in changed
        if c in tools
        for name, text in tools.items()
        if name != c
    ]
    return max(scores, default=0.0)


def _config(text: str) -> dict[str, object]:
    try:
        data = yaml.safe_load(text)
    except yaml.YAMLError:
        return {}
    return data if isinstance(data, dict) else {}


def _number(value: object) -> float | None:
    return float(value) if isinstance(value, int | float) else None


def extract(path: str, before: str, after: str) -> dict[str, float]:
    """Feature values for one changed file, keyed by the names in FEATURES."""
    kind = file_type(path)
    diff = [
        line
        for line in difflib.ndiff(before.splitlines(), after.splitlines())
        if line[:2] in ("+ ", "- ")
    ]
    added = "\n".join(line[2:] for line in diff if line[0] == "+")
    removed = "\n".join(line[2:] for line in diff if line[0] == "-")
    f = dict.fromkeys(FEATURES, 0.0)
    f["is_prompt"] = float(kind == "prompt")
    f["is_tool"] = float(kind == "tool")
    f["is_config"] = float(kind == "config")
    f["lines_added"] = sum(line[0] == "+" for line in diff)
    f["lines_removed"] = sum(line[0] == "-" for line in diff)
    f["char_delta"] = len(after) - len(before)
    f["no_effect"] = float(_same_behavior(path, before, after))
    if f["no_effect"]:
        return f
    f["semantic_change"] = 1 - similarity(removed, added)

    if kind == "tool":
        old, new = descriptions(before), descriptions(after)
        changed = [name for name in new if old.get(name) != new[name]]
        f["confusability_after"] = _confusability(changed, new)
        f["confusability_delta"] = f["confusability_after"] - _confusability(changed, old)
        f["tools_renamed"] = len(old.keys() - new.keys())
    if kind == "prompt":
        for name, words in (("rules_removed", RULE_WORDS), ("format_words_removed", FORMAT_WORDS)):
            f[name] = max(0, len(words.findall(before)) - len(words.findall(after)))
    if kind == "config":
        old_cfg, new_cfg = _config(before), _config(after)
        t0, t1 = _number(old_cfg.get("temperature")), _number(new_cfg.get("temperature"))
        if t0 is not None and t1 is not None:
            f["temperature_delta"] = t1 - t0
        m0, m1 = _number(old_cfg.get("max_tokens")), _number(new_cfg.get("max_tokens"))
        if m0 and m1 is not None:
            f["max_tokens_cut"] = max(0.0, 1 - m1 / m0)
        f["model_changed"] = float(old_cfg.get("model") != new_cfg.get("model"))
    return f
