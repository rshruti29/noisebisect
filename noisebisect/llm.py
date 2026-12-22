"""Minimal chat client for the bot. Talks to the local Ollama server."""

import json
import urllib.request

from noisebisect.config import get_settings

DEFAULT_MODEL = "llama3.2"


def chat(system: str, user: str, max_tokens: int = 300) -> str:
    """One deterministic completion."""
    s = get_settings()
    payload = {
        "model": s.bot_model or DEFAULT_MODEL,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "stream": False,
        "options": {"temperature": 0, "seed": 0, "num_predict": max_tokens},
    }
    req = urllib.request.Request(
        f"{s.ollama_url}/api/chat",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=300) as resp:
        return str(json.loads(resp.read())["message"]["content"]).strip()
