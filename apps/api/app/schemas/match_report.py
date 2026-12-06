import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.schemas.job_requirement import JobRequirementRead
from app.schemas.requirement_assessment import (
    RequirementAssessmentResponse,
)


class MatchReportCreate(BaseModel):
    job_id: uuid.UUID
    document_id: uuid.UUID


class MatchReportRead(BaseModel):
    id: uuid.UUID
    job_id: uuid.UUID
    document_id: uuid.UUID
    job_title: str
    document_name: str

    status: Literal[
        "pending",
        "in_progress",
        "completed",
    ]

    requirements: list[JobRequirementRead]
    results: list[RequirementAssessmentResponse]
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class MatchReportSummary(BaseModel):
    """列表只返回摘要，不携带完整分析和引用原文。"""

    id: uuid.UUID
    job_id: uuid.UUID
    document_id: uuid.UUID
    job_title: str
    document_name: str

    status: Literal[
        "pending",
        "in_progress",
        "completed",
    ]

    total_requirements: int
    completed_requirements: int
    created_at: datetime


class MatchReportListResponse(BaseModel):
    items: list[MatchReportSummary]
    total: int
    offset: int
    limit: int