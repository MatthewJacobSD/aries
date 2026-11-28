from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from datetime import datetime, timezone

from app.models.payout import Payout
from app.models.invoice import Invoice


async def get_revenue_overview(db: AsyncSession) -> dict:
    """Calculate revenue overview from actual invoice and payout records."""
    # Gross = sum of all invoice amounts
    gross_result = await db.execute(
        select(func.coalesce(func.sum(Invoice.amount), 0))
    )
    gross = gross_result.scalar() or 0.0

    # Outstanding = sum of payouts not yet cleared/paid/cancelled
    outstanding_result = await db.execute(
        select(func.coalesce(func.sum(Payout.amount), 0)).where(
            Payout.status.notin_(["cleared", "paid", "cancelled"])
        )
    )
    outstanding = outstanding_result.scalar() or 0.0

    # Count records
    invoice_count = (await db.execute(select(func.count(Invoice.id)))).scalar() or 0
    payout_count = (await db.execute(select(func.count(Payout.id)))).scalar() or 0

    return {
        "gross": gross,
        "fees": None,  # Not calculated — no fee model yet
        "net": None,  # Not calculated — no fee model yet
        "outstanding": outstanding,
        "source": "invoices_and_payouts",
        "as_of": datetime.now(timezone.utc).isoformat(),
        "invoice_count": invoice_count,
        "payout_count": payout_count,
        "calculated": {"fees": False, "net": False},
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


async def list_payouts(db, page=1, limit=20, status=None):
    from sqlalchemy import select, func
    from app.models.payout import Payout
    query = select(Payout)
    count_query = select(func.count(Payout.id))
    if status:
        query = query.where(Payout.status == status)
        count_query = count_query.where(Payout.status == status)
    total = (await db.execute(count_query)).scalar() or 0
    query = query.offset((page - 1) * limit).limit(limit)
    result = await db.execute(query)
    return {"items": result.scalars().all(), "total": total, "page": page, "limit": limit}


async def list_invoices(db, page=1, limit=20):
    from sqlalchemy import select, func
    from app.models.invoice import Invoice
    query = select(Invoice)
    count_query = select(func.count(Invoice.id))
    total = (await db.execute(count_query)).scalar() or 0
    query = query.offset((page - 1) * limit).limit(limit)
    result = await db.execute(query)
    return {"items": result.scalars().all(), "total": total, "page": page, "limit": limit}
