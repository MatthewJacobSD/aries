from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.workspace_settings import WORKSPACE_SETTINGS_ID, WorkspaceSettings


async def get_workspace_settings(db: AsyncSession) -> dict:
    result = await db.execute(
        select(WorkspaceSettings).where(WorkspaceSettings.id == WORKSPACE_SETTINGS_ID)
    )
    row = result.scalar_one_or_none()
    return {"fee_percent": None if row is None else row.fee_percent}


async def update_workspace_settings(db: AsyncSession, fee_percent: float | None) -> dict:
    result = await db.execute(
        select(WorkspaceSettings).where(WorkspaceSettings.id == WORKSPACE_SETTINGS_ID)
    )
    row = result.scalar_one_or_none()
    if row is None:
        row = WorkspaceSettings(id=WORKSPACE_SETTINGS_ID, fee_percent=fee_percent)
        db.add(row)
    else:
        row.fee_percent = fee_percent
    await db.commit()
    await db.refresh(row)
    return {"fee_percent": row.fee_percent}
