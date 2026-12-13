"""Inventory movement ledger routes."""

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import require_staff_or_admin
from app.db.session import get_db
from app.models.inventory import MovementType, StockMovement
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.inventory import StockAdjustmentCreate, StockMovementRead
from app.services import inventory_service

router = APIRouter(prefix="/inventory", tags=["inventory"])


@router.post(
    "/movements",
    response_model=StockMovementRead,
    status_code=status.HTTP_201_CREATED,
    summary="Record a restock, return, or stock adjustment (staff/admin)",
)
def record_stock_movement(
    payload: StockAdjustmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_staff_or_admin),
) -> StockMovement:
    return inventory_service.record_stock_adjustment(
        db, payload, actor_id=current_user.id
    )


@router.get(
    "/movements",
    response_model=PaginatedResponse[StockMovementRead],
    summary="List stock movement audit history (staff/admin)",
)
def list_stock_movements(
    product_id: int | None = Query(default=None),
    movement_type: MovementType | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _: User = Depends(require_staff_or_admin),
) -> PaginatedResponse[StockMovementRead]:
    items, total = inventory_service.list_stock_movements(
        db,
        product_id=product_id,
        movement_type=movement_type,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)
