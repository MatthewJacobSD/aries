import asyncio
import logging
from datetime import date
from urllib.parse import urlparse

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import oauth as oauth_provider
from app.auth.dependencies import get_current_user
from app.auth.oauth_service import OAuthLinkError, linked_providers, resolve_oauth_user, unlink_provider
from app.auth.policies import Role, require_role
from app.auth.schemas import (
    AccountRecoverConfirmRequest,
    AccountRecoverRequest,
    ChangePasswordRequest,
    BecomeCreatorRequest,
    CompleteOnboardingRequest,
    DeleteAccountRequest,
    EmailChangeConfirmRequest,
    EmailChangeRequest,
    ForgotPasswordRequest,
    LoginRequest,
    PreferencesUpdateRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UpdateProfileRequest,
    UpdateRoleRequest,
    UserListResponse,
    UserResponse,
)
from app.auth.service import (
    AccountDeletedError,
    authenticate_user,
    clear_session_cookie,
    create_access_token,
    create_user,
    decode_access_token,
    delete_user_account,
    ensure_default_org,
    get_user_by_email,
    soft_delete_user,
    hash_password,
    set_session_cookie,
    verify_password,
)
from app.config import settings
from app.database import get_db
from app.models.user import User
from app.notifications.email import send_templated_email

logger = logging.getLogger("aries")

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _allows_email(user: User) -> bool:
    """Return whether the account has opted into account email notifications."""
    prefs = getattr(user, "preferences", None) or {}
    return prefs.get("email_notifications", True) is not False


def _login_user_payload(user: User) -> dict:
    """Keep the legacy login shape while exposing onboarding state to the client."""
    return {
        "id": user.id,
        "email": user.email,
        "name": user.full_name,
        "role": user.role,
        "onboarding_completed": bool(getattr(user, "onboarding_completed", False)),
        "onboarding_role": getattr(user, "onboarding_role", None),
        "onboarding_workspace": getattr(user, "onboarding_workspace", None),
        "onboarding_platforms": getattr(user, "onboarding_platforms", []) or [],
        "onboarding_team": getattr(user, "onboarding_team", None),
    }


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def register(
    body: RegisterRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    from app.auth.rate_limit import limit_auth
    limit_auth(request, "register", body.email)

    existing = await get_user_by_email(db, body.email)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )
    result = await db.execute(select(func.count(User.id)))
    user_count = result.scalar() or 0
    role = Role.ADMIN.value if user_count == 0 else Role.BUYER.value
    user = await create_user(db, body.email, body.password, body.full_name, role)
    await ensure_default_org(db, user)
    return user


