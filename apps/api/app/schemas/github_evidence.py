from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, HttpUrl


class GitHubEvidenceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    # 与 MCP Server 的参数规则一致：只接收名称，不接收任意 URL。
    owner: str = Field(pattern=r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$")
    repo: str = Field(pattern=r"^[A-Za-z0-9_.-]{1,100}$")
    commit_limit: Annotated[int, Field(strict=True, ge=1, le=10)] = 3


class GitHubToolRead(BaseModel):
    name: str
    description: str
    input_schema: dict


class GitHubToolsResponse(BaseModel):
    transport: Literal["stdio"] = "stdio"
    tools: list[GitHubToolRead]


class GitHubRepositoryRead(BaseModel):
    full_name: str
    description: str | None
    language: str | None
    default_branch: str
    archived: bool
    updated_at: datetime
    source_url: HttpUrl
    scope: Literal["public_repository_metadata"]


class GitHubReadmeRead(BaseModel):
    path: str
    blob_sha: str
    text: str = Field(max_length=20_000)
    truncated: bool
    total_chars: int = Field(ge=0)
    source_url: HttpUrl
    scope: Literal["repository_readme_description"]
    notice: str


class GitHubCommitRead(BaseModel):
    sha: str
    message: str
    author_name: str | None
    authored_at: datetime | None
    source_url: HttpUrl


class GitHubCommitsRead(BaseModel):
    items: list[GitHubCommitRead] = Field(max_length=10)
    scope: Literal["recent_repository_commits"]
    notice: str


class GitHubEvidenceResponse(BaseModel):
    owner: str
    repo: str
    fetched_at: datetime
    repository: GitHubRepositoryRead
    readme: GitHubReadmeRead
    commits: GitHubCommitsRead
    scope: Literal["public_repository_content"] = "public_repository_content"
    notice: str = (
        "本次只通过 MCP 读取公开仓库信息、README 和最近提交，不调用语言模型。"
        "资料未入库，也不自动改变匹配报告。仓库描述和提交记录不等于经过验证的个人贡献。"
    )
