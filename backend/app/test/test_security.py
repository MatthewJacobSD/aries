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

    async def test_delete_cleans_linked_data_and_retains_workspace_history(self, client, test_engine):
        """Account deletion removes personal rows but keeps workspace records/logs."""
        from sqlalchemy import select
        from sqlalchemy.ext.asyncio import AsyncSession

        from app.auth.password_reset import create_reset_token
        from app.auth.service import get_user_by_email
        from app.models.activity import Activity
        from app.models.campaign import Campaign
        from app.models.password_reset import PasswordResetToken
        from app.models.task import Task
        from app.models.user import User

        reg = await client.post("/api/auth/register", json={
            "email": "delete-full@test.com",
            "password": "Delete1234",
            "full_name": "Delete Full User",
        })
        assert reg.status_code == 201
        user_id = reg.json()["id"]
        login = await client.post("/api/auth/login", json={
            "username": "delete-full@test.com",
            "password": "Delete1234",
        })
        assert login.status_code == 200

        async with AsyncSession(test_engine, expire_on_commit=False) as db:
            user = await get_user_by_email(db, "delete-full@test.com")
            assert user is not None
            await create_reset_token(db, user)

        client_r = await client.post("/api/clients", json={
            "name": "Deletion Client", "contact_email": "deletion@test.com",
        })
        camp_r = await client.post("/api/campaigns", json={
            "name": "Deletion Campaign", "client_id": client_r.json()["id"],
        })
        assert camp_r.status_code == 201
        camp_id = camp_r.json()["id"]
        task_r = await client.post("/api/tasks", json={
            "title": "Assigned task", "campaign_id": camp_id, "assigned_to": user_id,
        })
        assert task_r.status_code == 201
        task_id = task_r.json()["id"]
        assert task_r.json()["assigned_to"] == user_id

        r = await client.delete("/api/auth/me")
        assert r.status_code == 204
        cookies = r.headers.get_list("set-cookie")
        assert any(
            "aries_session=" in cookie
            and ("max-age=0" in cookie.lower() or "expires=" in cookie.lower())
            for cookie in cookies
        ), cookies

        r = await client.get("/api/auth/me")
        assert r.status_code == 401

        async with AsyncSession(test_engine, expire_on_commit=False) as db:
            users = (await db.execute(select(User).where(User.id == user_id))).scalars().all()
            assert len(users) == 1
            assert users[0].deleted_at is not None
            tokens = (
                await db.execute(
                    select(PasswordResetToken).where(PasswordResetToken.user_id == user_id)
                )
            ).scalars().all()
            assert tokens == []

            task = (await db.execute(select(Task).where(Task.id == task_id))).scalar_one()
            assert task.assigned_to is None

            campaigns = (
                await db.execute(select(Campaign).where(Campaign.id == camp_id))
            ).scalars().all()
            assert len(campaigns) == 1
            assert campaigns[0].created_by == user_id

            activities = (
                await db.execute(
                    select(Activity).where(
                        Activity.entity_type == "task",
                        Activity.entity_id == task_id,
                        Activity.actor_id == user_id,
                    )
                )
            ).scalars().all()
            assert len(activities) >= 1


class TestEnvironmentWiring:
    def test_frontend_origins_include_production_and_dev(self, monkeypatch):
        from app.config import settings

        # A remote APP_URL makes this production: the explicit dev origin stays,
        # the implicit loopback fallbacks do not.
        monkeypatch.setattr(settings, "APP_ENV", "auto")
        monkeypatch.setattr(settings, "APP_URL", "https://aries.example/")
        monkeypatch.setattr(settings, "APP_URL_DEV", "http://localhost:3000")
        assert settings.frontend_origins == [
            "https://aries.example",
            "http://localhost:3000",
        ]

    def test_production_is_inferred_and_forces_debug_off(self):
        from app.config import Settings

        s = Settings(
            _env_file=None,
            SECRET_KEY="test",
            DATABASE_URL="sqlite+aiosqlite:///:memory:",
            APP_ENV="auto",
            APP_URL="https://aries.example",
            DEBUG=True,
        )
        assert s.is_production is True
        assert s.DEBUG is False

    def test_app_env_development_overrides_production_inference(self):
        from app.config import Settings

        s = Settings(
            _env_file=None,
            SECRET_KEY="test",
            DATABASE_URL="sqlite+aiosqlite:///:memory:",
            APP_ENV="development",
            APP_URL="https://aries.example",
            DEBUG=True,
        )
        assert s.is_production is False
        assert s.DEBUG is True

    def test_async_database_url_normalizes_plain_postgres_schemes(self):
        from app.config import Settings

        for raw, expected in (
            (
                "postgresql://aries:pass@host:5432/aries",
                "postgresql+asyncpg://aries:pass@host:5432/aries",
            ),
            (
                "postgres://aries:pass@host:5432/aries",
                "postgresql+asyncpg://aries:pass@host:5432/aries",
            ),
        ):
            s = Settings(
                _env_file=None,
                SECRET_KEY="test",
                DATABASE_URL=raw,
            )
            assert s.DATABASE_URL == raw
            assert s.async_database_url == expected

    def test_async_database_url_preserves_explicit_async_and_sqlite(self):
        from app.config import Settings

        for raw in (
            "postgresql+asyncpg://aries:pass@host:5432/aries",
            "sqlite+aiosqlite:///:memory:",
        ):
            s = Settings(
                _env_file=None,
                SECRET_KEY="test",
                DATABASE_URL=raw,
            )
            assert s.async_database_url == raw

    def test_samesite_none_forces_secure_cookie(self):
        from app.config import Settings

        s = Settings(
            _env_file=None,
            SECRET_KEY="test",
            DATABASE_URL="sqlite+aiosqlite:///:memory:",
            APP_ENV="development",
            COOKIE_SAMESITE="none",
            COOKIE_SECURE=False,
        )
        assert s.COOKIE_SAMESITE == "none"
        assert s.COOKIE_SECURE is True

    def test_oauth_redirect_uses_app_url_then_local_fallback(self):
        from app.config import Settings

        production = Settings(
            _env_file=None,
            SECRET_KEY="test",
            DATABASE_URL="sqlite+aiosqlite:///:memory:",
            APP_URL="https://aries.example/",
        )
        assert production.oauth_redirect_uri("google") == (
            "https://aries.example/api/auth/oauth/google/callback"
        )

        local = Settings(
            _env_file=None,
            SECRET_KEY="test",
            DATABASE_URL="sqlite+aiosqlite:///:memory:",
            APP_URL="aries.example",
            APP_URL_LOCAL_DEV="http://localhost:3000",
        )
        assert local.app_base_url == "http://localhost:3000"
        assert local.oauth_redirect_uri("facebook") == (
            "http://localhost:3000/api/auth/oauth/facebook/callback"
        )

    def test_frontend_origins_ignore_schemeless_url(self, monkeypatch):
        from app.config import settings

        monkeypatch.setattr(settings, "APP_URL", "aries.example")
        monkeypatch.setattr(settings, "APP_URL_DEV", None)
        assert settings.frontend_origins == [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ]

    async def test_csp_allows_local_websocket(self, client):
        r = await client.get("/health")
        csp = r.headers["content-security-policy"]
        assert "connect-src 'self'" in csp
        assert "ws://localhost:8000" in csp