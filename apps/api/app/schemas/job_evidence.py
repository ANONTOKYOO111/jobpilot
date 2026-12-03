import uuid

from pydantic import BaseModel, Field

from app.schemas.job_requirement import JobRequirementRead
from app.schemas.retrieval import SearchHit


class JobEvidenceRequest(BaseModel):
    document_id: uuid.UUID
    requirement_id: str = Field(min_length=1, max_length=100)
    top_k: int = Field(default=3, ge=1, le=5)


class JobEvidenceResponse(BaseModel):
    job_id: uuid.UUID
    document_id: uuid.UUID
    requirement: JobRequirementRead
    hits: list[SearchHit]