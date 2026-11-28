import json
from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.query import apply_created_range, apply_search, apply_sort, paginate
from app.models.automation_job import AutomationJob


async def list_jobs(
    db: AsyncSession,
    page: int = 1,
    limit: int = 20,
    status: str | None = None,
    search: str | None = None,
    creator_id: str | None = None,
    device_id: str | None = None,
    created_after: date | None = None,
    created_before: date | None = None,
    sort: str | None = None,
) -> dict:
    query = select(AutomationJob)
    if status:
        query = query.where(AutomationJob.status == status)
    if creator_id:
        query = query.where(AutomationJob.creator_id == creator_id)
    if device_id:
        query = query.where(AutomationJob.device_id == device_id)
    query = apply_search(
        query, [AutomationJob.name, AutomationJob.type, AutomationJob.schedule], search
    )
    query = apply_created_range(query, AutomationJob.created_at, created_after, created_before)
    query = apply_sort(
        query,
        sort,
        {
            "created_at": AutomationJob.created_at,
            "updated_at": AutomationJob.updated_at,
            "name": AutomationJob.name,
            "type": AutomationJob.type,
            "status": AutomationJob.status,
        },
    )
    return await paginate(db, query, page, limit)


async def get_job(db: AsyncSession, job_id: str) -> AutomationJob | None:
    result = await db.execute(select(AutomationJob).where(AutomationJob.id == job_id))
    return result.scalar_one_or_none()


async def create_job(db: AsyncSession, **kwargs) -> AutomationJob:
    if "payload" in kwargs and isinstance(kwargs["payload"], dict):
        kwargs["payload"] = json.dumps(kwargs["payload"])
    job = AutomationJob(**kwargs)
    db.add(job)
    await db.commit()
    await db.refresh(job)
    return job


async def update_job_status(db: AsyncSession, job: AutomationJob, status: str) -> AutomationJob:
    job.status = status
    await db.commit()
    await db.refresh(job)
    return job


async def cancel_job(db: AsyncSession, job: AutomationJob) -> None:
    await db.delete(job)
    await db.commit()


async def get_job_logs(job_id: str) -> list[dict]:
    return []
