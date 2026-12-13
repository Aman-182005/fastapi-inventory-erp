"""Category management service."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, NotFoundError
from app.models.category import Category
from app.schemas.category import CategoryCreate, CategoryUpdate


def create_category(db: Session, payload: CategoryCreate) -> Category:
    """Create a new product category."""
    name = payload.name.strip()
    existing = db.scalar(select(Category).where(func.lower(Category.name) == name.lower()))
    if existing is not None:
        raise ConflictError(f"Category '{name}' already exists")

    category = Category(name=name, description=payload.description)
    db.add(category)
    db.commit()
    db.refresh(category)
    return category


def get_category(db: Session, category_id: int) -> Category:
    """Fetch a category by ID or raise NotFoundError."""
    category = db.get(Category, category_id)
    if category is None:
        raise NotFoundError(f"Category {category_id} not found")
    return category


def list_categories(
    db: Session, limit: int = 50, offset: int = 0
) -> tuple[list[Category], int]:
    """Return a paginated list of categories."""
    total = db.scalar(select(func.count()).select_from(Category)) or 0
    items = list(
        db.scalars(
            select(Category).order_by(Category.name).limit(limit).offset(offset)
        ).all()
    )
    return items, total


def update_category(
    db: Session, category_id: int, payload: CategoryUpdate
) -> Category:
    """Update an existing category."""
    category = get_category(db, category_id)
    data = payload.model_dump(exclude_unset=True)

    if "name" in data and data["name"] is not None:
        new_name = data["name"].strip()
        conflict = db.scalar(
            select(Category).where(
                func.lower(Category.name) == new_name.lower(),
                Category.id != category_id,
            )
        )
        if conflict is not None:
            raise ConflictError(f"Category '{new_name}' already exists")
        category.name = new_name

    if "description" in data:
        category.description = data["description"]

    db.commit()
    db.refresh(category)
    return category


def delete_category(db: Session, category_id: int) -> None:
    """Delete a category (associated products retain NULL category_id)."""
    category = get_category(db, category_id)
    db.delete(category)
    db.commit()
