"""SQLite storage for bisect jobs, their events and commit reviews."""

import json
import sqlite3
import threading
import uuid
from pathlib import Path
from typing import Any

# shortcut: SQLite with one lock, fine for one local server; move to Postgres for several
SCHEMA = """
CREATE TABLE IF NOT EXISTS bisect_jobs (
    id TEXT PRIMARY KEY, status TEXT NOT NULL, commits TEXT NOT NULL, report TEXT, error TEXT);
CREATE TABLE IF NOT EXISTS bisect_events (
    job_id TEXT NOT NULL, seq INTEGER NOT NULL, event TEXT NOT NULL, data TEXT NOT NULL,
    PRIMARY KEY (job_id, seq));
CREATE TABLE IF NOT EXISTS reviews (id TEXT PRIMARY KEY, data TEXT NOT NULL);
"""


class Store:
    def __init__(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self._db = sqlite3.connect(path, check_same_thread=False)
        self._db.executescript(SCHEMA)
        self._lock = threading.Lock()
        # Jobs run in threads, so none survives a restart.
        self._write(
            "UPDATE bisect_jobs SET status='failed', error='server restarted' "
            "WHERE status='running'"
        )

    def _write(self, sql: str, args: tuple[Any, ...] = ()) -> None:
        with self._lock, self._db:
            self._db.execute(sql, args)

    def _read(self, sql: str, args: tuple[Any, ...] = ()) -> list[tuple[Any, ...]]:
        with self._lock:
            return self._db.execute(sql, args).fetchall()

    def create_job(self, commits: list[dict[str, str]]) -> str:
        job_id = uuid.uuid4().hex
        self._write(
            "INSERT INTO bisect_jobs (id, status, commits) VALUES (?, 'running', ?)",
            (job_id, json.dumps(commits)),
        )
        return job_id

    def finish_job(self, job_id: str, report: dict[str, Any] | None, error: str = "") -> None:
        self._write(
            "UPDATE bisect_jobs SET status=?, report=?, error=? WHERE id=?",
            ("done" if report else "failed", json.dumps(report), error, job_id),
        )

    def job(self, job_id: str) -> dict[str, Any] | None:
        rows = self._read(
            "SELECT status, commits, report, error FROM bisect_jobs WHERE id=?", (job_id,)
        )
        if not rows:
            return None
        status, commits, report, error = rows[0]
        return {
            "id": job_id,
            "status": status,
            "commits": json.loads(commits),
            "report": json.loads(report) if report else None,
            "error": error or None,
        }

    def add_event(self, job_id: str, seq: int, event: str, data: dict[str, Any]) -> None:
        self._write(
            "INSERT INTO bisect_events VALUES (?, ?, ?, ?)", (job_id, seq, event, json.dumps(data))
        )

    def events(self, job_id: str, after: int = -1) -> list[dict[str, Any]]:
        rows = self._read(
            "SELECT seq, event, data FROM bisect_events WHERE job_id=? AND seq>? ORDER BY seq",
            (job_id, after),
        )
        return [{"seq": s, "event": e, "data": json.loads(d)} for s, e, d in rows]

    def save_review(self, review_id: str, data: dict[str, Any]) -> None:
        self._write("INSERT OR REPLACE INTO reviews VALUES (?, ?)", (review_id, json.dumps(data)))

    def reviews(self) -> list[dict[str, Any]]:
        return [
            json.loads(d) for (d,) in self._read("SELECT data FROM reviews ORDER BY rowid DESC")
        ]

    def review(self, review_id: str) -> dict[str, Any] | None:
        rows = self._read("SELECT data FROM reviews WHERE id=?", (review_id,))
        return json.loads(rows[0][0]) if rows else None
