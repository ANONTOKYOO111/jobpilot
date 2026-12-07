# GitHub Agent 的 LangChain 与 LangGraph 实现

本说明对应 `app/services/github_agent.py` 中的 LangChain / LangGraph 实现，说明模型接口、工具适配、状态图与验证范围。

## 三层分工

| 层次 | 使用的接口 | 项目中的工作 |
| --- | --- | --- |
| LangChain | `init_chat_model`、`bind_tools`、`AIMessage`、`ToolMessage`、`StructuredTool.ainvoke` | 初始化 DeepSeek 的兼容聊天模型，把 MCP 工具包装成异步工具，将模型请求和工具结果串成消息历史 |
| LangGraph | `StateGraph`、`add_messages`、节点、条件边、`ainvoke` | 显式维护本次请求的状态，按模型返回在工具分支和回答校验分支之间流转 |
| MCP | `discover_tools`、`call_json_tool`、stdio Client/Server | 发现本地服务提供的只读工具，实际读取 GitHub 公开资料 |

数据库报告的暂停与恢复仍依靠原来的 PostgreSQL 持久化逻辑；这次状态图没有配置 checkpointer、长期记忆或人机审批流程，也不提供 Agent 跨请求断点恢复。仅安装 LangGraph 依赖不能算实现这些能力。

## 状态图

```mermaid
flowchart TD
    Start([开始]) --> Model[call_model：通过 LangChain 调用模型]
    Model -->|选择工具| Tools[execute_tools：整批参数校验、缓存、StructuredTool、MCP]
    Tools -->|ToolMessage 返回结果| Model
    Model -->|生成最终文本| Validate[validate_final：Pydantic 与连续原文引用校验]
    Validate -->|首次失败且仍有轮次| Correct[固定纠正提示]
    Correct --> Model
    Validate -->|有效回答| End([返回原有 API 响应])
```

任何节点抛出超时、越界或其他已知错误时，请求返回错误；图不会伪造一个成功结果。上图的纠正提示由校验节点写入消息，再通过条件边回到模型节点，不是单独注册的执行节点。

`AgentState` 保存消息、模型轮数、来源账本、工具缓存、执行记录、已用调用 ID、是否纠正过及最终响应。图节点返回新容器更新状态；`messages` 使用 `add_messages` reducer 合并。

## 执行限制

- 只访问本次用户指定的公开仓库；工具白名单保持 `get_repository`、`get_readme`、`list_recent_commits`。
- 每轮最多接受三个工具调用，先核对整批再执行；未知工具、其他仓库、额外参数和重复调用 ID 都应被拒绝。
- 每种工具至多读取一次；同工具同参数复用结果，不同参数重复读取会拒绝，提交数不能超过本次用户指定范围。
- 模型最多 5 轮；第 5 轮或三种工具都已读取后设 `tool_choice=none`。图另设 20 步保险上限，图步数不等于模型调用次数。
- SDK `max_retries=0`，不在鉴权、限流或网络失败后隐式重试；引用纠正最多一次，且仍占用模型轮数。
- 模型、工具和纠正流程共享原配置的总超时。最终来源及版本由后端填充，引文必须是工具返回资料中的连续原文。

DeepSeek 仍使用项目已有的 `DEEPSEEK_*` 设置。`langchain-openai` 是兼容协议适配器，实际请求仍发送到配置的 DeepSeek 地址，不要求 OpenAI Key。通过 `extra_body` 发送兼容接口的 `thinking` 与 JSON 模式，最终结构由业务 Pydantic 模型校验，不进入 SDK 要求 strict 工具的自动解析路径。

## 验证范围

迁移版 Agent 测试共 62 项：保留原 48 项行为检查，新增 14 项框架相关检查，包含实际图节点流转、纠正分支、`StructuredTool` 适配、请求状态隔离、无效工具 JSON、不完整回答和第五轮正常结束。

测试使用真实 LangChain 与 LangGraph 执行，模型 HTTP 和 MCP 会话返回通过模拟控制；不消耗真实模型额度。模型模拟响应增加标准的 assistant role，HTTP 注入改为 `create_http_client`，避免修改框架内部依赖的 httpx 类型。

16 项数据库测试保持原文件。迁移后将两组一起运行，预期 `78 passed`。真实 DeepSeek 输出仍需在页面运行问题并人工核对，离线测试通过不代表模型语义准确率已经验证。

## 简历表述

完成代码替换与本地验收后可写：

> 智能代理：基于 LangChain 模型接口与 LangGraph StateGraph 构建 GitHub 资料分析 Agent，将 MCP 工具适配为 StructuredTool，实现模型调用、工具执行和引用校验的条件流转，加入工具白名单、结果缓存、轮数及总超时限制。

RAG 仍由原有 Python 切分、百炼 Embedding 与 pgvector 检索实现；这次迁移没有把文档 RAG 改为 LangChain Chain。面试时按实际模块分别说明。

## 官方参考

- [LangChain 模型接口](https://docs.langchain.com/oss/python/langchain/models)
- [LangChain 消息](https://docs.langchain.com/oss/python/langchain/messages)
- [LangChain 工具](https://docs.langchain.com/oss/python/langchain/tools)
- [LangGraph Graph API](https://docs.langchain.com/oss/python/langgraph/graph-api)
