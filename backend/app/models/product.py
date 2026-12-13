"""Product ORM model."""

from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.category import Category
    from app.models.inventory import StockMovement
    from app.models.order import OrderItem


class Product(TimestampMixin, Base):
    """Inventory catalog product."""

    __tablename__ = "products"
    __table_args__ = (
        CheckConstraint("unit_price >= 0", name="non_negative_unit_price"),
        CheckConstraint("stock_quantity >= 0", name="non_negative_stock_quantity"),
        CheckConstraint("reorder_level >= 0", name="non_negative_reorder_level"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sku: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), index=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    unit_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    stock_quantity: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    reorder_level: Mapped[int] = mapped_column(Integer, default=10, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    category_id: Mapped[int | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )

    category: Mapped["Category | None"] = relationship(
        back_populates="products",
        lazy="selectin",
    )
    stock_movements: Mapped[list["StockMovement"]] = relationship(
        back_populates="product",
        lazy="selectin",
    )
    order_items: Mapped[list["OrderItem"]] = relationship(
        back_populates="product",
        lazy="selectin",
    )