@router.post("/login")
async def login(
    body: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    from app.auth.rate_limit import limit_auth
    limit_auth(request, "login", body.username)

    try:
        user = await authenticate_user(db, body.username, body.password)
    except AccountDeletedError:
        return JSONResponse(
            status_code=status.HTTP_403_FORBIDDEN,
            content={
                "detail": "This account is no longer active. You can request account recovery.",
                "code": "account_deleted",
            },
        )
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    token = create_access_token(data={"sub": user.email, "role": user.role})
    payload = decode_access_token(token)
    jti = payload.get("jti") if payload else None
    if jti:
        from app.auth.sessions import register_session

        await register_session(db, str(user.id), jti, request)
    set_session_cookie(response, token)
    return {"message": "Logged in", "user": _login_user_payload(user)}


@router.post("/logout")
async def logout(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    # End the session on the server too: drop its record and deny the token,
    # so a copied cookie stops working at sign-out rather than at expiry.
    token = request.cookies.get(settings.COOKIE_NAME)
    payload = decode_access_token(token) if token else None
    if payload and payload.get("jti") and payload.get("sub"):
        user = await get_user_by_email(db, payload["sub"])
        if user is not None:
            from app.auth.sessions import end_current_session

            await end_current_session(db, str(user.id), payload["jti"])
    clear_session_cookie(response)
    return {"message": "Logged out"}


_AUTH_PAGES = {
    "login.html",
    "register.html",
    "forgot-password.html",
    "reset-password.html",
}


def _safe_next_path(value: str | None) -> str | None:
    """Keep OAuth return paths same-origin and away from auth pages."""
    if not value or not value.startswith("/") or value.startswith("//") or "\\" in value:
        return None
    parsed = urlparse(value)
    if parsed.scheme or parsed.netloc or parsed.path.split("/")[-1] in _AUTH_PAGES:
        return None
    suffix = f"?{parsed.query}" if parsed.query else ""
    if parsed.fragment:
        suffix += f"#{parsed.fragment}"
    return f"{parsed.path}{suffix}"


def _oauth_redirect(page: str, error: str | None = None) -> RedirectResponse:
    path = page if page.startswith("/") else f"/{page}"
    url = f"{settings.app_base_url}{path}"
    if error:
        separator = "&" if "?" in url else "?"
        url += f"{separator}oauth_error={error}"
    return RedirectResponse(url, status_code=status.HTTP_303_SEE_OTHER)


@router.get("/oauth/links")
async def oauth_links(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Provider names linked to the signed-in user."""
    return {"linked": await linked_providers(db, user.id)}


@router.delete("/oauth/{provider}")
async def oauth_unlink(
    provider: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.auth.rate_limit import limit_auth

    limit_auth(request, "oauth_unlink", user.email)

    if provider not in ("google", "facebook"):
        raise HTTPException(status_code=400, detail="unsupported_provider")

    try:
        await unlink_provider(db, user, provider)
    except OAuthLinkError as exc:
        raise HTTPException(status_code=400, detail=exc.code)
    return {"message": f"{provider} unlinked", "linked": await linked_providers(db, user.id)}


@router.get("/oauth/{provider}")
async def oauth_start(
    provider: str,
    request: Request,
    link: bool = Query(False, description="Link to the signed-in user"),
    next: str | None = Query(None, description="Same-origin page to open after sign-in"),
    db: AsyncSession = Depends(get_db),
):
    """Start a Google or Facebook sign-in/link flow."""
    if not oauth_provider.is_supported_provider(provider):
        return _oauth_redirect("login.html", "unsupported_provider")
    if provider == "facebook":
        return _oauth_redirect("login.html", "facebook_troubleshooting")
    if not oauth_provider.is_configured(provider):
        return _oauth_redirect("login.html", "not_configured")

    link_user_id = None
    if link:
        try:
            current = await get_current_user(request, db)
        except HTTPException:
            return _oauth_redirect("login.html", "auth_required")
        link_user_id = current.id

    state = oauth_provider.create_state(
        provider,
        link_user_id,
        next_path=_safe_next_path(next) if not link_user_id else None,
    )
    redirect = RedirectResponse(
        oauth_provider.authorization_url(provider, state),
        status_code=status.HTTP_303_SEE_OTHER,
    )
    oauth_provider.set_state_cookie(redirect, state)
    return redirect


def _oauth_callback_redirect(page: str, error: str | None = None) -> RedirectResponse:
    redirect = _oauth_redirect(page, error)
    oauth_provider.clear_state_cookie(redirect)
    return redirect


@router.get("/oauth/{provider}/callback")
async def oauth_callback(
    provider: str,
    request: Request,
    code: str | None = Query(None),
    state: str | None = Query(None),
    error: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
):
    """Finish the provider flow, set the session cookie, and redirect back."""
    if error or not code or not state:
        return _oauth_callback_redirect("login.html", "denied" if error else "invalid_state")
    if not oauth_provider.is_supported_provider(provider):
        return _oauth_callback_redirect("login.html", "unsupported_provider")
    if not oauth_provider.state_matches(request.cookies.get(oauth_provider.STATE_COOKIE), state):
        return _oauth_callback_redirect("login.html", "invalid_state")

    try:
        payload = oauth_provider.decode_state(state)
        if payload.get("provider") != provider:
            raise oauth_provider.OAuthStateError("provider mismatch")
        profile = await oauth_provider.exchange_code_for_profile(
            provider, code, code_verifier=payload.get("code_verifier")
        )
        user = await resolve_oauth_user(
            db,
            profile,
            link_user_id=payload.get("link_user_id"),
        )
    except oauth_provider.OAuthStateError:
        logger.info("Rejected OAuth callback with invalid state for %s", provider)
        return _oauth_callback_redirect("login.html", "invalid_state")
    except oauth_provider.OAuthError:
        logger.warning("OAuth provider exchange failed for %s", provider)
        return _oauth_callback_redirect("login.html", "provider_error")
    except OAuthLinkError as exc:
        logger.info("OAuth link rejected for %s: %s", provider, exc.code)
        return _oauth_callback_redirect("login.html", exc.code)

    token = create_access_token(data={"sub": user.email, "role": user.role})
    _token_payload = decode_access_token(token)
    _jti = _token_payload.get("jti") if _token_payload else None
    if _jti:
        from app.auth.sessions import register_session

        await register_session(db, str(user.id), _jti, request)
    if payload.get("link_user_id"):
        page = f"settings.html?oauth_linked={provider}"
    elif not getattr(user, "onboarding_completed", False):
        page = "onboarding.html"
    else:
        page = _safe_next_path(payload.get("next")) or "dashboard.html"
    redirect = _oauth_callback_redirect(page)
    set_session_cookie(redirect, token)
    return redirect


@router.get("/me", response_model=UserResponse)
async def get_me(user: User = Depends(get_current_user)):
    return user


@router.put("/me", response_model=UserResponse)
async def update_me(
    body: UpdateProfileRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if body.full_name is not None:
        user.full_name = body.full_name
    # Email changes go through the two-step /email-change flow; direct edit is not allowed.
    await db.commit()
    await db.refresh(user)
    return user


@router.post("/forgot-password")
async def forgot_password(
    body: ForgotPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    from app.auth.rate_limit import limit_auth
    from app.auth.password_reset import create_reset_token

    limit_auth(request, "forgot_password", body.email)

    user = await get_user_by_email(db, body.email)
    if user:
        raw_token = await create_reset_token(db, user)
        reset_url = f"{settings.APP_URL}/reset-password.html?token={raw_token}"

        if _allows_email(user):
            if not settings.SMTP_HOST and settings.DEBUG:
                logger.debug("Password reset URL (debug): %s", reset_url)

            # SMTP is blocking; keep the async endpoint responsive.
            await asyncio.to_thread(
                send_templated_email,
                "password_reset",
                user.email,
                reset_url=reset_url,
            )
        else:
            logger.info("Notification skipped: password_reset disabled user_id=%s", user.id)

    return {"message": "If the email exists, a reset link has been sent"}


@router.post("/reset-password")
async def reset_password(
    request: Request,
    body: ResetPasswordRequest,
    db: AsyncSession = Depends(get_db),
):
    from app.auth.rate_limit import limit_auth

    limit_auth(request, "reset_password", "")
    from app.auth.password_reset import validate_reset_token

    user = await validate_reset_token(db, body.token)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset token",
        )

    from app.auth.service import hash_password
    user.hashed_password = hash_password(body.new_password)
    user.password_changed_at = datetime.now(timezone.utc)
    user.has_password = True
    await db.commit()

    from app.auth.tokens import deny_user_sessions

    await deny_user_sessions(db, str(user.id))
    return {"message": "Password has been reset"}


@router.post("/change-password")
async def change_password(
    request: Request,
    body: ChangePasswordRequest,
    response: Response,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.auth.rate_limit import limit_auth

    limit_auth(request, "change_password", user.email)
    if not verify_password(body.current_password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        )
    user.hashed_password = hash_password(body.new_password)
    user.password_changed_at = datetime.now(timezone.utc)
    user.has_password = True
    await db.commit()

    from app.auth.tokens import deny_user_sessions

    await deny_user_sessions(db, str(user.id))
    clear_session_cookie(response)
    return {"message": "Password changed"}


# ---------------------------------------------------------------------------
# Email change (two-step)
# ---------------------------------------------------------------------------


@router.post("/email-change/request")
async def email_change_request(
    body: EmailChangeRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.auth.rate_limit import limit_auth
    from app.auth.tokens import issue_token

    limit_auth(request, "email_change_request", user.email)

    if not verify_password(body.current_password, user.hashed_password):
        raise HTTPException(status_code=400, detail="Current password is incorrect")

    existing = await get_user_by_email(db, body.new_email)
    if existing and existing.id != user.id:
        raise HTTPException(status_code=409, detail="Email already in use")

    raw = await issue_token(
        db,
        "email_change", str(user.id), timedelta(hours=24), {"new_email": body.new_email}
    )
    confirm_url = f"{settings.app_base_url}/confirm-email.html?token={raw}"

    if _allows_email(user):
        try:
            await asyncio.to_thread(
                send_templated_email,
                "email_change",
                body.new_email,
                reset_url=confirm_url,
            )
        except Exception:
            pass
    else:
        logger.info("Notification skipped: email_change disabled user_id=%s", user.id)

    return {"message": "Check the new address for a confirmation link"}


@router.post("/email-change/confirm")
async def email_change_confirm(
    request: Request,
    body: EmailChangeConfirmRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    from app.auth.rate_limit import limit_auth

    limit_auth(request, "email_change_confirm", "")
    from app.auth.tokens import consume_token

    payload = await consume_token(db, "email_change", body.token)
    if not payload:
        raise HTTPException(status_code=400, detail="Invalid or expired token")

    user_id = payload["user_id"]
    new_email = (payload.get("extra") or {}).get("new_email")
    if not new_email:
        raise HTTPException(status_code=400, detail="Invalid token payload")

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None or getattr(user, "deleted_at", None) is not None:
        raise HTTPException(status_code=400, detail="Invalid or expired token")

    existing = await get_user_by_email(db, new_email)
    if existing and existing.id != user.id:
        raise HTTPException(status_code=409, detail="Email already in use")

    user.email = new_email
    user.email_verified = True
    await db.commit()

    from app.auth.tokens import deny_user_sessions

    await deny_user_sessions(db, str(user.id))
    clear_session_cookie(response)
    return {"message": "Email changed"}


@router.post("/email-change/cancel")
async def email_change_cancel(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.auth.tokens import revoke_user_tokens

    await revoke_user_tokens(db, str(user.id), "email_change")
    return {"message": "Cancelled"}


# ---------------------------------------------------------------------------
# Account deletion (soft-delete + recovery)
# ---------------------------------------------------------------------------


@router.post("/account/delete/request")
async def account_delete_request(
    body: DeleteAccountRequest,
    request: Request,
    response: Response,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.auth.rate_limit import limit_auth

    limit_auth(request, "account_delete", user.email)

    if body.confirmation != "DELETE":
        raise HTTPException(status_code=400, detail="Confirmation must be DELETE")
    if not verify_password(body.password, user.hashed_password):
        raise HTTPException(status_code=400, detail="Current password is incorrect")

    await _deactivate_account(db, user, response)
    return {"message": "Account scheduled for deletion"}


async def _deactivate_account(db: AsyncSession, user: User, response: Response) -> None:
    """Shared by both delete routes: soft-delete, email the recovery link,
    end every session, and clear this browser's cookie."""
    raw_recovery = await soft_delete_user(db, user)

    if raw_recovery:
        recovery_url = f"{settings.app_base_url}/recover-account.html?token={raw_recovery}"
        if _allows_email(user):
            try:
                await asyncio.to_thread(
                    send_templated_email,
                    "account_deleted",
                    user.email,
                    reset_url=recovery_url,
                )
            except Exception:
                pass
        else:
            logger.info("Notification skipped: account_deleted disabled user_id=%s", user.id)

    from app.auth.tokens import deny_user_sessions

    await deny_user_sessions(db, str(user.id))
    clear_session_cookie(response)


# ---------------------------------------------------------------------------
# Account recovery
# ---------------------------------------------------------------------------


def _recovery_window_over(user: User) -> bool:
    scheduled = user.deletion_scheduled_at
    if scheduled is None:
        return False
    if scheduled.tzinfo is None:  # SQLite returns naive UTC datetimes
        scheduled = scheduled.replace(tzinfo=timezone.utc)
    return scheduled < datetime.now(timezone.utc)


@router.post("/account/recover/request")
async def account_recover_request(
    body: AccountRecoverRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    from app.auth.rate_limit import limit_auth

    limit_auth(request, "account_recover", body.email)

    user = await get_user_by_email(db, body.email)
    if user is not None and getattr(user, "deleted_at", None) is not None:
        # still inside recovery window?
        if not _recovery_window_over(user):
            try:
                from app.auth.tokens import issue_token

                raw = await issue_token(db, "account_recovery", str(user.id), timedelta(days=7))
                recovery_url = f"{settings.app_base_url}/recover-account.html?token={raw}"
                if _allows_email(user):
                    await asyncio.to_thread(
                        send_templated_email,
                        "account_recovered",
                        user.email,
                        reset_url=recovery_url,
                    )
                else:
                    logger.info("Notification skipped: account_recovered disabled user_id=%s", user.id)
            except Exception:
                # Same response either way, so the endpoint never reveals
                # whether an account exists; log for the operator instead.
                logger.exception("Account recovery request failed user_id=%s", user.id)

    return {"message": "If the account exists, a recovery link has been sent"}


@router.post("/account/recover/confirm")
async def account_recover_confirm(
    request: Request,
    body: AccountRecoverConfirmRequest,
    db: AsyncSession = Depends(get_db),
):
    from app.auth.rate_limit import limit_auth

    limit_auth(request, "account_recover_confirm", "")
    from app.auth.tokens import consume_token

    payload = await consume_token(db, "account_recovery", body.token)
    if not payload:
        raise HTTPException(status_code=400, detail="Invalid or expired token")

    result = await db.execute(select(User).where(User.id == payload["user_id"]))
    user = result.scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=400, detail="Invalid or expired token")

    if _recovery_window_over(user):
        raise HTTPException(status_code=400, detail="Recovery window expired")

    user.deleted_at = None
    user.deletion_scheduled_at = None
    await db.commit()
    return {"message": "Account restored"}


# ---------------------------------------------------------------------------
# Session management
# ---------------------------------------------------------------------------


def _current_jti(request: Request) -> str | None:
    token = request.cookies.get(settings.COOKIE_NAME)
    if not token:
        return None
    payload = decode_access_token(token)
    if not payload:
        return None
    return payload.get("jti")


@router.get("/sessions")
async def list_sessions_endpoint(
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.auth.rate_limit import limit_auth

    limit_auth(request, "sessions_list", user.email)
    from app.auth.sessions import list_sessions

    current = _current_jti(request)
    sessions = await list_sessions(db, str(user.id))
    out = []
    for s in sessions:
        out.append({
            "jti": s.get("jti"),
            "label": s.get("label") or "Unknown device",
            "user_agent": s.get("user_agent") or "",
            "ip": s.get("ip") or "",
            "created_at": s.get("created_at"),
            "current": s.get("jti") == current,
        })
    return {"sessions": out, "current_jti": current}


@router.delete("/sessions/{jti}")
async def revoke_session_endpoint(
    jti: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.auth import sessions as sess
    from app.auth.rate_limit import limit_auth

    limit_auth(request, "session_revoke", user.email)
    current = _current_jti(request)
    if current and jti == current:
        raise HTTPException(status_code=400, detail="Cannot revoke the current session")
    if not await sess.revoke_session(db, str(user.id), jti):
        raise HTTPException(status_code=404, detail="Session not found")
    return {"message": "Session revoked"}


@router.post("/sessions/revoke-others")
async def revoke_other_sessions_endpoint(
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.auth import sessions as sess
    from app.auth.rate_limit import limit_auth

    limit_auth(request, "session_revoke_others", user.email)
    current = _current_jti(request)
    if not current:
        raise HTTPException(status_code=400, detail="No current session")
    count = await sess.revoke_other_sessions(db, str(user.id), current)
    return {"message": "Other sessions revoked", "revoked": count}


DEFAULT_PREFERENCES = {
    "language": "en",
    "theme": "dark",
    "email_notifications": True,
    "show_session_ip": True,
}


def _merged_preferences(user: User) -> dict:
    prefs = dict(getattr(user, "preferences", None) or {})
    merged = dict(DEFAULT_PREFERENCES)
    merged.update({k: v for k, v in prefs.items() if v is not None})
    return merged


@router.get("/preferences")
async def get_preferences(user: User = Depends(get_current_user)):
    return _merged_preferences(user)


@router.put("/preferences")
async def update_preferences(
    body: PreferencesUpdateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    prefs = dict(getattr(user, "preferences", None) or {})
    if body.language is not None:
        if body.language not in ("en",):
            raise HTTPException(status_code=400, detail="Unsupported language")
        prefs["language"] = body.language
    if body.theme is not None:
        if body.theme not in ("dark", "light"):
            raise HTTPException(status_code=400, detail="Unsupported theme")
        prefs["theme"] = body.theme
    if body.email_notifications is not None:
        prefs["email_notifications"] = bool(body.email_notifications)
    if body.show_session_ip is not None:
        prefs["show_session_ip"] = bool(body.show_session_ip)
    user.preferences = {**DEFAULT_PREFERENCES, **prefs}
    await db.commit()
    await db.refresh(user)
    return _merged_preferences(user)


@router.get("/users", response_model=UserListResponse)
async def list_users(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    role: str | None = Query(None),
    search: str | None = Query(None),
    created_after: date | None = Query(None),
    created_before: date | None = Query(None),
    sort: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_role(Role.ADMIN)),
):
    from app.auth.service import list_users as list_users_records
    return await list_users_records(
        db,
        page=page,
        limit=limit,
        role=role,
        search=search,
        created_after=created_after,
        created_before=created_before,
        sort=sort,
    )


# Remove the self-role endpoint entirely. Admin assigns roles via
# PUT /api/auth/users/{user_id}/role (added below).
# @router.put("/me/role", response_model=UserResponse)
# async def update_role(...):
#     ... (removed for security)


@router.put("/users/{user_id}/role", response_model=UserResponse)
async def assign_role(
    user_id: str,
    body: UpdateRoleRequest,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_role(Role.ADMIN)),
):
    """Admin-only: assign a role to another user. Self-demotion blocked."""
    from sqlalchemy import select

    result = await db.execute(
        select(User).where(User.id == user_id, User.deleted_at.is_(None))
    )
    target = result.scalar_one_or_none()
    if target is None:
        raise HTTPException(status_code=404, detail="User not found")
    if target.id == admin.id:
        raise HTTPException(status_code=400, detail="Cannot change your own role")
    target.role = body.role
    await db.commit()
    await db.refresh(target)
    return target


@router.post("/complete-onboarding", response_model=UserResponse)
async def complete_onboarding(
    body: CompleteOnboardingRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # Onboarding may promote a buyer to creator when they choose to sell.
    # Admins keep their role; other roles follow the onboarding choice.
    if user.role != Role.ADMIN.value and body.role == Role.CREATOR.value:
        user.role = Role.CREATOR.value
    elif user.role not in (Role.ADMIN.value, Role.CREATOR.value):
        user.role = Role.BUYER.value
    user.onboarding_completed = True
    user.onboarding_role = body.role or None
    user.onboarding_workspace = body.workspace or None
    user.onboarding_platforms = body.platforms or []
    user.onboarding_team = body.team or None
    await db.commit()
    await db.refresh(user)
    return user


@router.post("/become-creator", response_model=UserResponse)
async def become_creator(
    body: BecomeCreatorRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if user.role == Role.ADMIN.value:
        raise HTTPException(status_code=400, detail="Admins already have full access")
    if user.role == Role.CREATOR.value:
        raise HTTPException(status_code=400, detail="You are already a creator")
    # Security gate: require a substantive reason and product description.
    if len(body.reason) < 10 or len(body.products) < 3:
        raise HTTPException(status_code=400, detail="Please answer both questions in detail")
    user.role = Role.CREATOR.value
    prefs = dict(getattr(user, "preferences", None) or {})
    prefs["creator_application"] = {
        "reason": body.reason,
        "products": body.products,
    }
    user.preferences = prefs
    await db.commit()
    await db.refresh(user)
    return user


@router.delete("/me", status_code=204)
async def delete_account(
    response: Response,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Soft-delete the current user's account (API route; no password step).

    Behaves like POST /account/delete/request after its checks: same 30-day
    window, same recovery email, every session ended.
    """
    await _deactivate_account(db, user, response)
    return None
