"""One-off purge of every user (and their dependent records).

Run against the target database with DATABASE_URL set, e.g.:

    cd backend
    DATABASE_URL="postgresql://..." python purge_users.py

This is intentionally destructive. It requires an explicit --yes flag.
"""

import asyncio
import os
import sys

from sqlalchemy import delete, text
from sqlalchemy.ext.asyncio import create_async_engine

from app.config import settings
from app.models.oauth_account import OAuthAccount
from app.models.password_reset import PasswordResetToken
from app.models.user import User


def _async_url(url: str) -> str:
    if url.startswith("postgresql://"):
        return f"postgresql+asyncpg://{url[len('postgresql://'):]}"
    return url


async def main() -> None:
    if "--yes" not in sys.argv:
        print("Refusing to purge without --yes. Example: python purge_users.py --yes")
        return

    url = _async_url(os.environ.get("DATABASE_URL", settings.DATABASE_URL))
    engine = create_async_engine(url)
    async with engine.begin() as conn:
        # Remove dependent rows first so FK constraints are satisfied.
        await conn.execute(delete(OAuthAccount))
        await conn.execute(delete(PasswordResetToken))
        # Tasks reference users with ON DELETE SET NULL; clear assignments explicitly.
        await conn.execute(text("UPDATE tasks SET assigned_to = NULL"))
        await conn.execute(delete(User))
    await engine.dispose()
    print("Purged all users and their dependent records.")


if __name__ == "__main__":
    asyncio.run(main())
