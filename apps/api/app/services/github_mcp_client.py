import asyncio
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta, timezone
import json
import logging
from pathlib import Path
import sys
from typing import TypeVar

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from pydantic import ValidationError

from app.schemas.github_evidence import (
    GitHubCommitsRead,
    GitHubEvidenceRequest,
    GitHubEvidenceResponse,
    GitHubReadmeRead,
    GitHubRepositoryRead,
    GitHubToolRead,
    GitHubToolsResponse,
)


logger = logging.getLogger(__name__)
REQUIRED_TOOLS = {"get_repository", "get_readme", "list_recent_commits"}
SERVER_PATH = Path(__file__).resolve().parents[4] / "mcp-servers" / "github-evidence" / "github_evidence_server.py"
T = TypeVar("T")


class GitHubMcpError(Exception):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


def find_known_error(error: Exception) -> GitHubMcpError | None:
    # MCP 使用任务组，内部异常可能包在 ExceptionGroup 中。
    if isinstance(error, GitHubMcpError):
        return error
    if isinstance(error, ExceptionGroup):
        for child in error.exceptions:
            known = find_known_error(child)
            if known is not None:
                return known
    return None


async def run_with_session(operation: Callable[[ClientSession], Awaitable[T]]) -> T:
    if not SERVER_PATH.is_file():
        raise GitHubMcpError("未找到本地 GitHub MCP Server，请检查文件位置", 503)
    parameters = StdioServerParameters(command=sys.executable, args=[str(SERVER_PATH)])
    try:
        # MVP 每次请求独立连接并自动关闭子进程；三次 GitHub 调用共用 65 秒总时限。
        async with asyncio.timeout(65):
            async with stdio_client(parameters) as (read, write):
                async with ClientSession(read, write, read_timeout_seconds=timedelta(seconds=20)) as session:
                    await session.initialize()
                    return await operation(session)
    except TimeoutError:
        raise GitHubMcpError("读取 GitHub 资料超时，请稍后重试", 504) from None
    except Exception as error:
        known = find_known_error(error)
        if known is not None:
            raise known from None
        # 不把任务组、堆栈或原始工具响应直接返回给前端。
        logger.warning("github_mcp_session_failed error_type=%s", type(error).__name__)
        raise GitHubMcpError("GitHub MCP 连接或工具响应异常，请检查后端日志与网络") from None


async def discover_tools(session: ClientSession) -> GitHubToolsResponse:
    result = await session.list_tools()
    tools = {tool.name: tool for tool in result.tools}
    if not REQUIRED_TOOLS.issubset(tools):
        raise GitHubMcpError("MCP Server 缺少所需工具，请检查服务器版本", 503)
    return GitHubToolsResponse(tools=[
        GitHubToolRead(name=name, description=tools[name].description or "", input_schema=tools[name].inputSchema)
        for name in sorted(REQUIRED_TOOLS)
    ])


async def list_github_tools() -> GitHubToolsResponse:
    return await run_with_session(discover_tools)


async def call_json_tool(session: ClientSession, name: str, arguments: dict) -> dict:
    # 只调用本项目固定的只读工具，不接收用户指定的命令或工具名称。
    result = await session.call_tool(name, arguments=arguments)
    if result.isError:
        raise GitHubMcpError(
            f"GitHub 工具 {name} 调用失败，请确认仓库公开、资料存在，或检查限流与网络"
        )
    if isinstance(result.structuredContent, dict):
        return result.structuredContent
    # 部分 MCP SDK 会把 dict 放在 TextContent 中；只接受单个完整 JSON 对象。
    # 后续仍由响应 schema 校验，不把任意文本当作有效工具结果。
    blocks = [block.text for block in getattr(result, "content", []) if getattr(block, "type", None) == "text"]
    if len(blocks) == 1 and len(blocks[0]) <= 2_000_000:
        try:
            parsed = json.loads(blocks[0])
        except (ValueError, TypeError):
            parsed = None
        if isinstance(parsed, dict):
            return parsed
    raise GitHubMcpError(f"GitHub 工具 {name} 未返回有效结构化数据")


async def fetch_github_evidence(payload: GitHubEvidenceRequest) -> GitHubEvidenceResponse:
    if payload.repo in {".", ".."}:
        raise GitHubMcpError("GitHub 仓库名无效", 422)

    async def collect(session: ClientSession) -> GitHubEvidenceResponse:
        await discover_tools(session)
        arguments = {"owner": payload.owner, "repo": payload.repo}
        # 依次读取，任何一步失败就明确报错，不返回看似完整的部分资料。
        try:
            repository = GitHubRepositoryRead.model_validate(
                await call_json_tool(session, "get_repository", arguments)
            )
            if repository.full_name.lower() != f"{payload.owner}/{payload.repo}".lower():
                raise GitHubMcpError("返回的仓库与请求不一致，请检查仓库是否更名")
            readme = GitHubReadmeRead.model_validate(
                await call_json_tool(session, "get_readme", arguments)
            )
            commits = GitHubCommitsRead.model_validate(
                await call_json_tool(session, "list_recent_commits", {**arguments, "limit": payload.commit_limit})
            )
            if len(commits.items) > payload.commit_limit:
                raise GitHubMcpError("提交记录数量与请求不一致")
        except ValidationError:
            raise GitHubMcpError("GitHub 工具返回字段不完整，请检查 MCP Server 版本") from None

        return GitHubEvidenceResponse(
            owner=payload.owner, repo=payload.repo, fetched_at=datetime.now(timezone.utc),
            repository=repository, readme=readme, commits=commits,
        )

    return await run_with_session(collect)
