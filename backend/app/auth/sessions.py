"""Active-session registry, stored in auth_records (Redis is not used)."""

from datetime import datetime, timedelta, timezone

from fastapi import Request
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.tokens import deny_session
from app.config import settings
from app.models.auth_record import AuthRecord


def _key(jti: str) -> str:
    return f"session:{jti}"


def _parse_ua(ua: str) -> str:
    ua = (ua or "").strip()
    if not ua:
        return "Unknown device"
    # Crude but dependency-free browser/OS hint.
    low = ua.lower()
    browser = "Browser"
    if "edg/" in low:
        browser = "Edge"
    elif "chrome/" in low:
        browser = "Chrome"
    elif "safari/" in low and "chrome" not in low:
        browser = "Safari"
    elif "firefox/" in low:
        browser = "Firefox"
    elif "opera" in low or "opr/" in low:
        browser = "Opera"
    osname = "Unknown OS"
    if "windows" in low:
        osname = "Windows"
    elif "mac os" in low or "macintosh" in low:
        osname = "macOS"
    elif "android" in low:
        osname = "Android"
    elif "iphone" in low or "ipad" in low:
        osname = "iOS"
    elif "linux" in low:
        osname = "Linux"
    return f"{browser} on {osname}"


def session_ttl_seconds() -> int:
    """A session record lives exactly as long as the sign-in it describes."""
    return settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60


async def register_session(
    db: AsyncSession, user_id: str, jti: str, request: Request, ttl_seconds: int | None = None
) -> None:
    ttl_seconds = ttl_seconds or session_ttl_seconds()
    ua = request.headers.get("user-agent", "")
    now = datetime.now(timezone.utc)
    db.add(
        AuthRecord(
            key=_key(jti),
            kind="session",
            user_id=user_id,
            data={
                "jti": jti,
                "user_id": user_id,
                "user_agent": ua[:256],
                "label": _parse_ua(ua),
                "ip": request.client.host if request.client else "",
                "created_at": now.isoformat(),
            },
            expires_at=now + timedelta(seconds=ttl_seconds),
        )
    )
    await db.commit()


async def list_sessions(db: AsyncSession, user_id: str) -> list[dict]:
    result = await db.execute(
        select(AuthRecord)
        .where(
            AuthRecord.kind == "session",
            AuthRecord.user_id == user_id,
            AuthRecord.expires_at > datetime.now(timezone.utc),
        )
        .order_by(AuthRecord.created_at.desc())
    )
    return [dict(record.data or {}) for record in result.scalars().all()]


async def revoke_session(db: AsyncSession, user_id: str, jti: str) -> bool:
    """End one of the user's sessions. Returns False if it isn't theirs.

    Only the owner's own sessions can be revoked: the record must belong to
    user_id. The jti is denied until the sign-in would have expired anyway.
    """
    result = await db.execute(
        delete(AuthRecord).where(
            AuthRecord.key == _key(jti),
            AuthRecord.kind == "session",
            AuthRecord.user_id == user_id,
        )
    )
    await db.commit()
    if not result.rowcount:
        return False
    await deny_session(db, jti, session_ttl_seconds(), user_id=user_id)
    return True


async def end_current_session(db: AsyncSession, user_id: str, jti: str) -> None:
    """Sign-out: drop the session record (if any) and deny the signed token."""
    await db.execute(delete(AuthRecord).where(AuthRecord.key == _key(jti), AuthRecord.user_id == user_id))
    await db.commit()
    await deny_session(db, jti, session_ttl_seconds(), user_id=user_id)


async def revoke_other_sessions(db: AsyncSession, user_id: str, current_jti: str) -> int:
    count = 0
    for s in await list_sessions(db, user_id):
        jti = s.get("jti")
        if not jti or jti == current_jti:
            continue
        if await revoke_session(db, user_id, jti):
            count += 1
    return count
