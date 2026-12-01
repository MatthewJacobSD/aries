import uuid
from datetime import datetime, timezone

from sqlalchemy import DateTime, Float, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base

WORKSPACE_SETTINGS_ID = "default"


class WorkspaceSettings(Base):
    __tablename__ = "workspace_settings"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=WORKSPACE_SETTINGS_ID
    )
    # NULL means "not configured" so fees/net stay unknown rather than zero.
    fee_percent: Mapped[float] = mapped_column(Float, nullable=True, default=None)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )
