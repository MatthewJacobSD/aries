from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.policies import require_permission
from app.campaigns.schemas import (
    CampaignResponse,
    CreateCampaignRequest,
    UpdateCampaignRequest,
)
from app.activities.service import log_activity
from app.campaigns.service import (
    create_campaign,
    delete_campaign,
    get_campaign,
    get_campaign_tasks,
    list_campaigns,
    update_campaign,
)
from app.database import get_db
from app.files.schemas import FileResponse as FileSchema
from app.files.service import list_files
from app.models.user import User
from app.organisations.access import assert_org_access, user_org_ids
from app.tasks.schemas import TaskResponse

router = APIRouter(prefix="/api/campaigns", tags=["campaigns"])


@router.get("", response_model=None)
async def list_all(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    status: str | None = Query(None),
    creator_id: str | None = Query(None),
    client_id: str | None = Query(None),
    search: str | None = Query(None),
    created_after: date | None = Query(None),
    created_before: date | None = Query(None),
    sort: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return await list_campaigns(
        db,
        user=user,
        page=page,
        limit=limit,
        status=status,
        creator_id=creator_id,
        client_id=client_id,
        search=search,
        created_after=created_after,
        created_before=created_before,
        sort=sort,
        org_ids=await user_org_ids(db, user),
    )


@router.post("", response_model=CampaignResponse, status_code=status.HTTP_201_CREATED)
async def create(
    body: CreateCampaignRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    _perm: User = Depends(require_permission("campaigns", "create")),
):
    data = body.model_dump()
    data["organisation_id"] = user.default_org_id or "aries-root"
    actor_id = user.id
    return await create_campaign(db, actor_id=actor_id, **data)


@router.get("/{campaign_id}/tasks", response_model=list[TaskResponse])
async def list_campaign_tasks(
    campaign_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("campaigns", "read")),
):
    campaign = await get_campaign(db, campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    await assert_org_access(db, _user, campaign.organisation_id)
    tasks = await get_campaign_tasks(db, campaign_id)
    return tasks


@router.get("/{campaign_id}/files", response_model=list[FileSchema])
async def list_campaign_files(
    campaign_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("files", "read")),
):
    campaign = await get_campaign(db, campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    await assert_org_access(db, _user, campaign.organisation_id)
    return await list_files(db, "campaign", campaign_id)


@router.get("/{campaign_id}", response_model=CampaignResponse)
async def get_one(
    campaign_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("campaigns", "read")),
):
    campaign = await get_campaign(db, campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    await assert_org_access(db, _user, campaign.organisation_id)
    return campaign


@router.put("/{campaign_id}", response_model=CampaignResponse)
async def update(
    campaign_id: str,
    body: UpdateCampaignRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    _perm: User = Depends(require_permission("campaigns", "update")),
):
    campaign = await get_campaign(db, campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    await assert_org_access(db, user, campaign.organisation_id)
    old_status = campaign.status
    data = body.model_dump(exclude_unset=True)
    actor_id = user.id
    result = await update_campaign(db, campaign, actor_id=actor_id, **data)

    # Create integration event if status changed
    if "status" in data and data["status"] != old_status:
        from app.integrations.event_service import create_event, create_delivery
        import json
        event = await create_event(
            db,
            event_type="campaign.status_changed",
            entity_type="campaign",
            entity_id=campaign_id,
            payload={"old_status": old_status, "new_status": data["status"], "campaign_name": campaign.name},
        )
        # Check for webhook destination in integrations
        from app.integrations.service import list_integrations
        integrations = []
        page = 1
        while True:
            batch = await list_integrations(db, page=page, limit=100)
            integrations.extend(batch["items"])
            if not batch["has_next"]:
                break
            page += 1
        for integ in integrations:
            if integ.type == "webhook" and integ.status == "connected":
                try:
                    config = json.loads(integ.config) if integ.config else {}
                    url = config.get("webhook_url")
                    if url:
                        delivery = await create_delivery(db, event.id, url)
                        # Attempt delivery
                        from app.integrations.event_service import attempt_delivery
                        await attempt_delivery(db, delivery, json.loads(event.payload))
                except Exception:
                    pass

    return result


@router.delete("/{campaign_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete(
    campaign_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("campaigns", "delete")),
):
    campaign = await get_campaign(db, campaign_id)
    if not campaign:
        raise HTTPException(status_code=404, detail="Campaign not found")
    await assert_org_access(db, _user, campaign.organisation_id)
    await delete_campaign(db, campaign)
