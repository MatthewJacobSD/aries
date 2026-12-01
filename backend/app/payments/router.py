import json
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.policies import require_permission
from app.database import get_db
from app.models.user import User
from app.organisations.access import assert_org_access, user_org_ids
from app.payments.schemas import (
    CreateInvoiceRequest,
    CreatePayoutRequest,
    InvoiceResponse,
    PayoutResponse,
    RevenueOverviewResponse,
)
from app.payments.service import (
    create_invoice,
    create_payout,
    get_payout,
    get_revenue_overview,
    list_invoices,
    list_payouts,
)

router = APIRouter(prefix="/api/payments", tags=["payments"])


@router.get("/revenue", response_model=RevenueOverviewResponse)
async def revenue(
    period: str = Query("monthly"),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("payments", "read")),
):
    return await get_revenue_overview(db, org_ids=await user_org_ids(db, _user))


@router.get("/payouts", response_model=None)
async def list_payouts_endpoint(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    status: str | None = Query(None),
    search: str | None = Query(None),
    creator_id: str | None = Query(None),
    created_after: date | None = Query(None),
    created_before: date | None = Query(None),
    sort: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("payments", "read")),
):
    return await list_payouts(
        db,
        page=page,
        limit=limit,
        status=status,
        search=search,
        creator_id=creator_id,
        created_after=created_after,
        created_before=created_before,
        sort=sort,
        org_ids=await user_org_ids(db, _user),
    )


@router.post("/payouts", response_model=PayoutResponse, status_code=status.HTTP_201_CREATED)
async def create_payout_endpoint(
    body: CreatePayoutRequest,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("payments", "create")),
):
    data = body.model_dump()
    data["organisation_id"] = _user.default_org_id or "aries-root"
    return await create_payout(db, **data)


@router.get("/payouts/{payout_id}", response_model=PayoutResponse)
async def get_payout_endpoint(
    payout_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("payments", "read")),
):
    payout = await get_payout(db, payout_id)
    if not payout:
        raise HTTPException(status_code=404, detail="Payout not found")
    await assert_org_access(db, _user, payout.organisation_id)
    return payout


@router.get("/invoices", response_model=None)
async def list_invoices_endpoint(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    status: str | None = Query(None),
    search: str | None = Query(None),
    client_id: str | None = Query(None),
    created_after: date | None = Query(None),
    created_before: date | None = Query(None),
    sort: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("payments", "read")),
):
    return await list_invoices(
        db,
        page=page,
        limit=limit,
        status=status,
        search=search,
        client_id=client_id,
        created_after=created_after,
        created_before=created_before,
        sort=sort,
        org_ids=await user_org_ids(db, _user),
    )


@router.post("/invoices", response_model=InvoiceResponse, status_code=status.HTTP_201_CREATED)
async def create_invoice_endpoint(
    body: CreateInvoiceRequest,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("payments", "create")),
):
    data = body.model_dump()
    data["organisation_id"] = _user.default_org_id or "aries-root"
    return await create_invoice(db, **data)


@router.post("/webhook")
async def stripe_webhook(request: Request):
    body = await request.json()
    return {"received": True, "type": body.get("type", "unknown")}
