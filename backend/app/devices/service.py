import hashlib
import secrets
from datetime import date, datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.query import apply_created_range, apply_search, apply_sort, paginate
from app.models.device import Device
from app.ws.events import broadcast_device_event


async def list_devices(
    db: AsyncSession,
    page: int = 1,
    limit: int = 20,
    status: str | None = None,
    search: str | None = None,
    creator_id: str | None = None,
    created_after: date | None = None,
    created_before: date | None = None,
    sort: str | None = None,
) -> dict:
    query = select(Device)
    if status:
        query = query.where(Device.status == status)
    if creator_id:
        query = query.where(Device.creator_id == creator_id)
    query = apply_search(query, [Device.name, Device.serial, Device.platform], search)
    query = apply_created_range(query, Device.created_at, created_after, created_before)
    query = apply_sort(
        query,
        sort,
        {
            "created_at": Device.created_at,
            "updated_at": Device.updated_at,
            "name": Device.name,
            "platform": Device.platform,
            "status": Device.status,
            "last_seen_at": Device.last_seen_at,
        },
    )
    return await paginate(db, query, page, limit)


async def get_device(db: AsyncSession, device_id: str) -> Device | None:
    result = await db.execute(select(Device).where(Device.id == device_id))
    return result.scalar_one_or_none()


async def get_device_by_token(db: AsyncSession, token: str) -> Device | None:
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    result = await db.execute(select(Device).where(Device.device_token == token_hash))
    return result.scalar_one_or_none()


async def register_device(db: AsyncSession, **kwargs) -> tuple[Device, str]:
    # Devices always start offline; ignore any client-supplied status.
    kwargs.pop("status", None)
    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    device = Device(**kwargs, device_token=token_hash, status="offline")
    db.add(device)
    await db.commit()
    await db.refresh(device)
    await broadcast_device_event("registered", device)
    return device, raw_token


async def update_device_status(db: AsyncSession, device: Device, status: str) -> Device:
    device.status = status
    device.last_seen_at = datetime.now(timezone.utc).isoformat()
    await db.commit()
    await db.refresh(device)
    await broadcast_device_event("status", device)
    return device


async def record_heartbeat(db: AsyncSession, device: Device) -> Device:
    was_offline = device.status != "online"
    device.last_seen_at = datetime.now(timezone.utc).isoformat()
    device.status = "online"
    await db.commit()
    await db.refresh(device)
    # Heartbeats from an already-online device only refresh last_seen_at.
    if was_offline:
        await broadcast_device_event("online", device)
    return device


async def remove_device(db: AsyncSession, device: Device) -> None:
    snapshot = {
        "id": device.id,
        "name": device.name,
        "platform": device.platform,
        "serial": device.serial,
        "status": device.status,
        "last_seen_at": device.last_seen_at or "",
    }
    await db.delete(device)
    await db.commit()
    await broadcast_device_event("deleted", snapshot)


async def get_device_logs(device_id: str) -> list[dict]:
    return []
