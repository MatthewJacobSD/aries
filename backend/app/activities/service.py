"""Activity log service — append-only."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.activity import Activity
from app.models.task import Task


async def log_activity(
    db: AsyncSession,
    entity_type: str,
    entity_id: str,
    action: str,
    field: str = "",
    old_value: str = "",
    new_value: str = "",
    actor_id: str = "",
) -> Activity:
    activity = Activity(
        entity_type=entity_type,
        entity_id=entity_id,
        action=action,
        field=field,
        old_value=str(old_value) if old_value is not None else "",
        new_value=str(new_value) if new_value is not None else "",
        actor_id=actor_id,
    )
    db.add(activity)
    await db.commit()
    await db.refresh(activity)
    return activity


async def get_activities(
    db: AsyncSession, entity_type: str, entity_id: str
) -> list[Activity]:
    result = await db.execute(
        select(Activity)
        .where(Activity.entity_type == entity_type, Activity.entity_id == entity_id)
        .order_by(Activity.created_at.desc())
    )
    return list(result.scalars().all())


async def get_campaign_activities(db: AsyncSession, campaign_id: str) -> list[Activity]:
    """Get activities for a campaign and all its tasks."""
    # Get task IDs for this campaign
    task_result = await db.execute(
        select(Task.id).where(Task.campaign_id == campaign_id)
    )
    task_ids = [r[0] for r in task_result.all()]

    result = await db.execute(
        select(Activity)
        .where(
            (Activity.entity_type == "campaign") & (Activity.entity_id == campaign_id)
            | ((Activity.entity_type == "task") & (Activity.entity_id.in_(task_ids)))
        )
        .order_by(Activity.created_at.desc())
    )
    return list(result.scalars().all())