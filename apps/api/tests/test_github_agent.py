"""GitHub Agent 离线回归测试。

复制到 apps/api/tests/test_github_agent.py 后，从 apps/api 运行：
    python -m pytest tests/test_github_agent.py -q

只导入 Agent 路由，不导入带数据库启动逻辑的 app.main。
模型 HTTP 和 MCP 会话均替换为内存模拟，不读取真实密钥、不访问外网。
"""

import asyncio
from copy import deepcopy
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi import FastAPI
import httpx
from pydantic import SecretStr, ValidationError
import pytest
from langchain_core.callbacks import BaseCallbackHandler

from app.api import github_agent as agent_api
from app.schemas.github_agent import GitHubAgentRequest
from app.services import github_agent as service


# 保存原始客户端类，避免 patch 后创建模拟客户端时再次调用自身。
REAL_HTTP_CLIENT = httpx.AsyncClient
README_TEXT = "项目使用 Python 和 FastAPI 开发后端接口。\n未来计划学习 MCP。"
README_QUOTE = "项目使用 Python 和 FastAPI 开发后端接口。"
COMMIT_SHA = "b" * 40
REQUEST = {
    "owner": "owner",
    "repo": "repo",
    "question": "README 如何描述技术栈？",
    "commit_limit": 3,
}
# 固定测试工具清单，不随生产代码的允许列表一起变化。
ALLOWED_TOOLS = ("get_repository", "get_readme", "list_recent_commits")


class FakeSession:
    """保留真实发现/解析逻辑，只模拟 MCP 会话的外部返回。"""

    def __init__(self):
        self.calls = []
        self.discovery_count = 0
        self.failures = set()
        self.available_tools = list(ALLOWED_TOOLS)
        self.bodies = {
            "get_repository": {
                "full_name": "owner/repo",
                "description": "合成测试项目",
                "language": "Python",
                "default_branch": "main",
                "archived": False,
                "updated_at": "2026-12-06T08:00:00Z",
                "source_url": "https://github.com/owner/repo",
                "scope": "public_repository_metadata",
            },
            "get_readme": {
                "path": "README.md",
                "blob_sha": "a" * 40,
                "text": README_TEXT,
                "truncated": False,
                "total_chars": len(README_TEXT),
                "source_url": "https://github.com/owner/repo/blob/main/README.md",
                "scope": "repository_readme_description",
                "notice": "仅为作者描述。",
            },
            "list_recent_commits": {
                "items": [{
                    "sha": COMMIT_SHA,
                    "message": "feat: add tests",
                    "author_name": "tester",
                    "authored_at": "2026-12-06T08:00:00Z",
                    "source_url": "https://github.com/owner/repo/commit/" + COMMIT_SHA,
                }],
                "scope": "recent_repository_commits",
                "notice": "不是完整历史。",
            },
        }

    async def list_tools(self):
        self.discovery_count += 1
        return SimpleNamespace(tools=[
            SimpleNamespace(
                name=name,
                description="合成只读工具",
                inputSchema={
                    "type": "object",
                    "properties": {
                        "owner": {"type": "string"},
                        "repo": {"type": "string"},
                        **({"limit": {"type": "integer"}}
                           if name == "list_recent_commits" else {}),
                    },
                    "required": ["owner", "repo"],
                },
            )
            for name in self.available_tools
        ])

    async def call_tool(self, name, arguments):
        self.calls.append((name, deepcopy(arguments)))
        return SimpleNamespace(
            isError=name in self.failures,
            content=[],
            structuredContent=deepcopy(self.bodies.get(name)),
        )


def tool_call(name="get_readme", call_id="call_1", arguments=None):
    if arguments is None:
        arguments = {"owner": "owner", "repo": "repo"}
    return {
        "id": call_id,
        "type": "function",
        "function": {"name": name, "arguments": json.dumps(arguments)},
    }


def tool_turn(*calls):
    return {"choices": [{
        "finish_reason": "tool_calls",
        "message": {"role": "assistant", "content": None, "tool_calls": list(calls)},
    }]}


def final_turn(*, quote=README_QUOTE, source_index=1, insufficient=False):
    body = {
        "answer": "资料不足。" if insufficient else "README 描述了后端技术栈，尚未验证实现。",
        "insufficient_evidence": insufficient,
        "citations": [] if quote is None else [{
            "source_index": source_index, "quote": quote,
        }],
    }
    return {"choices": [{
        "finish_reason": "stop",
        "message": {"role": "assistant", "content": json.dumps(body, ensure_ascii=False)},
    }]}


