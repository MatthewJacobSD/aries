"""Sign-in security state lives in Postgres (auth_records); Redis is not used.

Covers the flows that used to depend on Redis and silently broke without it:
one-time email-change and recovery links, the active-sessions list, revoking
sessions, sign-out, and revocation after a password change. Also checks that
the app never imports or connects to Redis.
"""

import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.auth import tokens
from app.auth.rate_limit import _rate_limits, check_rate_limit
from app.config import settings
from app.models.auth_record import AuthRecord

PASSWORD = "Member1234"
BACKEND_ROOT = Path(__file__).resolve().parents[2]


def _sessions(test_engine):
    return async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)


async def _register_and_login(client, email: str, password: str = PASSWORD) -> str:
    await client.post("/api/auth/register", json={"email": email, "password": password, "full_name": "Rec User"})
    r = await client.post("/api/auth/login", json={"username": email, "password": password})
    assert r.status_code == 200
    return client.cookies.get(settings.COOKIE_NAME)


def _capture_tokens(monkeypatch) -> list[str]:
    issued: list[str] = []
    real = tokens.issue_token

    async def spy(*args, **kwargs):
        raw = await real(*args, **kwargs)
        issued.append(raw)
        return raw

    monkeypatch.setattr(tokens, "issue_token", spy)
    return issued


def test_app_does_not_import_redis():
    code = "import sys, app.main; print('redis' in sys.modules)"
    out = subprocess.run(
        [sys.executable, "-c", code],
        cwd=BACKEND_ROOT,
        capture_output=True,
        text=True,
        env={
            **__import__("os").environ,
            "SECRET_KEY": "t",
            "DATABASE_URL": "sqlite+aiosqlite:///:memory:",
            # An unreachable Redis must make no difference.
            "REDIS_URL": "redis://10.255.255.1:6379/0",
        },
        timeout=60,
    )
    assert out.returncode == 0, out.stderr
    assert out.stdout.strip() == "False"


@pytest.mark.asyncio
class TestOneTimeLinks:
    async def test_email_change_link_works_once(self, client, monkeypatch):
        issued = _capture_tokens(monkeypatch)
        await _register_and_login(client, "old@test.com")
        r = await client.post(
            "/api/auth/email-change/request",
            json={"new_email": "new@test.com", "current_password": PASSWORD},
        )
        assert r.status_code == 200
        assert len(issued) == 1

        first = await client.post("/api/auth/email-change/confirm", json={"token": issued[0]})
        assert first.status_code == 200
        second = await client.post("/api/auth/email-change/confirm", json={"token": issued[0]})
        assert second.status_code == 400

        r = await client.post("/api/auth/login", json={"username": "new@test.com", "password": PASSWORD})
        assert r.status_code == 200

    async def test_cancelled_email_change_link_stops_working(self, client, monkeypatch):
        issued = _capture_tokens(monkeypatch)
        await _register_and_login(client, "stay@test.com")
        await client.post(
            "/api/auth/email-change/request",
            json={"new_email": "moved@test.com", "current_password": PASSWORD},
        )
        assert (await client.post("/api/auth/email-change/cancel")).status_code == 200
        r = await client.post("/api/auth/email-change/confirm", json={"token": issued[0]})
        assert r.status_code == 400

    async def test_link_is_stored_hashed(self, client, test_engine, monkeypatch):
        issued = _capture_tokens(monkeypatch)
        await _register_and_login(client, "hash@test.com")
        await client.post(
            "/api/auth/email-change/request",
            json={"new_email": "hash2@test.com", "current_password": PASSWORD},
        )
        async with _sessions(test_engine)() as db:
            keys = (await db.execute(select(AuthRecord.key).where(AuthRecord.kind == "token"))).scalars().all()
        assert keys and all(issued[0] not in key for key in keys)

    async def test_expired_link_is_refused(self, client, test_engine, monkeypatch):
        issued = _capture_tokens(monkeypatch)
        await _register_and_login(client, "late@test.com")
        await client.post(
            "/api/auth/email-change/request",
            json={"new_email": "late2@test.com", "current_password": PASSWORD},
        )
        async with _sessions(test_engine)() as db:
            for record in (await db.execute(select(AuthRecord).where(AuthRecord.kind == "token"))).scalars():
                record.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
            await db.commit()
        r = await client.post("/api/auth/email-change/confirm", json={"token": issued[0]})
        assert r.status_code == 400

    async def test_link_of_another_type_is_refused(self, client, monkeypatch):
        issued = _capture_tokens(monkeypatch)
        await _register_and_login(client, "kind@test.com")
        await client.post(
            "/api/auth/email-change/request",
            json={"new_email": "kind2@test.com", "current_password": PASSWORD},
        )
        r = await client.post("/api/auth/account/recover/confirm", json={"token": issued[0]})
        assert r.status_code == 400

    async def test_account_recovery_after_delete(self, client, monkeypatch):
        issued = _capture_tokens(monkeypatch)
        await _register_and_login(client, "back@test.com")
        assert (await client.delete("/api/auth/me")).status_code == 204
        assert issued, "deleting the account issues a recovery link"

        r = await client.post("/api/auth/account/recover/confirm", json={"token": issued[-1]})
        assert r.status_code == 200
        r = await client.post("/api/auth/login", json={"username": "back@test.com", "password": PASSWORD})
        assert r.status_code == 200

    async def test_requesting_recovery_issues_a_fresh_working_link(self, client, monkeypatch):
        issued = _capture_tokens(monkeypatch)
        await _register_and_login(client, "again@test.com")
        assert (await client.delete("/api/auth/me")).status_code == 204
        before = len(issued)

        r = await client.post("/api/auth/account/recover/request", json={"email": "again@test.com"})
        assert r.status_code == 200
        assert len(issued) == before + 1
        r = await client.post("/api/auth/account/recover/confirm", json={"token": issued[-1]})
        assert r.status_code == 200


