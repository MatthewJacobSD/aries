from datetime import date
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.task import Task
from app.activities.service import log_activity


async def list_tasks(
    db: AsyncSession,
    page: int = 1,
    limit: int = 20,
    status: str | None = None,
    assigned_to: str | None = None,
    campaign_id: str | None = None,
    due_before: str | None = None,
    due_after: str | None = None,
) -> dict:
    query = select(Task)
    count_query = select(func.count(Task.id))
    if status:
        query = query.where(Task.status == status)
        count_query = count_query.where(Task.status == status)
    if assigned_to:
        query = query.where(Task.assigned_to == assigned_to)
        count_query = count_query.where(Task.assigned_to == assigned_to)
    if campaign_id:
        query = query.where(Task.campaign_id == campaign_id)
        count_query = count_query.where(Task.campaign_id == campaign_id)
    if due_before:
        query = query.where(Task.due_date <= due_before)
        count_query = count_query.where(Task.due_date <= due_before)
    if due_after:
        query = query.where(Task.due_date >= due_after)
        count_query = count_query.where(Task.due_date >= due_after)
    total = (await db.execute(count_query)).scalar() or 0
    query = query.offset((page - 1) * limit).limit(limit)
    result = await db.execute(query)
    return {"items": result.scalars().all(), "total": total, "page": page, "limit": limit}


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
    return task


async def delete_task(db: AsyncSession, task: Task) -> None:
    await db.delete(task)
    await db.commit()