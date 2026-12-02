"""Redis-backed session registry for active session management."""

import json
from datetime import datetime, timezone

from fastapi import Request

from app.common.redis import get_redis
from app.config import settings
from app.auth.tokens import deny_session


def _key(user_id: str, jti: str) -> str:
    return f"aries:session:{user_id}:{jti}"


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


async def register_session(user_id: str, jti: str, request: Request, ttl_seconds: int | None = None) -> None:
    ttl_seconds = ttl_seconds or session_ttl_seconds()
    try:
        r = await get_redis()
        ua = request.headers.get("user-agent", "")
        ip = request.client.host if request.client else ""
        payload = {
            "jti": jti,
            "user_id": user_id,
            "user_agent": ua[:256],
            "label": _parse_ua(ua),
            "ip": ip,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        await r.set(_key(user_id, jti), json.dumps(payload), ex=ttl_seconds)
        await r.sadd(f"aries:user:sessions:{user_id}", jti)
        await r.expire(f"aries:user:sessions:{user_id}", ttl_seconds)
    except Exception:
        pass


async def list_sessions(user_id: str) -> list[dict]:
    try:
        r = await get_redis()
        keys = []
        async for k in r.scan_iter(f"aries:session:{user_id}:*"):
            keys.append(k)
        out = []
        for k in keys:
            data = await r.get(k)
            if not data:
                continue
            try:
                out.append(json.loads(data))
            except (ValueError, TypeError):
                continue
        return out
    except Exception:
        return []


async def revoke_session(user_id: str, jti: str, ttl_seconds: int = 86400) -> None:
    try:
        r = await get_redis()
        await r.delete(_key(user_id, jti))
        await r.srem(f"aries:user:sessions:{user_id}", jti)
        await deny_session(jti, ttl_seconds)
    except Exception:
        pass


async def revoke_other_sessions(user_id: str, current_jti: str, ttl_seconds: int = 86400) -> int:
    sessions = await list_sessions(user_id)
    count = 0
    for s in sessions:
        jti = s.get("jti")
        if not jti or jti == current_jti:
            continue
        await revoke_session(user_id, jti, ttl_seconds)
        count += 1
    return count
