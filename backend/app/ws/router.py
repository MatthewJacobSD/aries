"""Browser WebSocket endpoint.

The device-agent side (``/ws/device``) is intentionally not implemented.
Only browser clients using the session cookie can connect here.
"""

import json
import logging

from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.policies import READER_ROLES
from app.auth.service import decode_access_token, get_user_by_email
from app.config import settings
from app.database import get_db
from app.ws.manager import manager

logger = logging.getLogger("aries.ws")

router = APIRouter(tags=["ws"])

WS_CLOSE_POLICY = 1008
_ALLOWED_ROLES = [role.value for role in READER_ROLES]


async def _reject(websocket: WebSocket, reason: str) -> None:
    logger.info("WebSocket connection rejected: %s", reason)
    await websocket.close(code=WS_CLOSE_POLICY)


@router.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    db: AsyncSession = Depends(get_db),
) -> None:
    # Browsers always send Origin on WebSocket handshake. Requiring it prevents
    # cross-site WebSocket hijacking from silently using the session cookie.
    origin = websocket.headers.get("origin")
    if not origin or origin not in settings.frontend_origins:
        await _reject(websocket, "invalid or missing origin")
        return

    token = websocket.cookies.get(settings.COOKIE_NAME)
    if not token:
        await _reject(websocket, "missing session cookie")
        return

    payload = decode_access_token(token)
    email = payload.get("sub") if payload else None
    if not email:
        await _reject(websocket, "invalid session token")
        return

    user = await get_user_by_email(db, email)
    if user is None or user.role not in _ALLOWED_ROLES:
        await _reject(websocket, "unknown user or insufficient role")
        return

    await manager.connect(
        websocket,
        user_id=user.id,
        user_email=user.email,
        role=user.role,
    )

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                message = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if isinstance(message, dict) and message.get("type") == "pong":
                manager.mark_pong(websocket)
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        await manager.disconnect(websocket)