class AgentHarness:
    def __init__(self):
        self.session = FakeSession()
        self.requests = []
        self.connections = 0
        self.payload = GitHubAgentRequest(**REQUEST)
        # SimpleNamespace 允许超时测试使用很短的时限；不读取项目 .env。
        self.settings = SimpleNamespace(
            deepseek_api_key=SecretStr("offline-test-key"),
            deepseek_base_url="https://model.example.test/v1",
            deepseek_model="offline-test-model",
            deepseek_timeout_seconds=3,
        )

    async def invoke(self, replies, *, block_last=False):
        async def handler(request):
            self.requests.append(json.loads(request.content))
            # 未预期的额外模型调用会使测试立即失败，而不是返回默认成功响应。
            assert len(self.requests) <= len(replies), "模型调用超过测试预期次数"
            if block_last and len(self.requests) == len(replies):
                await asyncio.Event().wait()
            reply = replies[len(self.requests) - 1]
            if isinstance(reply, Exception):
                raise reply
            if isinstance(reply, int):
                return httpx.Response(reply, json={})
            return httpx.Response(200, json=reply)

        async def with_session(operation):
            self.connections += 1
            return await operation(self.session)

        def fake_client(**kwargs):
            return REAL_HTTP_CLIENT(transport=httpx.MockTransport(handler), **kwargs)

        with (
            patch.object(service, "get_settings", return_value=self.settings),
            patch.object(service, "run_with_session", with_session),
            patch.object(service, "create_http_client", side_effect=fake_client),
        ):
            return await service.run_github_agent(self.payload)

    def run(self, replies, **kwargs):
        # 使用标准 asyncio，测试无需额外安装 pytest-asyncio。
        return asyncio.run(self.invoke(replies, **kwargs))


@pytest.fixture
def harness():
    return AgentHarness()


def test_selects_only_needed_tool_and_preserves_citation_version(harness):
    result = harness.run([tool_turn(tool_call()), final_turn()])
    assert harness.session.discovery_count == 1
    assert harness.session.calls == [("get_readme", {"owner": "owner", "repo": "repo"})]
    assert result.model_rounds == 2
    assert result.scope == "live_repository_content"
    assert result.sources[0].quote == README_QUOTE
    assert result.sources[0].readme_blob_sha == "a" * 40
    assert result.sources[0].commit_sha is None
    message = harness.requests[1]["messages"][-1]
    assert message["role"] == "tool"
    assert message["tool_call_id"] == "call_1"
    assert json.loads(message["content"])["sources"][0]["source_index"] == 1


def test_commits_only_answer_preserves_commit_sha_and_url(harness):
    result = harness.run([
        tool_turn(tool_call("list_recent_commits")),
        final_turn(quote="feat: add tests"),
    ])
    assert harness.session.calls[0][1]["limit"] == 3
    assert [trace.tool_name for trace in result.tool_calls] == ["list_recent_commits"]
    assert result.sources[0].source_kind == "commit_message"
    assert result.sources[0].commit_sha == COMMIT_SHA
    assert str(result.sources[0].source_url).endswith("/commit/" + COMMIT_SHA)


def test_can_continue_with_another_tool_after_reading_result(harness):
    result = harness.run([
        tool_turn(tool_call()),
        tool_turn(tool_call("list_recent_commits", "call_2")),
        final_turn(),
    ])
    assert result.model_rounds == 3
    assert [name for name, _ in harness.session.calls] == ["get_readme", "list_recent_commits"]


def test_repeated_tool_uses_cache_instead_of_reading_again(harness):
    result = harness.run([
        tool_turn(tool_call()),
        tool_turn(tool_call(call_id="call_2")),
        final_turn(),
    ])
    assert len(harness.session.calls) == 1
    assert [trace.status for trace in result.tool_calls] == ["success", "reused"]
    assert [trace.step for trace in result.tool_calls] == [1, 2]


