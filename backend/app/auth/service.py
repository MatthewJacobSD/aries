import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import Response
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.query import apply_created_range, apply_search, apply_sort, paginate
from app.config import settings
from app.models.auth_record import AuthRecord
from app.models.oauth_account import OAuthAccount
from app.models.organisation import Organisation, OrganisationMember
from app.models.password_reset import PasswordResetToken
from app.models.task import Task
from app.models.user import User

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

ALGORITHM = "HS256"


class AccountDeletedError(Exception):
    """A deleted account submitted the correct password at sign-in."""


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def create_access_token(data: dict) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES
    )
    jti = str(uuid.uuid4())
    to_encode.update({"exp": expire, "jti": jti})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict | None:
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[ALGORITHM])
        return payload
    except JWTError:
        return None


def set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=settings.COOKIE_NAME,
        value=token,
        max_age=settings.COOKIE_MAX_AGE,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    # Same attributes as when set, so browsers match and replace the cookie.
    response.delete_cookie(
        key=settings.COOKIE_NAME,
        path="/",
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
    )


async def get_user_by_email(db: AsyncSession, email: str) -> User | None:
    result = await db.execute(select(User).where(User.email == email))
    return result.scalar_one_or_none()


async def create_user(
    db: AsyncSession, email: str, password: str, full_name: str, role: str = "agency_admin"
) -> User:
    user = User(
        email=email,
        full_name=full_name,
        hashed_password=hash_password(password),
        role=role,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


async def ensure_default_org(db: AsyncSession, user: User) -> None:
    """Attach a user to the Aries root organisation if they have no default org."""
    if getattr(user, "default_org_id", None):
        return
    root = await db.get(Organisation, "aries-root")
    if root is None:
        root = Organisation(
            id="aries-root",
            name="Aries",
            slug="aries",
            parent_id=None,
            owner_id=None,
            is_root=True,
        )
        db.add(root)
        await db.flush()
    existing = await db.execute(
        select(OrganisationMember).where(
            OrganisationMember.org_id == "aries-root",
            OrganisationMember.user_id == user.id,
        )
    )
    if existing.scalar_one_or_none() is None:
        db.add(
            OrganisationMember(
                org_id="aries-root",
                user_id=user.id,
                role="owner" if user.role == "admin" else "member",
            )
        )
    user.default_org_id = "aries-root"
    await db.commit()


async def authenticate_user(db: AsyncSession, email: str, password: str) -> User | None:
    user = await get_user_by_email(db, email)
    if user is None:
        return None
    if getattr(user, "deleted_at", None) is not None:
        if verify_password(password, user.hashed_password):
            raise AccountDeletedError()
        return None
    if not verify_password(password, user.hashed_password):
        return None
    user.last_login_at = datetime.now(timezone.utc)
    await db.commit()
    return user


async def soft_delete_user(db: AsyncSession, user: User) -> str | None:
    """Soft-delete an account: set deleted_at, clear assignments, issue recovery token.

    Returns the raw recovery token (or None).
    """
    from datetime import timedelta

    now = datetime.now(timezone.utc)
    user.deleted_at = now
    user.deletion_scheduled_at = now + timedelta(days=30)
    await db.execute(
        delete(PasswordResetToken).where(PasswordResetToken.user_id == user.id)
    )
    await db.execute(
        delete(OAuthAccount).where(OAuthAccount.user_id == user.id)
    )
    await db.execute(
        update(Task).where(Task.assigned_to == user.id).values(assigned_to=None)
    )
    await db.commit()

    from app.auth.tokens import issue_token

    return await issue_token(db, "account_recovery", str(user.id), timedelta(days=7))


async def delete_user_account(db: AsyncSession, user: User) -> None:
    """Backward-compatible soft delete."""
    await soft_delete_user(db, user)


async def purge_expired_accounts(db: AsyncSession, now: datetime | None = None) -> int:
    """Permanently erase accounts whose 30-day recovery window has ended.

    Deletes the user row (email, name, password hash, role, preferences,
    onboarding answers) and everything still tied to it: organisation
    memberships, sign-in links, reset tokens, task assignments, and
    organisation ownership. Workspace records keep their author/actor IDs,
    which no longer resolve to anyone. Returns the number of accounts erased.
    Safe to run repeatedly and from more than one instance.
    """
    now = now or datetime.now(timezone.utc)
    result = await db.execute(
        select(User.id).where(
            User.deleted_at.is_not(None),
            User.deletion_scheduled_at.is_not(None),
            User.deletion_scheduled_at < now,
        )
    )
    user_ids = [row[0] for row in result.all()]
    if not user_ids:
        return 0

    await db.execute(delete(OrganisationMember).where(OrganisationMember.user_id.in_(user_ids)))
    await db.execute(delete(OAuthAccount).where(OAuthAccount.user_id.in_(user_ids)))
    await db.execute(delete(PasswordResetToken).where(PasswordResetToken.user_id.in_(user_ids)))
    await db.execute(delete(AuthRecord).where(AuthRecord.user_id.in_(user_ids)))
    await db.execute(update(Task).where(Task.assigned_to.in_(user_ids)).values(assigned_to=None))
    await db.execute(
        update(Organisation).where(Organisation.owner_id.in_(user_ids)).values(owner_id=None)
    )
    await db.execute(delete(User).where(User.id.in_(user_ids)))
    await db.commit()
    return len(user_ids)


async def list_users(
    db: AsyncSession,
    page: int = 1,
    limit: int = 20,
    role: str | None = None,
    search: str | None = None,
    created_after: date | None = None,
    created_before: date | None = None,
    sort: str | None = None,
) -> dict:
    # Accounts pending deletion are deactivated: hide them from admins.
    query = select(User).where(User.deleted_at.is_(None))
    if role:
        query = query.where(User.role == role)
    query = apply_search(query, [User.email, User.full_name], search)
    query = apply_created_range(query, User.created_at, created_after, created_before)
    query = apply_sort(
        query,
        sort,
        {
            "created_at": User.created_at,
            "updated_at": User.updated_at,
            "email": User.email,
            "full_name": User.full_name,
            "role": User.role,
        },
    )
    return await paginate(db, query, page, limit)
