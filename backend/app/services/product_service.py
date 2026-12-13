"""Product catalog management service."""

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, NotFoundError
from app.models.category import Category
from app.models.inventory import MovementType, StockMovement
from app.models.order import OrderItem
from app.models.product import Product
from app.schemas.product import ProductCreate, ProductUpdate
from app.services.inventory_service import apply_stock_change


def _validate_category_exists(db: Session, category_id: int | None) -> None:
    if category_id is not None and db.get(Category, category_id) is None:
        raise NotFoundError(f"Category {category_id} not found")


def create_product(
    db: Session,
    payload: ProductCreate,
    actor_id: int | None = None,
) -> Product:
    """Create a new product and log initial stock if positive."""
    sku = payload.sku.strip().upper()
    if db.scalar(select(Product).where(Product.sku == sku)) is not None:
        raise ConflictError(f"Product with SKU '{sku}' already exists")

    _validate_category_exists(db, payload.category_id)

    try:
        product = Product(
            sku=sku,
            name=payload.name.strip(),
            description=payload.description,
            unit_price=payload.unit_price,
            stock_quantity=0,
            reorder_level=payload.reorder_level,
            is_active=payload.is_active,
            category_id=payload.category_id,
        )
        db.add(product)
        db.flush()

        if payload.stock_quantity > 0:
            apply_stock_change(
                db,
                product_id=product.id,
                quantity_change=payload.stock_quantity,
                movement_type=MovementType.RESTOCK,
                notes="Initial opening stock",
                actor_id=actor_id,
                lock_product=False,
            )

        db.commit()
        db.refresh(product)
        return product
    except Exception:
        db.rollback()
        raise


def get_product(db: Session, product_id: int) -> Product:
    """Fetch a product by ID or raise NotFoundError."""
    product = db.get(Product, product_id)
    if product is None:
        raise NotFoundError(f"Product {product_id} not found")
    return product


def list_products(
    db: Session,
    *,
    search: str | None = None,
    category_id: int | None = None,
    is_active: bool | None = None,
    low_stock_only: bool = False,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[Product], int]:
    """List products with filtering and pagination."""
    filters = []
    if search:
        pattern = f"%{search.strip()}%"
        filters.append(or_(Product.name.ilike(pattern), Product.sku.ilike(pattern)))
    if category_id is not None:
        filters.append(Product.category_id == category_id)
    if is_active is not None:
        filters.append(Product.is_active == is_active)
    if low_stock_only:
        filters.append(Product.stock_quantity <= Product.reorder_level)

    total = db.scalar(select(func.count()).select_from(Product).where(*filters)) or 0
    items = list(
        db.scalars(
            select(Product)
            .where(*filters)
            .order_by(Product.id)
            .limit(limit)
            .offset(offset)
        ).all()
    )
    return items, total


def update_product(db: Session, product_id: int, payload: ProductUpdate) -> Product:
    """Update product catalog fields (use inventory endpoint for stock changes)."""
    product = get_product(db, product_id)
    data = payload.model_dump(exclude_unset=True)

    if "sku" in data and data["sku"] is not None:
        new_sku = data["sku"].strip().upper()
        conflict = db.scalar(
            select(Product).where(Product.sku == new_sku, Product.id != product_id)
        )
        if conflict is not None:
            raise ConflictError(f"Product with SKU '{new_sku}' already exists")
        product.sku = new_sku

    if "category_id" in data:
        _validate_category_exists(db, data["category_id"])
        product.category_id = data["category_id"]

    if "name" in data and data["name"] is not None:
        product.name = data["name"].strip()

    if "description" in data:
        product.description = data["description"]

    for field in ("unit_price", "reorder_level", "is_active"):
        if field in data and data[field] is not None:
            setattr(product, field, data[field])

    db.commit()
    db.refresh(product)
    return product


def delete_product(db: Session, product_id: int) -> None:
    """Delete an unreferenced product, or reject if referenced by orders or stock ledger."""
    product = get_product(db, product_id)

    has_orders = db.scalar(
        select(OrderItem.id).where(OrderItem.product_id == product_id).limit(1)
    )
    has_movements = db.scalar(
        select(StockMovement.id).where(StockMovement.product_id == product_id).limit(1)
    )
    if has_orders is not None or has_movements is not None:
        raise ConflictError(
            "Cannot delete product with existing orders or stock movements; deactivate it instead"
        )

    db.delete(product)
    db.commit()