@pytest.mark.asyncio
class TestSessions:
    async def test_sign_in_is_listed_as_current(self, client):
        await _register_and_login(client, "list@test.com")
        body = (await client.get("/api/auth/sessions")).json()
        assert len(body["sessions"]) == 1
        assert body["sessions"][0]["current"] is True

    async def test_revoke_others_ends_the_other_sign_in(self, client):
        old_cookie = await _register_and_login(client, "two@test.com")
        r = await client.post("/api/auth/login", json={"username": "two@test.com", "password": PASSWORD})
        assert r.status_code == 200
        assert len((await client.get("/api/auth/sessions")).json()["sessions"]) == 2

        r = await client.post("/api/auth/sessions/revoke-others")
        assert r.json()["revoked"] == 1
        assert (await client.get("/api/auth/me")).status_code == 200

        client.cookies.set(settings.COOKIE_NAME, old_cookie)
        assert (await client.get("/api/auth/me")).status_code == 401

    async def test_cannot_revoke_another_users_session(self, client):
        await _register_and_login(client, "victim@test.com")
        victim_jti = (await client.get("/api/auth/sessions")).json()["current_jti"]
        victim_cookie = client.cookies.get(settings.COOKIE_NAME)

        client.cookies.clear()
        await _register_and_login(client, "attacker@test.com")
        r = await client.delete(f"/api/auth/sessions/{victim_jti}")
        assert r.status_code == 404

        client.cookies.clear()
        client.cookies.set(settings.COOKIE_NAME, victim_cookie)
        assert (await client.get("/api/auth/me")).status_code == 200

    async def test_password_change_ends_every_session(self, client):
        cookie = await _register_and_login(client, "pw@test.com")
        r = await client.post(
            "/api/auth/change-password",
            json={"current_password": PASSWORD, "new_password": "Member5678"},
        )
        assert r.status_code == 200
        client.cookies.set(settings.COOKIE_NAME, cookie)
        assert (await client.get("/api/auth/me")).status_code == 401


@pytest.mark.asyncio
class TestExpiredRecordSweep:
    async def test_purge_removes_only_expired_records(self, test_engine):
        now = datetime.now(timezone.utc)
        async with _sessions(test_engine)() as db:
            db.add(AuthRecord(key="deny:old", kind="deny", data={}, expires_at=now - timedelta(minutes=1)))
            db.add(AuthRecord(key="deny:live", kind="deny", data={}, expires_at=now + timedelta(minutes=5)))
            await db.commit()
            assert await tokens.purge_expired_records(db) == 1
            left = (await db.execute(select(AuthRecord.key))).scalars().all()
        assert left == ["deny:live"]

    async def test_expired_denial_no_longer_applies(self, test_engine):
        async with _sessions(test_engine)() as db:
            await tokens.deny_session(db, "jti-x", ttl_seconds=60)
            assert await tokens.is_session_denied(db, "jti-x")
            record = await db.get(AuthRecord, "deny:jti-x")
            record.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
            await db.commit()
            assert not await tokens.is_session_denied(db, "jti-x")


class TestInMemoryRateLimit:
    def test_blocks_after_the_limit_and_sweeps_idle_keys(self, monkeypatch):
        from fastapi import HTTPException

        for _ in range(3):
            check_rate_limit("k", 3, 60)
        with pytest.raises(HTTPException) as exc:
            check_rate_limit("k", 3, 60)
        assert exc.value.status_code == 429

        monkeypatch.setattr("app.auth.rate_limit._SWEEP_THRESHOLD", 1)
        _rate_limits["idle"] = [0.0]
        check_rate_limit("fresh", 3, 60)
        assert "idle" not in _rate_limits
