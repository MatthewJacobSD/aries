from datetime import date

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.activities.service import log_activity
from app.common.query import apply_created_range, apply_search, apply_sort, paginate
from app.models.campaign import Campaign
from app.organisations.access import org_filter
from app.models.task import Task
from app.ws.events import broadcast_entity_changed


async def list_campaigns(
    db: AsyncSession,
    user=None,
    page: int = 1,
    limit: int = 20,
    status: str | None = None,
    creator_id: str | None = None,
    client_id: str | None = None,
    search: str | None = None,
    created_after: date | None = None,
    created_before: date | None = None,
    sort: str | None = None,
    org_ids: list[str] | None = None,
) -> dict:
    query = select(Campaign)

    # Organisation scoping is applied before any user-supplied filter.
    if org_ids is not None:
        query = query.where(org_filter(Campaign.organisation_id, org_ids))

    # Role scoping is applied before any user-supplied filter so it cannot be bypassed.
    if user and user.role == "creator":
        query = query.where(
            or_(
                Campaign.created_by == user.id,
                Campaign.creator_ids.contains(user.id),
            )
        )
    elif user and user.role == "buyer":
        if user.client_id:
            query = query.where(Campaign.client_id == user.client_id)
        else:
            query = query.where(False)

    if status:
        query = query.where(Campaign.status == status)
    if creator_id:
        query = query.where(Campaign.creator_ids.contains(creator_id))
    if client_id:
        query = query.where(Campaign.client_id == client_id)
    query = apply_search(query, [Campaign.name, Campaign.brief], search)
    query = apply_created_range(query, Campaign.created_at, created_after, created_before)
    query = apply_sort(
        query,
        sort,
        {
            "created_at": Campaign.created_at,
            "updated_at": Campaign.updated_at,
            "name": Campaign.name,
            "status": Campaign.status,
            "budget": Campaign.budget,
            "start_date": Campaign.start_date,
            "end_date": Campaign.end_date,
        },
    )
    return await paginate(db, query, page, limit)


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
    await broadcast_entity_changed("campaigns", "created")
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
    await broadcast_entity_changed("campaigns", "updated")
    return campaign


async def delete_campaign(db: AsyncSession, campaign: Campaign) -> None:
    await db.delete(campaign)
    await db.commit()
    await broadcast_entity_changed("campaigns", "deleted")
