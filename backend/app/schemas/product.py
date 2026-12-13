"""Product Pydantic schemas."""

from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, computed_field

SkuStr = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)]
ProductNameStr = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class ProductCreate(BaseModel):
    """Payload to create a catalog product."""

    sku: SkuStr
    name: ProductNameStr
    description: str | None = Field(default=None, max_length=2000)
    unit_price: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    stock_quantity: int = Field(default=0, ge=0)
    reorder_level: int = Field(default=10, ge=0)
    is_active: bool = True
    category_id: int | None = None


class ProductUpdate(BaseModel):
    """Payload to partially update a catalog product."""

    sku: SkuStr | None = None
    name: ProductNameStr | None = None
    description: str | None = Field(default=None, max_length=2000)
    unit_price: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    reorder_level: int | None = Field(default=None, ge=0)
    is_active: bool | None = None
    category_id: int | None = None


class ProductRead(BaseModel):
    """Serialized product representation."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    sku: str
    name: str
    description: str | None
    unit_price: Decimal
    stock_quantity: int
    reorder_level: int
    is_active: bool
    category_id: int | None
    created_at: datetime
    updated_at: datetime

    @computed_field
    @property
    def is_low_stock(self) -> bool:
        """Return True when current stock is at or below reorder threshold."""
        return self.stock_quantity <= self.reorder_level
