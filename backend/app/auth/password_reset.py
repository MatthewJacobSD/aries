"""Password reset token management (DB audit + Redis active token)."""

import hashlib
import json
import secrets
from datetime import datetime, timezone, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.redis import get_redis
from app.models.password_reset import PasswordResetToken
from app.models.user import User


async def create_reset_token(db: AsyncSession, user: User) -> str:
    """Create a reset token and return the raw token (to be sent via email)."""
    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    expires_at = datetime.now(timezone.utc) + timedelta(hours=1)

    reset_token = PasswordResetToken(
        user_id=user.id,
        token_hash=token_hash,
        expires_at=expires_at,
    )
    db.add(reset_token)
    await db.commit()

    # Mirror to Redis (active token store) — best effort
    try:
        r = await get_redis()
        await r.set(
            f"aries:token:password_reset:{token_hash}",
            json.dumps({"user_id": str(user.id), "type": "password_reset", "extra": {"token_hash": token_hash}}),
            ex=3600,
        )
    except Exception:
        pass
    return raw_token


async def validate_reset_token(db: AsyncSession, raw_token: str) -> User | None:
    """Validate a reset token and return the user if valid."""
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()

    # Try Redis first
    try:
        from app.auth.tokens import consume_token as _consume

        payload = await _consume("password_reset", raw_token)
        if payload is not None:
            # Mark DB row used (best effort)
            result = await db.execute(
                select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash)
            )
            rt = result.scalar_one_or_none()
            if rt is not None:
                rt.used = True
                await db.commit()
            user_result = await db.execute(select(User).where(User.id == payload["user_id"]))
            user = user_result.scalar_one_or_none()
            if user is not None and getattr(user, "deleted_at", None) is None:
                return user
    except Exception:
        pass

    # DB fallback (legacy / expired-manipulation tests)
    result = await db.execute(
        select(PasswordResetToken).where(
            PasswordResetToken.token_hash == token_hash,
            PasswordResetToken.used == False,
        )
    )
    reset_token = result.scalar_one_or_none()
    if not reset_token:
        return None
    expires_at = reset_token.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        return None

    reset_token.used = True
    await db.commit()

    user_result = await db.execute(select(User).where(User.id == reset_token.user_id))
    user = user_result.scalar_one_or_none()
    if user is not None and getattr(user, "deleted_at", None) is not None:
        return None
    return user
