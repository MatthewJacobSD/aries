import asyncio
import logging
from pathlib import Path

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import event, inspect
from alembic import command
from alembic.config import Config

from app.config import settings

logger = logging.getLogger(__name__)

# Revision representing the schema created by the old create_all() path.
# Legacy databases must be stamped here, then upgraded, so later revisions
# are not silently skipped.
LEGACY_SCHEMA_REVISION = "3f60114d7440"

database_url = settings.async_database_url
engine = create_async_engine(database_url, echo=settings.DEBUG, pool_pre_ping=True)


# Enable foreign key enforcement for SQLite
@event.listens_for(engine.sync_engine, "connect")
def _set_sqlite_pragma(dbapi_connection, connection_record):
    if engine.dialect.name != "sqlite":
        return
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


async_session = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def create_tables():
    """Deprecated compatibility helper; use apply_migrations() instead."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


def _run_alembic_upgrade(config: Config, tables: set[str]) -> None:
    if "alembic_version" not in tables and "users" in tables:
        # Databases created by the old create_all() path have no revision marker.
        # Stamp the revision matching that schema, then apply later migrations.
        logger.warning(
            "Legacy create_all database detected; stamping at %s then upgrading",
            LEGACY_SCHEMA_REVISION,
        )
        command.stamp(config, LEGACY_SCHEMA_REVISION)

    command.upgrade(config, "head")


async def apply_migrations() -> None:
    """Apply Alembic migrations to the configured database."""
    alembic_ini = Path(__file__).resolve().parents[1] / "alembic.ini"
    config = Config(str(alembic_ini))
    config.set_main_option("sqlalchemy.url", database_url.replace("%", "%%"))

    async with engine.begin() as conn:
        tables = await conn.run_sync(
            lambda sync_conn: set(inspect(sync_conn).get_table_names())
        )

    await asyncio.to_thread(_run_alembic_upgrade, config, tables)


async def get_db():
    async with async_session() as session:
        yield session
