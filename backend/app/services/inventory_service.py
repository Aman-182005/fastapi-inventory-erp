"""Inventory stock movement and ledger service."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.exceptions import InsufficientStockError, NotFoundError
from app.models.inventory import MovementType, StockMovement
from app.models.product import Product
from app.schemas.inventory import StockAdjustmentCreate


def apply_stock_change(
    db: Session,
    *,
    product_id: int,
    quantity_change: int,
    movement_type: MovementType,
    reference_id: str | None = None,
    notes: str | None = None,
    actor_id: int | None = None,
    lock_product: bool = True,
) -> StockMovement:
    """Atomically adjust product stock and record an immutable StockMovement entry.

    Caller controls transaction commit so multiple movements (e.g. an order)
    commit or roll back together.
    """
    stmt = select(Product).where(Product.id == product_id)
    if lock_product:
        stmt = stmt.with_for_update()

    product = db.scalar(stmt)
    if product is None:
        raise NotFoundError(f"Product {product_id} not found")

    stock_before = product.stock_quantity
    stock_after = stock_before + quantity_change
    if stock_after < 0:
        raise InsufficientStockError(
            f"Insufficient stock for product '{product.sku}' "
            f"(available={stock_before}, requested={abs(quantity_change)})"
        )

    product.stock_quantity = stock_after
    movement = StockMovement(
        product_id=product.id,
        movement_type=movement_type,
        quantity_change=quantity_change,
        stock_before=stock_before,
        stock_after=stock_after,
        reference_id=reference_id,
        notes=notes,
        created_by_id=actor_id,
    )
    db.add(movement)
    db.flush()
    return movement


def record_stock_adjustment(
    db: Session,
    payload: StockAdjustmentCreate,
    actor_id: int | None = None,
) -> StockMovement:
    """Record a standalone stock movement and commit the transaction."""
    try:
        movement = apply_stock_change(
            db,
            product_id=payload.product_id,
            quantity_change=payload.quantity_change,
            movement_type=payload.movement_type,
            reference_id=payload.reference_id,
            notes=payload.notes,
            actor_id=actor_id,
            lock_product=True,
        )
        db.commit()
        db.refresh(movement)
        return movement
    except Exception:
        db.rollback()
        raise


def list_stock_movements(
    db: Session,
    *,
    product_id: int | None = None,
    movement_type: MovementType | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[StockMovement], int]:
    """List stock movements with optional filters."""
    filters = []
    if product_id is not None:
        filters.append(StockMovement.product_id == product_id)
    if movement_type is not None:
        filters.append(StockMovement.movement_type == movement_type)

    count_stmt = select(func.count()).select_from(StockMovement).where(*filters)
    total = db.scalar(count_stmt) or 0

    stmt = (
        select(StockMovement)
        .where(*filters)
        .order_by(StockMovement.id.desc())
        .limit(limit)
        .offset(offset)
    )
    items = list(db.scalars(stmt).all())
    return items, total
