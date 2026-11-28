from pathlib import Path

from pydantic import EmailStr, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    APP_NAME: str = "Aries"
    DEBUG: bool = False
    SECRET_KEY: str
    DATABASE_URL: str
    REDIS_URL: str = "redis://localhost:6379/0"
    APP_URL: str = "http://localhost:3000"
    APP_URL_DEV: str | None = None
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    COOKIE_NAME: str = "aries_session"
    COOKIE_MAX_AGE: int = 86400
    COOKIE_SECURE: bool = False  # Set to True in production (HTTPS)
    COOKIE_SAMESITE: str = "lax"

    STRIPE_SECRET_KEY: str | None = None
    STRIPE_WEBHOOK_SECRET: str | None = None

    SMTP_HOST: str | None = None
    SMTP_PORT: int = Field(default=587, ge=1, le=65535)
    SMTP_USER: str | None = None
    SMTP_PASSWORD: str | None = None
    SMTP_FROM: EmailStr = "noreply@aries.example"

    UPLOAD_DIR: Path = Path("./uploads")
    MAX_UPLOAD_SIZE: int = Field(default=10 * 1024 * 1024, gt=0)

    @property
    def frontend_origins(self) -> list[str]:
        """Browser origins allowed by CORS and WebSocket origin checks.

        APP_URL is the public deployment origin. APP_URL_DEV is an optional
        testing origin, so local development can fall back to localhost.
        Values without a scheme are ignored: browsers send fully qualified
        Origin headers.
        """
        origins: list[str] = []
        for candidate in (
            self.APP_URL,
            self.APP_URL_DEV,
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ):
            if not candidate or "://" not in candidate:
                continue
            origin = candidate.rstrip("/")
            if origin not in origins:
                origins.append(origin)
        return origins


settings = Settings()
