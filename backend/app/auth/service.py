from datetime import date, datetime, timedelta, timezone

from fastapi import Response
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.query import apply_created_range, apply_search, apply_sort, paginate
from app.config import settings
from app.models.oauth_account import OAuthAccount
from app.models.password_reset import PasswordResetToken
from app.models.task import Task
from app.models.user import User

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

ALGORITHM = "HS256"


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def create_access_token(data: dict) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES
    )
    to_encode.update({"exp": expire})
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
    response.delete_cookie(
        key=settings.COOKIE_NAME,
        path="/",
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


async def authenticate_user(db: AsyncSession, email: str, password: str) -> User | None:
    user = await get_user_by_email(db, email)
    if user is None:
        return None
    if not verify_password(password, user.hashed_password):
        return None
    return user


async def delete_user_account(db: AsyncSession, user: User) -> None:
    """Delete an account and the personal rows directly linked to it.

    Removes the user row, password reset tokens, and linked OAuth identities,
    and clears task assignments. Workspace records and the append-only activity
    log are kept. Historical author/actor IDs are stored as plain strings and become
    unresolvable once the account no longer exists.
    """
    await db.execute(
        delete(PasswordResetToken).where(PasswordResetToken.user_id == user.id)
    )
    await db.execute(
        delete(OAuthAccount).where(OAuthAccount.user_id == user.id)
    )
    await db.execute(
        update(Task).where(Task.assigned_to == user.id).values(assigned_to=None)
    )
    await db.delete(user)
    await db.commit()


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
    query = select(User)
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
