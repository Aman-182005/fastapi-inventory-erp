"""Tests for categories, products, and inventory stock movements."""

from fastapi.testclient import TestClient

from app.models.user import User


def test_category_crud_and_permissions(
    client: TestClient,
    staff_user: User,
    customer_user: User,
    auth_headers,
) -> None:
    # Customers cannot create categories
    forbidden = client.post(
        "/api/v1/categories",
        json={"name": "Electronics"},
        headers=auth_headers(customer_user),
    )
    assert forbidden.status_code == 403

    # Staff can create, list, update, and delete
    create_res = client.post(
        "/api/v1/categories",
        json={"name": "Electronics", "description": "Devices and cables"},
        headers=auth_headers(staff_user),
    )
    assert create_res.status_code == 201
    cat_id = create_res.json()["id"]

    # Case-insensitive duplicate rejected
    dup_res = client.post(
        "/api/v1/categories",
        json={"name": "electronics"},
        headers=auth_headers(staff_user),
    )
    assert dup_res.status_code == 409

    list_res = client.get("/api/v1/categories")
    assert list_res.status_code == 200
    assert list_res.json()["total"] == 1

    update_res = client.patch(
        f"/api/v1/categories/{cat_id}",
        json={"description": "Updated description"},
        headers=auth_headers(staff_user),
    )
    assert update_res.status_code == 200
    assert update_res.json()["description"] == "Updated description"

    del_res = client.delete(
        f"/api/v1/categories/{cat_id}",
        headers=auth_headers(staff_user),
    )
    assert del_res.status_code == 204


def test_product_catalog_and_inventory_ledger(
    client: TestClient,
    staff_user: User,
    customer_user: User,
    auth_headers,
) -> None:
    headers = auth_headers(staff_user)
    cat_res = client.post(
        "/api/v1/categories",
        json={"name": "Peripherals"},
        headers=headers,
    )
    cat_id = cat_res.json()["id"]

    # Create product with opening stock -> logs a RESTOCK movement
    prod_res = client.post(
        "/api/v1/products",
        json={
            "sku": "kb-mech-01",
            "name": "Mechanical Keyboard",
            "unit_price": "99.50",
            "stock_quantity": 5,
            "reorder_level": 10,
            "category_id": cat_id,
        },
        headers=headers,
    )
    assert prod_res.status_code == 201
    product = prod_res.json()
    assert product["sku"] == "KB-MECH-01"
    assert product["stock_quantity"] == 5
    assert product["is_low_stock"] is True

    # Low-stock filter finds it
    low_res = client.get("/api/v1/products", params={"low_stock_only": True})
    assert low_res.status_code == 200
    assert low_res.json()["total"] == 1

    # Restock 15 units -> stock becomes 20, no longer low stock
    restock_res = client.post(
        "/api/v1/inventory/movements",
        json={
            "product_id": product["id"],
            "movement_type": "restock",
            "quantity_change": 15,
            "notes": "Supplier shipment #42",
        },
        headers=headers,
    )
    assert restock_res.status_code == 201
    movement = restock_res.json()
    assert movement["stock_before"] == 5
    assert movement["stock_after"] == 20

    # Adjustment reducing below 0 fails with 409
    over_deduct = client.post(
        "/api/v1/inventory/movements",
        json={
            "product_id": product["id"],
            "movement_type": "adjustment",
            "quantity_change": -25,
            "notes": "Damaged units",
        },
        headers=headers,
    )
    assert over_deduct.status_code == 409

    # Customer cannot view or record inventory movements
    assert (
        client.get(
            "/api/v1/inventory/movements",
            headers=auth_headers(customer_user),
        ).status_code
        == 403
    )

    # Staff can inspect movement ledger (2 entries: opening restock + shipment)
    ledger_res = client.get(
        "/api/v1/inventory/movements",
        params={"product_id": product["id"]},
        headers=headers,
    )
    assert ledger_res.status_code == 200
    assert ledger_res.json()["total"] == 2

    # Deleting product with stock history is rejected (409)
    del_res = client.delete(f"/api/v1/products/{product['id']}", headers=headers)
    assert del_res.status_code == 409


