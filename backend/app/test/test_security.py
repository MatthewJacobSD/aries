"""Security tests."""

import pytest


class TestSecurityHeaders:
    async def test_security_headers_present(self, client):
        r = await client.get("/health")
        assert r.headers.get("x-content-type-options") == "nosniff"
        assert r.headers.get("x-frame-options") == "DENY"
        assert r.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
        assert "content-security-policy" in r.headers

    async def test_cors_allows_configured_origin(self, client):
        r = await client.options("/api/auth/login", headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        })
        assert r.status_code in (200, 204)
        assert r.headers.get("access-control-allow-origin") == "http://localhost:3000"
        assert r.headers.get("access-control-allow-credentials") == "true"

    async def test_cors_rejects_unknown_origin(self, client):
        r = await client.options("/api/auth/login", headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "POST",
        })
        assert r.headers.get("access-control-allow-origin") != "https://evil.example"


class TestCredentialEncryption:
    async def test_encrypt_decrypt_roundtrip(self):
        from app.auth.encryption import encrypt_value, decrypt_value
        plaintext = "my-secret-api-key-12345"
        encrypted = encrypt_value(plaintext)
        assert encrypted != plaintext
        assert decrypt_value(encrypted) == plaintext

    async def test_empty_value(self):
        from app.auth.encryption import encrypt_value, decrypt_value
        assert encrypt_value("") == ""
        assert decrypt_value("") == ""

    async def test_integration_credentials_encrypted(self, admin_client, test_engine):
        import json

        from sqlalchemy import select
        from sqlalchemy.ext.asyncio import AsyncSession

        from app.auth.encryption import decrypt_value
        from app.models.integration import Integration

        r = await admin_client.post("/api/integrations/fanvue", json={
            "creator_id": "test-creator",
            "api_key": "secret-api-key",
            "username": "testuser",
        })
        assert r.status_code == 201

        async with AsyncSession(test_engine, expire_on_commit=False) as db:
            integration = (await db.execute(select(Integration))).scalar_one()
            raw_config = integration.config or ""
            assert "secret-api-key" not in raw_config
            config = json.loads(raw_config)
            assert decrypt_value(config["api_key"]) == "secret-api-key"


class TestRateLimiting:
    async def test_rate_limit_returns_429(self, client):
        for i in range(10):
            response = await client.post("/api/auth/login", json={
                "username": f"ratelimit{i}@test.com",
                "password": "Test1234",
            })
            assert response.status_code == 401

        r = await client.post("/api/auth/login", json={
            "username": "ratelimit-final@test.com",
            "password": "Test1234",
        })
        assert r.status_code == 429
        assert r.headers.get("retry-after") == "60"


class TestAccountDeletion:
    async def test_delete_account_removes_user(self, client):
        # Register and login
        await client.post("/api/auth/register", json={
            "email": "delete@test.com",
            "password": "Delete1234",
            "full_name": "Delete User",
        })
        await client.post("/api/auth/login", json={
            "username": "delete@test.com",
            "password": "Delete1234",
        })
        r = await client.delete("/api/auth/me")
        assert r.status_code == 204
        r = await client.get("/api/auth/me")
        assert r.status_code == 401

    async def test_delete_requires_auth(self, client):
        r = await client.delete("/api/auth/me")
        assert r.status_code == 401