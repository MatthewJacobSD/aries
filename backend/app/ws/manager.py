"""In-process WebSocket connection tracking and broadcasting.

Redis is intentionally not used here. This manager is scoped to one backend
process; a multi-worker deployment would need a shared broker (future work).
"""

import asyncio
import logging
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone

from fastapi import WebSocket, WebSocketDisconnect

logger = logging.getLogger("aries.ws")


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass
class Connection:
    websocket: WebSocket
    user_id: str
    user_email: str
    role: str
    send_lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    last_pong: float = field(default_factory=time.monotonic)


class ConnectionManager:
    """Track authenticated browser sockets and send JSON events to them."""

    def __init__(self, heartbeat_interval: float = 30.0, stale_after: float = 75.0):
        self.heartbeat_interval = heartbeat_interval
        self.stale_after = stale_after
        self._connections: dict[WebSocket, Connection] = {}
        self._registry_lock = asyncio.Lock()
        self._heartbeat_task: asyncio.Task | None = None

    async def start(self) -> None:
        """Start the process-level ping/sweep loop. Safe to call twice."""
        if self._heartbeat_task and not self._heartbeat_task.done():
            return
        self._heartbeat_task = asyncio.create_task(
            self._heartbeat_loop(), name="aries-ws-heartbeat"
        )

    async def stop(self) -> None:
        """Stop the sweep loop and close all sockets on shutdown."""
        task = self._heartbeat_task
        self._heartbeat_task = None
        if task:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
        for websocket in list(self._connections):
            await self.disconnect(websocket, code=1001)

    async def connect(
        self,
        websocket: WebSocket,
        *,
        user_id: str,
        user_email: str,
        role: str,
    ) -> None:
        await websocket.accept()
        async with self._registry_lock:
            self._connections[websocket] = Connection(
                websocket=websocket,
                user_id=user_id,
                user_email=user_email,
                role=role,
            )
        await self.send_json(websocket, {"type": "connection.ready", "timestamp": _utc_now()})

    async def disconnect(self, websocket: WebSocket, code: int = 1000) -> None:
        async with self._registry_lock:
            connection = self._connections.pop(websocket, None)
        if connection is None:
            return
        try:
            await connection.websocket.close(code=code)
        except RuntimeError:
            # Already closed by the client or the ASGI server.
            pass

    async def send_json(self, websocket: WebSocket, message: dict) -> bool:
        """Send one JSON message. Returns False if the socket is gone."""
        async with self._registry_lock:
            connection = self._connections.get(websocket)
        if connection is None:
            return False
        try:
            async with connection.send_lock:
                await connection.websocket.send_json(message)
            return True
        except (RuntimeError, WebSocketDisconnect):
            async with self._registry_lock:
                self._connections.pop(websocket, None)
            return False

    async def broadcast(
        self,
        message: dict,
        *,
        allowed_roles: set[str] | list[str] | tuple[str, ...] | None = None,
    ) -> None:
        """Broadcast to authenticated connections allowed by event role policy."""
        async with self._registry_lock:
            connections = list(self._connections.values())
        allowed = set(allowed_roles) if allowed_roles is not None else None
        for connection in connections:
            if allowed is not None and connection.role not in allowed:
                continue
            await self.send_json(connection.websocket, message)

    def mark_pong(self, websocket: WebSocket) -> None:
        connection = self._connections.get(websocket)
        if connection is not None:
            connection.last_pong = time.monotonic()

    def is_connected(self, websocket: WebSocket) -> bool:
        return websocket in self._connections

    def connection_count(self) -> int:
        return len(self._connections)

    async def _heartbeat_loop(self) -> None:
        try:
            while True:
                await asyncio.sleep(self.heartbeat_interval)
                async with self._registry_lock:
                    connections = list(self._connections.values())
                now = time.monotonic()
                for connection in connections:
                    if now - connection.last_pong > self.stale_after:
                        logger.info("Closing stale WebSocket for user %s", connection.user_id)
                        await self.disconnect(connection.websocket, code=1001)
                    else:
                        await self.send_json(
                            connection.websocket,
                            {"type": "ping", "timestamp": _utc_now()},
                        )
        except asyncio.CancelledError:
            raise


manager = ConnectionManager()
