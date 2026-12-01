from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.query import apply_created_range, apply_search, apply_sort, paginate
from app.models.creator import Creator
from app.organisations.access import org_filter


async def list_creators(
    db: AsyncSession,
    page: int = 1,
    limit: int = 20,
    status: str | None = None,
    search: str | None = None,
    created_after: date | None = None,
    created_before: date | None = None,
    sort: str | None = None,
    org_ids: list[str] | None = None,
) -> dict:
    query = select(Creator)
    if org_ids is not None:
        query = query.where(org_filter(Creator.organisation_id, org_ids))
    if status:
        query = query.where(Creator.status == status)
    query = apply_search(
        query, [Creator.name, Creator.handle, Creator.email, Creator.platform], search
    )
    query = apply_created_range(query, Creator.created_at, created_after, created_before)
    query = apply_sort(
        query,
        sort,
        {
            "created_at": Creator.created_at,
            "updated_at": Creator.updated_at,
            "name": Creator.name,
            "platform": Creator.platform,
            "status": Creator.status,
        },
    )
    return await paginate(db, query, page, limit)


async def get_creator(db: AsyncSession, creator_id: str) -> Creator | None:
    result = await db.execute(select(Creator).where(Creator.id == creator_id))
    return result.scalar_one_or_none()


async def create_creator(db: AsyncSession, **kwargs) -> Creator:
    creator = Creator(**kwargs)
    db.add(creator)
    await db.commit()
    await db.refresh(creator)
    return creator


async def update_creator(db: AsyncSession, creator: Creator, **kwargs) -> Creator:
    for key, value in kwargs.items():
        if value is not None:
            setattr(creator, key, value)
    await db.commit()
    await db.refresh(creator)
    return creator


async def delete_creator(db: AsyncSession, creator: Creator) -> None:
    await db.delete(creator)
    await db.commit()


async def get_creator_stats(db: AsyncSession, creator: Creator) -> dict:
    return {
        "id": creator.id,
        "name": creator.name,
        "total_revenue": 0.0,
        "active_campaigns": 0,
        "completed_campaigns": 0,
    }
