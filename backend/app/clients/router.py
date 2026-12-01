from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.policies import require_permission
from app.clients.schemas import (
    ClientListResponse,
    ClientResponse,
    CreateClientRequest,
    UpdateClientRequest,
)
from app.clients.service import create_client, delete_client, get_client, list_clients, update_client
from app.database import get_db
from app.models.user import User
from app.organisations.access import assert_org_access, user_org_ids

router = APIRouter(prefix="/api/clients", tags=["clients"])


@router.get("", response_model=ClientListResponse)
async def list_all(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    status: str | None = Query(None),
    search: str | None = Query(None),
    created_after: date | None = Query(None),
    created_before: date | None = Query(None),
    sort: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("clients", "read")),
):
    return await list_clients(
        db,
        page=page,
        limit=limit,
        status=status,
        search=search,
        created_after=created_after,
        created_before=created_before,
        sort=sort,
        org_ids=await user_org_ids(db, _user),
    )


@router.post("", response_model=ClientResponse, status_code=status.HTTP_201_CREATED)
async def create(
    body: CreateClientRequest,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("clients", "create")),
):
    data = body.model_dump()
    data["organisation_id"] = _user.default_org_id or "aries-root"
    return await create_client(db, **data)


@router.get("/{client_id}", response_model=ClientResponse)
async def get_one(
    client_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("clients", "read")),
):
    client = await get_client(db, client_id)
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")
    await assert_org_access(db, _user, client.organisation_id)
    return client


@router.put("/{client_id}", response_model=ClientResponse)
async def update(
    client_id: str,
    body: UpdateClientRequest,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("clients", "update")),
):
    client = await get_client(db, client_id)
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")
    await assert_org_access(db, _user, client.organisation_id)
    return await update_client(db, client, **body.model_dump(exclude_unset=True))


@router.delete("/{client_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete(
    client_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("clients", "delete")),
):
    client = await get_client(db, client_id)
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")
    await assert_org_access(db, _user, client.organisation_id)
    await delete_client(db, client)
