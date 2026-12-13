"""Order creation, query, and lifecycle transition service."""

from decimal import Decimal
from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.exceptions import BadRequestError, ForbiddenError, NotFoundError
from app.models.inventory import MovementType
from app.models.order import Order, OrderItem, OrderStatus
from app.models.product import Product
from app.models.user import User, UserRole
from app.schemas.order import OrderCreate, OrderStatusUpdate
from app.services.inventory_service import apply_stock_change

ALLOWED_TRANSITIONS: dict[OrderStatus, set[OrderStatus]] = {
    OrderStatus.PENDING: {OrderStatus.CONFIRMED, OrderStatus.CANCELLED},
    OrderStatus.CONFIRMED: {OrderStatus.SHIPPED, OrderStatus.CANCELLED},
    OrderStatus.SHIPPED: {OrderStatus.DELIVERED},
    OrderStatus.DELIVERED: set(),
    OrderStatus.CANCELLED: set(),
}


def _generate_order_number() -> str:
    return f"ORD-{uuid4().hex[:10].upper()}"


def _is_privileged(user: User) -> bool:
    return user.role in {UserRole.ADMIN, UserRole.STAFF}


def create_order(db: Session, customer: User, payload: OrderCreate) -> Order:
    """Create an order atomically, locking products and deducting inventory."""
    # Merge duplicate product_ids so each product is locked and validated once.
    quantities_by_product: dict[int, int] = {}
    for item in payload.items:
        quantities_by_product[item.product_id] = (
            quantities_by_product.get(item.product_id, 0) + item.quantity
        )

    sorted_product_ids = sorted(quantities_by_product.keys())
    products = list(
        db.scalars(
            select(Product)
            .where(Product.id.in_(sorted_product_ids))
            .order_by(Product.id)
            .with_for_update()
        ).all()
    )
    products_by_id = {product.id: product for product in products}

    for product_id in sorted_product_ids:
        product = products_by_id.get(product_id)
        if product is None:
            raise NotFoundError(f"Product {product_id} not found")
        if not product.is_active:
            raise BadRequestError(f"Product '{product.sku}' is inactive and cannot be ordered")

    try:
        order = Order(
            order_number=_generate_order_number(),
            customer_id=customer.id,
            status=OrderStatus.PENDING,
            total_amount=Decimal("0.00"),
            shipping_address=payload.shipping_address,
            notes=payload.notes,
        )
        db.add(order)
        db.flush()

        total_amount = Decimal("0.00")
        for product_id in sorted_product_ids:
            product = products_by_id[product_id]
            qty = quantities_by_product[product_id]
            unit_price = Decimal(product.unit_price)
            subtotal = (unit_price * qty).quantize(Decimal("0.01"))
            total_amount += subtotal

            db.add(
                OrderItem(
                    order_id=order.id,
                    product_id=product.id,
                    quantity=qty,
                    unit_price=unit_price,
                    subtotal=subtotal,
                )
            )
            apply_stock_change(
                db,
                product_id=product.id,
                quantity_change=-qty,
                movement_type=MovementType.SALE,
                reference_id=order.order_number,
                notes=f"Order {order.order_number} placed",
                actor_id=customer.id,
                lock_product=False,
            )

        order.total_amount = total_amount
        db.commit()
        db.refresh(order)
        return order
    except Exception:
        db.rollback()
        raise


def get_order(db: Session, order_id: int, actor: User) -> Order:
    """Retrieve a single order, enforcing ownership for customers."""
    order = db.get(Order, order_id)
    if order is None:
        raise NotFoundError(f"Order {order_id} not found")
    if not _is_privileged(actor) and order.customer_id != actor.id:
        raise ForbiddenError("You do not have access to this order")
    return order


def list_orders(
    db: Session,
    actor: User,
    *,
    status: OrderStatus | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[Order], int]:
    """List orders scoped by role (all for staff/admin, own orders for customers)."""
    filters = []
    if not _is_privileged(actor):
        filters.append(Order.customer_id == actor.id)
    if status is not None:
        filters.append(Order.status == status)

    total = db.scalar(select(func.count()).select_from(Order).where(*filters)) or 0
    items = list(
        db.scalars(
            select(Order)
            .where(*filters)
            .order_by(Order.id.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )
    return items, total


def update_order_status(
    db: Session,
    order_id: int,
    payload: OrderStatusUpdate,
    actor: User,
) -> Order:
    """Transition order status and restore stock if cancelled."""
    order = db.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if order is None:
        raise NotFoundError(f"Order {order_id} not found")

    if not _is_privileged(actor):
        if order.customer_id != actor.id:
            raise ForbiddenError("You do not have access to this order")
        if payload.status != OrderStatus.CANCELLED or order.status != OrderStatus.PENDING:
            raise ForbiddenError("Customers can only cancel their own pending orders")

    if payload.status == order.status:
        raise BadRequestError(f"Order is already '{order.status.value}'")

    allowed = ALLOWED_TRANSITIONS[order.status]
    if payload.status not in allowed:
        raise BadRequestError(
            f"Cannot transition order from '{order.status.value}' to '{payload.status.value}'"
        )

    try:
        order.status = payload.status
        if payload.notes is not None:
            order.notes = payload.notes

        if payload.status == OrderStatus.CANCELLED:
            for item in sorted(order.items, key=lambda line: line.product_id):
                apply_stock_change(
                    db,
                    product_id=item.product_id,
                    quantity_change=item.quantity,
                    movement_type=MovementType.CANCELLATION,
                    reference_id=order.order_number,
                    notes=f"Order {order.order_number} cancelled",
                    actor_id=actor.id,
                    lock_product=True,
                )

        db.commit()
        db.refresh(order)
        return order
    except Exception:
        db.rollback()
        raise
