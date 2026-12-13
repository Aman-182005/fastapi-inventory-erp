"""Tests for order creation, atomic stock deduction, RBAC, and cancellation."""

from fastapi.testclient import TestClient

from app.models.user import User


def _seed_product(
    client: TestClient,
    staff_headers: dict[str, str],
    sku: str,
    name: str,
    price: str,
    stock: int,
    is_active: bool = True,
) -> dict:
    res = client.post(
        "/api/v1/products",
        json={
            "sku": sku,
            "name": name,
            "unit_price": price,
            "stock_quantity": stock,
            "reorder_level": 2,
            "is_active": is_active,
        },
        headers=staff_headers,
    )
    assert res.status_code == 201
    return res.json()


def test_order_creation_deducts_stock_and_merges_duplicates(
    client: TestClient,
    staff_user: User,
    customer_user: User,
    auth_headers,
) -> None:
    staff_h = auth_headers(staff_user)
    cust_h = auth_headers(customer_user)

    p1 = _seed_product(client, staff_h, "SKU-1", "USB-C Hub", "25.00", 10)
    p2 = _seed_product(client, staff_h, "SKU-2", "HDMI Cable", "10.00", 5)

    # Include duplicate product_id for p1 -> should merge to qty=3
    order_res = client.post(
        "/api/v1/orders",
        json={
            "shipping_address": "123 Main St",
            "items": [
                {"product_id": p1["id"], "quantity": 2},
                {"product_id": p2["id"], "quantity": 4},
                {"product_id": p1["id"], "quantity": 1},
            ],
        },
        headers=cust_h,
    )
    assert order_res.status_code == 201
    order = order_res.json()
    assert order["status"] == "pending"
    assert order["total_amount"] == "115.00"
    assert len(order["items"]) == 2

    # Stock updated accurately
    assert client.get(f"/api/v1/products/{p1['id']}").json()["stock_quantity"] == 7
    assert client.get(f"/api/v1/products/{p2['id']}").json()["stock_quantity"] == 1


def test_order_rolls_back_atomically_on_insufficient_stock(
    client: TestClient,
    staff_user: User,
    customer_user: User,
    auth_headers,
) -> None:
    staff_h = auth_headers(staff_user)
    cust_h = auth_headers(customer_user)

    p1 = _seed_product(client, staff_h, "SKU-A", "Mouse", "30.00", 10)
    p2 = _seed_product(client, staff_h, "SKU-B", "Webcam", "80.00", 1)

    fail_res = client.post(
        "/api/v1/orders",
        json={
            "items": [
                {"product_id": p1["id"], "quantity": 3},
                {"product_id": p2["id"], "quantity": 5},  # Insufficient!
            ]
        },
        headers=cust_h,
    )
    assert fail_res.status_code == 409

    # p1 stock must remain untouched (10)
    assert client.get(f"/api/v1/products/{p1['id']}").json()["stock_quantity"] == 10
    assert client.get(f"/api/v1/products/{p2['id']}").json()["stock_quantity"] == 1


def test_inactive_product_cannot_be_ordered(
    client: TestClient,
    staff_user: User,
    customer_user: User,
    auth_headers,
) -> None:
    p = _seed_product(
        client, auth_headers(staff_user), "SKU-OLD", "Discontinued", "15.00", 10, is_active=False
    )
    res = client.post(
        "/api/v1/orders",
        json={"items": [{"product_id": p["id"], "quantity": 1}]},
        headers=auth_headers(customer_user),
    )
    assert res.status_code == 400