@pytest.mark.parametrize("invalid", [
    tool_call("delete_repository", "call_2"),
    tool_call("get_repository", "call_2", {"owner": "other", "repo": "repo"}),
    tool_call("get_repository", "call_2", {"owner": "owner", "repo": "other"}),
    tool_call("get_repository", "call_2", {"owner": "owner", "repo": "repo", "path": ".env"}),
    tool_call("get_repository", "call_2", []),
])
def test_invalid_call_rejects_entire_batch_before_any_tool_executes(harness, invalid):
    with pytest.raises(service.GitHubMcpError):
        harness.run([tool_turn(tool_call(), invalid)])
    assert harness.session.calls == []
    assert len(harness.requests) == 1


@pytest.mark.parametrize("limit", [0, 4, True, "3"])
def test_commit_limit_cannot_exceed_request_or_change_type(harness, limit):
    call = tool_call("list_recent_commits", arguments={"owner": "owner", "repo": "repo", "limit": limit})
    with pytest.raises(service.GitHubMcpError):
        harness.run([tool_turn(call)])
    assert harness.session.calls == []


def test_changed_arguments_in_one_batch_are_rejected_before_execution(harness):
    calls = [tool_call("list_recent_commits", f"call_{limit}", {
        "owner": "owner", "repo": "repo", "limit": limit,
    }) for limit in (1, 2)]
    with pytest.raises(service.GitHubMcpError):
        harness.run([tool_turn(*calls)])
    assert harness.session.calls == []


def test_changed_arguments_in_later_round_do_not_trigger_second_read(harness):
    turns = [tool_turn(tool_call("list_recent_commits", f"call_{limit}", {
        "owner": "owner", "repo": "repo", "limit": limit,
    })) for limit in (1, 2)]
    with pytest.raises(service.GitHubMcpError):
        harness.run(turns)
    assert len(harness.session.calls) == 1


def test_duplicate_call_ids_reject_batch(harness):
    with pytest.raises(service.GitHubMcpError):
        harness.run([tool_turn(tool_call(), tool_call("get_repository"))])
    assert harness.session.calls == []


def test_tool_failure_is_given_to_model_and_cached(harness):
    harness.session.failures.add("get_readme")
    result = harness.run([
        tool_turn(tool_call()),
        tool_turn(tool_call(call_id="call_2")),
        final_turn(quote=None, insufficient=True),
    ])
    assert len(harness.session.calls) == 1
    assert [trace.status for trace in result.tool_calls] == ["error", "reused"]
    assert result.insufficient_evidence
    assert result.sources == []
    tool_body = json.loads(harness.requests[1]["messages"][-1]["content"])
    assert "error" in tool_body
    assert tool_body["sources"] == []


def test_invalid_citation_can_be_corrected_once_without_rereading_tool(harness):
    result = harness.run([
        tool_turn(tool_call()),
        final_turn(source_index=99, quote="FABRICATED_QUOTE"),
        final_turn(),
    ])
    assert result.model_rounds == 3
    assert len(harness.session.calls) == 1
    assert result.sources[0].quote == README_QUOTE


@pytest.mark.parametrize("bad_answer", [
    final_turn(source_index=99),
    final_turn(quote="项目没有使用 Python"),
    final_turn(quote="Python 和 FastAPI。未来计划"),
    final_turn(quote="   "),
    final_turn(quote=None),
])
def test_second_invalid_answer_stops_without_returning_result(harness, bad_answer):
    with pytest.raises(service.GitHubMcpError, match="引用校验失败"):
        harness.run([tool_turn(tool_call()), bad_answer, bad_answer])
    assert len(harness.requests) == 3
    assert len(harness.session.calls) == 1


def test_no_evidence_cannot_be_reported_as_supported(harness):
    with pytest.raises(service.GitHubMcpError):
        harness.run([final_turn(quote=None), final_turn(quote=None)])
    assert harness.session.calls == []
    assert len(harness.requests) == 2


def test_no_tool_answer_can_explicitly_report_insufficient_evidence(harness):
    result = harness.run([final_turn(quote=None, insufficient=True)])
    assert result.insufficient_evidence
    assert result.model_rounds == 1
    assert result.sources == []
    assert harness.session.calls == []


def test_fifth_round_forbids_more_tools_even_if_model_ignores_instruction(harness):
    turns = [tool_turn(tool_call(call_id=f"call_{index}")) for index in range(5)]
    with pytest.raises(service.GitHubMcpError):
        harness.run(turns)
    assert len(harness.requests) == 5
    assert harness.requests[-1]["tool_choice"] == "none"
    assert len(harness.session.calls) == 1


