"""File upload schemas."""

from datetime import datetime

from pydantic import BaseModel, computed_field


class FileResponse(BaseModel):
    id: str
    filename: str
    content_type: str
    size: int
    entity_type: str
    entity_id: str
    uploaded_by: str
    created_at: datetime

    model_config = {"from_attributes": True}

    @computed_field
    @property
    def download_url(self) -> str:
        return f"/api/files/{self.id}"
