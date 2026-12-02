"""Transport security: HSTS on every response and cookie attributes (CTO brief 2.4)."""

import pytest

from app.config import Settings, settings


def _cookie_header(response, name: str) -> str:
    headers = response.headers
    values = headers.get_list("set-cookie") if hasattr(headers, "get_list") else headers.getlist("set-cookie")
    for value in values:
        if value.startswith(f"{name}="):
            return value
    raise AssertionError(f"no Set-Cookie for {name}: {values}")


def _attrs(header: str) -> set[str]:
    return {part.strip().lower() for part in header.split(";")[1:]}


@pytest.mark.asyncio
class TestHsts:
    @pytest.mark.parametrize("path", ["/health", "/api/auth/me"])
    async def test_every_response_sends_hsts_without_preload(self, client, path):
        r = await client.get(path)
        hsts = r.headers["strict-transport-security"]
        assert "max-age=31536000" in hsts
        assert "includesubdomains" in hsts.lower()
        assert "preload" not in hsts.lower()


@pytest.mark.asyncio
class TestCookieAttributes:
    async def _login(self, client):
        await client.post(
            "/api/auth/register",
            json={"email": "cookie@test.com", "password": "Member1234", "full_name": "Cookie User"},
        )
        return await client.post(
            "/api/auth/login", json={"username": "cookie@test.com", "password": "Member1234"}
        )

    async def test_session_cookie_is_httponly_secure_lax(self, client, monkeypatch):
        monkeypatch.setattr(settings, "COOKIE_SECURE", True)
        monkeypatch.setattr(settings, "COOKIE_SAMESITE", "lax")
        r = await self._login(client)
        attrs = _attrs(_cookie_header(r, settings.COOKIE_NAME))
        assert {"httponly", "secure", "samesite=lax", "path=/"} <= attrs

    async def test_logout_clears_cookie_with_the_same_attributes(self, client, monkeypatch):
        monkeypatch.setattr(settings, "COOKIE_SECURE", True)
        monkeypatch.setattr(settings, "COOKIE_SAMESITE", "lax")
        await self._login(client)
        r = await client.post("/api/auth/logout")
        attrs = _attrs(_cookie_header(r, settings.COOKIE_NAME))
        assert {"httponly", "secure", "samesite=lax", "path=/"} <= attrs
        assert "max-age=0" in attrs

    async def test_oauth_state_cookie_matches_session_cookie_policy(self, monkeypatch):
        from fastapi import Response

        from app.auth import oauth

        monkeypatch.setattr(settings, "COOKIE_SECURE", True)
        monkeypatch.setattr(settings, "COOKIE_SAMESITE", "lax")
        response = Response()
        oauth.set_state_cookie(response, "state-value")
        attrs = _attrs(_cookie_header(response, oauth.STATE_COOKIE))
        assert {"httponly", "secure", "samesite=lax"} <= attrs


def _settings(**overrides) -> Settings:
    return Settings(_env_file=None, SECRET_KEY="t", DATABASE_URL="sqlite+aiosqlite:///:memory:", **overrides)


class TestProductionCookiePolicy:
    def test_production_forces_secure_cookies(self):
        prod = _settings(APP_URL="https://aries-frontend-eight.vercel.app", COOKIE_SECURE=False)
        assert prod.is_production
        assert prod.COOKIE_SECURE is True

    def test_development_may_disable_secure_for_plain_http_localhost(self):
        dev = _settings(APP_URL="http://localhost:3000", COOKIE_SECURE=False)
        assert dev.COOKIE_SECURE is False

    def test_samesite_none_always_requires_secure(self):
        dev = _settings(APP_URL="http://localhost:3000", COOKIE_SECURE=False, COOKIE_SAMESITE="none")
        assert dev.COOKIE_SECURE is True
