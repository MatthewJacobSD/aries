"""Authentication and RBAC tests."""

import pytest


class TestRegistration:
    async def test_register_first_user_is_admin(self, client):
        r = await client.post("/api/auth/register", json={
            "email": "first@test.com",
            "password": "Test1234",
            "full_name": "First User",
        })
        assert r.status_code == 201
        assert r.json()["role"] == "admin"
        assert r.json()["onboarding_completed"] is False

    async def test_register_second_user_is_creator(self, client):
        await client.post("/api/auth/register", json={
            "email": "first@test.com",
            "password": "Test1234",
            "full_name": "First User",
        })
        r = await client.post("/api/auth/register", json={
            "email": "second@test.com",
            "password": "Test1234",
            "full_name": "Second User",
        })
        assert r.status_code == 201
        assert r.json()["role"] == "creator"

    async def test_register_duplicate_email(self, client):
        await client.post("/api/auth/register", json={
            "email": "dup@test.com",
            "password": "Test1234",
            "full_name": "User",
        })
        r = await client.post("/api/auth/register", json={
            "email": "dup@test.com",
            "password": "Test1234",
            "full_name": "User 2",
        })
        assert r.status_code == 409

    async def test_register_weak_password(self, client):
        r = await client.post("/api/auth/register", json={
            "email": "weak@test.com",
            "password": "weak",
            "full_name": "Weak User",
        })
        assert r.status_code == 422


class TestLogin:
    async def test_login_valid(self, client):
        await client.post("/api/auth/register", json={
            "email": "login@test.com",
            "password": "Test1234",
            "full_name": "Login User",
        })
        r = await client.post("/api/auth/login", json={
            "username": "login@test.com",
            "password": "Test1234",
        })
        assert r.status_code == 200
        assert "aries_session" in r.cookies
        assert r.json()["user"]["onboarding_completed"] is False

    async def test_login_invalid_password(self, client):
        await client.post("/api/auth/register", json={
            "email": "login2@test.com",
            "password": "Test1234",
            "full_name": "Login User 2",
        })
        r = await client.post("/api/auth/login", json={
            "username": "login2@test.com",
            "password": "WrongPassword",
        })
        assert r.status_code == 401

    async def test_login_nonexistent_user(self, client):
        r = await client.post("/api/auth/login", json={
            "username": "nobody@test.com",
            "password": "Test1234",
        })
        assert r.status_code == 401

    async def test_login_deleted_account_with_correct_password_offers_recovery(self, client):
        await client.post("/api/auth/register", json={
            "email": "deleted@test.com",
            "password": "Test1234",
            "full_name": "Deleted User",
        })
        await client.post("/api/auth/login", json={
            "username": "deleted@test.com",
            "password": "Test1234",
        })
        deleted = await client.delete("/api/auth/me")
        assert deleted.status_code == 204

        r = await client.post("/api/auth/login", json={
            "username": "deleted@test.com",
            "password": "Test1234",
        })
        assert r.status_code == 403
        assert r.json()["code"] == "account_deleted"

    async def test_login_deleted_account_with_wrong_password_is_generic(self, client):
        await client.post("/api/auth/register", json={
            "email": "deleted2@test.com",
            "password": "Test1234",
            "full_name": "Deleted User",
        })
        await client.post("/api/auth/login", json={
            "username": "deleted2@test.com",
            "password": "Test1234",
        })
        await client.delete("/api/auth/me")

        r = await client.post("/api/auth/login", json={
            "username": "deleted2@test.com",
            "password": "WrongPassword",
        })
        assert r.status_code == 401
        assert r.json()["detail"] == "Invalid email or password"


class TestMe:
    async def test_me_authenticated(self, admin_client):
        r = await admin_client.get("/api/auth/me")
        assert r.status_code == 200
        assert r.json()["email"] == "admin@test.com"
        assert r.json()["role"] == "admin"

    async def test_me_unauthenticated(self, client):
        r = await client.get("/api/auth/me")
        assert r.status_code == 401