def test_product_search_pagination_update_and_delete_unreferenced(
    client: TestClient,
    staff_user: User,
    auth_headers,
) -> None:
    headers = auth_headers(staff_user)
    cat_a = client.post("/api/v1/categories", json={"name": "Audio"}, headers=headers).json()
    cat_b = client.post("/api/v1/categories", json={"name": "Video"}, headers=headers).json()

    # Retrieve single category & missing category
    assert client.get(f"/api/v1/categories/{cat_a['id']}").status_code == 200
    assert client.get("/api/v1/categories/99999").status_code == 404

    # Blank category name rejected with 422
    assert (
        client.post("/api/v1/categories", json={"name": "   "}, headers=headers).status_code == 422
    )

    p1 = client.post(
        "/api/v1/products",
        json={
            "sku": "MIC-01",
            "name": "Studio Microphone",
            "unit_price": "120.00",
            "stock_quantity": 0,
            "reorder_level": 5,
            "category_id": cat_a["id"],
        },
        headers=headers,
    ).json()
    p2 = client.post(
        "/api/v1/products",
        json={
            "sku": "CAM-01",
            "name": "4K Camera",
            "unit_price": "450.00",
            "stock_quantity": 12,
            "reorder_level": 3,
            "category_id": cat_b["id"],
        },
        headers=headers,
    ).json()

    # Search, category filter, and pagination
    assert client.get("/api/v1/products", params={"search": "studio"}).json()["total"] == 1
    assert client.get("/api/v1/products", params={"category_id": cat_b["id"]}).json()["total"] == 1
    page_1 = client.get("/api/v1/products", params={"limit": 1, "offset": 0}).json()
    page_2 = client.get("/api/v1/products", params={"limit": 1, "offset": 1}).json()
    assert page_1["total"] == 2
    assert len(page_1["items"]) == 1
    assert page_1["items"][0]["id"] != page_2["items"][0]["id"]

    # Explicit null on non-nullable ProductUpdate fields should not 500
    patch_res = client.patch(
        f"/api/v1/products/{p1['id']}",
        json={"unit_price": None, "name": "Pro Studio Microphone"},
        headers=headers,
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["name"] == "Pro Studio Microphone"
    assert patch_res.json()["unit_price"] == "120.00"

    # Duplicate SKU rejected
    assert (
        client.patch(
            f"/api/v1/products/{p1['id']}",
            json={"sku": p2["sku"]},
            headers=headers,
        ).status_code
        == 409
    )

    # Unreferenced product (0 stock, 0 movements, 0 orders) can be deleted
    assert client.delete(f"/api/v1/products/{p1['id']}", headers=headers).status_code == 204
    assert client.get(f"/api/v1/products/{p1['id']}").status_code == 404


def test_inventory_movement_validation_and_returns(
    client: TestClient,
    staff_user: User,
    auth_headers,
) -> None:
    headers = auth_headers(staff_user)
    prod = client.post(
        "/api/v1/products",
        json={"sku": "CBL-01", "name": "Patch Cable", "unit_price": "9.99", "stock_quantity": 10},
        headers=headers,
    ).json()

    # Zero quantity_change rejected
    assert (
        client.post(
            "/api/v1/inventory/movements",
            json={"product_id": prod["id"], "movement_type": "adjustment", "quantity_change": 0},
            headers=headers,
        ).status_code
        == 422
    )
    # Negative restock rejected
    assert (
        client.post(
            "/api/v1/inventory/movements",
            json={"product_id": prod["id"], "movement_type": "restock", "quantity_change": -2},
            headers=headers,
        ).status_code
        == 422
    )
    # Positive sale rejected
    assert (
        client.post(
            "/api/v1/inventory/movements",
            json={"product_id": prod["id"], "movement_type": "sale", "quantity_change": 2},
            headers=headers,
        ).status_code
        == 422
    )
    # Return adds stock and is filterable by movement_type
    ret_res = client.post(
        "/api/v1/inventory/movements",
        json={"product_id": prod["id"], "movement_type": "return", "quantity_change": 3},
        headers=headers,
    )
    assert ret_res.status_code == 201
    assert ret_res.json()["stock_after"] == 13
    filtered = client.get(
        "/api/v1/inventory/movements",
        params={"movement_type": "return"},
        headers=headers,
    ).json()
    assert filtered["total"] == 1