def test_order_lifecycle_permissions_and_cancellation_restores_stock(
    client: TestClient,
    staff_user: User,
    customer_user: User,
    other_customer: User,
    auth_headers,
) -> None:
    staff_h = auth_headers(staff_user)
    cust_h = auth_headers(customer_user)
    other_h = auth_headers(other_customer)

    p = _seed_product(client, staff_h, "SKU-MON", "Monitor", "200.00", 6)

    order_res = client.post(
        "/api/v1/orders",
        json={"items": [{"product_id": p["id"], "quantity": 2}]},
        headers=cust_h,
    )
    order_id = order_res.json()["id"]
    assert client.get(f"/api/v1/products/{p['id']}").json()["stock_quantity"] == 4

    # Other customer cannot view or cancel this order
    assert client.get(f"/api/v1/orders/{order_id}", headers=other_h).status_code == 403
    assert (
        client.patch(
            f"/api/v1/orders/{order_id}/status",
            json={"status": "cancelled"},
            headers=other_h,
        ).status_code
        == 403
    )

    # Customer cannot confirm their own order
    assert (
        client.patch(
            f"/api/v1/orders/{order_id}/status",
            json={"status": "confirmed"},
            headers=cust_h,
        ).status_code
        == 403
    )

    # Staff confirms order, then cancels it -> stock restored back to 6
    confirm_res = client.patch(
        f"/api/v1/orders/{order_id}/status",
        json={"status": "confirmed"},
        headers=staff_h,
    )
    assert confirm_res.status_code == 200
    assert confirm_res.json()["status"] == "confirmed"

    cancel_res = client.patch(
        f"/api/v1/orders/{order_id}/status",
        json={"status": "cancelled", "notes": "Customer requested cancellation"},
        headers=staff_h,
    )
    assert cancel_res.status_code == 200
    assert cancel_res.json()["status"] == "cancelled"
    assert client.get(f"/api/v1/products/{p['id']}").json()["stock_quantity"] == 6

    # Further transition from cancelled fails (prevents duplicate stock restoration)
    bad_transition = client.patch(
        f"/api/v1/orders/{order_id}/status",
        json={"status": "shipped"},
        headers=staff_h,
    )
    assert bad_transition.status_code == 400

    # Cancelling an already-cancelled order fails and does not duplicate stock restoration
    dup_cancel = client.patch(
        f"/api/v1/orders/{order_id}/status",
        json={"status": "cancelled"},
        headers=staff_h,
    )
    assert dup_cancel.status_code == 400
    assert client.get(f"/api/v1/products/{p['id']}").json()["stock_quantity"] == 6


def test_full_order_fulfillment_and_customer_pending_cancellation(
    client: TestClient,
    staff_user: User,
    customer_user: User,
    other_customer: User,
    auth_headers,
) -> None:
    staff_h = auth_headers(staff_user)
    cust_h = auth_headers(customer_user)
    other_h = auth_headers(other_customer)

    p = _seed_product(client, staff_h, "SKU-DESK", "Standing Desk", "350.00", 5)

    # Order 1: fulfilled through pending -> confirmed -> shipped -> delivered
    o1 = client.post(
        "/api/v1/orders",
        json={"items": [{"product_id": p["id"], "quantity": 1}]},
        headers=cust_h,
    ).json()
    for next_status in ("confirmed", "shipped", "delivered"):
        res = client.patch(
            f"/api/v1/orders/{o1['id']}/status",
            json={"status": next_status},
            headers=staff_h,
        )
        assert res.status_code == 200
        assert res.json()["status"] == next_status

    # Delivered order cannot be cancelled
    assert (
        client.patch(
            f"/api/v1/orders/{o1['id']}/status",
            json={"status": "cancelled"},
            headers=staff_h,
        ).status_code
        == 400
    )

    # Order 2 by other_customer: customer sees only own order; cancels while pending
    o2 = client.post(
        "/api/v1/orders",
        json={"items": [{"product_id": p["id"], "quantity": 2}]},
        headers=other_h,
    ).json()
    assert client.get("/api/v1/orders", headers=other_h).json()["total"] == 1
    assert client.get("/api/v1/orders", headers=staff_h).json()["total"] == 2

    cancel_own = client.patch(
        f"/api/v1/orders/{o2['id']}/status",
        json={"status": "cancelled"},
        headers=other_h,
    )
    assert cancel_own.status_code == 200
    assert cancel_own.json()["status"] == "cancelled"
    assert client.get(f"/api/v1/products/{p['id']}").json()["stock_quantity"] == 4
