"""File storage with extension and content validation.

Uploaded files are stored under a generated name so user input never becomes a
filesystem path. The client-supplied content type is ignored; the type is
derived from the file's contents before it is written to disk.
"""

import io
import re
import uuid
import zipfile
from pathlib import Path

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.file import File

ALLOWED_ENTITY_TYPES = {"campaign"}

# extension -> (magic prefix, canonical content type)
_SIGNATURES = {
    "pdf": (b"%PDF-", "application/pdf"),
    "png": (b"\x89PNG\r\n\x1a\n", "image/png"),
    "jpg": (b"\xff\xd8\xff", "image/jpeg"),
    "jpeg": (b"\xff\xd8\xff", "image/jpeg"),
}

# extension -> (required member inside the zip, canonical content type)
_OFFICE_TYPES = {
    "docx": ("word/document.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    "xlsx": ("xl/workbook.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
}

ALLOWED_EXTENSIONS = sorted(set(_SIGNATURES) | set(_OFFICE_TYPES))


def sanitize_filename(raw: str) -> str:
    """Return a safe display name; never returns a path component."""
    name = str(raw or "").replace("\\", "/").split("/")[-1]
    name = re.sub(r"[^A-Za-z0-9._-]", "_", name).lstrip(".").strip("_")
    if not name:
        return "upload"
    suffix = Path(name).suffix.lower()
    if len(name) > 120:
        stem = name[: 120 - len(suffix)]
        name = stem + suffix
    return name


def detect_content_type(extension: str, content: bytes) -> str:
    """Validate content by signature and return the canonical content type."""
    extension = extension.lower().lstrip(".")
    if extension in _SIGNATURES:
        signature, content_type = _SIGNATURES[extension]
        if not content.startswith(signature):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"File content does not match the .{extension} extension",
            )
        return content_type

    if extension in _OFFICE_TYPES:
        member, content_type = _OFFICE_TYPES[extension]
        try:
            with zipfile.ZipFile(io.BytesIO(content)) as archive:
                names = set(archive.namelist())
        except (zipfile.BadZipFile, OSError, ValueError):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"File content does not match the .{extension} extension",
            )
        if "[Content_Types].xml" not in names or member not in names:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"File content does not match the .{extension} extension",
            )
        return content_type

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"Unsupported file type. Allowed: {', '.join(ALLOWED_EXTENSIONS)}",
    )


def _upload_dir() -> Path:
    return settings.UPLOAD_DIR.resolve()


def _stored_path(file: File) -> Path:
    """Resolve a stored file without trusting the value from the database."""
    candidate = (_upload_dir() / Path(file.path).name).resolve()
    if candidate.parent != _upload_dir() or not candidate.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found")
    return candidate


async def save_file(
    db: AsyncSession,
    upload: UploadFile,
    entity_type: str,
    entity_id: str,
    uploaded_by: str,
) -> File:
    if entity_type not in ALLOWED_ENTITY_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported entity type. Allowed: {', '.join(sorted(ALLOWED_ENTITY_TYPES))}",
        )

    content = await upload.read(settings.MAX_UPLOAD_SIZE + 1)
    if len(content) > settings.MAX_UPLOAD_SIZE:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds the {settings.MAX_UPLOAD_SIZE} byte limit",
        )
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File is empty",
        )

    filename = sanitize_filename(upload.filename or "")
    extension = Path(filename).suffix.lstrip(".").lower()
    content_type = detect_content_type(extension, content)

    stored_name = f"{uuid.uuid4().hex}.{extension}"
    _upload_dir().mkdir(parents=True, exist_ok=True)
    target = _upload_dir() / stored_name

    target.write_bytes(content)
    file = File(
        filename=filename,
        content_type=content_type,
        size=len(content),
        path=stored_name,
        entity_type=entity_type,
        entity_id=entity_id,
        uploaded_by=uploaded_by,
    )
    try:
        db.add(file)
        await db.commit()
        await db.refresh(file)
    except Exception:
        target.unlink(missing_ok=True)
        raise
    return file


async def list_files(db: AsyncSession, entity_type: str, entity_id: str) -> list[File]:
    result = await db.execute(
        select(File)
        .where(File.entity_type == entity_type, File.entity_id == entity_id)
        .order_by(File.created_at.desc(), File.id.desc())
    )
    return list(result.scalars().all())


async def get_file(db: AsyncSession, file_id: str) -> File | None:
    result = await db.execute(select(File).where(File.id == file_id))
    return result.scalar_one_or_none()


def read_file(file: File) -> bytes:
    return _stored_path(file).read_bytes()


def get_file_path(file: File) -> Path:
    return _stored_path(file)


async def delete_file(db: AsyncSession, file: File) -> None:
    _stored_path(file).unlink(missing_ok=True)
    await db.delete(file)
    await db.commit()
