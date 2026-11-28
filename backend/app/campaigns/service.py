from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.activities.service import log_activity
from app.models.campaign import Campaign
from app.models.task import Task


async def list_campaigns(
    db: AsyncSession,
    user=None,
    page: int = 1,
    limit: int = 20,
    status: str | None = None,
    creator_id: str | None = None,
    client_id: str | None = None,
) -> dict:
    from sqlalchemy import or_

    query = select(Campaign)
    count_query = select(func.count(Campaign.id))

    if user and user.role == "creator":
        query = query.where(
            or_(
                Campaign.created_by == user.id,
                Campaign.creator_ids.contains(user.id),
            )
        )
        count_query = count_query.where(
            or_(
                Campaign.created_by == user.id,
                Campaign.creator_ids.contains(user.id),
            )
        )
    elif user and user.role == "buyer":
        if user.client_id:
            query = query.where(Campaign.client_id == user.client_id)
            count_query = count_query.where(Campaign.client_id == user.client_id)
        else:
            query = query.where(False)
            count_query = count_query.where(False)

    if status:
        query = query.where(Campaign.status == status)
        count_query = count_query.where(Campaign.status == status)
    if creator_id:
        query = query.where(Campaign.creator_ids.contains(creator_id))
        count_query = count_query.where(Campaign.creator_ids.contains(creator_id))
    if client_id:
        query = query.where(Campaign.client_id == client_id)
        count_query = count_query.where(Campaign.client_id == client_id)

    total = (await db.execute(count_query)).scalar() or 0
    query = query.offset((page - 1) * limit).limit(limit)
    result = await db.execute(query)
    return {"items": result.scalars().all(), "total": total, "page": page, "limit": limit}


async def get_campaign(db: AsyncSession, campaign_id: str) -> Campaign | None:
    result = await db.execute(select(Campaign).where(Campaign.id == campaign_id))
    return result.scalar_one_or_none()


async def get_campaign_tasks(db: AsyncSession, campaign_id: str) -> list[Task]:
    result = await db.execute(
        select(Task).where(Task.campaign_id == campaign_id).order_by(Task.due_date)
    )
    return list(result.scalars().all())


async def create_campaign(db: AsyncSession, actor_id: str = "", **kwargs) -> Campaign:
    if "creator_ids" in kwargs and isinstance(kwargs["creator_ids"], list):
        import json
        kwargs["creator_ids"] = json.dumps(kwargs["creator_ids"])
    kwargs["created_by"] = actor_id or None
    kwargs["modified_by"] = actor_id or None
    campaign = Campaign(**kwargs)
    db.add(campaign)
    await db.commit()
    await db.refresh(campaign)
    await log_activity(db, "campaign", campaign.id, "created", actor_id=actor_id)
    return campaign


async def update_campaign(db: AsyncSession, campaign: Campaign, actor_id: str = "", **kwargs) -> Campaign:
    if "creator_ids" in kwargs and isinstance(kwargs["creator_ids"], list):
        import json
        kwargs["creator_ids"] = json.dumps(kwargs["creator_ids"])
    tracked_fields = {"status", "brief", "name"}
    for key, value in kwargs.items():
        if value is not None:
            old_val = getattr(campaign, key, "")
            if key in tracked_fields and str(old_val) != str(value):
                await log_activity(db, "campaign", campaign.id, "updated", field=key,
                                  old_value=old_val, new_value=value, actor_id=actor_id)
            setattr(campaign, key, value)
    campaign.modified_by = actor_id or campaign.modified_by
    await db.commit()
    await db.refresh(campaign)
    return campaign


async def delete_campaign(db: AsyncSession, campaign: Campaign) -> None:
    await db.delete(campaign)
    await db.commit()
