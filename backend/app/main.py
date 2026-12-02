import asyncio
import os

from contextlib import asynccontextmanager, suppress

from urllib.parse import urlparse

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.activities.router import router as activities_router
from app.auth.purge import purge_loop
from app.auth.router import router as auth_router
from app.campaigns.router import router as campaigns_router
from app.clients.router import router as clients_router
from app.config import settings
from app.creators.router import router as creators_router
from app.database import apply_migrations
from app.devices.router import router as devices_router
from app.files.router import router as files_router
from app.automation.router import router as automation_router
from app.payments.router import router as payments_router
from app.integrations.router import router as integrations_router
from app.settings.router import router as settings_router
from app.organisations.router import router as organisations_router
from app.commerce.router import router as orders_router
from app.tasks.router import router as tasks_router
from app.ws.manager import manager
from app.ws.router import router as ws_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    await apply_migrations()
    await manager.start()
    purge_task = asyncio.create_task(purge_loop())
    try:
        yield
    finally:
        purge_task.cancel()
        with suppress(asyncio.CancelledError):
            await purge_task
        await manager.stop()


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; "
            "script-src 'self' 'unsafe-inline'; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
            "font-src 'self' https://fonts.gstatic.com; "
            "img-src 'self' data:; "
            # Same-origin proxy covers deployed API/WS traffic. The explicit
            # localhost entries are only for local development.
            "connect-src 'self' http://localhost:8000 ws://localhost:8000 wss://localhost:8000"
        )
        return response


UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def _origin_of(url: str) -> str | None:
    parsed = urlparse(url)
    if not parsed.scheme or not parsed.netloc:
        return None
    return f"{parsed.scheme}://{parsed.netloc}"


class CSRFOriginMiddleware(BaseHTTPMiddleware):
    """Reject state-changing /api requests sent from another site.

    Browsers attach Origin (or at least Referer) to cross-site POST, PUT,
    PATCH and DELETE requests, so a request whose Origin or Referer is not an
    allowed frontend origin is refused. Requests with neither header come from
    non-browser clients (the mobile agent, server-to-server webhooks), which
    cannot ride on a victim's cookie, and are let through.
    """

    async def dispatch(self, request: Request, call_next):
        if request.method in UNSAFE_METHODS and request.url.path.startswith("/api/"):
            allowed = settings.frontend_origins
            origin = request.headers.get("origin")
            if origin is not None:
                if origin not in allowed:
                    return _csrf_rejection()
            else:
                referer = request.headers.get("referer")
                if referer and _origin_of(referer) not in allowed:
                    return _csrf_rejection()
        return await call_next(request)


def _csrf_rejection() -> JSONResponse:
    return JSONResponse(
        status_code=403,
        content={"detail": "Cross-site request rejected", "code": "csrf_origin"},
    )


app = FastAPI(
    title=settings.APP_NAME,
    debug=settings.DEBUG,
    lifespan=lifespan,
)

app.add_middleware(CSRFOriginMiddleware)
app.add_middleware(SecurityHeadersMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.frontend_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Requested-With"],
)

app.include_router(activities_router)
app.include_router(auth_router)
app.include_router(creators_router)
app.include_router(campaigns_router)
app.include_router(tasks_router)
app.include_router(clients_router)
app.include_router(devices_router)
app.include_router(files_router)
app.include_router(automation_router)
app.include_router(payments_router)
app.include_router(integrations_router)
app.include_router(settings_router)
app.include_router(organisations_router)
app.include_router(orders_router)
app.include_router(ws_router)


@app.get("/health")
async def health():
    return {"status": "ok", "service": settings.APP_NAME}


@app.get("/")
async def index_root():
    return {"message": "Backend Response is clear", "status": "ok"}


@app.get("/ping")
async def pong():
    return {"ping": "pong!"}
