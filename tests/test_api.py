"""API endpoints with fake eval scores and a fake LLM."""

import random
import time
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from noisebisect.api import app as api
from noisebisect.api.store import Store
from noisebisect.bisect.gitscore import Commit


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    rng = random.Random(0)
    commits = [Commit(f"{i:040x}", f"commit {i}") for i in range(30)]
    monkeypatch.setattr(api, "commit_range", lambda *_: commits)
    monkeypatch.setattr(
        api, "scorer", lambda *_: lambda c, _r: rng.gauss(0.65 if c >= 19 else 0.74, 0.02)
    )
    monkeypatch.setattr(api, "chat", lambda _s, _u: "It hides the tool.")
    monkeypatch.setattr(api, "METRICS", tmp_path / "metrics.json")
    monkeypatch.setattr(api, "BENCHMARKS", tmp_path / "bench.json")
    monkeypatch.setattr(api, "MODEL_PATH", tmp_path / "none.joblib")
    return TestClient(api.create_app(tmp_path / "db.sqlite"))


def test_bisect_streams_events_and_reports(client: TestClient) -> None:
    job_id = client.post("/api/bisect/start", json={"good": "a", "bad": "b"}).json()["job_id"]
    events: list[dict[str, Any]] = []
    with client.websocket_connect(f"/ws/bisect/{job_id}") as ws:
        while not events or events[-1]["event"] != "closed":
            events.append(ws.receive_json())
    names = [e["event"] for e in events]
    assert {"noise_measured", "commit_testing", "posterior_updated"} <= set(names)
    assert [e["seq"] for e in events] == list(range(len(events)))
    job = client.get(f"/api/bisect/{job_id}").json()
    assert job["status"] == "done" and job["report"]["culprit"] == 19
    assert names.count("run_completed") == job["report"]["runs_used"]


def test_failed_job_is_reported(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    def broken(*_: Any) -> Any:
        raise RuntimeError("no model")

    monkeypatch.setattr(api, "scorer", broken)
    for _ in range(2):  # the second start proves the lock was released
        r = client.post("/api/bisect/start", json={"good": "a", "bad": "b"})
        job_id = r.json()["job_id"]
        deadline = time.monotonic() + 5
        while (job := client.get(f"/api/bisect/{job_id}").json())["status"] == "running":
            assert time.monotonic() < deadline
            time.sleep(0.02)
        assert job["status"] == "failed" and "no model" in job["error"]
        time.sleep(0.05)


def test_rejects_bad_input(client: TestClient) -> None:
    assert client.post("/api/bisect/start", json={"repo": "C:/x"}).status_code == 404
    assert client.post("/api/bisect/start", json={"good": "--help"}).status_code == 422
    assert client.get("/api/bisect/nope").status_code == 404
    assert client.get("/api/prs/nope").status_code == 404
    with (
        pytest.raises(WebSocketDisconnect),
        client.websocket_connect("/ws/bisect/nope", headers={"origin": "https://evil.example"}),
    ):
        pass


def test_unmeasured_results_are_not_faked(client: TestClient) -> None:
    assert client.get("/api/model/metrics").status_code == 404
    assert client.get("/api/benchmarks").status_code == 404
    body = {"path": "p.md", "before": "a", "after": "b"}
    assert client.post("/api/risk/predict", json=body).status_code == 503


def test_chat_streams(client: TestClient) -> None:
    r = client.post("/api/chat", json={"message": "why?"})
    assert r.text.count("data: ") == 5 and "event: done" in r.text


def test_store_marks_interrupted_jobs(tmp_path: Path) -> None:
    store = Store(tmp_path / "x.db")
    job_id = store.create_job([])
    store.save_review("r1", {"id": "r1"})
    reopened = Store(tmp_path / "x.db")
    job = reopened.job(job_id)
    assert job is not None and job["status"] == "failed"
    assert reopened.reviews() == [{"id": "r1"}]
