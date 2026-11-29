"""Redis-backed token helpers for account security flows."""

import hashlib
import json
import secrets
from datetime import timedelta

from app.common.redis import get_redis


TOKEN_TYPES = {
    "pwd_reset": "password_reset",
    "email_change": "email_change",
    "account_recovery": "account_recovery",
    "delete_confirm": "account_delete",
}


def _key(token_type: str, raw: str) -> str:
    return f"aries:token:{token_type}:{hashlib.sha256(raw.encode()).hexdigest()}"


async def issue_token(token_type: str, user_id: str, ttl: timedelta, extra: dict | None = None) -> str:
    raw = secrets.token_urlsafe(32)
    key = _key(token_type, raw)
    payload = {"user_id": user_id, "type": token_type, "extra": extra or {}}
    try:
        r = await get_redis()
        await r.set(key, json.dumps(payload), ex=int(ttl.total_seconds()))
    except Exception:
        pass
    return raw


async def consume_token(token_type: str, raw: str) -> dict | None:
    key = _key(token_type, raw)
    try:
        r = await get_redis()
        data = await r.get(key)
        if not data:
            return None
        await r.delete(key)  # single-use
        try:
            payload = json.loads(data)
        except (ValueError, TypeError):
            return None
        if payload.get("type") != token_type:
            return None
        return payload
    except Exception:
        return None


async def deny_session(jti: str, ttl_seconds: int) -> None:
    try:
        r = await get_redis()
        await r.set(f"aries:session:deny:{jti}", "1", ex=ttl_seconds)
    except Exception:
        pass


async def is_session_denied(jti: str) -> bool:
    try:
        r = await get_redis()
        return bool(await r.get(f"aries:session:deny:{jti}"))
    except Exception:
        return False


async def deny_user_sessions(user_id: str) -> None:
    """Deny all tracked sessions for a user (best-effort)."""
    try:
        r = await get_redis()
        members = await r.smembers(f"aries:user:sessions:{user_id}")
        for jti in members:
            await r.set(f"aries:session:deny:{jti}", "1", ex=86400)
        await r.delete(f"aries:user:sessions:{user_id}")
    except Exception:
        pass
