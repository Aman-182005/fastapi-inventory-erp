"""Shared pytest fixtures for StockFlow API tests."""

from collections.abc import Callable, Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import create_access_token, hash_password
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models.user import User, UserRole

TEST_DATABASE_URL = "sqlite://"

engine = create_engine(
    TEST_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)


@event.listens_for(engine, "connect")
def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


TestingSessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
    class_=Session,
)


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    """Create a fresh database schema per test and yield a session."""
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    """Return a FastAPI TestClient wired to the isolated test database."""

    def _override_get_db() -> Generator[Session, None, None]:
        session = TestingSessionLocal()
        try:
            yield session
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def _create_user(db: Session, email: str, full_name: str, role: UserRole) -> User:
    user = User(
        email=email,
        full_name=full_name,
        hashed_password=hash_password("Password123!"),
        role=role,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@pytest.fixture()
def admin_user(db_session: Session) -> User:
    return _create_user(db_session, "admin@stockflow.test", "Admin User", UserRole.ADMIN)


@pytest.fixture()
def staff_user(db_session: Session) -> User:
    return _create_user(db_session, "staff@stockflow.test", "Staff User", UserRole.STAFF)


@pytest.fixture()
def customer_user(db_session: Session) -> User:
    return _create_user(db_session, "customer@stockflow.test", "Customer One", UserRole.CUSTOMER)


@pytest.fixture()
def other_customer(db_session: Session) -> User:
    return _create_user(db_session, "other@stockflow.test", "Customer Two", UserRole.CUSTOMER)


@pytest.fixture()
def auth_headers() -> Callable[[User], dict[str, str]]:
    """Build Authorization headers for a given test user."""

    def _build(user: User) -> dict[str, str]:
        token = create_access_token(subject=user.id, role=user.role.value)
        return {"Authorization": f"Bearer {token}"}

    return _build
