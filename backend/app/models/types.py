"""Custom SQLAlchemy column types for Aries."""

from datetime import date, datetime
from typing import Any

from sqlalchemy import String, TypeDecorator


class IsoDate(TypeDecorator):
    """Stores a date as an ISO-8601 string (YYYY-MM-DD) in a String(10) column."""

    impl = String(10)
    cache_ok = True

    def process_bind_param(self, value: Any, dialect) -> str | None:
        if value is None or value == "":
            return ""
        if isinstance(value, date):
            return value.isoformat()
        if isinstance(value, str):
            try:
                datetime.strptime(value, "%Y-%m-%d")
                return value
            except ValueError:
                return ""
        return str(value) if value else ""

    def process_result_value(self, value: Any, dialect) -> str:
        if value is None:
            return ""
        return str(value)