"""In-memory rate limiting (Redis is not used).

Limits are counted per process: they reset when the service restarts (or
wakes from sleep on Render's free plan) and are not shared between
instances. Fine for the single Render instance Aries runs on; revisit if the
service is scaled out.
"""

import time
from collections import defaultdict

from fastapi import HTTPException, Request

_rate_limits: dict[str, list[float]] = defaultdict(list)

# Sweep keys with no recent hits once the table grows past this many keys,
# so one-off IPs don't accumulate forever.
_SWEEP_THRESHOLD = 10_000
_MAX_WINDOW_SECONDS = 300


def _sweep(now: float) -> None:
    cutoff = now - _MAX_WINDOW_SECONDS
    for key in [k for k, hits in _rate_limits.items() if not hits or hits[-1] <= cutoff]:
        del _rate_limits[key]


def check_rate_limit(key: str, max_requests: int, window_seconds: int) -> None:
    """Raise 429 if the key has exceeded max_requests in window_seconds."""
    now = time.time()
    if len(_rate_limits) > _SWEEP_THRESHOLD:
        _sweep(now)
    window_start = now - window_seconds
    hits = [t for t in _rate_limits[key] if t > window_start]
    if len(hits) >= max_requests:
        _rate_limits[key] = hits
        raise HTTPException(
            status_code=429,
            detail="Too many requests. Please try again later.",
            headers={"Retry-After": str(window_seconds)},
        )
    hits.append(now)
    _rate_limits[key] = hits


def limit_auth(request: Request, action: str, identifier: str = "") -> None:
    """Apply rate limits for auth endpoints."""
    ip = request.client.host if request.client else "unknown"
    check_rate_limit(f"ip:{ip}:{action}", 10, 60)
    if identifier:
        check_rate_limit(f"id:{identifier}:{action}", 5, 300)
