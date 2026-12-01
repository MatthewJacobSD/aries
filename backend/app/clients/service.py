from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.query import apply_created_range, apply_search, apply_sort, paginate
from app.models.client import Client
from app.organisations.access import org_filter


async def list_clients(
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
    query = select(Client)
    if org_ids is not None:
        query = query.where(org_filter(Client.organisation_id, org_ids))
    if status:
        query = query.where(Client.status == status)
    query = apply_search(
        query, [Client.name, Client.contact_email, Client.industry], search
    )
    query = apply_created_range(query, Client.created_at, created_after, created_before)
    query = apply_sort(
        query,
        sort,
        {
            "created_at": Client.created_at,
            "updated_at": Client.updated_at,
            "name": Client.name,
            "status": Client.status,
        },
    )
    return await paginate(db, query, page, limit)


async def get_client(db: AsyncSession, client_id: str) -> Client | None:
    result = await db.execute(select(Client).where(Client.id == client_id))
    return result.scalar_one_or_none()


async def create_client(db: AsyncSession, **kwargs) -> Client:
    client = Client(**kwargs)
    db.add(client)
    await db.commit()
    await db.refresh(client)
    return client


async def update_client(db: AsyncSession, client: Client, **kwargs) -> Client:
    for key, value in kwargs.items():
        if value is not None:
            setattr(client, key, value)
    await db.commit()
    await db.refresh(client)
    return client


async def delete_client(db: AsyncSession, client: Client) -> None:
    await db.delete(client)
    await db.commit()
