"""Category Pydantic schemas."""

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

CategoryName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class CategoryCreate(BaseModel):
    """Payload to create a category."""

    name: CategoryName
    description: str | None = Field(default=None, max_length=1000)


class CategoryUpdate(BaseModel):
    """Payload to update a category."""

    name: CategoryName | None = None
    description: str | None = Field(default=None, max_length=1000)


class CategoryRead(BaseModel):
    """Serialized category representation."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None
    created_at: datetime
    updated_at: datetime
