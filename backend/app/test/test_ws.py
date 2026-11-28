"""WebSocket authentication, broadcast, and heartbeat tests."""

import asyncio
import time

import pytest
import pytest_asyncio
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from starlette.websockets import WebSocketDisconnect

from app.config import settings
from app.database import get_db
from app.main import app
from app.ws.manager import ConnectionManager

ORIGIN = {"origin": "http://localhost:3000"}


@pytest_asyncio.fixture
async def ws_client(test_engine):
    session_factory = async_sessionmaker(
        test_engine, class_=AsyncSession, expire_on_commit=False
    )

    async def _get_test_db():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = _get_test_db
    client = TestClient(app, base_url="https://testserver")
    try:
        yield client
    finally:
        client.close()
        app.dependency_overrides.pop(get_db, None)
        from app.ws.manager import manager
        await manager.stop()


def _register(client, email, password, full_name):
    response = client.post(
        "/api/auth/register",
        json={"email": email, "password": password, "full_name": full_name},
    )
    assert response.status_code == 201, response.text


def _login(client, email, password):
    response = client.post(
        "/api/auth/login", json={"username": email, "password": password}
    )
    assert response.status_code == 200, response.text


def _ws_headers(client):
    """TestClient connects over ws://, so Secure cookies are not sent automatically."""
    token = client.cookies.get(settings.COOKIE_NAME)
    assert token, "login did not set a session cookie"
    return {**ORIGIN, "cookie": f"{settings.COOKIE_NAME}={token}"}


def test_ws_requires_session_cookie(ws_client):
    with pytest.raises(WebSocketDisconnect) as denied:
        with ws_client.websocket_connect("/ws", headers=ORIGIN):
            pass
    assert denied.value.code == 1008


def test_ws_rejects_unknown_origin(ws_client):
    _register(ws_client, "admin@test.com", "Admin1234", "Admin User")
    _login(ws_client, "admin@test.com", "Admin1234")
    with pytest.raises(WebSocketDisconnect) as denied:
        with ws_client.websocket_connect("/ws", headers={"origin": "https://evil.example"}):
            pass
    assert denied.value.code == 1008


def test_ws_broadcasts_device_status_to_authenticated_client(ws_client):
    _register(ws_client, "admin@test.com", "Admin1234", "Admin User")
    _login(ws_client, "admin@test.com", "Admin1234")

    with ws_client.websocket_connect("/ws", headers=_ws_headers(ws_client)) as websocket:
        assert websocket.receive_json()["type"] == "connection.ready"

        registered = ws_client.post(
            "/api/devices/register",
            json={
                "name": "Desk tablet",
                "platform": "android",
                "serial": "SER-WS-1",
                "creator_id": "",
            },
        )
        assert registered.status_code == 201, registered.text
        device_id = registered.json()["device_id"]

        event = websocket.receive_json()
        assert event["type"] == "device.status"
        assert event["action"] == "registered"
        assert event["data"]["id"] == device_id
        assert event["data"]["status"] == "offline"

        changed = ws_client.patch(
            f"/api/devices/{device_id}/status", json={"status": "online"}
        )
        assert changed.status_code == 200, changed.text
        event = websocket.receive_json()
        assert event["action"] == "status"
        assert event["data"]["status"] == "online"


class _FakeWebSocket:
    def __init__(self):
        self.sent = []
        self.closed_with = None

    async def accept(self):
        pass

    async def send_json(self, message):
        self.sent.append(message)

    async def close(self, code=1000):
        self.closed_with = code


@pytest.mark.asyncio
async def test_manager_broadcast_respects_roles():
    manager = ConnectionManager(heartbeat_interval=3600, stale_after=7200)
    admin_socket = _FakeWebSocket()
    buyer_socket = _FakeWebSocket()
    await manager.connect(admin_socket, user_id="a", user_email="a@test.com", role="admin")
    await manager.connect(buyer_socket, user_id="b", user_email="b@test.com", role="buyer")

    await manager.broadcast({"type": "device.status"}, allowed_roles=["admin", "creator"])

    assert any(msg["type"] == "device.status" for msg in admin_socket.sent)
    assert all(msg["type"] != "device.status" for msg in buyer_socket.sent)
    await manager.stop()


@pytest.mark.asyncio
async def test_manager_sends_ping_and_closes_stale_socket():
    manager = ConnectionManager(heartbeat_interval=0.01, stale_after=1.0)
    socket = _FakeWebSocket()
    await manager.connect(socket, user_id="a", user_email="a@test.com", role="admin")
    await manager.start()
    try:
        await asyncio.sleep(0.04)
        assert any(msg.get("type") == "ping" for msg in socket.sent)

        # Force staleness after the ping assertion so scheduler delays cannot
        # close the socket before the heartbeat has had a chance to run.
        manager._connections[socket].last_pong = time.monotonic() - 10
        await asyncio.sleep(0.04)
    finally:
        await manager.stop()

    assert socket.closed_with == 1001
