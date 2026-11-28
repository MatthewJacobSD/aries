"""Integration event delivery service."""

import json
import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.integration_event import IntegrationEvent, IntegrationDelivery


async def create_event(
    db: AsyncSession,
    event_type: str,
    entity_type: str = "",
    entity_id: str = "",
    payload: dict | None = None,
) -> IntegrationEvent:
    event = IntegrationEvent(
        event_type=event_type,
        entity_type=entity_type,
        entity_id=entity_id,
        payload=json.dumps(payload or {}),
    )
    db.add(event)
    await db.commit()
    await db.refresh(event)
    return event


async def create_delivery(
    db: AsyncSession,
    event_id: str,
    destination: str,
) -> IntegrationDelivery:
    delivery = IntegrationDelivery(
        event_id=event_id,
        destination=destination,
        status="pending",
    )
    db.add(delivery)
    await db.commit()
    await db.refresh(delivery)
    return delivery


async def attempt_delivery(db: AsyncSession, delivery: IntegrationDelivery, payload: dict) -> IntegrationDelivery:
    """Attempt to deliver an event to a destination URL."""
    delivery.attempt += 1
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.post(delivery.destination, json=payload)
            delivery.http_status = response.status_code
            if 200 <= response.status_code < 300:
                delivery.status = "sent"
                delivery.last_error = ""
            else:
                delivery.status = "failed"
                delivery.last_error = f"HTTP {response.status_code}: {response.text[:200]}"
    except Exception as e:
        delivery.status = "failed"
        delivery.last_error = str(e)[:500]
        delivery.http_status = 0
    await db.commit()
    await db.refresh(delivery)
    return delivery


async def get_deliveries(db: AsyncSession, event_id: str | None = None) -> list[IntegrationDelivery]:
    query = select(IntegrationDelivery)
    if event_id:
        query = query.where(IntegrationDelivery.event_id == event_id)
    query = query.order_by(IntegrationDelivery.created_at.desc())
    result = await db.execute(query)
    return list(result.scalars().all())


async def retry_delivery(db: AsyncSession, delivery_id: str) -> IntegrationDelivery | None:
    result = await db.execute(
        select(IntegrationDelivery).where(IntegrationDelivery.id == delivery_id)
    )
    delivery = result.scalar_one_or_none()
    if not delivery:
        return None
    # Get the event payload
    event_result = await db.execute(
        select(IntegrationEvent).where(IntegrationEvent.id == delivery.event_id)
    )
    event = event_result.scalar_one_or_none()
    payload = json.loads(event.payload) if event else {}
    delivery.status = "pending"
    await db.commit()
    return await attempt_delivery(db, delivery, payload)