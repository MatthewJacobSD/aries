from pydantic import BaseModel, Field


class WorkspaceSettingsResponse(BaseModel):
    fee_percent: float | None = None


class UpdateWorkspaceSettingsRequest(BaseModel):
    # Null clears the rate so fees/net remain uncalculated.
    fee_percent: float | None = Field(default=None, ge=0, le=100)
