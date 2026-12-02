"""Cross-site request protection: cookie SameSite, Origin/Referer check, CORS."""

import pytest

from app.config import Settings

APP = "http://localhost:3000"  # an allowed origin in the test (non-production) settings
EVIL = "https://evil.example"


async def _signed_in(client) -> None:
    await client.post("/api/auth/register", json={
        "email": "csrf@test.com",
        "password": "Member1234",
        "full_name": "Csrf User",
    })
    await client.post("/api/auth/login", json={"username": "csrf@test.com", "password": "Member1234"})


@pytest.mark.asyncio
class TestOriginCheck:
    @pytest.mark.parametrize("path", [
        "/api/auth/logout",
        "/api/auth/sessions/revoke-others",
        "/api/auth/email-change/cancel",
    ])
    async def test_bodyless_posts_from_another_site_are_rejected(self, client, path):
        await _signed_in(client)
        r = await client.post(path, headers={"Origin": EVIL})
        assert r.status_code == 403
        assert r.json()["code"] == "csrf_origin"

    async def test_cross_site_referer_without_origin_is_rejected(self, client):
        await _signed_in(client)
        r = await client.post("/api/auth/logout", headers={"Referer": f"{EVIL}/attack.html"})
        assert r.status_code == 403

    async def test_null_origin_is_rejected(self, client):
        await _signed_in(client)
        r = await client.post("/api/auth/logout", headers={"Origin": "null"})
        assert r.status_code == 403

    async def test_cross_site_delete_cannot_remove_the_account(self, client):
        await _signed_in(client)
        r = await client.delete("/api/auth/me", headers={"Origin": EVIL})
        assert r.status_code == 403
        me = await client.get("/api/auth/me")
        assert me.status_code == 200

    async def test_same_site_requests_pass(self, client):
        await _signed_in(client)
        r = await client.post(
            "/api/auth/sessions/revoke-others",
            headers={"Origin": APP, "Referer": f"{APP}/settings.html"},
        )
        assert r.status_code == 200

    async def test_requests_without_origin_or_referer_pass(self, client):
        # Non-browser clients (mobile agent, webhooks) send neither header.
        await _signed_in(client)
        assert (await client.post("/api/auth/logout")).status_code == 200

    async def test_safe_methods_are_not_checked(self, client):
        await _signed_in(client)
        assert (await client.get("/api/auth/me", headers={"Origin": EVIL})).status_code == 200


def _settings(**overrides) -> Settings:
    return Settings(
        _env_file=None,
        SECRET_KEY="test",
        DATABASE_URL="sqlite+aiosqlite:///:memory:",
        **overrides,
    )


class TestCookieAndCorsPolicy:
    def test_session_cookie_defaults_to_samesite_lax(self):
        assert _settings().COOKIE_SAMESITE == "lax"

    def test_production_origins_exclude_loopback(self):
        prod = _settings(APP_URL="https://aries-frontend-eight.vercel.app")
        assert prod.is_production
        assert prod.frontend_origins == ["https://aries-frontend-eight.vercel.app"]

    def test_development_origins_keep_loopback(self):
        dev = _settings(APP_URL="http://localhost:3000")
        assert "http://127.0.0.1:3000" in dev.frontend_origins

    def test_explicit_development_env_keeps_loopback_for_remote_url(self):
        staging = _settings(APP_URL="https://staging.aries.example", APP_ENV="development")
        assert "http://localhost:3000" in staging.frontend_origins