class TestOnboarding:
    async def test_complete_onboarding_persists_preferences(self, creator_client):
        r = await creator_client.post("/api/auth/complete-onboarding", json={
            "role": "creator",
            "workspace": "North Atelier",
            "platforms": ["telegram", "payments"],
            "team": "small",
        })
        assert r.status_code == 200
        body = r.json()
        assert body["onboarding_completed"] is True
        assert body["onboarding_role"] == "creator"
        assert body["onboarding_workspace"] == "North Atelier"
        assert body["onboarding_platforms"] == ["telegram", "payments"]
        assert body["onboarding_team"] == "small"

        me = await creator_client.get("/api/auth/me")
        assert me.json()["onboarding_completed"] is True
        assert me.json()["onboarding_workspace"] == "North Atelier"

    async def test_onboarding_rejects_unknown_platform(self, creator_client):
        r = await creator_client.post("/api/auth/complete-onboarding", json={
            "role": "creator",
            "workspace": "North Atelier",
            "platforms": ["unknown"],
            "team": "small",
        })
        assert r.status_code == 422


class TestPreferences:
    async def test_preferences_persist_theme_and_toggles(self, admin_client):
        r = await admin_client.put("/api/auth/preferences", json={
            "theme": "light",
            "email_notifications": False,
            "show_session_ip": False,
        })
        assert r.status_code == 200
        assert r.json()["theme"] == "light"
        assert r.json()["email_notifications"] is False
        assert r.json()["show_session_ip"] is False

        saved = await admin_client.get("/api/auth/preferences")
        assert saved.json()["theme"] == "light"
        assert saved.json()["email_notifications"] is False
        assert saved.json()["show_session_ip"] is False

    async def test_preferences_reject_unknown_theme(self, admin_client):
        r = await admin_client.put("/api/auth/preferences", json={"theme": "solarized"})
        assert r.status_code == 400
        assert "theme" in r.json()["detail"].lower()


class TestRoleEscalation:
    async def test_self_role_change_blocked(self, creator_client):
        # PUT /api/auth/me/role should not exist (404)
        r = await creator_client.put("/api/auth/me/role", json={"role": "admin"})
        assert r.status_code == 404

    async def test_onboarding_cannot_escalate(self, creator_client):
        r = await creator_client.post("/api/auth/complete-onboarding", json={"role": "admin"})
        # Should either ignore or reject — role should not become admin
        r2 = await creator_client.get("/api/auth/me")
        assert r2.json()["role"] != "admin" or r.status_code in (400, 422)

    async def test_admin_can_assign_role(self, admin_client):
        # Register a second user
        await admin_client.post("/api/auth/register", json={
            "email": "target@test.com",
            "password": "Test1234",
            "full_name": "Target User",
        })
        # Get user list
        users = (await admin_client.get("/api/auth/users")).json()["items"]
        target = [u for u in users if u["email"] == "target@test.com"][0]
        # Assign buyer role
        r = await admin_client.put(f"/api/auth/users/{target['id']}/role", json={"role": "buyer"})
        assert r.status_code == 200
        assert r.json()["role"] == "buyer"

    async def test_admin_cannot_self_demote(self, admin_client):
        me = (await admin_client.get("/api/auth/me")).json()
        r = await admin_client.put(f"/api/auth/users/{me['id']}/role", json={"role": "creator"})
        assert r.status_code == 400

    async def test_creator_cannot_assign_roles(self, creator_client):
        r = await creator_client.put("/api/auth/users/any-id/role", json={"role": "admin"})
        assert r.status_code in (403, 404)


class TestAccountDeletion:
    async def test_delete_account(self, admin_client):
        r = await admin_client.delete("/api/auth/me")
        assert r.status_code == 204
        # Verify deleted
        r = await admin_client.get("/api/auth/me")
        assert r.status_code == 401

    async def test_delete_requires_auth(self, client):
        r = await client.delete("/api/auth/me")
        assert r.status_code == 401


