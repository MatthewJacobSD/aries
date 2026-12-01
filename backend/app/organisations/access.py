"""Organisation scoping helpers shared by workspace routers."""

from fastapi import HTTPException
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.organisation import OrganisationMember
from app.models.user import User


def org_filter(column, org_ids: list[str] | None):
    """Build a WHERE clause matching the given org ids, including legacy NULL rows."""
    if org_ids is None:
        return True
    ids = [value for value in org_ids if value is not None]
    parts = []
    if ids:
        parts.append(column.in_(ids))
    if None in org_ids:
        parts.append(column.is_(None))
    return or_(*parts) if parts else False


async def user_org_ids(db: AsyncSession, user: User) -> list[str]:
    if not getattr(user, "id", None):
        return ["aries-root"]
    result = await db.execute(
        select(OrganisationMember.org_id).where(OrganisationMember.user_id == user.id)
    )
    ids = list(result.scalars().all())
    # Include legacy rows with no organisation so old records stay visible.
    return ids + [None]


async def assert_org_access(db: AsyncSession, user: User, org_id: str | None) -> None:
    if not org_id:
        return
    if org_id not in await user_org_ids(db, user):
        raise HTTPException(status_code=403, detail="No access to this organisation")
