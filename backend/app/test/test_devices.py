"""Device registration and heartbeat tests."""


async def _register_device(admin_client, name="Test Device", serial="SERIAL-001"):
    response = await admin_client.post("/api/devices/register", json={
        "name": name,
        "platform": "android",
        "serial": serial,
        "creator_id": "creator-1",
    })
    assert response.status_code == 201
    return response.json()


class TestDeviceRegistration:
    async def test_register_device_returns_token(self, admin_client):
        data = await _register_device(admin_client)
        assert data["device_id"]
        assert data["device_token"]

    async def test_list_devices(self, admin_client):
        await _register_device(admin_client)
        response = await admin_client.get("/api/devices")
        assert response.status_code == 200
        assert response.json()["total"] == 1
        assert response.json()["items"][0]["name"] == "Test Device"


class TestDeviceHeartbeat:
    async def test_heartbeat_updates_device_status(self, admin_client, test_engine):
        from sqlalchemy.ext.asyncio import AsyncSession

        from app.devices.service import get_device

        data = await _register_device(admin_client)
        response = await admin_client.post(
            "/api/devices/heartbeat",
            headers={"X-Device-Token": data["device_token"]},
        )
        assert response.status_code == 200
        assert response.json()["device_id"] == data["device_id"]

        async with AsyncSession(test_engine, expire_on_commit=False) as db:
            device = await get_device(db, data["device_id"])
            assert device is not None
            assert device.status == "online"
            assert device.last_seen_at

    async def test_heartbeat_requires_token(self, admin_client):
        response = await admin_client.post("/api/devices/heartbeat")
        assert response.status_code == 401
        assert "missing" in response.json()["detail"].lower()

    async def test_heartbeat_rejects_invalid_token(self, admin_client):
        response = await admin_client.post(
            "/api/devices/heartbeat",
            headers={"X-Device-Token": "not-a-real-token"},
        )
        assert response.status_code == 401
        assert "invalid" in response.json()["detail"].lower()

    async def test_creator_can_register_device(self, creator_client):
        response = await creator_client.post("/api/devices/register", json={
            "name": "Creator Device",
            "platform": "android",
            "serial": "CREATOR-001",
        })
        assert response.status_code == 201
