"""Inventory stock movement Pydantic schemas."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.inventory import MovementType


class StockAdjustmentCreate(BaseModel):
    """Payload to record a manual stock adjustment, restock, or return."""

    product_id: int
    movement_type: MovementType
    quantity_change: int = Field(description="Positive to add stock, negative to deduct stock")
    reference_id: str | None = Field(default=None, max_length=100)
    notes: str | None = Field(default=None, max_length=255)

    @model_validator(mode="after")
    def validate_quantity_for_movement_type(self) -> "StockAdjustmentCreate":
        """Ensure quantity_change is non-zero and sign matches movement_type."""
        if self.quantity_change == 0:
            raise ValueError("quantity_change must not be zero")
        if self.movement_type in {MovementType.RESTOCK, MovementType.RETURN} and self.quantity_change < 0:
            raise ValueError(f"{self.movement_type.value} requires a positive quantity_change")
        if self.movement_type == MovementType.SALE and self.quantity_change > 0:
            raise ValueError("sale requires a negative quantity_change")
        return self


class StockMovementRead(BaseModel):
    """Serialized stock movement ledger entry."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int
    movement_type: MovementType
    quantity_change: int
    stock_before: int
    stock_after: int
    reference_id: str | None
    notes: str | None
    created_by_id: int | None
    created_at: datetime
