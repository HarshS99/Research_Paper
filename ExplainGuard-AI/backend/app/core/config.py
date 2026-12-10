"""
Core configuration settings for ExplainGuard AI.
Reads from environment variables with sensible defaults for local dev.
"""
import os
from pathlib import Path
from pydantic_settings import BaseSettings
from pydantic import field_validator


BASE_DIR = Path(__file__).resolve().parent.parent.parent.parent  # project root


class Settings(BaseSettings):
    # App
    APP_NAME: str = "ExplainGuard AI"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = True

    # Security
    SECRET_KEY: str = "CHANGE_ME_IN_PRODUCTION_use_openssl_rand_hex_32"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 8
    ALGORITHM: str = "HS256"

    # Database
    DATABASE_URL: str = f"sqlite+aiosqlite:///{BASE_DIR}/data/explainGuard.db"

    # ML
    ML_ARTIFACTS_DIR: str = str(BASE_DIR / "ml_artifacts")
    DATA_DIR: str = str(BASE_DIR / "data")
    MODEL_VERSION: str = "v1"

    # Risk thresholds (can be tuned via /settings API)
    RISK_THRESHOLD_HIGH: float = 0.70
    RISK_THRESHOLD_REVIEW: float = 0.40

    # CORS
    ALLOWED_ORIGINS: list[str] = ["http://localhost:5173", "http://localhost:3000"]

    # Rate limiting (requests per minute)
    RATE_LIMIT_PER_MINUTE: int = 300

    class Config:
        env_file = ".env"
        extra = "allow"


settings = Settings()
