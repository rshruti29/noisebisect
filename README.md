# NoiseBisect

AI-regression guard for LLM apps and agents. Work in progress — see `NOISEBISECT_SPEC.md`.

## Dev setup

```bash
uv sync                  # creates .venv with Python 3.12
cp .env.example .env     # fill in keys
docker compose up -d     # postgres, redis, mlflow
uv run pytest
```

Results: not yet measured.
