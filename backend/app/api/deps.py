"""FastAPI authentication and authorization dependencies."""

from collections.abc import Callable

from fastapi import Depends
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import User, UserRole

_settings = get_settings()
oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{_settings.API_V1_PREFIX}/auth/token")


def get_current_user(
    db: Session = Depends(get_db),
    token: str = Depends(oauth2_scheme),
) -> User:
    """Resolve and validate the currently authenticated user from a Bearer JWT."""
    payload = decode_access_token(token)
    try:
        user_id = int(payload["sub"])
    except (ValueError, TypeError) as exc:
        raise UnauthorizedError("Invalid token subject") from exc

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError("Authenticated user not found or inactive")
    return user


def require_roles(*allowed_roles: UserRole) -> Callable[[User], User]:
    """Build a dependency enforcing that the current user has one of allowed_roles."""

    def _dependency(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise ForbiddenError("Insufficient permissions for this operation")
        return current_user

    return _dependency


require_staff_or_admin = require_roles(UserRole.ADMIN, UserRole.STAFF)
require_admin = require_roles(UserRole.ADMIN)
