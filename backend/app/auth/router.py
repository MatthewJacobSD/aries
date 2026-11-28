import asyncio
import logging
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.policies import Role, require_role
from app.auth.schemas import (
    ChangePasswordRequest,
    CompleteOnboardingRequest,
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UpdateProfileRequest,
    UpdateRoleRequest,
    UserListResponse,
    UserResponse,
)
from app.auth.service import (
    authenticate_user,
    clear_session_cookie,
    create_access_token,
    create_user,
    delete_user_account,
    get_user_by_email,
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
    role = Role.ADMIN.value if user_count == 0 else Role.CREATOR.value
    user = await create_user(db, body.email, body.password, body.full_name, role)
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

    user = await authenticate_user(db, body.username, body.password)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    token = create_access_token(data={"sub": user.email, "role": user.role})
    set_session_cookie(response, token)
    return {"message": "Logged in", "user": {"id": user.id, "email": user.email, "name": user.full_name, "role": user.role}}


@router.post("/logout")
async def logout(response: Response):
    clear_session_cookie(response)
    return {"message": "Logged out"}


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
    if body.email is not None:
        existing = await get_user_by_email(db, body.email)
        if existing and existing.id != user.id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email already in use",
            )
        user.email = body.email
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

        if not settings.SMTP_HOST and settings.DEBUG:
            logger.debug("Password reset URL (debug): %s", reset_url)

        # SMTP is blocking; keep the async endpoint responsive.
        await asyncio.to_thread(
            send_templated_email,
            "password_reset",
            user.email,
            reset_url=reset_url,
        )

    return {"message": "If the email exists, a reset link has been sent"}


@router.post("/reset-password")
async def reset_password(
    body: ResetPasswordRequest,
    db: AsyncSession = Depends(get_db),
):
    from app.auth.password_reset import validate_reset_token

    user = await validate_reset_token(db, body.token)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset token",
        )

    # Password validation happens in the schema
    from app.auth.service import hash_password
    user.hashed_password = hash_password(body.new_password)
    await db.commit()
    return {"message": "Password has been reset"}


@router.post("/change-password")
async def change_password(
    body: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not verify_password(body.current_password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        )
    user.hashed_password = hash_password(body.new_password)
    await db.commit()
    return {"message": "Password changed"}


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

    result = await db.execute(select(User).where(User.id == user_id))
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
    # Onboarding does not assign roles. Role is set by admin.
    await db.commit()
    await db.refresh(user)
    return user


@router.delete("/me", status_code=204)
async def delete_account(
    response: Response,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete the current user's account and directly linked personal data."""
    await delete_user_account(db, user)
    clear_session_cookie(response)
    return None
