"""Alembic migration tests."""

import sqlite3
from pathlib import Path

from alembic import command
from alembic.config import Config

from app.config import settings


BACKEND_DIR = Path(__file__).resolve().parents[2]
ALEMBIC_INI = BACKEND_DIR / "alembic.ini"
EXPECTED_TABLES = {
    "activities",
    "automation_jobs",
    "campaigns",
    "clients",
    "creators",
    "devices",
    "files",
    "integration_deliveries",
    "integration_events",
    "integrations",
    "invoices",
    "password_reset_tokens",
    "payouts",
    "tasks",
    "users",
}


def _config(db_path: Path, monkeypatch) -> Config:
    url = f"sqlite+aiosqlite:///{db_path.as_posix()}"
    monkeypatch.setattr(settings, "DATABASE_URL", url)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url.replace("%", "%%"))
    return config


def _table_names(db_path: Path) -> set[str]:
    connection = sqlite3.connect(db_path)
    try:
        return {
            row[0]
            for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            )
        }
    finally:
        connection.close()


def _revision(db_path: Path) -> str:
    connection = sqlite3.connect(db_path)
    try:
        return connection.execute("SELECT version_num FROM alembic_version").fetchone()[0]
    finally:
        connection.close()


def test_initial_migration_creates_all_tables(tmp_path, monkeypatch):
    db_path = tmp_path / "fresh.db"
    config = _config(db_path, monkeypatch)

    command.upgrade(config, "head")

    tables = _table_names(db_path)
    assert EXPECTED_TABLES.issubset(tables)
    assert "alembic_version" in tables
    assert _revision(db_path) == "69dc51f303ce"


def test_initial_migration_downgrade(tmp_path, monkeypatch):
    db_path = tmp_path / "downgrade.db"
    config = _config(db_path, monkeypatch)

    command.upgrade(config, "head")
    command.downgrade(config, "base")

    # Only Alembic's own bookkeeping table remains.
    assert _table_names(db_path) == {"alembic_version"}


def test_migration_has_no_drift(tmp_path, monkeypatch):
    db_path = tmp_path / "drift.db"
    config = _config(db_path, monkeypatch)

    command.upgrade(config, "head")
    command.check(config)


def test_legacy_database_is_upgraded_to_head(tmp_path, monkeypatch):
    """Legacy create_all databases must not skip revisions added later."""
    from app.database import _run_alembic_upgrade

    db_path = tmp_path / "legacy.db"
    config = _config(db_path, monkeypatch)
    command.upgrade(config, "3f60114d7440")

    connection = sqlite3.connect(db_path)
    connection.execute("DROP TABLE alembic_version")
    connection.commit()
    connection.close()

    assert "files" not in _table_names(db_path)

    _run_alembic_upgrade(config, _table_names(db_path))

    assert "files" in _table_names(db_path)
    assert _revision(db_path) == "69dc51f303ce"
