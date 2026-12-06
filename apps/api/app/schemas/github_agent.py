from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, HttpUrl

from app.schemas.github_evidence import GitHubEvidenceRequest
from app.schemas.rag_answer import ModelCitation


class GitHubAgentRequest(GitHubEvidenceRequest):
    question: str = Field(min_length=2, max_length=1000)


class ModelAgentAnswer(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    answer: str = Field(min_length=1, max_length=4000)
    insufficient_evidence: bool
    citations: list[ModelCitation] = Field(max_length=5)


class GitHubAgentSource(BaseModel):
    source_index: int
    source_kind: Literal["repository_metadata", "readme", "commit_message"]
    label: str
    source_url: HttpUrl
    quote: str
    readme_blob_sha: str | None = None
    commit_sha: str | None = None


class GitHubAgentToolTrace(BaseModel):
    step: int
    tool_name: Literal["get_repository", "get_readme", "list_recent_commits"]
    arguments: dict
    status: Literal["success", "error", "reused"]
    message: str


class GitHubAgentResponse(BaseModel):
    owner: str
    repo: str
    question: str
    answer: str
    insufficient_evidence: bool
    sources: list[GitHubAgentSource]
    tool_calls: list[GitHubAgentToolTrace]
    model_rounds: int
    finished_at: datetime
    scope: Literal["live_repository_content"] = "live_repository_content"
    notice: str = (
        "本次由模型选择并调用公开仓库的只读工具；回答、工具记录与资料未保存为快照，也未修改匹配报告。"
        "README 与提交说明不能单独证明实现正确或候选人的个人贡献；检索片段与最近提交不是完整仓库审查。"
    )
