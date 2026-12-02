"""Short-lived sign-in security records, stored in the database.

One table holds three kinds of record, each with an expiry:

- ``token``: one-time links (email change, account recovery). The key holds a
  SHA-256 hash of the raw token, never the token itself.
- ``session``: an active sign-in, listed on the sessions page.
- ``deny``: a revoked sign-in (logout, revoke, password change), checked on
  every authenticated request until the token would have expired anyway.

Expired rows are ignored by every lookup and deleted by the purge loop.
"""

from datetime import datetime, timezone

from sqlalchemy import JSON, DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class AuthRecord(Base):
    __tablename__ = "auth_records"

    key: Mapped[str] = mapped_column(String(255), primary_key=True)
    kind: Mapped[str] = mapped_column(String(16), index=True)
    user_id: Mapped[str] = mapped_column(String(36), nullable=True, index=True, default=None)
    data: Mapped[dict] = mapped_column(JSON, default=dict)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
