"""Event payload helpers used by service-layer broadcasts."""

from datetime import datetime, timezone

from app.auth.policies import MANAGER_ROLES, READER_ROLES
from app.ws.manager import manager


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _role_values(roles) -> list[str]:
    return [role.value if hasattr(role, "value") else role for role in roles]


def _device_payload(device) -> dict:
    if isinstance(device, dict):
        return dict(device)
    return {
        "id": device.id,
        "name": device.name,
        "platform": device.platform,
        "serial": device.serial,
        "status": device.status,
        "last_seen_at": device.last_seen_at or "",
    }


async def broadcast_device_event(action: str, device) -> None:
    """Send device updates only to roles that can read devices.

    Device payloads include name, platform, serial, and status, so they must
    never be broadcast to buyers or unauthenticated sockets.
    """
    await manager.broadcast(
        {
            "type": "device.status",
            "action": action,
            "data": _device_payload(device),
            "timestamp": _utc_now(),
        },
        allowed_roles=_role_values(MANAGER_ROLES),
    )


async def broadcast_entity_changed(entity: str, action: str) -> None:
    """Send a role-safe invalidation notice for campaign/task changes.

    No entity data is included. Clients refetch through the normal API, which
    still applies creator/buyer scoping.
    """
    await manager.broadcast(
        {
            "type": f"{entity}.changed",
            "entity": entity,
            "action": action,
            "timestamp": _utc_now(),
        },
        allowed_roles=_role_values(READER_ROLES),
    )
