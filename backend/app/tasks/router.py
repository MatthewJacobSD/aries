from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.policies import require_permission
from app.database import get_db
from app.auth.dependencies import get_current_user
from app.models.user import User
from app.organisations.access import assert_org_access, user_org_ids
from app.tasks.schemas import CreateTaskRequest, TaskResponse, UpdateTaskRequest
from app.tasks.service import create_task, delete_task, get_task, list_tasks, update_task

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


@router.get("", response_model=None)
async def list_all(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    status: str | None = Query(None),
    assigned_to: str | None = Query(None),
    campaign_id: str | None = Query(None),
    due_before: str | None = Query(None),
    due_after: str | None = Query(None),
    search: str | None = Query(None),
    priority: str | None = Query(None),
    created_after: date | None = Query(None),
    created_before: date | None = Query(None),
    sort: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("tasks", "read")),
):
    return await list_tasks(
        db,
        page=page,
        limit=limit,
        status=status,
        assigned_to=assigned_to,
        campaign_id=campaign_id,
        due_before=due_before,
        due_after=due_after,
        search=search,
        priority=priority,
        created_after=created_after,
        created_before=created_before,
        sort=sort,
        org_ids=await user_org_ids(db, _user),
    )


@router.get("/{task_id}", response_model=TaskResponse)
async def get_one(
    task_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("tasks", "read")),
):
    task = await get_task(db, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    await assert_org_access(db, _user, task.organisation_id)
    return task


@router.post("", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
async def create(
    body: CreateTaskRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    _perm: User = Depends(require_permission("tasks", "create")),
):
    data = body.model_dump()
    data["organisation_id"] = user.default_org_id or "aries-root"
    actor_id = user.id
    data.pop("actor_id", None)
    return await create_task(db, actor_id=actor_id, **data)


@router.put("/{task_id}", response_model=TaskResponse)
async def update(
    task_id: str,
    body: UpdateTaskRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    _perm: User = Depends(require_permission("tasks", "update")),
):
    task = await get_task(db, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    await assert_org_access(db, user, task.organisation_id)
    data = body.model_dump(exclude_unset=True)
    actor_id = user.id
    data.pop("actor_id", None)
    return await update_task(db, task, actor_id=actor_id, **data)


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete(
    task_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("tasks", "delete")),
):
    task = await get_task(db, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    await assert_org_access(db, _user, task.organisation_id)
    await delete_task(db, task)