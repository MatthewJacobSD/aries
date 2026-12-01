from pydantic import BaseModel, Field, field_validator


class CreateOrderRequest(BaseModel):
    seller_org_id: str = Field(..., min_length=1)
    seller_id: str = Field(..., min_length=1)
    amount: float = Field(..., gt=0)
    currency: str = "usd"
    description: str = ""

    @field_validator("currency")
    @classmethod
    def validate_currency(cls, v: str) -> str:
        return v.strip().lower()[:10] or "usd"


class UpdateOrderStatusRequest(BaseModel):
    status: str = Field(..., min_length=1)

    @field_validator("status")
    @classmethod
    def validate_status(cls, v: str) -> str:
        if v not in ("pending", "fulfilled", "cancelled"):
            raise ValueError("Status must be pending, fulfilled, or cancelled")
        return v


class OrderResponse(BaseModel):
    id: str
    buyer_id: str
    buyer_org_id: str
    seller_id: str
    seller_org_id: str
    amount: float
    currency: str
    description: str
    status: str
    created_at: str = ""

    model_config = {"from_attributes": True}
