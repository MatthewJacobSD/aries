"""Google/Facebook OAuth flow tests.

Provider HTTP calls are mocked; these tests never contact Google or Facebook.
"""

from urllib.parse import parse_qs, urlsplit

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.auth import oauth as oauth_provider
from app.auth.oauth import OAuthError, OAuthProfile
from app.config import settings
from app.models.oauth_account import OAuthAccount
from app.models.user import User


GOOGLE_EMAIL = "oauth-google@test.com"
FACEBOOK_EMAIL = "oauth-facebook@test.com"


def _configure(monkeypatch, *, google=True, facebook=True):
    monkeypatch.setattr(settings, "APP_URL", "https://aries.example")
    monkeypatch.setattr(settings, "APP_ENV", "development")
    monkeypatch.setattr(
        settings, "GOOGLE_CLIENT_ID", "test-google-id" if google else None
    )
    monkeypatch.setattr(
        settings, "GOOGLE_CLIENT_SECRET", "test-google-secret" if google else None
    )
    monkeypatch.setattr(
        settings, "FACEBOOK_APP_ID", "test-facebook-id" if facebook else None
    )
    monkeypatch.setattr(
        settings, "FACEBOOK_APP_SECRET", "test-facebook-secret" if facebook else None
    )
    monkeypatch.setattr(settings, "FACEBOOK_GRAPH_VERSION", "")


def _mock_profile(monkeypatch, profile):
    async def fake_exchange(provider, code, code_verifier=None):
        assert code == "valid-code"
        return profile

    monkeypatch.setattr(
        "app.auth.router.oauth_provider.exchange_code_for_profile", fake_exchange
    )


def _google_profile(*, email=GOOGLE_EMAIL, verified=True):
    return OAuthProfile(
        provider="google",
        provider_user_id="google-123",
        email=email,
        email_verified=verified,
        full_name="Google User",
    )


def _facebook_profile(*, email=FACEBOOK_EMAIL):
    return OAuthProfile(
        provider="facebook",
        provider_user_id="facebook-456",
        email=email,
        email_verified=False,
        full_name="Facebook User",
    )


@pytest.mark.parametrize(
    ("configured", "prefix"),
    [
        ("", ""),
        ("27.0", "/v27.0"),
        ("v27.0", "/v27.0"),
        ("/v27.0/", "/v27.0"),
        ("V27.0", "/v27.0"),
    ],
)
def test_facebook_graph_version_normalization(monkeypatch, configured, prefix):
    monkeypatch.setattr(settings, "FACEBOOK_GRAPH_VERSION", configured)

    assert oauth_provider._facebook_urls() == (
        f"https://www.facebook.com{prefix}/dialog/oauth",
        f"https://graph.facebook.com{prefix}/oauth/access_token",
        f"https://graph.facebook.com{prefix}/me",
    )


def _query(location):
    return parse_qs(urlsplit(location).query)


def _set_state_cookie(client, state):
    # httpx sends domain-less test cookies on every request.
    client.cookies.set(oauth_provider.STATE_COOKIE, state)


async def _count_users(test_engine):
    factory = async_sessionmaker(test_engine, expire_on_commit=False)
    async with factory() as db:
        result = await db.execute(select(func.count(User.id)))
        return result.scalar() or 0


async def _linked_accounts(test_engine, user_id):
    factory = async_sessionmaker(test_engine, expire_on_commit=False)
    async with factory() as db:
        result = await db.execute(
            select(OAuthAccount).where(OAuthAccount.user_id == user_id)
        )
        return result.scalars().all()


async def _register_and_login(client, email, password="Password1234"):
    r = await client.post(
        "/api/auth/register",
        json={"email": email, "password": password, "full_name": "Test User"},
    )
    assert r.status_code == 201, r.text
    r = await client.post(
        "/api/auth/login", json={"username": email, "password": password}
    )
    assert r.status_code == 200, r.text
    return (await client.get("/api/auth/me")).json()


async def _register_complete_and_logout(client, email, password="Password1234"):
    """Create a returning account that should not be sent through onboarding."""
    await _register_and_login(client, email, password)
    r = await client.post("/api/auth/complete-onboarding", json={
        "role": "creator",
        "workspace": "Test Workspace",
        "platforms": ["telegram"],
        "team": "solo",
    })
    assert r.status_code == 200, r.text
    await client.post("/api/auth/logout")


