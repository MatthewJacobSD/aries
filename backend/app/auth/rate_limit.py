"""Rate limiting backed by Redis (with in-memory fallback)."""

import time
from collections import defaultdict

import redis

from app.config import settings
from fastapi import HTTPException, Request

_rate_limits: dict[str, list[float]] = defaultdict(list)

_sync_redis = None


def _get_redis():
    global _sync_redis
    if _sync_redis is None:
        try:
            _sync_redis = redis.from_url(settings.REDIS_URL, decode_responses=True)
            _sync_redis.ping()
        except Exception:
            _sync_redis = None
    return _sync_redis


def check_rate_limit(key: str, max_requests: int, window_seconds: int) -> None:
    """Raise 429 if the key has exceeded max_requests in window_seconds."""
    r = _get_redis()
    if r is not None:
        redis_key = f"aries:ratelimit:{key}"
        try:
            pipe = r.pipeline()
            pipe.incr(redis_key)
            pipe.expire(redis_key, window_seconds, nx=True)
            count, _ = pipe.execute()
            if count > max_requests:
                raise HTTPException(
                    status_code=429,
                    detail="Too many requests. Please try again later.",
                    headers={"Retry-After": str(window_seconds)},
                )
            return
        except HTTPException:
            raise
        except Exception:
            pass  # fall through to in-memory

    # In-memory fallback
    now = time.time()
    window_start = now - window_seconds
    _rate_limits[key] = [t for t in _rate_limits[key] if t > window_start]
    if len(_rate_limits[key]) >= max_requests:
        raise HTTPException(
            status_code=429,
            detail="Too many requests. Please try again later.",
            headers={"Retry-After": str(window_seconds)},
        )
    _rate_limits[key].append(now)


def limit_auth(request: Request, action: str, identifier: str = "") -> None:
    """Apply rate limits for auth endpoints."""
    ip = request.client.host if request.client else "unknown"
    check_rate_limit(f"ip:{ip}:{action}", 10, 60)
    if identifier:
        check_rate_limit(f"id:{identifier}:{action}", 5, 300)
