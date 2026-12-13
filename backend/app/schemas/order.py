"""Order and order item Pydantic schemas."""

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.models.order import OrderStatus


class OrderItemCreate(BaseModel):
    """Line item requested during order creation."""

    product_id: int
    quantity: int = Field(gt=0)


class OrderCreate(BaseModel):
    """Payload to create a new order."""

    items: list[OrderItemCreate] = Field(min_length=1)
    shipping_address: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=1000)


class OrderStatusUpdate(BaseModel):
    """Payload to transition an order to a new status."""

    status: OrderStatus
    notes: str | None = Field(default=None, max_length=1000)


class OrderItemRead(BaseModel):
    """Serialized order line item."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int
    quantity: int
    unit_price: Decimal
    subtotal: Decimal


class OrderRead(BaseModel):
    """Serialized order with line items."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    order_number: str
    customer_id: int
    status: OrderStatus
    total_amount: Decimal
    shipping_address: str | None
    notes: str | None
    items: list[OrderItemRead]
    created_at: datetime
    updated_at: datetime