def test_reading_all_three_tools_forces_answer_next_round(harness):
    result = harness.run([
        tool_turn(tool_call(), tool_call("get_repository", "call_2"),
                  tool_call("list_recent_commits", "call_3")),
        final_turn(),
    ])
    assert result.model_rounds == 2
    assert len(harness.session.calls) == 3
    assert harness.requests[1]["tool_choice"] == "none"


@pytest.mark.parametrize("reply", [401, 429, 500, httpx.ConnectError("offline")])
def test_http_and_network_errors_do_not_retry_model(harness, reply):
    with pytest.raises(service.GitHubMcpError):
        harness.run([reply])
    assert len(harness.requests) == 1
    assert harness.session.calls == []


def test_total_deadline_cancels_later_model_round(harness):
    harness.settings.deepseek_timeout_seconds = 0.1
    real_timeout = asyncio.timeout
    # 第二轮一直等待，观察总超时主动取消它，不依赖某个网络耗时。
    with patch.object(service.asyncio, "timeout", wraps=real_timeout) as deadline:
        with pytest.raises(service.GitHubMcpError) as caught:
            harness.run([tool_turn(tool_call()), final_turn()], block_last=True)
    assert caught.value.status_code == 504
    assert deadline.call_count == 1
    assert len(harness.requests) == 2
    assert len(harness.session.calls) == 1


def test_missing_key_stops_before_opening_mcp_session(harness):
    harness.settings.deepseek_api_key = SecretStr("")
    with pytest.raises(service.GitHubMcpError) as caught:
        harness.run([])
    assert caught.value.status_code == 503
    assert harness.connections == 0
    assert harness.requests == []


def test_missing_required_tool_stops_before_calling_model(harness):
    harness.session.available_tools.remove("get_readme")
    with pytest.raises(service.GitHubMcpError):
        harness.run([])
    assert harness.requests == []
    assert harness.session.calls == []


@pytest.mark.parametrize("url", [
    "https://github.com/other/repo/blob/main/README.md",
    "https://github.com/owner/repo-evil/blob/main/README.md",
    "https://evil.example/owner/repo",
    "javascript:alert(1)",
])
def test_foreign_tool_source_is_not_given_to_model_as_evidence(harness, url):
    harness.session.bodies["get_readme"]["source_url"] = url
    result = harness.run([
        tool_turn(tool_call()), final_turn(quote=None, insufficient=True),
    ])
    assert result.sources == []
    assert result.tool_calls[0].status == "error"
    assert json.loads(harness.requests[1]["messages"][-1]["content"])["sources"] == []


def test_long_readme_selection_is_bounded_and_preserves_original_text(harness):
    body = harness.session.bodies["get_readme"]
    body.update(text=("合成说明。" * 4000)[:20000], truncated=True, total_chars=30000)
    units, metadata = service.tool_evidence(
        "get_readme", body, harness.payload, {"owner": "owner", "repo": "repo"},
    )
    assert 1 <= len(units) <= 4
    assert sum(len(unit.text) for unit in units) <= 4800
    assert metadata["readme_truncated"]
    assert all(unit.text in body["text"] for unit in units)


@pytest.mark.parametrize("changes", [
    {"owner": "https://github.com"}, {"repo": "../repo"}, {"question": " "},
    {"commit_limit": 11}, {"commit_limit": True}, {"extra": "field"},
])
def test_request_schema_rejects_invalid_input(changes):
    with pytest.raises(ValidationError):
        GitHubAgentRequest(**{**REQUEST, **changes})


@pytest.mark.parametrize("status", [502, 503, 504])
def test_route_preserves_service_error_status_without_database(status):
    # 使用只有 Agent 路由的小应用，不触发 app.main 的数据库初始化。
    app = FastAPI()
    app.include_router(agent_api.router)
    error = service.GitHubMcpError("合成服务错误", status)
    mock_run = AsyncMock(side_effect=error)

    async def run():
        async with REAL_HTTP_CLIENT(
            transport=httpx.ASGITransport(app=app), base_url="http://test",
        ) as client:
            return await client.post("/api/github/agent", json=REQUEST)

    with patch.object(agent_api, "run_github_agent", mock_run):
        response = asyncio.run(run())
    assert response.status_code == status
    assert response.json() == {"detail": "合成服务错误"}
    mock_run.assert_awaited_once()