class TestOAuthStart:
    async def test_start_redirects_to_google_and_sets_state_cookie(self, client, monkeypatch):
        _configure(monkeypatch)
        r = await client.get("/api/auth/oauth/google", follow_redirects=False)
        assert r.status_code == 303

        location = r.headers["location"]
        assert location.startswith(oauth_provider.GOOGLE_AUTHORIZE_URL)
        params = _query(location)
        assert params["client_id"] == ["test-google-id"]
        assert params["redirect_uri"] == [
            "https://aries.example/api/auth/oauth/google/callback"
        ]
        assert params["response_type"] == ["code"]
        assert params["scope"] == ["openid email profile"]

        state = params["state"][0]
        assert r.cookies.get(oauth_provider.STATE_COOKIE) == state
        payload = oauth_provider.decode_state(state)
        assert payload["provider"] == "google"
        assert "link_user_id" not in payload

    async def test_start_facebook_is_placeholder(self, client, monkeypatch):
        _configure(monkeypatch)
        r = await client.get("/api/auth/oauth/facebook", follow_redirects=False)
        assert r.status_code == 303
        assert r.headers["location"].endswith("oauth_error=facebook_troubleshooting")

    async def test_start_rejects_unsupported_and_unconfigured_providers(self, client, monkeypatch):
        _configure(monkeypatch, google=False)
        r = await client.get("/api/auth/oauth/twitter", follow_redirects=False)
        assert r.status_code == 303
        assert r.headers["location"].endswith("oauth_error=unsupported_provider")

        r = await client.get("/api/auth/oauth/google", follow_redirects=False)
        assert r.status_code == 303
        assert r.headers["location"].endswith("oauth_error=not_configured")

    async def test_start_link_requires_session(self, client, monkeypatch):
        _configure(monkeypatch)
        r = await client.get("/api/auth/oauth/google?link=1", follow_redirects=False)
        assert r.status_code == 303
        assert r.headers["location"].endswith("oauth_error=auth_required")

    async def test_start_link_encodes_current_user(self, client, monkeypatch):
        _configure(monkeypatch)
        user = await _register_and_login(client, "linker@test.com")
        r = await client.get("/api/auth/oauth/google?link=1", follow_redirects=False)
        state = _query(r.headers["location"])["state"][0]
        payload = oauth_provider.decode_state(state)
        assert payload["link_user_id"] == user["id"]

    @pytest.mark.parametrize(
        "next_path",
        [
            "/dashboard.html",
            "/settings.html?tab=providers",
            "/dashboard.html#tasks",
        ],
    )
    async def test_start_carries_safe_next_in_state(self, client, monkeypatch, next_path):
        _configure(monkeypatch)
        r = await client.get(
            "/api/auth/oauth/google",
            params={"next": next_path},
            follow_redirects=False,
        )
        assert r.status_code == 303
        state = _query(r.headers["location"])["state"][0]
        assert oauth_provider.decode_state(state)["next"] == next_path

    @pytest.mark.parametrize(
        "next_path",
        [
            "https://evil.example/dashboard.html",
            "//evil.example/dashboard.html",
            "/\\evil.example/dashboard.html",
            "dashboard.html",
            "/login.html",
            "/register.html",
            "/forgot-password.html",
            "/reset-password.html",
            "/dashboard/../login.html",
        ],
    )
    async def test_start_ignores_unsafe_next(self, client, monkeypatch, next_path):
        _configure(monkeypatch)
        r = await client.get(
            "/api/auth/oauth/google",
            params={"next": next_path},
            follow_redirects=False,
        )
        assert r.status_code == 303
        state = _query(r.headers["location"])["state"][0]
        assert "next" not in oauth_provider.decode_state(state)

    async def test_start_link_does_not_carry_next(self, client, monkeypatch):
        _configure(monkeypatch)
        await _register_and_login(client, "link-next@test.com")
        r = await client.get(
            "/api/auth/oauth/google",
            params={"link": "1", "next": "/dashboard.html"},
            follow_redirects=False,
        )
        state = _query(r.headers["location"])["state"][0]
        assert "next" not in oauth_provider.decode_state(state)


