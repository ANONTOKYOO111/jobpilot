import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.schemas.github_evidence import GitHubEvidenceResponse


class GitHubSnapshotSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    owner: str
    repo: str
    full_name: str
    commit_limit: int
    commit_count: int
    readme_blob_sha: str
    readme_truncated: bool
    fetched_at: datetime
    created_at: datetime


class GitHubSnapshotRead(GitHubSnapshotSummary):
    evidence: GitHubEvidenceResponse


class GitHubSnapshotSaveResponse(BaseModel):
    # reused=True 表示内容相同，返回的是之前的快照及其原始读取时间。
    reused: bool
    snapshot: GitHubSnapshotRead


class GitHubSnapshotListResponse(BaseModel):
    items: list[GitHubSnapshotSummary]
    total: int
    offset: int
    limit: int
