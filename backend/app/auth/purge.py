"""Background erasure of accounts whose recovery window has ended, and of
expired sign-in records (one-time links, sessions, revocations).

Runs once at startup and then every PURGE_INTERVAL_SECONDS. On Render's free
plan the service sleeps when idle; the startup run covers that, because an
account due while the service slept is erased as soon as it wakes.
"""

import asyncio
import logging

from app.auth.service import purge_expired_accounts

logger = logging.getLogger(__name__)

PURGE_INTERVAL_SECONDS = 6 * 60 * 60


async def run_purge_once() -> int:
    from app.database import async_session

    from app.auth.tokens import purge_expired_records

    async with async_session() as db:
        erased = await purge_expired_accounts(db)
        swept = await purge_expired_records(db)
    if swept:
        logger.info("Auth record purge: removed %d expired record(s)", swept)
    if erased:
        logger.info("Account purge: erased %d account(s) past the recovery window", erased)
    return erased


async def purge_loop(interval_seconds: int = PURGE_INTERVAL_SECONDS) -> None:
    while True:
        try:
            await run_purge_once()
        except asyncio.CancelledError:
            raise
        except Exception:
            # Never take the API down over a failed purge; the next run retries.
            logger.exception("Account purge failed; retrying next interval")
        await asyncio.sleep(interval_seconds)