class TestOAuthCallback:
    async def test_google_creates_user_and_session(self, client, monkeypatch, test_engine):
        _configure(monkeypatch)
        _mock_profile(monkeypatch, _google_profile())
        state = oauth_provider.create_state("google")
        _set_state_cookie(client, state)

        r = await client.get(
            f"/api/auth/oauth/google/callback?code=valid-code&state={state}",
            follow_redirects=False,
        )
        assert r.status_code == 303
        # A brand-new account goes straight through setup, even with a next path.
        assert r.headers["location"].endswith("/onboarding.html")
        assert settings.COOKIE_NAME in r.cookies
        assert oauth_provider.STATE_COOKIE not in r.cookies or not r.cookies.get(
            oauth_provider.STATE_COOKIE
        )

        me = await client.get("/api/auth/me")
        assert me.status_code == 200
        assert me.json()["email"] == GOOGLE_EMAIL
        assert me.json()["onboarding_completed"] is False
        assert await _count_users(test_engine) == 1
        assert len(await _linked_accounts(test_engine, me.json()["id"])) == 1

    async def test_callback_redirects_to_signed_next_path(self, client, monkeypatch):
        _configure(monkeypatch)
        await _register_complete_and_logout(client, GOOGLE_EMAIL)
        _mock_profile(monkeypatch, _google_profile())
        state = oauth_provider.create_state(
            "google", next_path="/settings.html?tab=integrations#delivery"
        )
        _set_state_cookie(client, state)

        r = await client.get(
            f"/api/auth/oauth/google/callback?code=valid-code&state={state}",
            follow_redirects=False,
        )
        assert r.status_code == 303
        assert r.headers["location"] == (
            "https://aries.example/settings.html?tab=integrations#delivery"
        )

    async def test_callback_ignores_unsafe_next_in_state(self, client, monkeypatch):
        _configure(monkeypatch)
        await _register_complete_and_logout(client, GOOGLE_EMAIL)
        _mock_profile(monkeypatch, _google_profile())
        state = oauth_provider.create_state("google", next_path="//evil.example/steal")
        _set_state_cookie(client, state)

        r = await client.get(
            f"/api/auth/oauth/google/callback?code=valid-code&state={state}",
            follow_redirects=False,
        )
        assert r.status_code == 303
        assert r.headers["location"] == "https://aries.example/dashboard.html"

    async def test_google_links_verified_matching_email(self, client, monkeypatch, test_engine):
        _configure(monkeypatch)
        user = await _register_and_login(client, GOOGLE_EMAIL)
        await client.post("/api/auth/logout")
        _mock_profile(monkeypatch, _google_profile())
        state = oauth_provider.create_state("google")
        _set_state_cookie(client, state)

        r = await client.get(
            f"/api/auth/oauth/google/callback?code=valid-code&state={state}",
            follow_redirects=False,
        )
        assert r.status_code == 303
        assert await _count_users(test_engine) == 1
        links = await client.get("/api/auth/oauth/links")
        assert links.json() == {"linked": ["google"]}
        assert (await _linked_accounts(test_engine, user["id"]))[0].provider == "google"

    async def test_google_rejects_unverified_existing_email(self, client, monkeypatch, test_engine):
        _configure(monkeypatch)
        await _register_and_login(client, GOOGLE_EMAIL)
        await client.post("/api/auth/logout")
        _mock_profile(monkeypatch, _google_profile(verified=False))
        state = oauth_provider.create_state("google")
        _set_state_cookie(client, state)

        r = await client.get(
            f"/api/auth/oauth/google/callback?code=valid-code&state={state}",
            follow_redirects=False,
        )
        assert r.status_code == 303
        assert r.headers["location"].endswith("oauth_error=email_exists_unverified")
        assert settings.COOKIE_NAME not in r.cookies
        assert await _count_users(test_engine) == 1

    async def test_facebook_creates_new_user_without_email_verification(
        self, client, monkeypatch, test_engine
    ):
        _configure(monkeypatch)
        _mock_profile(monkeypatch, _facebook_profile())
        state = oauth_provider.create_state("facebook")
        _set_state_cookie(client, state)

        r = await client.get(
            f"/api/auth/oauth/facebook/callback?code=valid-code&state={state}",
            follow_redirects=False,
        )
        assert r.status_code == 303
        me = await client.get("/api/auth/me")
        assert me.json()["email"] == FACEBOOK_EMAIL
        assert await _count_users(test_engine) == 1

    async def test_explicit_link_uses_signed_in_user(self, client, monkeypatch, test_engine):
        _configure(monkeypatch)
        user = await _register_and_login(client, "manual-link@test.com")
        _mock_profile(monkeypatch, _google_profile(email="new-provider@test.com"))
        state = oauth_provider.create_state("google", link_user_id=user["id"])
        _set_state_cookie(client, state)

        r = await client.get(
            f"/api/auth/oauth/google/callback?code=valid-code&state={state}",
            follow_redirects=False,
        )
        assert r.status_code == 303
        assert r.headers["location"].endswith("settings.html?oauth_linked=google")
        assert await _count_users(test_engine) == 1
        assert (await _linked_accounts(test_engine, user["id"]))[0].provider == "google"

    async def test_explicit_link_rejects_email_from_another_user(
        self, client, monkeypatch, test_engine
    ):
        _configure(monkeypatch)
        user = await _register_and_login(client, "owner@test.com")
        await _register_and_login(client, "other@test.com")
        await client.post("/api/auth/logout")
        await client.post(
            "/api/auth/login",
            json={"username": "owner@test.com", "password": "Password1234"},
        )
        _mock_profile(monkeypatch, _google_profile(email="other@test.com"))
        state = oauth_provider.create_state("google", link_user_id=user["id"])
        _set_state_cookie(client, state)

        r = await client.get(
            f"/api/auth/oauth/google/callback?code=valid-code&state={state}",
            follow_redirects=False,
        )
        assert r.status_code == 303
        assert r.headers["location"].endswith("oauth_error=email_in_use")
        assert await _count_users(test_engine) == 2

    async def test_callback_rejects_missing_state_cookie(self, client, monkeypatch, test_engine):
        _configure(monkeypatch)
        called = []

        async def fake_exchange(provider, code, code_verifier=None):
            called.append(code)
            return _google_profile()

        monkeypatch.setattr(
            "app.auth.router.oauth_provider.exchange_code_for_profile", fake_exchange
        )
        state = oauth_provider.create_state("google")

        r = await client.get(
            f"/api/auth/oauth/google/callback?code=valid-code&state={state}",
            follow_redirects=False,
        )
        assert r.headers["location"].endswith("oauth_error=invalid_state")
        assert called == []
        assert await _count_users(test_engine) == 0

    async def test_callback_rejects_provider_mismatch(self, client, monkeypatch):
        _configure(monkeypatch)
        _mock_profile(monkeypatch, _google_profile())
        state = oauth_provider.create_state("google")
        _set_state_cookie(client, state)

        r = await client.get(
            f"/api/auth/oauth/facebook/callback?code=valid-code&state={state}",
            follow_redirects=False,
        )
        assert r.headers["location"].endswith("oauth_error=invalid_state")

    async def test_callback_rejects_expired_state(self, client, monkeypatch):
        _configure(monkeypatch)
        monkeypatch.setattr(settings, "OAUTH_STATE_EXPIRE_MINUTES", -1)
        state = oauth_provider.create_state("google")
        _set_state_cookie(client, state)

        r = await client.get(
            f"/api/auth/oauth/google/callback?code=valid-code&state={state}",
            follow_redirects=False,
        )
        assert r.headers["location"].endswith("oauth_error=invalid_state")

    async def test_callback_clears_state_and_handles_provider_error(self, client, monkeypatch):
        _configure(monkeypatch)

        async def failing_exchange(provider, code, code_verifier=None):
            raise OAuthError("provider failed")

        monkeypatch.setattr(
            "app.auth.router.oauth_provider.exchange_code_for_profile", failing_exchange
        )
        state = oauth_provider.create_state("google")
        _set_state_cookie(client, state)

        r = await client.get(
            f"/api/auth/oauth/google/callback?code=valid-code&state={state}",
            follow_redirects=False,
        )
        assert r.headers["location"].endswith("oauth_error=provider_error")
        set_cookie = r.headers.get("set-cookie", "")
        assert f"{oauth_provider.STATE_COOKIE}=" in set_cookie
        assert "Max-Age=0" in set_cookie

    async def test_callback_handles_denial(self, client, monkeypatch):
        _configure(monkeypatch)
        r = await client.get(
            "/api/auth/oauth/google/callback?error=access_denied", follow_redirects=False
        )
        assert r.headers["location"].endswith("oauth_error=denied")

    async def test_account_deletion_removes_linked_provider_records(
        self, client, monkeypatch, test_engine
    ):
        _configure(monkeypatch)
        _mock_profile(monkeypatch, _google_profile())
        state = oauth_provider.create_state("google")
        _set_state_cookie(client, state)
        await client.get(
            f"/api/auth/oauth/google/callback?code=valid-code&state={state}",
            follow_redirects=False,
        )
        me = (await client.get("/api/auth/me")).json()
        assert await _linked_accounts(test_engine, me["id"])

        r = await client.delete("/api/auth/me")
        assert r.status_code == 204, r.text
        assert not await _linked_accounts(test_engine, me["id"])
        # Soft-deleted: the user row remains but is marked deleted.
        assert await _count_users(test_engine) == 1


class TestOAuthLinks:
    async def test_links_requires_session(self, client):
        r = await client.get("/api/auth/oauth/links")
        assert r.status_code == 401
