"""Category CRUD routes."""

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import require_staff_or_admin
from app.db.session import get_db
from app.models.category import Category
from app.models.user import User
from app.schemas.category import CategoryCreate, CategoryRead, CategoryUpdate
from app.schemas.common import PaginatedResponse
from app.services import category_service

router = APIRouter(prefix="/categories", tags=["categories"])


@router.get(
    "",
    response_model=PaginatedResponse[CategoryRead],
    summary="List product categories",
)
def list_categories(
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> PaginatedResponse[CategoryRead]:
    items, total = category_service.list_categories(db, limit=limit, offset=offset)
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/{category_id}", response_model=CategoryRead, summary="Get a category by ID")
def get_category(category_id: int, db: Session = Depends(get_db)) -> Category:
    return category_service.get_category(db, category_id)


@router.post(
    "",
    response_model=CategoryRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a category (staff/admin)",
)
def create_category(
    payload: CategoryCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_staff_or_admin),
) -> Category:
    return category_service.create_category(db, payload)


@router.patch(
    "/{category_id}",
    response_model=CategoryRead,
    summary="Update a category (staff/admin)",
)
def update_category(
    category_id: int,
    payload: CategoryUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_staff_or_admin),
) -> Category:
    return category_service.update_category(db, category_id, payload)


@router.delete(
    "/{category_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a category (staff/admin)",
)
def delete_category(
    category_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_staff_or_admin),
) -> Response:
    category_service.delete_category(db, category_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
