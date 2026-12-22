"""FastAPI app: risk prediction, live bisects, commit reviews, chat and metrics."""

import asyncio
import json
import threading
from collections.abc import Iterator
from dataclasses import asdict
from itertools import count
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from noisebisect.api.store import Store
from noisebisect.bisect.engine import BisectConfig, ScoreFn, bisect
from noisebisect.bisect.gitscore import Commit, commit_range, eval_scorer
from noisebisect.config import get_settings
from noisebisect.evalrun import ResultCache
from noisebisect.evalrun.runner import DEFAULT_EVAL_CMD
from noisebisect.llm import chat
from noisebisect.model.predict import MODEL_PATH, predict_risk

ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000"]
METRICS = Path("artifacts/metrics.json")
BENCHMARKS = Path("artifacts/benchmarks.json")
# Bisecting runs the repo's own code, so clients pick from this list and never send a path.
REPOS = {"demo": "artifacts/demo-history"}


class RiskRequest(BaseModel):
    path: str = Field(max_length=500)
    before: str = Field(max_length=200_000)
    after: str = Field(max_length=200_000)


class BisectRequest(BaseModel):
    repo: str = "demo"
    good: str = Field(default="", pattern=r"^[0-9a-f]{0,40}$")
    bad: str = Field(default="", pattern=r"^[0-9a-f]{0,40}$")
    budget: int = Field(default=120, ge=16, le=500)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    review_id: str = ""


def scorer(repo: str, commits: list[Commit]) -> ScoreFn:
    """Real, cached evals. Tests replace this."""
    cache = ResultCache(Path("artifacts/cache"), get_settings().redis_url)
    return eval_scorer(repo, commits, "", DEFAULT_EVAL_CMD, cache)


def _load(path: Path) -> Any:
    if not path.exists():
        raise HTTPException(404, "not yet measured")
    return json.loads(path.read_text(encoding="utf-8"))


def create_app(db: Path = Path("artifacts/noisebisect.db")) -> FastAPI:
    app = FastAPI(title="NoiseBisect")
    app.add_middleware(
        CORSMiddleware, allow_origins=ORIGINS, allow_methods=["*"], allow_headers=["*"]
    )
    store = Store(db)
    running = threading.Lock()  # one bisect at a time: they share one GPU

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.post("/api/risk/predict")
    def risk(req: RiskRequest) -> dict[str, Any]:
        if not MODEL_PATH.exists():
            raise HTTPException(503, "risk model not trained yet")
        return asdict(predict_risk(req.path, req.before, req.after))

    @app.post("/api/bisect/start")
    def start(req: BisectRequest) -> dict[str, str]:
        if req.repo not in REPOS:
            raise HTTPException(404, "unknown repo")
        repo = REPOS[req.repo]
        good, bad = req.good, req.bad
        if not (good and bad):
            truth = _load(Path("demo-agent/GROUND_TRUTH.json"))
            good, bad = good or truth["good_sha"], bad or truth["bad_sha"]
        try:
            commits = commit_range(repo, good, bad)
        except Exception as e:  # unknown sha, or good is not before bad
            raise HTTPException(400, "cannot list commits between good and bad") from e
        if not running.acquire(blocking=False):
            raise HTTPException(409, "another bisect is running")
        try:
            job_id = store.create_job([asdict(c) for c in commits])
            threading.Thread(
                target=_run, args=(job_id, repo, commits, req.budget), daemon=True
            ).start()
        except BaseException:
            running.release()
            raise
        return {"job_id": job_id}

    def _run(job_id: str, repo: str, commits: list[Commit], budget: int) -> None:
        seq = count()
        try:
            report = bisect(
                len(commits),
                scorer(repo, commits),
                BisectConfig(budget=budget),
                emit=lambda event, data: store.add_event(job_id, next(seq), event, data),
            )
            store.finish_job(job_id, asdict(report))
        except Exception as e:  # the job must end as failed, not hang as running
            store.finish_job(job_id, None, f"{type(e).__name__}: {e}")
        finally:
            running.release()

    @app.get("/api/bisect/{job_id}")
    def job(job_id: str) -> dict[str, Any]:
        found = store.job(job_id)
        if found is None:
            raise HTTPException(404, "unknown job")
        return found

    @app.websocket("/ws/bisect/{job_id}")
    async def stream(ws: WebSocket, job_id: str) -> None:
        # CORS does not cover WebSockets, so check the origin here.
        origin = ws.headers.get("origin")
        if (origin and origin not in ORIGINS) or store.job(job_id) is None:
            await ws.close(code=1008)
            return
        await ws.accept()
        last = -1
        try:
            while True:
                current = store.job(job_id)  # read before events, so none are missed at the end
                for event in store.events(job_id, last):
                    await ws.send_json(event)
                    last = event["seq"]
                if current is None or current["status"] != "running":
                    await ws.send_json({"seq": last + 1, "event": "closed", "data": current})
                    await ws.close()
                    return
                await asyncio.sleep(0.2)
        except WebSocketDisconnect:
            return

    @app.get("/api/prs")
    def reviews() -> list[dict[str, Any]]:
        return store.reviews()

    @app.get("/api/prs/{review_id}")
    def review(review_id: str) -> dict[str, Any]:
        found = store.review(review_id)
        if found is None:
            raise HTTPException(404, "unknown review")
        return found

    @app.post("/api/chat")
    def talk(req: ChatRequest) -> StreamingResponse:
        context = "No change selected."
        if req.review_id:
            context = json.dumps(review(req.review_id))[:8000]

        def reply() -> Iterator[str]:
            try:
                text = chat(
                    "You help a developer understand a change to an AI agent. Use only the facts "
                    f"below. If they do not answer the question, say so. Be brief.\n{context}",
                    req.message,
                )
            except OSError:
                yield f"event: error\ndata: {json.dumps('The local model is not reachable.')}\n\n"
                return
            for word in text.split(" "):
                yield f"data: {json.dumps(word + ' ')}\n\n"
            yield "event: done\ndata: {}\n\n"

        return StreamingResponse(reply(), media_type="text/event-stream")

    @app.get("/api/model/metrics")
    def model_metrics() -> Any:
        return _load(METRICS)

    @app.get("/api/benchmarks")
    def benchmarks() -> Any:
        return _load(BENCHMARKS)

    return app
