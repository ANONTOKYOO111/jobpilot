import uuid
from typing import Literal

from pydantic import BaseModel


class JobRequirementRead(BaseModel):
    id: str
    category: Literal["core", "bonus"]
    description: str


class JobRequirementsResponse(BaseModel):
    job_id: uuid.UUID
    title: str
    requirements: list[JobRequirementRead]