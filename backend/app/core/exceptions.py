"""Domain exceptions and FastAPI exception handlers."""

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse


class StockFlowError(Exception):
    """Base domain exception."""

    status_code: int = 400

    def __init__(self, message: str, status_code: int | None = None) -> None:
        self.message = message
        if status_code is not None:
            self.status_code = status_code
        super().__init__(message)


class NotFoundError(StockFlowError):
    """Raised when a requested resource does not exist."""

    status_code = 404


class ConflictError(StockFlowError):
    """Raised on uniqueness or state conflict."""

    status_code = 409


class InsufficientStockError(ConflictError):
    """Raised when stock is insufficient to fulfill a request."""


class BadRequestError(StockFlowError):
    """Raised when a business rule validation fails."""

    status_code = 400


class UnauthorizedError(StockFlowError):
    """Raised on authentication failure."""

    status_code = 401


class ForbiddenError(StockFlowError):
    """Raised when the authenticated user lacks permission."""

    status_code = 403


def register_exception_handlers(app: FastAPI) -> None:
    """Register domain exception handlers on the FastAPI app."""

    @app.exception_handler(StockFlowError)
    async def stockflow_exception_handler(
        request: Request, exc: StockFlowError
    ) -> JSONResponse:
        headers = {"WWW-Authenticate": "Bearer"} if exc.status_code == 401 else None
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.message},
            headers=headers,
        )
