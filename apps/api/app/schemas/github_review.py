import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, HttpUrl

from app.schemas.job_requirement import JobRequirementRead
from app.schemas.rag_answer import ModelCitation


class ModelGitHubReview(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    status: Literal["documented", "insufficient_evidence"]
    reason: str = Field(min_length=1, max_length=2000)
    suggestion: str = Field(min_length=1, max_length=1000)
    citations: list[ModelCitation] = Field(max_length=5)


class GitHubReviewSource(BaseModel):
    source_index: int
    source_kind: Literal["readme", "commit_message"]
    source_url: HttpUrl
    quote: str
    readme_blob_sha: str | None = None
    commit_sha: str | None = None


class GitHubReviewRead(BaseModel):
    report_id: uuid.UUID
    snapshot_id: uuid.UUID
    requirement: JobRequirementRead
    status: Literal["documented", "insufficient_evidence"]
    reason: str
    suggestion: str
    sources: list[GitHubReviewSource]
    created_at: datetime
    scope: Literal["repository_content"] = "repository_content"
    notice: str = (
        "仅核对关联快照中保存的仓库描述，不验证代码是否正确、功能是否实现或候选人的个人贡献。"
        "README 可能截断，最近提交也不是完整历史；未检索到描述不等于不具备能力。"
        "此结果是项目资料补充核对，不改变原有基于上传文档的匹配判断。"
    )


class GitHubReviewListResponse(BaseModel):
    report_id: uuid.UUID
    items: list[GitHubReviewRead]
