"""Redis client helper (async)."""

import redis.asyncio as redis

from app.config import settings

async def get_redis() -> redis.Redis:
    # Create a fresh client per call to avoid event-loop binding issues in tests.
    return redis.from_url(settings.REDIS_URL, decode_responses=True)


async def close_redis() -> None:
    pass
