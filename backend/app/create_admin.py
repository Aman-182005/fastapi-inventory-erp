"""CLI helper to create (or promote) an initial StockFlow administrator user.

Usage (from backend/):
    python -m app.create_admin --email admin@example.com --full-name "StockFlow Admin"
"""

from collections.abc import Callable
import argparse
import getpass
import sys

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError
from app.db.session import SessionLocal
from app.models.user import User, UserRole
from app.schemas.user import UserCreate
from app.services import auth_service


def create_or_promote_admin(
    *,
    email: str,
    full_name: str,
    password: str,
    promote_existing: bool = False,
    session_factory: Callable[[], Session] = SessionLocal,
) -> User:
    """Create a new admin account, or promote an existing user when promote_existing=True."""
    payload = UserCreate(email=email, full_name=full_name, password=password)
    db = session_factory()
    try:
        user = auth_service.register_user(db, payload, role=UserRole.ADMIN)
        print(f"Created admin user #{user.id}: {user.email}")
        return user
    except ConflictError:
        if not promote_existing:
            raise
        normalized = payload.email.strip().lower()
        existing = db.scalar(select(User).where(User.email == normalized))
        if existing is None:
            raise
        existing.role = UserRole.ADMIN
        existing.is_active = True
        db.commit()
        db.refresh(existing)
        print(f"Promoted existing user #{existing.id} ({existing.email}) to admin")
        return existing
    finally:
        db.close()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Create a StockFlow administrator account")
    parser.add_argument("--email", help="Administrator email address")
    parser.add_argument("--full-name", help="Administrator full name")
    parser.add_argument("--password", help="Administrator password (omit to enter interactively)")
    parser.add_argument(
        "--promote",
        action="store_true",
        help="Promote the user to admin if the email already exists",
    )
    args = parser.parse_args(argv)

    email = args.email or input("Admin email: ").strip()
    full_name = args.full_name or input("Full name: ").strip()
    password = args.password or getpass.getpass("Password (min 8 chars): ")

    try:
        create_or_promote_admin(
            email=email,
            full_name=full_name,
            password=password,
            promote_existing=args.promote,
        )
    except (ValidationError, ConflictError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
