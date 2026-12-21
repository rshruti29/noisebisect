"""Settings loaded from environment variables (and `.env` if present)."""

from functools import lru_cache

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All runtime configuration. Field names map to upper-case env vars."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    llm_provider: str = "anthropic"
    llm_api_key: SecretStr | None = None
    agent_model: str = ""
    bot_model: str = ""
    vision_model: str = ""
    embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"

    database_url: str = "postgresql://noisebisect:noisebisect@localhost:5432/noisebisect"
    redis_url: str = "redis://localhost:6379/0"
    mlflow_tracking_uri: str = "http://localhost:5000"

    max_llm_calls: int = 500
    max_usd: float = 5.0

    github_token: SecretStr | None = None


@lru_cache
def get_settings() -> Settings:
    """Return the process-wide settings (read once)."""
    return Settings()
