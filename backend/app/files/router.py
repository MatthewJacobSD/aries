"""File upload, download, and deletion endpoints."""

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.responses import FileResponse

from app.auth.policies import require_permission
from app.auth.rate_limit import check_rate_limit
from app.campaigns.service import get_campaign
from app.database import get_db
from app.files.schemas import FileResponse as FileSchema
from app.files.service import delete_file, get_file, get_file_path, list_files, save_file
from app.models.user import User

router = APIRouter(prefix="/api/files", tags=["files"])


def _limit_upload(request: Request) -> None:
    ip = request.client.host if request.client else "unknown"
    check_rate_limit(f"ip:{ip}:files:create", 10, 60)


@router.post("", response_model=FileSchema, status_code=status.HTTP_201_CREATED)
async def upload(
    request: Request,
    file: UploadFile = File(...),
    entity_type: str = Form("campaign"),
    entity_id: str = Form(...),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_permission("files", "create")),
):
    _limit_upload(request)

    if entity_type == "campaign" and not await get_campaign(db, entity_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")

    return await save_file(
        db,
        file,
        entity_type=entity_type,
        entity_id=entity_id,
        uploaded_by=user.id,
    )


@router.get("/{file_id}")
async def download(
    file_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("files", "read")),
):
    file = await get_file(db, file_id)
    if not file:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found")
    return FileResponse(
        path=str(get_file_path(file)),
        filename=file.filename,
        media_type=file.content_type,
    )


@router.delete("/{file_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove(
    file_id: str,
    db: AsyncSession = Depends(get_db),
    _user: User = Depends(require_permission("files", "delete")),
):
    file = await get_file(db, file_id)
    if not file:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found")
    await delete_file(db, file)
