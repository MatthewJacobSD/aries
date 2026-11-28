from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.activities.service import get_activities, get_campaign_activities
from app.auth.policies import require_permission
from app.database import get_db
from app.models.user import User

router = APIRouter(prefix="/api", tags=["activities"])


@router.get("/campaigns/{campaign_id}/activity")
async def campaign_activity(
    campaign_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("campaigns", "read")),
):
    return await get_campaign_activities(db, campaign_id)


@router.get("/tasks/{task_id}/activity")
async def task_activity(
    task_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("tasks", "read")),
):
    return await get_activities(db, "task", task_id)