class NodeRecorder(BaseCallbackHandler):
    """用真实图的回调记录访问节点，确认条件边确实承担执行流程。"""

    def __init__(self):
        self.nodes = []

    def on_chain_start(self, serialized, inputs, *, run_id, **kwargs):
        name = kwargs.get("name")
        if name in {"call_model", "execute_tools", "validate_final"}:
            self.nodes.append(name)


@pytest.mark.parametrize("correct", [False, True])
def test_real_graph_traverses_tools_and_optional_correction_branch(harness, correct):
    recorder = NodeRecorder()
    original = service.build_agent_graph

    def tracked_graph(*args, **kwargs):
        return original(*args, **kwargs).with_config(callbacks=[recorder])

    replies = [tool_turn(tool_call())]
    if correct:
        replies.append(final_turn(source_index=99))
    replies.append(final_turn())
    with patch.object(service, "build_agent_graph", side_effect=tracked_graph):
        result = harness.run(replies)
    expected = ["call_model", "execute_tools", "call_model", "validate_final"]
    if correct:
        expected += ["call_model", "validate_final"]
    assert recorder.nodes == expected
    assert result.model_rounds == (3 if correct else 2)


def test_langchain_uses_configured_model_and_preserves_wire_settings(harness):
    harness.run([tool_turn(tool_call()), final_turn()])
    request = harness.requests[0]
    assert request["model"] == "offline-test-model"
    assert request["temperature"] == 0
    assert request["thinking"] == {"type": "disabled"}
    assert request["response_format"] == {"type": "json_object"}
    assert {item["function"]["name"] for item in request["tools"]} == set(ALLOWED_TOOLS)


def test_structured_tool_actually_invokes_discovered_mcp_tool(harness):
    async def run():
        definitions = (await service.discover_tools(harness.session)).tools
        definition = next(item for item in definitions if item.name == "get_readme")
        tool = service.mcp_as_tool(harness.session, definition)
        return await tool.ainvoke({"owner": "owner", "repo": "repo"})

    body = asyncio.run(run())
    assert body["text"] == README_TEXT
    assert harness.session.calls == [("get_readme", {"owner": "owner", "repo": "repo"})]


def test_two_requests_do_not_share_tool_cache_or_trace_state():
    first, second = AgentHarness(), AgentHarness()
    a = first.run([tool_turn(tool_call()), final_turn()])
    b = second.run([tool_turn(tool_call()), final_turn()])
    assert len(first.session.calls) == len(second.session.calls) == 1
    assert [trace.status for trace in a.tool_calls] == ["success"]
    assert [trace.status for trace in b.tool_calls] == ["success"]
    assert b.sources[0].source_index == 1


@pytest.mark.parametrize("raw", ["not-json", "{", "null", "[]"])
def test_invalid_tool_json_is_never_silently_ignored(harness, raw):
    call = tool_call()
    call["function"]["arguments"] = raw
    with pytest.raises(service.GitHubMcpError):
        harness.run([tool_turn(call)])
    assert harness.session.calls == []


def test_more_than_three_calls_in_one_round_are_rejected(harness):
    calls = [tool_call(call_id=f"call_{index}") for index in range(4)]
    with pytest.raises(service.GitHubMcpError):
        harness.run([tool_turn(*calls)])
    assert harness.session.calls == []


@pytest.mark.parametrize("reason", ["length", "content_filter"])
def test_truncated_or_filtered_reply_is_not_returned(harness, reason):
    reply = final_turn(quote=None, insufficient=True)
    reply["choices"][0]["finish_reason"] = reason
    with pytest.raises(service.GitHubMcpError):
        harness.run([reply])
    assert len(harness.requests) == 1


def test_failed_model_body_does_not_leak_into_public_error(harness):
    with pytest.raises(service.GitHubMcpError) as caught:
        harness.run([401])
    assert str(caught.value) == "Agent 模型请求失败：HTTP 401"
    assert "offline-test-key" not in str(caught.value)


def test_valid_answer_can_finish_on_fifth_model_round(harness):
    replies = [tool_turn(tool_call(call_id=f"call_{index}")) for index in range(4)]
    result = harness.run([*replies, final_turn()])
    assert result.model_rounds == 5
    assert len(harness.session.calls) == 1
    assert harness.requests[-1]["tool_choice"] == "none"
