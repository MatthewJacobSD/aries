"""In-process rate limiting (no Redis)."""

import time
from collections import defaultdict
from fastapi import HTTPException, Request


_rate_limits: dict[str, list[float]] = defaultdict(list)


def check_rate_limit(key: str, max_requests: int, window_seconds: int) -> None:
    """Raise 429 if the key has exceeded max_requests in window_seconds."""
    now = time.time()
    window_start = now - window_seconds
    # Clean old entries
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
    # Per-IP limit: 10 requests per minute
    check_rate_limit(f"ip:{ip}:{action}", 10, 60)
    # Per-identifier limit: 5 requests per 5 minutes
    if identifier:
        check_rate_limit(f"id:{identifier}:{action}", 5, 300)