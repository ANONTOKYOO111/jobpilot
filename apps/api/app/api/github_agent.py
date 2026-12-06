from fastapi import APIRouter, HTTPException

from app.schemas.github_agent import GitHubAgentRequest, GitHubAgentResponse
from app.services.github_agent import run_github_agent
from app.services.github_mcp_client import GitHubMcpError


router = APIRouter(prefix="/api/github", tags=["github-agent"])


@router.post("/agent", response_model=GitHubAgentResponse)
async def ask_github_agent(payload: GitHubAgentRequest) -> GitHubAgentResponse:
    """由模型选择只读工具后回答问题；不保存快照、不修改匹配报告。"""
    try:
        return await run_github_agent(payload)
    except GitHubMcpError as error:
        raise HTTPException(status_code=error.status_code, detail=str(error)) from None
