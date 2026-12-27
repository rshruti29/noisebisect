FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.14.0 /uv /bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock README.md ./
RUN uv sync --frozen --no-dev --no-install-project
COPY noisebisect noisebisect
COPY demo-agent demo-agent
COPY data data
ENV PATH="/app/.venv/bin:$PATH"
RUN uv sync --frozen --no-dev \
    && python demo-agent/scripts/make_history.py \
    && noisebisect train
# Inside the container only; docker-compose.yml publishes the port on this computer alone.
CMD ["noisebisect", "serve", "--host", "0.0.0.0"]
