"""Account erasure: what deletion really removes, and when.

The privacy policy and data-deletion page promise that a deleted account is
deactivated at once and permanently erased after a 30-day recovery window.
These tests hold the code to that promise.
"""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.auth.service import purge_expired_accounts
from app.auth.sessions import session_ttl_seconds
from app.config import settings
from app.models.oauth_account import OAuthAccount
from app.models.organisation import Organisation, OrganisationMember
from app.models.password_reset import PasswordResetToken
from app.models.task import Task
from app.models.user import User


async def _register_and_login(client, email: str, password: str = "Member1234") -> None:
    await client.post("/api/auth/register", json={
        "email": email,
        "password": password,
        "full_name": "Member User",
    })
    await client.post("/api/auth/login", json={"username": email, "password": password})


def _sessions(test_engine):
    return async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)


async def _user(db: AsyncSession, email: str) -> User | None:
    return (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()


@pytest.mark.asyncio
class TestPurgeExpiredAccounts:
    async def test_erases_account_after_recovery_window(self, client, test_engine):
        await _register_and_login(client, "gone@test.com")
        assert (await client.delete("/api/auth/me")).status_code == 204

        async with _sessions(test_engine)() as db:
            user = await _user(db, "gone@test.com")
            user_id = user.id
            # Leftovers the purge must clear, plus a record it must keep.
            db.add(OAuthAccount(user_id=user_id, provider="google", provider_user_id="g-1"))
            db.add(PasswordResetToken(
                user_id=user_id,
                token_hash="x" * 64,
                expires_at=datetime.now(timezone.utc) + timedelta(hours=1),
            ))
            db.add(Organisation(id="org-gone", name="Gone Org", slug="gone-org", owner_id=user_id))
            db.add(Task(title="Kept task", campaign_id="camp-1", assigned_to=user_id, created_by=user_id))
            user.deletion_scheduled_at = datetime.now(timezone.utc) - timedelta(minutes=1)
            await db.commit()

            assert await purge_expired_accounts(db) == 1

        async with _sessions(test_engine)() as db:
            assert await _user(db, "gone@test.com") is None
            assert (await db.execute(
                select(OrganisationMember).where(OrganisationMember.user_id == user_id)
            )).first() is None
            assert (await db.execute(
                select(OAuthAccount).where(OAuthAccount.user_id == user_id)
            )).first() is None
            assert (await db.execute(
                select(PasswordResetToken).where(PasswordResetToken.user_id == user_id)
            )).first() is None
            org = (await db.execute(
                select(Organisation).where(Organisation.id == "org-gone")
            )).scalar_one()
            assert org.owner_id is None
            # Workspace data stays; it just no longer points at a person.
            task = (await db.execute(select(Task).where(Task.title == "Kept task"))).scalar_one()
            assert task.assigned_to is None

    async def test_keeps_account_inside_recovery_window(self, client, test_engine):
        await _register_and_login(client, "pending@test.com")
        await client.delete("/api/auth/me")

        async with _sessions(test_engine)() as db:
            assert await purge_expired_accounts(db) == 0
            user = await _user(db, "pending@test.com")
            assert user is not None and user.deleted_at is not None

    async def test_never_touches_active_accounts(self, client, test_engine):
        await _register_and_login(client, "active@test.com")

        async with _sessions(test_engine)() as db:
            far_future = datetime.now(timezone.utc) + timedelta(days=3650)
            assert await purge_expired_accounts(db, now=far_future) == 0
            assert await _user(db, "active@test.com") is not None

    async def test_erased_email_can_register_again(self, client, test_engine):
        await _register_and_login(client, "again@test.com")
        await client.delete("/api/auth/me")
        async with _sessions(test_engine)() as db:
            user = await _user(db, "again@test.com")
            user.deletion_scheduled_at = datetime.now(timezone.utc) - timedelta(seconds=1)
            await db.commit()
            await purge_expired_accounts(db)

        r = await client.post("/api/auth/register", json={
            "email": "again@test.com",
            "password": "Member1234",
            "full_name": "Member User",
        })
        assert r.status_code in (200, 201)


@pytest.mark.asyncio
class TestDeletedAccountsHiddenFromAdmins:
    async def test_list_users_excludes_pending_deletion(self, client):
        await _register_and_login(client, "admin@test.com", "Admin1234")  # first user = admin
        await client.post("/api/auth/logout")
        await _register_and_login(client, "leaving@test.com")
        assert (await client.delete("/api/auth/me")).status_code == 204
        await client.post("/api/auth/login", json={"username": "admin@test.com", "password": "Admin1234"})

        r = await client.get("/api/auth/users", params={"limit": 100})
        assert r.status_code == 200
        emails = {u["email"] for u in r.json()["items"]}
        assert "admin@test.com" in emails
        assert "leaving@test.com" not in emails


@pytest.mark.asyncio
class TestSessionLifetime:
    async def test_session_record_lives_as_long_as_the_sign_in(self):
        assert session_ttl_seconds() == settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60

    async def test_logout_revokes_the_current_session(self, client, test_engine, monkeypatch):
        await _register_and_login(client, "bye@test.com")
        revoked: list[tuple[str, str]] = []

        async def fake_revoke(user_id: str, jti: str, ttl_seconds: int = 0) -> None:
            revoked.append((user_id, jti))

        monkeypatch.setattr("app.auth.sessions.revoke_session", fake_revoke)
        assert (await client.post("/api/auth/logout")).status_code == 200

        async with _sessions(test_engine)() as db:
            user = await _user(db, "bye@test.com")
        assert len(revoked) == 1
        assert revoked[0][0] == user.id
        assert revoked[0][1]

    async def test_logout_without_a_session_still_succeeds(self, client):
        assert (await client.post("/api/auth/logout")).status_code == 200


@pytest.mark.asyncio
class TestPurgeRobustness:
    async def test_second_purge_run_is_a_no_op(self, client, test_engine):
        await _register_and_login(client, "twice@test.com")
        await client.delete("/api/auth/me")
        async with _sessions(test_engine)() as db:
            user = await _user(db, "twice@test.com")
            user.deletion_scheduled_at = datetime.now(timezone.utc) - timedelta(seconds=1)
            await db.commit()
            assert await purge_expired_accounts(db) == 1
            assert await purge_expired_accounts(db) == 0

    async def test_purge_loop_survives_a_failed_run(self, monkeypatch):
        import asyncio

        from app.auth import purge

        calls = 0

        async def flaky_run() -> int:
            nonlocal calls
            calls += 1
            if calls == 1:
                raise RuntimeError("database unavailable")
            if calls >= 3:
                raise asyncio.CancelledError
            return 0

        monkeypatch.setattr(purge, "run_purge_once", flaky_run)
        with pytest.raises(asyncio.CancelledError):
            await purge.purge_loop(interval_seconds=0)
        assert calls == 3  # failed, retried, kept going


@pytest.mark.asyncio
class TestDeleteRoutesBehaveAlike:
    async def test_delete_me_emails_the_recovery_link(self, client, monkeypatch):
        sent: list[tuple[str, str]] = []

        def fake_send(template: str, to: str, **kwargs) -> None:
            sent.append((template, to))
            assert "recover-account.html?token=" in kwargs["reset_url"]

        monkeypatch.setattr("app.auth.router.send_templated_email", fake_send)
        monkeypatch.setattr("app.auth.router._allows_email", lambda user: True)
        await _register_and_login(client, "api-delete@test.com")
        assert (await client.delete("/api/auth/me")).status_code == 204
        assert sent == [("account_deleted", "api-delete@test.com")]


@pytest.mark.asyncio
class TestDeletedAccountsHiddenEverywhere:
    async def test_admin_cannot_change_role_of_deleted_account(self, client, test_engine):
        await _register_and_login(client, "admin@test.com", "Admin1234")
        await client.post("/api/auth/logout")
        await _register_and_login(client, "ghost@test.com")
        await client.delete("/api/auth/me")
        await client.post("/api/auth/login", json={"username": "admin@test.com", "password": "Admin1234"})
        async with _sessions(test_engine)() as db:
            ghost_id = (await _user(db, "ghost@test.com")).id

        r = await client.put(f"/api/auth/users/{ghost_id}/role", json={"role": "creator"})
        assert r.status_code == 404
