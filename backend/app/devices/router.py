from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.policies import require_permission
from app.database import get_db
from app.devices.schemas import (
    DeviceListResponse,
    DeviceLogsResponse,
    DeviceResponse,
    RegisterDeviceRequest,
    UpdateDeviceStatusRequest,
)
from app.devices.service import (
    get_device,
    get_device_by_token,
    get_device_logs,
    list_devices,
    record_heartbeat,
    register_device,
    remove_device,
    update_device_status,
)
from app.models.user import User

router = APIRouter(prefix="/api/devices", tags=["devices"])


@router.get("", response_model=DeviceListResponse)
async def list_all(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    status: str | None = Query(None),
    search: str | None = Query(None),
    creator_id: str | None = Query(None),
    created_after: date | None = Query(None),
    created_before: date | None = Query(None),
    sort: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("devices", "read")),
):
    return await list_devices(
        db,
        page=page,
        limit=limit,
        status=status,
        search=search,
        creator_id=creator_id,
        created_after=created_after,
        created_before=created_before,
        sort=sort,
    )


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register_device_endpoint(
    body: RegisterDeviceRequest,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("devices", "create")),
):
    device, raw_token = await register_device(db, **body.model_dump())
    return {"device_id": device.id, "device_token": raw_token}


@router.post("/heartbeat")
async def heartbeat(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    token = request.headers.get("X-Device-Token")
    if not token:
        raise HTTPException(status_code=401, detail="Missing device token")
    device = await get_device_by_token(db, token)
    if not device:
        raise HTTPException(status_code=401, detail="Invalid device token")
    await record_heartbeat(db, device)
    return {"status": "ok", "device_id": device.id}


@router.get("/{device_id}", response_model=DeviceResponse)
async def get_one(
    device_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("devices", "read")),
):
    device = await get_device(db, device_id)
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
    return device


@router.patch("/{device_id}/status", response_model=DeviceResponse)
async def update_status(
    device_id: str,
    body: UpdateDeviceStatusRequest,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("devices", "update")),
):
    device = await get_device(db, device_id)
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
    return await update_device_status(db, device, body.status)


@router.delete("/{device_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove(
    device_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("devices", "delete")),
):
    device = await get_device(db, device_id)
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
    await remove_device(db, device)


@router.get("/{device_id}/logs", response_model=DeviceLogsResponse)
async def logs(
    device_id: str,
    limit: int = Query(100, ge=1),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("devices", "read")),
):
    device = await get_device(db, device_id)
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
    return DeviceLogsResponse(logs=await get_device_logs(device_id))
