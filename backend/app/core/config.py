"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"

_INSECURE_DEFAULT_SECRETS = {
    "",
    "change-me-in-production-use-a-long-random-secret-key",
    "replace-this-with-a-secure-random-secret-key",
}


class Settings(BaseSettings):
    """Runtime settings for StockFlow."""

    PROJECT_NAME: str = "StockFlow"
    VERSION: str = "1.0.0"
    DESCRIPTION: str = "Production-quality Inventory and Order Management System"
    API_V1_PREFIX: str = "/api/v1"
    ENVIRONMENT: str = "development"

    DATABASE_URL: str = "postgresql+psycopg://postgres:postgres@localhost:5432/stockflow"
    DB_ECHO: bool = False

    SECRET_KEY: str = "change-me-in-production-use-a-long-random-secret-key"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    CORS_ORIGINS: list[str] = ["*"]

    model_config = SettingsConfigDict(
        env_file=(str(_BACKEND_ENV_FILE), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @model_validator(mode="after")
    def validate_production_secret_key(self) -> "Settings":
        """Refuse to boot in production/staging with a default or weak SECRET_KEY."""
        env = self.ENVIRONMENT.strip().lower()
        if env in {"production", "prod", "staging"}:
            secret = self.SECRET_KEY.strip()
            if secret in _INSECURE_DEFAULT_SECRETS or len(secret) < 32:
                raise ValueError(
                    "SECRET_KEY must be set to a strong non-default value "
                    "(at least 32 characters) when ENVIRONMENT is production/staging."
                )
        return self


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
