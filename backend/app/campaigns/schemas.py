"""Campaign schemas."""

from typing import Literal

from pydantic import BaseModel


CAMPAIGN_STATUSES = Literal["draft", "active", "review", "completed", "cancelled"]


class CreateCampaignRequest(BaseModel):
    name: str
    brief: str = ""
    client_id: str
    creator_ids: list[str] = []
    budget: float = 0.0
    start_date: str = ""
    end_date: str = ""
    status: CAMPAIGN_STATUSES = "draft"


class UpdateCampaignRequest(BaseModel):
    name: str | None = None
    brief: str | None = None
    client_id: str | None = None
    creator_ids: list[str] | None = None
    budget: float | None = None
    start_date: str | None = None
    end_date: str | None = None
    status: CAMPAIGN_STATUSES | None = None


class CampaignResponse(BaseModel):
    id: str
    name: str
    brief: str = ""
    client_id: str
    creator_ids: str = "[]"
    budget: float = 0.0
    start_date: str = ""
    end_date: str = ""
    status: str = "draft"
    created_by: str | None = None
    modified_by: str | None = None

    model_config = {"from_attributes": True}