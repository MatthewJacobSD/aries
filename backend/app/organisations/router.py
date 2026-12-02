import re
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.database import get_db
from app.models.organisation import Organisation, OrganisationMember
from app.models.user import User
from app.organisations.schemas import (
    AddMemberRequest,
    CreateOrganisationRequest,
    MemberResponse,
    OrganisationResponse,
    UpdateOrganisationRequest,
)

router = APIRouter(prefix="/api/organisations", tags=["organisations"])


def _slug(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "org"
    return f"{base}-{uuid.uuid4().hex[:6]}"


def _org_response(org: Organisation, role: str) -> OrganisationResponse:
    return OrganisationResponse(
        id=org.id,
        name=org.name,
        slug=org.slug,
        parent_id=org.parent_id,
        owner_id=org.owner_id,
        is_root=bool(org.is_root),
        role=role,
        created_at=org.created_at.isoformat() if org.created_at else "",
    )


async def _membership(db: AsyncSession, org_id: str, user_id: str) -> OrganisationMember | None:
    result = await db.execute(
        select(OrganisationMember).where(
            OrganisationMember.org_id == org_id,
            OrganisationMember.user_id == user_id,
        )
    )
    return result.scalar_one_or_none()


async def _require_member(db: AsyncSession, org_id: str, user: User) -> OrganisationMember:
    member = await _membership(db, org_id, user.id)
    if member is None:
        raise HTTPException(status_code=403, detail="You are not a member of this organisation")
    return member


@router.get("", response_model=list[OrganisationResponse])
async def list_organisations(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Organisation, OrganisationMember.role)
        .join(OrganisationMember, OrganisationMember.org_id == Organisation.id)
        .where(OrganisationMember.user_id == user.id)
        .order_by(Organisation.is_root.desc(), Organisation.name)
    )
    return [_org_response(org, role) for org, role in result.all()]


@router.post("", response_model=OrganisationResponse, status_code=status.HTTP_201_CREATED)
async def create_organisation(
    body: CreateOrganisationRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    parent = await db.get(Organisation, body.parent_id)
    if parent is None:
        raise HTTPException(status_code=404, detail="Parent organisation not found")
    # Only the Aries root or an org you own/admin can be a parent.
    parent_member = await _membership(db, parent.id, user.id)
    if not parent.is_root and (parent_member is None or parent_member.role not in ("owner", "admin")):
        raise HTTPException(status_code=403, detail="You cannot create a branch under this organisation")

    now = datetime.now(timezone.utc)
    org = Organisation(
        id=str(uuid.uuid4()),
        name=body.name,
        slug=_slug(body.name),
        parent_id=parent.id,
        owner_id=user.id,
        is_root=False,
        created_at=now,
        updated_at=now,
    )
    db.add(org)
    await db.flush()
    db.add(OrganisationMember(org_id=org.id, user_id=user.id, role="owner"))
    user.default_org_id = org.id
    await db.commit()
    await db.refresh(org)
    return _org_response(org, "owner")


@router.get("/{org_id}", response_model=OrganisationResponse)
async def get_organisation(
    org_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    org = await db.get(Organisation, org_id)
    if org is None:
        raise HTTPException(status_code=404, detail="Organisation not found")
    member = await _require_member(db, org_id, user)
    return _org_response(org, member.role)


@router.get("/{org_id}/members", response_model=list[MemberResponse])
async def list_members(
    org_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _require_member(db, org_id, user)
    result = await db.execute(
        select(OrganisationMember, User)
        .join(User, User.id == OrganisationMember.user_id)
        .where(OrganisationMember.org_id == org_id, User.deleted_at.is_(None))
        .order_by(OrganisationMember.role, User.email)
    )
    return [
        MemberResponse(
            user_id=member.user_id,
            role=member.role,
            email=user.email,
            full_name=user.full_name,
        )
        for member, user in result.all()
    ]


@router.post("/{org_id}/members", response_model=MemberResponse, status_code=status.HTTP_201_CREATED)
async def add_member(
    org_id: str,
    body: AddMemberRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    member = await _require_member(db, org_id, user)
    if member.role not in ("owner", "admin"):
        raise HTTPException(status_code=403, detail="Only owners and admins can add members")
    target = await db.get(User, body.user_id)
    if target is None:
        raise HTTPException(status_code=404, detail="User not found")
    if await _membership(db, org_id, target.id):
        raise HTTPException(status_code=400, detail="User is already a member")
    db.add(OrganisationMember(org_id=org_id, user_id=target.id, role=body.role))
    await db.commit()
    return MemberResponse(user_id=target.id, role=body.role, email=target.email, full_name=target.full_name)


@router.delete("/{org_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_member(
    org_id: str,
    user_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    member = await _require_member(db, org_id, user)
    if member.role != "owner":
        raise HTTPException(status_code=403, detail="Only owners can remove members")
    target = await _membership(db, org_id, user_id)
    if target is None:
        raise HTTPException(status_code=404, detail="Member not found")
    await db.delete(target)
    await db.commit()


@router.get("/{org_id}/children", response_model=list[OrganisationResponse])
async def list_children(
    org_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    member = await _require_member(db, org_id, user)
    result = await db.execute(
        select(Organisation).where(Organisation.parent_id == org_id).order_by(Organisation.name)
    )
    return [_org_response(org, member.role) for org in result.scalars().all()]


@router.post("/{org_id}/invite", response_model=MemberResponse, status_code=status.HTTP_201_CREATED)
async def invite_member(
    org_id: str,
    email: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    member = await _require_member(db, org_id, user)
    if member.role not in ("owner", "admin"):
        raise HTTPException(status_code=403, detail="Only owners and admins can invite members")
    result = await db.execute(
        select(User).where(User.email == email.strip().lower(), User.deleted_at.is_(None))
    )
    target = result.scalar_one_or_none()
    if target is None:
        raise HTTPException(status_code=404, detail="No account found with that email")
    if await _membership(db, org_id, target.id):
        raise HTTPException(status_code=400, detail="User is already a member")
    db.add(OrganisationMember(org_id=org_id, user_id=target.id, role="member"))
    await db.commit()
    return MemberResponse(user_id=target.id, role="member", email=target.email, full_name=target.full_name)


@router.post("/{org_id}/activate", response_model=OrganisationResponse)
async def activate_organisation(
    org_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    member = await _require_member(db, org_id, user)
    org = await db.get(Organisation, org_id)
    user.default_org_id = org_id
    await db.commit()
    return _org_response(org, member.role)


@router.patch("/{org_id}", response_model=OrganisationResponse)
async def update_organisation(
    org_id: str,
    body: UpdateOrganisationRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    member = await _require_member(db, org_id, user)
    if member.role not in ("owner", "admin"):
        raise HTTPException(status_code=403, detail="Only owners and admins can rename an organisation")
    org = await db.get(Organisation, org_id)
    org.name = body.name
    org.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(org)
    return _org_response(org, member.role)
