from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from datetime import date, datetime, timezone

from app.common.query import apply_created_range, apply_search, apply_sort, paginate
from app.models.payout import Payout
from app.models.invoice import Invoice
from app.organisations.access import org_filter
from app.models.workspace_settings import WORKSPACE_SETTINGS_ID, WorkspaceSettings


async def _get_fee_percent(db: AsyncSession) -> float | None:
    """Return the workspace fee rate, or None when it has not been configured."""
    result = await db.execute(
        select(WorkspaceSettings.fee_percent).where(
            WorkspaceSettings.id == WORKSPACE_SETTINGS_ID
        )
    )
    return result.scalar_one_or_none()


async def get_revenue_overview(db: AsyncSession, org_ids: list[str] | None = None) -> dict:
    """Calculate revenue overview from actual invoice and payout records."""
    invoice_scope = org_filter(Invoice.organisation_id, org_ids)
    payout_scope = org_filter(Payout.organisation_id, org_ids)

    # Gross = sum of all invoice amounts
    gross_result = await db.execute(
        select(func.coalesce(func.sum(Invoice.amount), 0)).where(invoice_scope)
    )
    gross = gross_result.scalar() or 0.0

    # Outstanding = sum of payouts not yet cleared/paid/cancelled
    outstanding_result = await db.execute(
        select(func.coalesce(func.sum(Payout.amount), 0)).where(
            payout_scope,
            Payout.status.notin_(["cleared", "paid", "cancelled"]),
        )
    )
    outstanding = outstanding_result.scalar() or 0.0

    # Count records
    invoice_count = (await db.execute(select(func.count(Invoice.id)).where(invoice_scope))).scalar() or 0
    payout_count = (await db.execute(select(func.count(Payout.id)).where(payout_scope))).scalar() or 0

    # Fees and net are only meaningful once a workspace fee rate is configured.
    fee_percent = await _get_fee_percent(db)
    if fee_percent is None:
        fees = None
        net = None
        calculated = {"fees": False, "net": False}
    else:
        fees = round(gross * (fee_percent / 100.0), 2)
        net = round(gross - fees, 2)
        calculated = {"fees": True, "net": True}

    return {
        "gross": gross,
        "fees": fees,
        "net": net,
        "outstanding": outstanding,
        "source": "invoices_and_payouts",
        "as_of": datetime.now(timezone.utc).isoformat(),
        "invoice_count": invoice_count,
        "payout_count": payout_count,
        "calculated": calculated,
    }

async def create_payout(db, **kwargs):
    from app.models.payout import Payout
    payout = Payout(**kwargs)
    db.add(payout)
    await db.commit()
    await db.refresh(payout)
    return payout


async def create_invoice(db, **kwargs):
    import json
    from app.models.invoice import Invoice
    if "line_items" in kwargs and isinstance(kwargs["line_items"], list):
        kwargs["line_items"] = json.dumps(kwargs["line_items"])
    invoice = Invoice(**kwargs)
    db.add(invoice)
    await db.commit()
    await db.refresh(invoice)
    return invoice


async def get_payout(db, payout_id):
    from sqlalchemy import select
    from app.models.payout import Payout
    result = await db.execute(select(Payout).where(Payout.id == payout_id))
    return result.scalar_one_or_none()


async def list_payouts(
    db,
    page=1,
    limit=20,
    status=None,
    search=None,
    creator_id=None,
    created_after: date | None = None,
    created_before: date | None = None,
    sort=None,
    org_ids: list[str] | None = None,
):
    query = select(Payout)
    if org_ids is not None:
        query = query.where(org_filter(Payout.organisation_id, org_ids))
    if status:
        query = query.where(Payout.status == status)
    if creator_id:
        query = query.where(Payout.creator_id == creator_id)
    query = apply_search(query, [Payout.description, Payout.currency], search)
    query = apply_created_range(query, Payout.created_at, created_after, created_before)
    query = apply_sort(
        query,
        sort,
        {
            "created_at": Payout.created_at,
            "updated_at": Payout.updated_at,
            "amount": Payout.amount,
            "status": Payout.status,
        },
    )
    return await paginate(db, query, page, limit)


async def list_invoices(
    db,
    page=1,
    limit=20,
    status=None,
    search=None,
    client_id=None,
    created_after: date | None = None,
    created_before: date | None = None,
    sort=None,
    org_ids: list[str] | None = None,
):
    query = select(Invoice)
    if org_ids is not None:
        query = query.where(org_filter(Invoice.organisation_id, org_ids))
    if status:
        query = query.where(Invoice.status == status)
    if client_id:
        query = query.where(Invoice.client_id == client_id)
    query = apply_search(query, [Invoice.id, Invoice.currency], search)
    query = apply_created_range(query, Invoice.created_at, created_after, created_before)
    query = apply_sort(
        query,
        sort,
        {
            "created_at": Invoice.created_at,
            "updated_at": Invoice.updated_at,
            "amount": Invoice.amount,
            "due_date": Invoice.due_date,
            "status": Invoice.status,
        },
    )
    return await paginate(db, query, page, limit)
