import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.commerce.schemas import (
    CreateOrderRequest,
    OrderResponse,
    UpdateOrderStatusRequest,
)
from app.database import get_db
from app.models.organisation import Organisation, OrganisationMember
from app.models.order import Order
from app.models.user import User
from app.organisations.access import user_org_ids

router = APIRouter(prefix="/api/orders", tags=["orders"])


def _response(order: Order) -> OrderResponse:
    return OrderResponse(
        id=order.id,
        buyer_id=order.buyer_id,
        buyer_org_id=order.buyer_org_id,
        seller_id=order.seller_id,
        seller_org_id=order.seller_org_id,
        amount=order.amount,
        currency=order.currency,
        description=order.description,
        status=order.status,
        created_at=order.created_at.isoformat() if order.created_at else "",
    )


@router.post("", response_model=OrderResponse, status_code=status.HTTP_201_CREATED)
async def create_order(
    body: CreateOrderRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    buyer_org_id = user.default_org_id or "aries-root"
    if buyer_org_id not in await user_org_ids(db, user):
        raise HTTPException(status_code=403, detail="You are not a member of your active organisation")

    seller_org = await db.get(Organisation, body.seller_org_id)
    if seller_org is None:
        raise HTTPException(status_code=404, detail="Seller organisation not found")

    seller = await db.get(User, body.seller_id)
    if seller is None:
        raise HTTPException(status_code=404, detail="Seller not found")
    seller_membership = await db.execute(
        select(OrganisationMember).where(
            OrganisationMember.org_id == body.seller_org_id,
            OrganisationMember.user_id == body.seller_id,
        )
    )
    if seller_membership.scalar_one_or_none() is None:
        raise HTTPException(status_code=400, detail="Seller does not belong to that organisation")
    if seller.id == user.id:
        raise HTTPException(status_code=400, detail="You cannot buy from yourself")

    now = datetime.now(timezone.utc)
    order = Order(
        id=str(uuid.uuid4()),
        buyer_id=user.id,
        buyer_org_id=buyer_org_id,
        seller_id=seller.id,
        seller_org_id=body.seller_org_id,
        amount=body.amount,
        currency=body.currency,
        description=body.description,
        status="pending",
        created_at=now,
        updated_at=now,
    )
    db.add(order)
    await db.commit()
    await db.refresh(order)
    return _response(order)


@router.get("", response_model=list[OrderResponse])
async def list_orders(
    role: str | None = Query(None, pattern="^(buy|sell)$"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    orgs = await user_org_ids(db, user)
    orgs = [value for value in orgs if value is not None]
    query = select(Order)
    if role == "buy":
        query = query.where(Order.buyer_id == user.id)
    elif role == "sell":
        query = query.where(Order.seller_id == user.id)
    else:
        query = query.where(
            or_(Order.buyer_org_id.in_(orgs), Order.seller_org_id.in_(orgs))
        )
    query = query.order_by(Order.created_at.desc())
    result = await db.execute(query)
    return [_response(order) for order in result.scalars().all()]


async def _get_order_for_user(db: AsyncSession, order_id: str, user: User) -> Order:
    order = await db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found")
    orgs = await user_org_ids(db, user)
    if (
        user.id not in (order.buyer_id, order.seller_id)
        and order.buyer_org_id not in orgs
        and order.seller_org_id not in orgs
    ):
        raise HTTPException(status_code=403, detail="You cannot view this order")
    return order


@router.get("/{order_id}", response_model=OrderResponse)
async def get_order(
    order_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return _response(await _get_order_for_user(db, order_id, user))


@router.patch("/{order_id}/status", response_model=OrderResponse)
async def update_status(
    order_id: str,
    body: UpdateOrderStatusRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    order = await _get_order_for_user(db, order_id, user)
    if body.status == "cancelled":
        if user.id != order.buyer_id:
            raise HTTPException(status_code=403, detail="Only the buyer can cancel an order")
    elif body.status == "fulfilled":
        if user.id != order.seller_id:
            seller_org_member = await db.execute(
                select(OrganisationMember).where(
                    OrganisationMember.org_id == order.seller_org_id,
                    OrganisationMember.user_id == user.id,
                    OrganisationMember.role.in_(["owner", "admin"]),
                )
            )
            if seller_org_member.scalar_one_or_none() is None:
                raise HTTPException(status_code=403, detail="Only the seller can fulfil an order")
    order.status = body.status
    order.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(order)
    return _response(order)
