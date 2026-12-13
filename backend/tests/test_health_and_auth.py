"""Tests for health check, authentication, and user RBAC endpoints."""

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.exceptions import ConflictError
from app.core.security import create_access_token
from app.create_admin import create_or_promote_admin
from app.models.user import User, UserRole
from tests.conftest import TestingSessionLocal


def test_health_check(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_register_and_login_flow(client: TestClient) -> None:
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "Alice@Example.com",
            "full_name": "Alice Smith",
            "password": "StrongPassword123",
        },
    )
    assert reg_res.status_code == 201
    user_data = reg_res.json()
    assert user_data["email"] == "alice@example.com"
    assert user_data["role"] == "customer"
    assert "hashed_password" not in user_data

    # Duplicate email fails with 409
    dup_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "alice@example.com",
            "full_name": "Alice Duplicate",
            "password": "StrongPassword123",
        },
    )
    assert dup_res.status_code == 409

    # JSON login
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "alice@example.com", "password": "StrongPassword123"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]

    # OAuth2 form login
    oauth_res = client.post(
        "/api/v1/auth/token",
        data={"username": "alice@example.com", "password": "StrongPassword123"},
    )
    assert oauth_res.status_code == 200
    assert "access_token" in oauth_res.json()

    # Wrong password rejected
    bad_res = client.post(
        "/api/v1/auth/login",
        json={"email": "alice@example.com", "password": "wrongpassword"},
    )
    assert bad_res.status_code == 401

    # /me returns current user
    me_res = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_res.status_code == 200
    assert me_res.json()["email"] == "alice@example.com"


def test_admin_user_management_rbac(
    client: TestClient,
    admin_user: User,
    staff_user: User,
    customer_user: User,
    auth_headers,
) -> None:
    # Staff and customer cannot list users
    assert client.get("/api/v1/auth/users", headers=auth_headers(staff_user)).status_code == 403
    assert client.get("/api/v1/auth/users", headers=auth_headers(customer_user)).status_code == 403

    # Admin can list users and promote customer to staff
    list_res = client.get("/api/v1/auth/users", headers=auth_headers(admin_user))
    assert list_res.status_code == 200
    assert list_res.json()["total"] == 3

    patch_res = client.patch(
        f"/api/v1/auth/users/{customer_user.id}",
        json={"role": "staff"},
        headers=auth_headers(admin_user),
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["role"] == "staff"

    # Admin can view single user details
    detail_res = client.get(
        f"/api/v1/auth/users/{customer_user.id}",
        headers=auth_headers(admin_user),
    )
    assert detail_res.status_code == 200
    assert detail_res.json()["email"] == customer_user.email

    # Admin cannot deactivate or demote self
    assert (
        client.patch(
            f"/api/v1/auth/users/{admin_user.id}",
            json={"is_active": False},
            headers=auth_headers(admin_user),
        ).status_code
        == 400
    )
    assert (
        client.patch(
            f"/api/v1/auth/users/{admin_user.id}",
            json={"role": "customer"},
            headers=auth_headers(admin_user),
        ).status_code
        == 400
    )


def test_jwt_expiration_invalid_tokens_and_user_deactivation(
    client: TestClient,
    admin_user: User,
    customer_user: User,
    auth_headers,
) -> None:
    # Unauthenticated request rejected
    assert client.get("/api/v1/auth/me").status_code == 401

    # Tampered/invalid JWT rejected
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": "Bearer not.a.jwt"}).status_code
        == 401
    )

    # Expired JWT rejected
    expired_token = create_access_token(
        subject=customer_user.id,
        role=customer_user.role.value,
        expires_delta=timedelta(minutes=-5),
    )
    assert (
        client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {expired_token}"},
        ).status_code
        == 401
    )

    # Deactivating user blocks both existing token and new login
    cust_headers = auth_headers(customer_user)
    deact_res = client.patch(
        f"/api/v1/auth/users/{customer_user.id}",
        json={"is_active": False},
        headers=auth_headers(admin_user),
    )
    assert deact_res.status_code == 200
    assert deact_res.json()["is_active"] is False

    assert client.get("/api/v1/auth/me", headers=cust_headers).status_code == 401
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": customer_user.email, "password": "Password123!"},
        ).status_code
        == 401
    )

    # Reactivating restores access
    react_res = client.patch(
        f"/api/v1/auth/users/{customer_user.id}",
        json={"is_active": True},
        headers=auth_headers(admin_user),
    )
    assert react_res.status_code == 200
    assert client.get("/api/v1/auth/me", headers=cust_headers).status_code == 200


def test_registration_and_login_validation_edge_cases(client: TestClient) -> None:
    # Invalid email format rejected with 422
    assert (
        client.post(
            "/api/v1/auth/register",
            json={"email": "invalid/email@bad", "full_name": "Test", "password": "Password123!"},
        ).status_code
        == 422
    )

    # Blank full_name rejected with 422
    assert (
        client.post(
            "/api/v1/auth/register",
            json={"email": "valid@example.com", "full_name": "   ", "password": "Password123!"},
        ).status_code
        == 422
    )

    # Password > 72 bytes rejected cleanly with 422 on register, 401 on login (no 500)
    long_pw = "A" * 80
    assert (
        client.post(
            "/api/v1/auth/register",
            json={"email": "longpw@example.com", "full_name": "Long Pw", "password": long_pw},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "longpw@example.com", "password": long_pw},
        ).status_code
        == 401
    )


def test_production_requires_strong_secret_key() -> None:
    with pytest.raises(ValueError, match="SECRET_KEY"):
        Settings(
            ENVIRONMENT="production",
            SECRET_KEY="change-me-in-production-use-a-long-random-secret-key",
        )

    with pytest.raises(ValueError, match="SECRET_KEY"):
        Settings(ENVIRONMENT="production", SECRET_KEY="too-short")

    prod_settings = Settings(
        ENVIRONMENT="production",
        SECRET_KEY="a-very-strong-random-secret-key-at-least-32-chars",
    )
    assert prod_settings.ENVIRONMENT == "production"


def test_create_or_promote_admin_helper(db_session, customer_user: User) -> None:
    created = create_or_promote_admin(
        email="bootstrap@stockflow.test",
        full_name="Bootstrap Admin",
        password="AdminPassword123!",
        session_factory=TestingSessionLocal,
    )
    assert created.role == UserRole.ADMIN

    with pytest.raises(ConflictError):
        create_or_promote_admin(
            email=customer_user.email,
            full_name=customer_user.full_name,
            password="Password123!",
            promote_existing=False,
            session_factory=TestingSessionLocal,
        )

    promoted = create_or_promote_admin(
        email=customer_user.email,
        full_name=customer_user.full_name,
        password="Password123!",
        promote_existing=True,
        session_factory=TestingSessionLocal,
    )
    assert promoted.role == UserRole.ADMIN
    assert promoted.is_active is True
