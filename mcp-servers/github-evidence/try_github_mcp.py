"""启动本地 MCP Server，发现工具并读取公开仓库，不调用语言模型。"""

import argparse
import asyncio
from datetime import timedelta
import json
from pathlib import Path
import sys

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def main(owner: str, repo: str) -> None:
    server = Path(__file__).with_name("github_evidence_server.py")
    # 使用同一个 Python 解释器启动子进程，避免 PyCharm 与终端环境不一致。
    parameters = StdioServerParameters(command=sys.executable, args=[str(server)])
    async with stdio_client(parameters) as (read, write):
        async with ClientSession(read, write, read_timeout_seconds=timedelta(seconds=25)) as session:
            await session.initialize()
            discovered = await session.list_tools()
            names = {tool.name for tool in discovered.tools}
            print("已发现 MCP 工具：", ", ".join(sorted(names)))
            print("说明：此脚本依次调用三个工具，尚未让 Agent 自动选择工具。")
            for tool_name in ("get_repository", "get_readme", "list_recent_commits"):
                if tool_name not in names:
                    raise RuntimeError(f"工具服务器未提供 {tool_name}")
                arguments = {"owner": owner, "repo": repo}
                if tool_name == "list_recent_commits":
                    arguments["limit"] = 3
                result = await session.call_tool(tool_name, arguments=arguments)
                if result.isError:
                    messages = [block.text for block in result.content if block.type == "text"]
                    raise RuntimeError(f"工具调用失败：{tool_name}：{' '.join(messages)}")
                print(f"\n--- {tool_name} ---")
                if result.structuredContent is not None:
                    print(json.dumps(result.structuredContent, ensure_ascii=False, indent=2))
                else:
                    for block in result.content:
                        if block.type == "text":
                            print(block.text)
            print("\n验证通过：完成 MCP 初始化、工具发现与三次只读调用。")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--owner", default="ANONTOKYOO111")
    parser.add_argument("--repo", default="jobpilot")
    args = parser.parse_args()
    asyncio.run(main(args.owner, args.repo))
