"""Password reset tokens, stored hashed in password_reset_tokens."""

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.password_reset import PasswordResetToken
from app.models.user import User


async def create_reset_token(db: AsyncSession, user: User) -> str:
    """Create a reset token and return the raw token (to be sent via email)."""
    raw_token = secrets.token_urlsafe(32)
    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=hashlib.sha256(raw_token.encode()).hexdigest(),
            expires_at=datetime.now(timezone.utc) + timedelta(hours=1),
        )
    )
    await db.commit()
    return raw_token


async def validate_reset_token(db: AsyncSession, raw_token: str) -> User | None:
    """Use up a reset token and return its user, or None if invalid, used or expired."""
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    result = await db.execute(
        select(PasswordResetToken).where(
            PasswordResetToken.token_hash == token_hash,
            PasswordResetToken.used == False,  # noqa: E712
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

    # Mark used only if still unused, so two concurrent requests can't both pass.
    claimed = await db.execute(
        update(PasswordResetToken)
        .where(PasswordResetToken.id == reset_token.id, PasswordResetToken.used == False)  # noqa: E712
        .values(used=True)
    )
    await db.commit()
    if claimed.rowcount != 1:
        return None

    user_result = await db.execute(select(User).where(User.id == reset_token.user_id))
    user = user_result.scalar_one_or_none()
    if user is None or getattr(user, "deleted_at", None) is not None:
        return None
    return user
