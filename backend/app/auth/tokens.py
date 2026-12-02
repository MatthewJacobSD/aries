"""One-time tokens and revoked sessions for account security flows.

Stored in the ``auth_records`` table (Redis is not used). Raw tokens are never
stored: the key holds their SHA-256 hash.
"""

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.auth_record import AuthRecord


TOKEN_TYPES = {
    "email_change": "email_change",
    "account_recovery": "account_recovery",
}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _token_key(token_type: str, raw: str) -> str:
    return f"token:{token_type}:{hashlib.sha256(raw.encode()).hexdigest()}"


def _deny_key(jti: str) -> str:
    return f"deny:{jti}"


def _aware(value: datetime) -> datetime:
    # SQLite returns naive datetimes; everything is stored in UTC.
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


async def issue_token(
    db: AsyncSession, token_type: str, user_id: str, ttl: timedelta, extra: dict | None = None
) -> str:
    raw = secrets.token_urlsafe(32)
    db.add(
        AuthRecord(
            key=_token_key(token_type, raw),
            kind="token",
            user_id=user_id,
            data={"user_id": user_id, "type": token_type, "extra": extra or {}},
            expires_at=_now() + ttl,
        )
    )
    await db.commit()
    return raw


async def consume_token(db: AsyncSession, token_type: str, raw: str) -> dict | None:
    """Return the token's payload and delete it, or None if unknown or expired.

    Single use even under concurrent requests: only the request whose DELETE
    removes the row gets the payload.
    """
    key = _token_key(token_type, raw)
    record = await db.get(AuthRecord, key)
    if record is None:
        return None
    payload = dict(record.data or {})
    expired = _aware(record.expires_at) <= _now()
    result = await db.execute(delete(AuthRecord).where(AuthRecord.key == key))
    await db.commit()
    if result.rowcount != 1 or expired or payload.get("type") != token_type:
        return None
    return payload


async def revoke_user_tokens(db: AsyncSession, user_id: str, token_type: str) -> int:
    """Invalidate every outstanding link of one type for a user (e.g. a cancelled email change)."""
    result = await db.execute(
        delete(AuthRecord).where(
            AuthRecord.kind == "token",
            AuthRecord.user_id == user_id,
            AuthRecord.key.like(f"token:{token_type}:%"),
        )
    )
    await db.commit()
    return result.rowcount or 0


async def deny_session(db: AsyncSession, jti: str, ttl_seconds: int, user_id: str | None = None) -> None:
    key = _deny_key(jti)
    await db.execute(delete(AuthRecord).where(AuthRecord.key == key))
    db.add(
        AuthRecord(
            key=key,
            kind="deny",
            user_id=user_id,
            data={},
            expires_at=_now() + timedelta(seconds=ttl_seconds),
        )
    )
    await db.commit()


async def is_session_denied(db: AsyncSession, jti: str) -> bool:
    result = await db.execute(
        select(AuthRecord.key).where(
            AuthRecord.key == _deny_key(jti),
            AuthRecord.expires_at > _now(),
        )
    )
    return result.first() is not None


async def deny_user_sessions(db: AsyncSession, user_id: str) -> None:
    """Revoke every active session of a user (password, email or account change)."""
    from app.auth.sessions import session_ttl_seconds

    result = await db.execute(
        select(AuthRecord).where(AuthRecord.kind == "session", AuthRecord.user_id == user_id)
    )
    sessions = result.scalars().all()
    ttl = timedelta(seconds=session_ttl_seconds())
    for record in sessions:
        jti = (record.data or {}).get("jti")
        if jti:
            await db.execute(delete(AuthRecord).where(AuthRecord.key == _deny_key(jti)))
            db.add(
                AuthRecord(
                    key=_deny_key(jti),
                    kind="deny",
                    user_id=user_id,
                    data={},
                    expires_at=_now() + ttl,
                )
            )
        await db.delete(record)
    await db.commit()


async def purge_expired_records(db: AsyncSession, now: datetime | None = None) -> int:
    """Delete expired tokens, sessions and revocations. Returns the row count."""
    result = await db.execute(delete(AuthRecord).where(AuthRecord.expires_at <= (now or _now())))
    await db.commit()
    return result.rowcount or 0
