"""Product catalog CRUD routes."""

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import require_staff_or_admin
from app.db.session import get_db
from app.models.product import Product
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.product import ProductCreate, ProductRead, ProductUpdate
from app.services import product_service

router = APIRouter(prefix="/products", tags=["products"])


@router.get(
    "",
    response_model=PaginatedResponse[ProductRead],
    summary="List and filter catalog products",
)
def list_products(
    search: str | None = Query(default=None, description="Search by product name or SKU"),
    category_id: int | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    low_stock_only: bool = Query(default=False),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> PaginatedResponse[ProductRead]:
    items, total = product_service.list_products(
        db,
        search=search,
        category_id=category_id,
        is_active=is_active,
        low_stock_only=low_stock_only,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/{product_id}", response_model=ProductRead, summary="Get a product by ID")
def get_product(product_id: int, db: Session = Depends(get_db)) -> Product:
    return product_service.get_product(db, product_id)


@router.post(
    "",
    response_model=ProductRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a product (staff/admin)",
)
def create_product(
    payload: ProductCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_staff_or_admin),
) -> Product:
    return product_service.create_product(db, payload, actor_id=current_user.id)


@router.patch(
    "/{product_id}",
    response_model=ProductRead,
    summary="Update product details (staff/admin)",
)
def update_product(
    product_id: int,
    payload: ProductUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_staff_or_admin),
) -> Product:
    return product_service.update_product(db, product_id, payload)


@router.delete(
    "/{product_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an unreferenced product (staff/admin)",
)
def delete_product(
    product_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_staff_or_admin),
) -> Response:
    product_service.delete_product(db, product_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
