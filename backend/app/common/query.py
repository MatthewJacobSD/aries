"""Shared search, sort, and pagination helpers for list endpoints.

Sort field names are allowlisted by each caller. A leading ``-`` means
descending (for example ``sort=-created_at``). Unknown values fall back to
the caller's default so user input can never become SQL.
"""

from datetime import date, datetime, time, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql import Select
from sqlalchemy.sql.elements import ColumnElement


def apply_search(query: Select, columns: list[ColumnElement], search: str | None) -> Select:
    """Case-insensitive substring search across the supplied columns."""
    if not search or not search.strip():
        return query
    term = f"%{search.strip()}%"
    return query.where(or_(*(column.ilike(term) for column in columns)))


def apply_sort(
    query: Select,
    sort: str | None,
    columns: dict[str, ColumnElement],
    default: str = "-created_at",
) -> Select:
    """Apply a whitelisted sort. Leading ``-`` reverses direction."""
    requested = sort or default
    descending = requested.startswith("-")
    name = requested.lstrip("-")
    if name not in columns:
        requested = default
        descending = requested.startswith("-")
        name = requested.lstrip("-")
    column = columns[name]
    return query.order_by(column.desc() if descending else column.asc())


def apply_created_range(
    query: Select,
    column: ColumnElement,
    created_after: date | None = None,
    created_before: date | None = None,
) -> Select:
    """Filter by inclusive creation-date bounds."""
    if created_after:
        query = query.where(
            column >= datetime.combine(created_after, time.min, tzinfo=timezone.utc)
        )
    if created_before:
        query = query.where(
            column <= datetime.combine(created_before, time.max, tzinfo=timezone.utc)
        )
    return query


async def paginate(db: AsyncSession, query: Select, page: int, limit: int) -> dict:
    """Execute a query and return a consistent pagination envelope."""
    total = await db.scalar(
        select(func.count()).select_from(query.order_by(None).subquery())
    ) or 0
    result = await db.execute(query.offset((page - 1) * limit).limit(limit))
    return {
        "items": list(result.scalars().all()),
        "total": total,
        "page": page,
        "limit": limit,
        "has_next": page * limit < total,
        "has_prev": page > 1,
    }
