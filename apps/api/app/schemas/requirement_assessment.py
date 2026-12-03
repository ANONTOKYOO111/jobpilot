import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.job_requirement import JobRequirementRead
from app.schemas.rag_answer import AnswerSource, ModelCitation


AssessmentStatus = Literal[
    "supported",
    "conflict",
    "insufficient_evidence",
]


class ModelAssessment(BaseModel):
    """DeepSeek 返回的判断，不允许添加额外字段。"""

    model_config = ConfigDict(extra="forbid", strict=True)

    status: AssessmentStatus
    reason: str = Field(min_length=1, max_length=2000)
    suggestion: str = Field(min_length=1, max_length=1000)
    citations: list[ModelCitation] = Field(max_length=5)


class RequirementAssessmentResponse(BaseModel):
    job_id: uuid.UUID
    document_id: uuid.UUID
    requirement: JobRequirementRead
    status: AssessmentStatus
    reason: str
    suggestion: str
    sources: list[AnswerSource]

    # 明确判断范围，避免把文档描述当作经过核实的个人经历。
    scope: Literal["document_content"] = "document_content"
    notice: str = (
        "判断仅依据所选资料的描述，不验证经历真实性；"
        "合成测试资料中的结论仅用于案例验证。"
    )