from pathlib import Path
from urllib.parse import urlsplit

from pydantic import EmailStr, Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "0.0.0.0"}
DEV_ENVIRONMENTS = {"dev", "development", "local"}
PROD_ENVIRONMENTS = {"prod", "production"}


def _host_of(url: str | None) -> str:
    if not url or "://" not in url:
        return ""
    return (urlsplit(url).hostname or "").lower()


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore",
        populate_by_name=True,
    )

    APP_NAME: str = "Aries"
    # auto: infer production from APP_URL unless APP_ENV explicitly overrides.
    APP_ENV: str = "auto"
    DEBUG: bool = False
    SECRET_KEY: str
    DATABASE_URL: str
    APP_URL: str = "http://localhost:3000"
    APP_URL_LOCAL_DEV: str | None = None
    # Deprecated alias kept so older deployments do not silently lose an origin.
    APP_URL_DEV: str | None = None
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    COOKIE_NAME: str = "aries_session"
    COOKIE_MAX_AGE: int = 86400
    COOKIE_SECURE: bool = True
    # Lax: browser traffic is same-origin through the Vercel proxy, and Lax still
    # sends the cookie on top-level OAuth callback redirects. Cross-site POSTs
    # are additionally rejected by the Origin check in app.main.
    COOKIE_SAMESITE: str = "lax"

    # Provider credentials. The aliases match the existing local .env keys.
    GOOGLE_CLIENT_ID: str | None = Field(default=None, alias="CLIENT_ID")
    GOOGLE_CLIENT_SECRET: str | None = Field(default=None, alias="CLIENT_SECRET")
    FACEBOOK_APP_ID: str | None = Field(default=None, alias="APP_ID")
    FACEBOOK_APP_SECRET: str | None = Field(default=None, alias="APP_SECRET")
    FACEBOOK_GRAPH_VERSION: str = ""
    OAUTH_STATE_EXPIRE_MINUTES: int = 10

    STRIPE_SECRET_KEY: str | None = None
    STRIPE_WEBHOOK_SECRET: str | None = None

    SMTP_HOST: str | None = None
    SMTP_PORT: int = Field(default=587, ge=1, le=65535)
    SMTP_USER: str | None = None
    SMTP_PASSWORD: str | None = None
    SMTP_FROM: EmailStr = "noreply@aries.example"

    UPLOAD_DIR: Path = Path("./uploads")
    MAX_UPLOAD_SIZE: int = Field(default=10 * 1024 * 1024, gt=0)

    @model_validator(mode="after")
    def apply_runtime_policy(self) -> "Settings":
        """Enforce production-safe debug and cookie flags.

        Production is inferred from a non-local APP_URL unless APP_ENV says
        otherwise. Production cookies are always Secure (HTTPS only), whatever
        COOKIE_SECURE says, and SameSite=None always requires Secure.
        """
        if self.is_production:
            self.DEBUG = False
            self.COOKIE_SECURE = True
        if (self.COOKIE_SAMESITE or "").lower() == "none":
            self.COOKIE_SECURE = True
        return self

    @property
    def environment(self) -> str:
        value = (self.APP_ENV or "auto").strip().lower()
        return value or "auto"

    @property
    def is_production(self) -> bool:
        env = self.environment
        if env in PROD_ENVIRONMENTS:
            return True
        if env in DEV_ENVIRONMENTS:
            return False
        return _host_of(self.APP_URL) not in LOCAL_HOSTS

    @property
    def async_database_url(self) -> str:
        """Return a SQLAlchemy-compatible async database URL.

        Supabase and most hosts supply a plain `postgresql://` URL, but SQLAlchemy's async
        engine needs the asyncpg driver. Normalize both common PostgreSQL
        scheme spellings without changing the configured value itself.
        """
        database_url = self.DATABASE_URL
        for prefix in ("postgresql://", "postgres://"):
            if database_url.startswith(prefix):
                return f"postgresql+asyncpg://{database_url[len(prefix):]}"
        return database_url

    @property
    def app_base_url(self) -> str:
        """Public frontend origin used for OAuth redirects and links."""
        for candidate in (
            self.APP_URL,
            self.APP_URL_LOCAL_DEV,
            self.APP_URL_DEV,
            "http://localhost:3000",
        ):
            if candidate and "://" in candidate:
                return candidate.rstrip("/")
        return "http://localhost:3000"

    def oauth_redirect_uri(self, provider: str) -> str:
        return f"{self.app_base_url}/api/auth/oauth/{provider}/callback"

    @property
    def frontend_origins(self) -> list[str]:
        """Browser origins allowed by CORS and WebSocket origin checks.

        APP_URL is the production origin and is always first. APP_URL_LOCAL_DEV
        is the local-development origin; APP_URL_DEV is accepted for backward
        compatibility. The plain loopback fallbacks for static local pages are
        added only outside production.
        """
        origins: list[str] = []
        candidates = [self.APP_URL, self.APP_URL_LOCAL_DEV, self.APP_URL_DEV]
        if not self.is_production:
            candidates += ["http://localhost:3000", "http://127.0.0.1:3000"]
        for candidate in candidates:
            if not candidate or "://" not in candidate:
                continue
            origin = candidate.rstrip("/")
            if origin not in origins:
                origins.append(origin)
        return origins


settings = Settings()
