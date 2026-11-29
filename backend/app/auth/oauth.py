"""Google/Facebook OAuth provider plumbing.

Only browser sign-in/link flows are implemented here. Provider tokens are
exchanged server-side with httpx; the browser never sees client secrets.
"""

import base64
import hashlib
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx
from fastapi import Response
from jose import JWTError, jwt

from app.config import settings

PROVIDERS = ("google", "facebook")
ALGORITHM = "HS256"
STATE_COOKIE = "aries_oauth_state"
STATE_COOKIE_PATH = "/api/auth/oauth"

GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo"


class OAuthError(Exception):
    """Provider exchange or profile lookup failed."""


class OAuthStateError(Exception):
    """The signed state parameter is missing, invalid, or expired."""


@dataclass(frozen=True)
class OAuthProfile:
    provider: str
    provider_user_id: str
    email: str
    email_verified: bool
    full_name: str


def _facebook_base() -> str:
    """Normalize the optional Graph API version to Meta's ``/vX.Y`` form.

    Both ``27.0`` and ``v27.0`` are accepted; anything else is left untouched.
    """
    version = (settings.FACEBOOK_GRAPH_VERSION or "").strip().strip("/")
    if not version:
        return ""
    if version[:1].lower() == "v":
        version = f"v{version[1:]}"
    else:
        version = f"v{version}"
    return f"/{version}"


def _facebook_urls() -> tuple[str, str, str]:
    prefix = _facebook_base()
    return (
        f"https://www.facebook.com{prefix}/dialog/oauth",
        f"https://graph.facebook.com{prefix}/oauth/access_token",
        f"https://graph.facebook.com{prefix}/me",
    )


def is_supported_provider(provider: str) -> bool:
    return provider in PROVIDERS


def is_configured(provider: str) -> bool:
    if provider == "google":
        return bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET)
    if provider == "facebook":
        return bool(settings.FACEBOOK_APP_ID and settings.FACEBOOK_APP_SECRET)
    return False


def create_state(
    provider: str,
    link_user_id: str | None = None,
    next_path: str | None = None,
) -> str:
    """Create a short-lived signed state value bound to the provider."""
    payload = {
        "provider": provider,
        "nonce": secrets.token_urlsafe(24),
        "code_verifier": secrets.token_urlsafe(64),
        "exp": datetime.now(timezone.utc)
        + timedelta(minutes=settings.OAUTH_STATE_EXPIRE_MINUTES),
    }
    if link_user_id:
        payload["link_user_id"] = link_user_id
    if next_path:
        payload["next"] = next_path
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=ALGORITHM)


def decode_state(state: str) -> dict:
    try:
        payload = jwt.decode(state, settings.SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError as exc:
        raise OAuthStateError("invalid state") from exc
    if (
        payload.get("provider") not in PROVIDERS
        or not payload.get("nonce")
        or not isinstance(payload.get("nonce"), str)
    ):
        raise OAuthStateError("invalid state claims")
    return payload


def set_state_cookie(response: Response, state: str) -> None:
    """Bind the state value to the browser that started the flow."""
    response.set_cookie(
        key=STATE_COOKIE,
        value=state,
        max_age=settings.OAUTH_STATE_EXPIRE_MINUTES * 60,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        path=STATE_COOKIE_PATH,
    )


def clear_state_cookie(response: Response) -> None:
    response.delete_cookie(
        key=STATE_COOKIE,
        path=STATE_COOKIE_PATH,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
    )


def state_matches(request_cookie: str | None, state: str | None) -> bool:
    return bool(state and request_cookie and secrets.compare_digest(request_cookie, state))


def _code_challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


def authorization_url(provider: str, state: str) -> str:
    redirect_uri = settings.oauth_redirect_uri(provider)
    code_verifier = None
    try:
        code_verifier = decode_state(state).get("code_verifier")
    except Exception:
        code_verifier = None

    if provider == "google":
        params = {
            "client_id": settings.GOOGLE_CLIENT_ID,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "access_type": "online",
            "prompt": "select_account",
        }
        if code_verifier:
            params["code_challenge"] = _code_challenge(code_verifier)
            params["code_challenge_method"] = "S256"
        return f"{GOOGLE_AUTHORIZE_URL}?{urlencode(params)}"

    if provider == "facebook":
        auth_url, _, _ = _facebook_urls()
        params = {
            "client_id": settings.FACEBOOK_APP_ID,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "email",
            "state": state,
        }
        if code_verifier:
            params["code_challenge"] = _code_challenge(code_verifier)
            params["code_challenge_method"] = "S256"
        return f"{auth_url}?{urlencode(params)}"

    raise OAuthError("unsupported provider")


def _json_from(response: httpx.Response) -> dict:
    if response.status_code >= 400:
        raise OAuthError("provider rejected the request")
    try:
        data = response.json()
    except ValueError as exc:
        raise OAuthError("provider returned invalid JSON") from exc
    if not isinstance(data, dict) or data.get("error"):
        raise OAuthError("provider returned an error")
    return data


def _normalize_profile(provider: str, provider_user_id: str, email: str, verified: bool, name: str) -> OAuthProfile:
    provider_user_id = str(provider_user_id or "").strip()
    email = str(email or "").strip().lower()
    name = str(name or "").strip()
    if not provider_user_id or not email or "@" not in email or " " in email:
        raise OAuthError("provider did not return a usable identity")
    return OAuthProfile(
        provider=provider,
        provider_user_id=provider_user_id,
        email=email,
        email_verified=verified,
        full_name=name,
    )


async def exchange_code_for_profile(provider: str, code: str, code_verifier: str | None = None) -> OAuthProfile:
    """Exchange an authorization code and fetch the provider's profile."""
    async with httpx.AsyncClient(timeout=10.0) as client:
        if provider == "google":
            token = _json_from(
                await client.post(
                    GOOGLE_TOKEN_URL,
                    data={
                        "client_id": settings.GOOGLE_CLIENT_ID,
                        "client_secret": settings.GOOGLE_CLIENT_SECRET,
                        "code": code,
                        "grant_type": "authorization_code",
                        "redirect_uri": settings.oauth_redirect_uri(provider),
                        **({"code_verifier": code_verifier} if code_verifier else {}),
                    },
                )
            )
            access_token = token.get("access_token")
            if not access_token:
                raise OAuthError("missing access token")
            profile = _json_from(
                await client.get(
                    GOOGLE_USERINFO_URL,
                    headers={"Authorization": f"Bearer {access_token}"},
                )
            )
            return _normalize_profile(
                provider,
                profile.get("sub"),
                profile.get("email"),
                profile.get("email_verified") is True,
                profile.get("name"),
            )

        if provider == "facebook":
            _, token_url, userinfo_url = _facebook_urls()
            token = _json_from(
                await client.get(
                    token_url,
                    params={
                        "client_id": settings.FACEBOOK_APP_ID,
                        "client_secret": settings.FACEBOOK_APP_SECRET,
                        "code": code,
                        "redirect_uri": settings.oauth_redirect_uri(provider),
                        **({"code_verifier": code_verifier} if code_verifier else {}),
                    },
                )
            )
            access_token = token.get("access_token")
            if not access_token:
                raise OAuthError("missing access token")
            profile = _json_from(
                await client.get(
                    userinfo_url,
                    params={"fields": "id,name,email", "access_token": access_token},
                )
            )
            # Facebook does not expose an email_verified claim here.
            return _normalize_profile(
                provider,
                profile.get("id"),
                profile.get("email"),
                False,
                profile.get("name"),
            )

        raise OAuthError("unsupported provider")
