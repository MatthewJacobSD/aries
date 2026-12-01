"""Map verified OAuth profiles to Aries users."""

import secrets

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.oauth import OAuthProfile
from app.auth.service import ensure_default_org, get_user_by_email, hash_password
from app.auth.policies import Role
from app.models.oauth_account import OAuthAccount
from app.models.user import User


class OAuthLinkError(Exception):
    """A stable, user-safe failure code for the OAuth callback redirect."""

    def __init__(self, code: str):
        self.code = code
        super().__init__(code)


async def _existing_account(db: AsyncSession, profile: OAuthProfile) -> OAuthAccount | None:
    result = await db.execute(
        select(OAuthAccount).where(
            OAuthAccount.provider == profile.provider,
            OAuthAccount.provider_user_id == profile.provider_user_id,
        )
    )
    return result.scalar_one_or_none()


async def _link_account(
    db: AsyncSession, user: User, profile: OAuthProfile
) -> User:
    duplicate = await db.execute(
        select(OAuthAccount).where(
            OAuthAccount.user_id == user.id,
            OAuthAccount.provider == profile.provider,
        )
    )
    if duplicate.scalar_one_or_none() is not None:
        raise OAuthLinkError("already_linked")

    db.add(
        OAuthAccount(
            user_id=user.id,
            provider=profile.provider,
            provider_user_id=profile.provider_user_id,
            email=profile.email,
        )
    )
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise OAuthLinkError("conflict") from exc
    await db.refresh(user)
    return user


async def resolve_oauth_user(
    db: AsyncSession,
    profile: OAuthProfile,
    *,
    link_user_id: str | None = None,
) -> User:
    """Find or create the user for a provider profile.

    Google links to an existing user only when ``email_verified`` is true.
    Facebook has no verified-email claim here, so it only creates a new user
    unless an authenticated Aries session explicitly requested the link.
    """
    account = await _existing_account(db, profile)
    if account is not None:
        user = await db.get(User, account.user_id)
        if user is None:
            raise OAuthLinkError("link_failed")
        if link_user_id and user.id != link_user_id:
            raise OAuthLinkError("already_linked")
        return user

    user_by_email = await get_user_by_email(db, profile.email)

    if link_user_id:
        target = await db.get(User, link_user_id)
        if target is None:
            raise OAuthLinkError("link_failed")
        if user_by_email and user_by_email.id != target.id:
            raise OAuthLinkError("email_in_use")
        return await _link_account(db, target, profile)

    if profile.email_verified and user_by_email is not None:
        return await _link_account(db, user_by_email, profile)

    if user_by_email is not None:
        raise OAuthLinkError("email_exists_unverified")

    count_result = await db.execute(select(func.count(User.id)))
    user_count = count_result.scalar() or 0
    role = Role.ADMIN.value if user_count == 0 else Role.BUYER.value
    full_name = profile.full_name or profile.email.split("@", 1)[0]
    # OAuth-only users get a random, unusable password so password login cannot
    # be used unless the user later sets one through the normal reset flow.
    user = User(
        email=profile.email,
        full_name=full_name,
        hashed_password=hash_password(secrets.token_urlsafe(48)),
        role=role,
        has_password=False,
    )
    db.add(user)
    await db.flush()
    db.add(
        OAuthAccount(
            user_id=user.id,
            provider=profile.provider,
            provider_user_id=profile.provider_user_id,
            email=profile.email,
        )
    )
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise OAuthLinkError("conflict") from exc
    await db.refresh(user)
    await ensure_default_org(db, user)
    return user


async def unlink_provider(db: AsyncSession, user: User, provider: str) -> None:
    if provider not in ("google", "facebook"):
        raise OAuthLinkError("unsupported_provider")

    result = await db.execute(
        select(OAuthAccount).where(
            OAuthAccount.user_id == user.id,
            OAuthAccount.provider == provider,
        )
    )
    account = result.scalar_one_or_none()
    if account is None:
        raise OAuthLinkError("not_linked")

    # Count remaining login methods
    remaining = await db.execute(
        select(OAuthAccount.provider).where(OAuthAccount.user_id == user.id)
    )
    other_providers = [p for p in remaining.scalars().all() if p != provider]

    has_usable_password = getattr(user, "has_password", True)
    if not has_usable_password and not other_providers:
        raise OAuthLinkError("last_method")

    await db.delete(account)
    await db.commit()


async def linked_providers(db: AsyncSession, user_id: str) -> list[str]:
    result = await db.execute(
        select(OAuthAccount.provider).where(OAuthAccount.user_id == user_id)
    )
    return sorted(result.scalars().all())
