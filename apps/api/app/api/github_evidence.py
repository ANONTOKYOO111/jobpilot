from fastapi import APIRouter, HTTPException

from app.schemas.github_evidence import (
    GitHubEvidenceRequest,
    GitHubEvidenceResponse,
    GitHubToolsResponse,
)
from app.services.github_mcp_client import (
    GitHubMcpError,
    fetch_github_evidence,
    list_github_tools,
)


router = APIRouter(prefix="/api/github", tags=["github-mcp"])


@router.get("/tools", response_model=GitHubToolsResponse)
async def get_tools() -> GitHubToolsResponse:
    """通过真实 MCP 连接发现工具，不调用 GitHub 或语言模型。"""
    try:
        return await list_github_tools()
    except GitHubMcpError as error:
        raise HTTPException(status_code=error.status_code, detail=str(error)) from None


@router.post("/evidence", response_model=GitHubEvidenceResponse)
async def get_repository_evidence(payload: GitHubEvidenceRequest) -> GitHubEvidenceResponse:
    """读取公开仓库的三类资料；尚不写入数据库或修改报告。"""
    try:
        return await fetch_github_evidence(payload)
    except GitHubMcpError as error:
        raise HTTPException(status_code=error.status_code, detail=str(error)) from None
