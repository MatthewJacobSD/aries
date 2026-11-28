"""Task schemas."""

from typing import Literal

from pydantic import BaseModel, Field


TASK_STATUSES = Literal["pending", "in_progress", "blocked", "completed", "cancelled"]


class CreateTaskRequest(BaseModel):
    title: str
    description: str = ""
    blocked_reason: str = ""
    campaign_id: str
    assigned_to: str | None = None
    due_date: str = ""
    priority: str = "medium"
    status: TASK_STATUSES = "pending"


class UpdateTaskRequest(BaseModel):
    title: str | None = None
    description: str | None = None
    blocked_reason: str | None = None
    campaign_id: str | None = None
    assigned_to: str | None = None
    due_date: str | None = None
    priority: str | None = None
    status: TASK_STATUSES | None = None


class TaskResponse(BaseModel):
    id: str
    title: str
    description: str = ""
    blocked_reason: str = ""
    campaign_id: str
    assigned_to: str | None = None
    due_date: str = ""
    priority: str = "medium"
    status: str = "pending"
    created_by: str | None = None
    modified_by: str | None = None

    model_config = {"from_attributes": True}