from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.policies import require_permission
from app.database import get_db
from app.models.user import User
from app.settings.schemas import (
    UpdateWorkspaceSettingsRequest,
    WorkspaceSettingsResponse,
)
from app.settings.service import get_workspace_settings, update_workspace_settings

router = APIRouter(prefix="/api/settings", tags=["settings"])


@router.get("/workspace", response_model=WorkspaceSettingsResponse)
async def read_workspace_settings(
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("settings", "read")),
):
    return await get_workspace_settings(db)


@router.put("/workspace", response_model=WorkspaceSettingsResponse)
async def write_workspace_settings(
    body: UpdateWorkspaceSettingsRequest,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("settings", "update")),
):
    return await update_workspace_settings(db, body.fee_percent)
