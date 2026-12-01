from pydantic import BaseModel, Field, field_validator


class CreateOrganisationRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    parent_id: str = "aries-root"

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        return v.strip()


class UpdateOrganisationRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        return v.strip()


class AddMemberRequest(BaseModel):
    user_id: str = Field(..., min_length=1)
    role: str = "member"

    @field_validator("role")
    @classmethod
    def validate_role(cls, v: str) -> str:
        if v not in ("owner", "admin", "member"):
            raise ValueError("Role must be owner, admin, or member")
        return v


class MemberResponse(BaseModel):
    user_id: str
    role: str
    email: str = ""
    full_name: str = ""


class OrganisationResponse(BaseModel):
    id: str
    name: str
    slug: str
    parent_id: str | None = None
    owner_id: str | None = None
    is_root: bool = False
    role: str = "member"
    created_at: str = ""

    model_config = {"from_attributes": True}
