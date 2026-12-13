"""Authentication and user management service."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.exceptions import BadRequestError, ConflictError, NotFoundError, UnauthorizedError
from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import User, UserRole
from app.schemas.user import Token, UserCreate, UserRoleUpdate


def register_user(
    db: Session,
    payload: UserCreate,
    role: UserRole = UserRole.CUSTOMER,
) -> User:
    """Register a new user account with a hashed password."""
    normalized_email = payload.email.strip().lower()
    existing = db.scalar(select(User).where(User.email == normalized_email))
    if existing is not None:
        raise ConflictError(f"User with email '{normalized_email}' already exists")

    user = User(
        email=normalized_email,
        full_name=payload.full_name.strip(),
        hashed_password=hash_password(payload.password),
        role=role,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def authenticate_user(db: Session, email: str, password: str) -> Token:
    """Verify credentials and issue a JWT access token."""
    normalized_email = email.strip().lower()
    user = db.scalar(select(User).where(User.email == normalized_email))
    if user is None or not verify_password(password, user.hashed_password):
        raise UnauthorizedError("Incorrect email or password")
    if not user.is_active:
        raise UnauthorizedError("User account is inactive")

    token = create_access_token(subject=user.id, role=user.role.value)
    return Token(access_token=token)


def get_user_by_id(db: Session, user_id: int) -> User:
    """Fetch a user by ID or raise NotFoundError."""
    user = db.get(User, user_id)
    if user is None:
        raise NotFoundError(f"User {user_id} not found")
    return user


def list_users(db: Session, limit: int = 20, offset: int = 0) -> tuple[list[User], int]:
    """Return a paginated list of users and total count."""
    total = db.scalar(select(func.count()).select_from(User)) or 0
    items = list(
        db.scalars(select(User).order_by(User.id).limit(limit).offset(offset)).all()
    )
    return items, total


def update_user(
    db: Session,
    user_id: int,
    payload: UserRoleUpdate,
    actor_id: int | None = None,
) -> User:
    """Update a user's role or active status."""
    user = get_user_by_id(db, user_id)
    if actor_id is not None and user.id == actor_id:
        if payload.is_active is False:
            raise BadRequestError("Administrators cannot deactivate their own account")
        if payload.role is not None and payload.role != UserRole.ADMIN:
            raise BadRequestError("Administrators cannot demote their own account")

    if payload.role is not None:
        user.role = payload.role
    if payload.is_active is not None:
        user.is_active = payload.is_active
    db.commit()
    db.refresh(user)
    return user
