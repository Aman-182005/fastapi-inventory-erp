"""Authentication and user management routes."""

from fastapi import APIRouter, Depends, Query, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_admin
from app.db.session import get_db
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.user import LoginRequest, Token, UserCreate, UserRead, UserRoleUpdate
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post(
    "/register",
    response_model=UserRead,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new customer account",
)
def register(payload: UserCreate, db: Session = Depends(get_db)) -> User:
    return auth_service.register_user(db, payload)


@router.post("/login", response_model=Token, summary="Authenticate with JSON credentials")
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> Token:
    return auth_service.authenticate_user(db, payload.email, payload.password)


@router.post("/token", response_model=Token, summary="OAuth2 password token endpoint")
def login_oauth2(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
) -> Token:
    return auth_service.authenticate_user(db, form_data.username, form_data.password)


@router.get("/me", response_model=UserRead, summary="Get current authenticated user")
def read_current_user(current_user: User = Depends(get_current_user)) -> User:
    return current_user


@router.get(
    "/users",
    response_model=PaginatedResponse[UserRead],
    summary="List all users (admin only)",
)
def list_users(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> PaginatedResponse[UserRead]:
    items, total = auth_service.list_users(db, limit=limit, offset=offset)
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.get(
    "/users/{user_id}",
    response_model=UserRead,
    summary="Get user details by ID (admin only)",
)
def get_user(
    user_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> User:
    return auth_service.get_user_by_id(db, user_id)


@router.patch(
    "/users/{user_id}",
    response_model=UserRead,
    summary="Update a user's role or active status (admin only)",
)
def update_user(
    user_id: int,
    payload: UserRoleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
) -> User:
    return auth_service.update_user(db, user_id, payload, actor_id=current_user.id)
