from pydantic import BaseModel


class RegisterDeviceRequest(BaseModel):
    name: str
    platform: str
    serial: str
    creator_id: str = ""
    status: str = "online"


class UpdateDeviceStatusRequest(BaseModel):
    status: str


class DeviceResponse(BaseModel):
    id: str
    name: str
    platform: str
    serial: str
    creator_id: str
    status: str
    last_seen_at: str = ""

    model_config = {"from_attributes": True}


class DeviceListResponse(BaseModel):
    items: list[DeviceResponse]
    total: int
    page: int
    limit: int
    has_next: bool
    has_prev: bool


class DeviceLogsResponse(BaseModel):
    logs: list[dict]
