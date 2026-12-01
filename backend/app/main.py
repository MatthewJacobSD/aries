import os

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware

from app.activities.router import router as activities_router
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
    try:
        yield
    finally:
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


app = FastAPI(
    title=settings.APP_NAME,
    debug=settings.DEBUG,
    lifespan=lifespan,
)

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