class TestPasswordReset:
    async def test_forgot_password_anti_enumeration(self, client):
        r = await client.post("/api/auth/forgot-password", json={"email": "nonexistent@test.com"})
        assert r.status_code == 200
        assert "reset link" in r.json()["message"].lower() or "email exists" in r.json()["message"].lower()

    async def test_reset_password_invalid_token(self, client):
        r = await client.post("/api/auth/reset-password", json={
            "token": "invalid-token",
            "new_password": "NewPass1234",
        })
        assert r.status_code == 400


class TestLogout:
    async def test_logout_clears_session(self, admin_client):
        r = await admin_client.post("/api/auth/logout")
        assert r.status_code == 200
        r = await admin_client.get("/api/auth/me")
        assert r.status_code == 401


class TestChangePassword:
    async def test_change_password_with_correct_current_password(self, admin_client):
        r = await admin_client.post("/api/auth/change-password", json={
            "current_password": "Admin1234",
            "new_password": "Changed1234",
        })
        assert r.status_code == 200

        await admin_client.post("/api/auth/logout")
        r = await admin_client.post("/api/auth/login", json={
            "username": "admin@test.com",
            "password": "Changed1234",
        })
        assert r.status_code == 200

    async def test_change_password_with_wrong_current_password(self, admin_client):
        r = await admin_client.post("/api/auth/change-password", json={
            "current_password": "Wrong1234",
            "new_password": "Changed1234",
        })
        assert r.status_code == 400
        assert "incorrect" in r.json()["detail"].lower()


class TestPasswordResetTokens:
    async def test_reset_password_with_valid_token(self, client, test_engine):
        from datetime import datetime, timedelta, timezone

        from sqlalchemy import select
        from sqlalchemy.ext.asyncio import AsyncSession

        from app.auth.password_reset import create_reset_token
        from app.auth.service import get_user_by_email
        from app.models.password_reset import PasswordResetToken

        await client.post("/api/auth/register", json={
            "email": "reset@test.com",
            "password": "Original1234",
            "full_name": "Reset User",
        })

        async with AsyncSession(test_engine, expire_on_commit=False) as db:
            user = await get_user_by_email(db, "reset@test.com")
            assert user is not None
            raw_token = await create_reset_token(db, user)

        r = await client.post("/api/auth/reset-password", json={
            "token": raw_token,
            "new_password": "NewPassword1234",
        })
        assert r.status_code == 200

        r = await client.post("/api/auth/login", json={
            "username": "reset@test.com",
            "password": "NewPassword1234",
        })
        assert r.status_code == 200

        # Token cannot be reused.
        r = await client.post("/api/auth/reset-password", json={
            "token": raw_token,
            "new_password": "Another1234",
        })
        assert r.status_code == 400

    async def test_reset_password_expired_token(self, client, test_engine):
        from datetime import datetime, timedelta, timezone

        from sqlalchemy import select
        from sqlalchemy.ext.asyncio import AsyncSession

        from app.auth.password_reset import create_reset_token
        from app.auth.service import get_user_by_email
        from app.models.password_reset import PasswordResetToken

        await client.post("/api/auth/register", json={
            "email": "expired@test.com",
            "password": "Original1234",
            "full_name": "Expired User",
        })

        async with AsyncSession(test_engine, expire_on_commit=False) as db:
            user = await get_user_by_email(db, "expired@test.com")
            raw_token = await create_reset_token(db, user)
            tokens = (await db.execute(select(PasswordResetToken))).scalars().all()
            assert len(tokens) == 1
            tokens[0].expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
            await db.commit()

        r = await client.post("/api/auth/reset-password", json={
            "token": raw_token,
            "new_password": "NewPassword1234",
        })
        assert r.status_code == 400
        assert "invalid" in r.json()["detail"].lower()