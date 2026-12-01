from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.activities.service import log_activity
from app.common.query import apply_created_range, apply_search, apply_sort, paginate
from app.models.task import Task
from app.organisations.access import org_filter
from app.ws.events import broadcast_entity_changed


async def list_tasks(
    db: AsyncSession,
    page: int = 1,
    limit: int = 20,
    status: str | None = None,
    assigned_to: str | None = None,
    campaign_id: str | None = None,
    due_before: str | None = None,
    due_after: str | None = None,
    search: str | None = None,
    priority: str | None = None,
    created_after: date | None = None,
    created_before: date | None = None,
    sort: str | None = None,
    org_ids: list[str] | None = None,
) -> dict:
    query = select(Task)
    if org_ids is not None:
        query = query.where(org_filter(Task.organisation_id, org_ids))
    if status:
        query = query.where(Task.status == status)
    if assigned_to:
        query = query.where(Task.assigned_to == assigned_to)
    if campaign_id:
        query = query.where(Task.campaign_id == campaign_id)
    if due_before:
        query = query.where(Task.due_date <= due_before)
    if due_after:
        query = query.where(Task.due_date >= due_after)
    if priority:
        query = query.where(Task.priority == priority)
    query = apply_search(query, [Task.title, Task.description], search)
    query = apply_created_range(query, Task.created_at, created_after, created_before)
    query = apply_sort(
        query,
        sort,
        {
            "created_at": Task.created_at,
            "updated_at": Task.updated_at,
            "title": Task.title,
            "priority": Task.priority,
            "due_date": Task.due_date,
            "status": Task.status,
        },
    )
    return await paginate(db, query, page, limit)


async def get_task(db: AsyncSession, task_id: str) -> Task | None:
    result = await db.execute(select(Task).where(Task.id == task_id))
    return result.scalar_one_or_none()


async def create_task(db: AsyncSession, actor_id: str = "", **kwargs) -> Task:
    if kwargs.get("assigned_to") == "":
        kwargs["assigned_to"] = None
    kwargs["created_by"] = actor_id or None
    kwargs["modified_by"] = actor_id or None
    task = Task(**kwargs)
    db.add(task)
    await db.commit()
    await db.refresh(task)
    await log_activity(db, "task", task.id, "created", actor_id=actor_id)
    await broadcast_entity_changed("tasks", "created")
    return task


async def update_task(db: AsyncSession, task: Task, actor_id: str = "", **kwargs) -> Task:
    if "assigned_to" in kwargs and kwargs["assigned_to"] == "":
        kwargs["assigned_to"] = None
    tracked_fields = {"status", "assigned_to", "blocked_reason", "description", "due_date", "title", "priority"}
    for key, value in kwargs.items():
        if value is not None:
            old_val = getattr(task, key, "")
            if key in tracked_fields and str(old_val) != str(value):
                await log_activity(db, "task", task.id, "updated", field=key,
                                  old_value=old_val, new_value=value, actor_id=actor_id)
            setattr(task, key, value)
    task.modified_by = actor_id or task.modified_by
    await db.commit()
    await db.refresh(task)
    await broadcast_entity_changed("tasks", "updated")
    return task


async def delete_task(db: AsyncSession, task: Task) -> None:
    await db.delete(task)
    await db.commit()
    await broadcast_entity_changed("tasks", "deleted")
