"""Eval-result cache: on-disk JSON always, Redis in front when it is reachable."""

import contextlib
import hashlib
import json
from pathlib import Path
from typing import Any

import redis


class ResultCache:
    """Key/value store for run results. Disk is the source of truth; Redis is a fast copy."""

    def __init__(self, cache_dir: Path, redis_url: str | None = None) -> None:
        self.dir = cache_dir
        self.dir.mkdir(parents=True, exist_ok=True)
        self.redis: redis.Redis | None = None
        if redis_url:
            try:
                client = redis.Redis.from_url(redis_url, socket_connect_timeout=1)
                client.ping()
                self.redis = client
            except redis.RedisError:
                self.redis = None  # Redis down: disk cache still works

    @staticmethod
    def key(commit_sha: str, model_id: str, case_set_hash: str, run_index: int) -> str:
        return f"evalrun:{commit_sha}:{model_id}:{case_set_hash}:{run_index}"

    def _path(self, key: str) -> Path:
        return self.dir / f"{hashlib.sha256(key.encode()).hexdigest()[:32]}.json"

    def get(self, key: str) -> dict[str, Any] | None:
        if self.redis is not None:
            try:
                raw = self.redis.get(key)
                if isinstance(raw, bytes):
                    hit: dict[str, Any] = json.loads(raw)
                    return hit
            except redis.RedisError:
                pass
        path = self._path(key)
        if path.exists():
            data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
            return data
        return None

    def set(self, key: str, value: dict[str, Any]) -> None:
        raw = json.dumps(value)
        self._path(key).write_text(raw, encoding="utf-8")
        if self.redis is not None:
            with contextlib.suppress(redis.RedisError):
                self.redis.set(key, raw)
