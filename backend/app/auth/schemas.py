from pydantic import BaseModel, EmailStr, Field, field_validator

from app.auth.policies import Role


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str
    full_name: str

    @field_validator("password")
    @classmethod
    def validate_password(cls, v):
        if len(v) < 8:
            raise ValueError("Password must be at least 8 characters long")
        if not any(c.isupper() for c in v):
            raise ValueError("Password must contain at least one uppercase letter")
        if not any(c.islower() for c in v):
            raise ValueError("Password must contain at least one lowercase letter")
        if not any(c.isdigit() for c in v):
            raise ValueError("Password must contain at least one digit")
        return v

    @field_validator("full_name")
    @classmethod
    def validate_name(cls, v):
        if len(v.strip()) < 2:
            raise ValueError("Name must be at least 2 characters long")
        return v.strip()


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserResponse(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    onboarding_completed: bool = False
    onboarding_role: str | None = None
    onboarding_workspace: str | None = None
    onboarding_platforms: list[str] = []
    onboarding_team: str | None = None
    default_org_id: str | None = None

    model_config = {"from_attributes": True}


class UserListResponse(BaseModel):
    items: list[UserResponse]
    total: int
    page: int
    limit: int
    has_next: bool
    has_prev: bool


class UpdateProfileRequest(BaseModel):
    full_name: str | None = None
    email: EmailStr | None = None


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class EmailChangeRequest(BaseModel):
    new_email: EmailStr
    current_password: str


class EmailChangeConfirmRequest(BaseModel):
    token: str


class DeleteAccountRequest(BaseModel):
    password: str
    confirmation: str


class AccountRecoverRequest(BaseModel):
    email: EmailStr


class AccountRecoverConfirmRequest(BaseModel):
    token: str


class PreferencesResponse(BaseModel):
    language: str = "en"
    theme: str = "dark"
    email_notifications: bool = True
    show_session_ip: bool = True


class PreferencesUpdateRequest(BaseModel):
    language: str | None = None
    theme: str | None = None
    email_notifications: bool | None = None
    show_session_ip: bool | None = None


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str

    @field_validator("new_password")
    @classmethod
    def validate_password(cls, v):
        if len(v) < 8:
            raise ValueError("Password must be at least 8 characters long")
        if not any(c.isupper() for c in v):
            raise ValueError("Password must contain at least one uppercase letter")
        if not any(c.islower() for c in v):
            raise ValueError("Password must contain at least one lowercase letter")
        if not any(c.isdigit() for c in v):
            raise ValueError("Password must contain at least one digit")
        return v


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str

    @field_validator("new_password")
    @classmethod
    def validate_password(cls, v):
        if len(v) < 8:
            raise ValueError("Password must be at least 8 characters long")
        if not any(c.isupper() for c in v):
            raise ValueError("Password must contain at least one uppercase letter")
        if not any(c.islower() for c in v):
            raise ValueError("Password must contain at least one lowercase letter")
        if not any(c.isdigit() for c in v):
            raise ValueError("Password must contain at least one digit")
        return v


class UpdateRoleRequest(BaseModel):
    role: str

    @field_validator("role")
    @classmethod
    def validate_role(cls, v):
        valid_roles = [r.value for r in Role]
        if v not in valid_roles:
            raise ValueError(f"Role must be one of: {', '.join(valid_roles)}")
        return v


from enum import Enum

class Role(str, Enum):
    ADMIN = "admin"
    CREATOR = "creator"
    BUYER = "buyer"


class CompleteOnboardingRequest(BaseModel):
    role: str = ""
    workspace: str = ""
    platforms: list[str] = []
    team: str = ""

    @field_validator("role")
    @classmethod
    def validate_role(cls, v):
        if v and v not in [r.value for r in Role]:
            raise ValueError(f"Role must be one of: {', '.join(r.value for r in Role)}")
        return v

    @field_validator("workspace")
    @classmethod
    def validate_workspace(cls, v):
        v = v.strip()
        if len(v) > 255:
            raise ValueError("Workspace name must be 255 characters or fewer")
        return v

    @field_validator("platforms")
    @classmethod
    def validate_platforms(cls, v):
        allowed = {"fanvue", "telegram", "whatsapp", "payments"}
        cleaned: list[str] = []
        for platform in v:
            if platform not in allowed:
                raise ValueError("Unsupported platform in onboarding selection")
            if platform not in cleaned:
                cleaned.append(platform)
        return cleaned

    @field_validator("team")
    @classmethod
    def validate_team(cls, v):
        if v and v not in {"solo", "small", "mid", "large"}:
            raise ValueError("Team size must be one of: solo, small, mid, large")
        return v


class BecomeCreatorRequest(BaseModel):
    reason: str = Field(..., min_length=10, max_length=500)
    products: str = Field(..., min_length=3, max_length=500)

    @field_validator("reason")
    @classmethod
    def validate_reason(cls, v):
        return v.strip()

    @field_validator("products")
    @classmethod
    def validate_products(cls, v):
        return v.strip()
