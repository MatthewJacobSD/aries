from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.policies import require_permission
from app.automation.schemas import (
    CreateJobRequest,
    JobListResponse,
    JobLogsResponse,
    JobResponse,
)
from app.automation.service import (
    cancel_job,
    create_job,
    get_job,
    get_job_logs,
    list_jobs,
    update_job_status,
)
from app.database import get_db
from app.models.user import User

router = APIRouter(prefix="/api/automation", tags=["automation"])


@router.get("/jobs", response_model=JobListResponse)
async def list_all(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    status: str | None = Query(None),
    search: str | None = Query(None),
    creator_id: str | None = Query(None),
    device_id: str | None = Query(None),
    created_after: date | None = Query(None),
    created_before: date | None = Query(None),
    sort: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("automation", "read")),
):
    return await list_jobs(
        db,
        page=page,
        limit=limit,
        status=status,
        search=search,
        creator_id=creator_id,
        device_id=device_id,
        created_after=created_after,
        created_before=created_before,
        sort=sort,
    )


@router.post("/jobs", response_model=JobResponse, status_code=status.HTTP_201_CREATED)
async def create(
    body: CreateJobRequest,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("automation", "create")),
):
    return await create_job(db, **body.model_dump())


@router.get("/jobs/{job_id}", response_model=JobResponse)
async def get_one(
    job_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("automation", "read")),
):
    job = await get_job(db, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@router.post("/jobs/{job_id}/pause", response_model=JobResponse)
async def pause(
    job_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("automation", "update")),
):
    job = await get_job(db, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return await update_job_status(db, job, "paused")


@router.post("/jobs/{job_id}/resume", response_model=JobResponse)
async def resume(
    job_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("automation", "update")),
):
    job = await get_job(db, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return await update_job_status(db, job, "running")


@router.delete("/jobs/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
async def cancel(
    job_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("automation", "delete")),
):
    job = await get_job(db, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    await cancel_job(db, job)


@router.get("/jobs/{job_id}/logs", response_model=JobLogsResponse)
async def logs(
    job_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("automation", "read")),
):
    job = await get_job(db, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return JobLogsResponse(logs=await get_job_logs(job_id))
