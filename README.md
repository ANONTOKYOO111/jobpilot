# JobPilot

基于 RAG 与 MCP 的求职分析工作台。录入岗位要求，上传简历或项目资料，查看逐条匹配判断及其原文依据；也可以读取 GitHub 公开项目，保存资料快照，并对照岗位要求核对仓库描述。

项目当前可在本地运行。GitHub 资料浏览支持固定读取流程，也提供基于 LangChain 与 LangGraph、由模型按问题选择只读工具的有限 Agent 流程。

## 已实现功能

| 模块         | 当前行为                                                                   |
| ------------ | -------------------------------------------------------------------------- |
| 岗位管理     | 录入岗位、分页查看、读取详情；使用 DeepSeek 提取岗位信息和要求             |
| 文档处理     | 上传 PDF、TXT、Markdown，提取文字并保留页码；检查格式、大小和空内容        |
| RAG          | 按页切分文本，生成向量并保存到 pgvector；语义检索与带原文引用的问答        |
| 文档匹配     | 按岗位要求判断「有证据支持」「条件冲突」「证据不足」，返回理由、建议和引用 |
| 匹配报告     | 保存要求快照与逐条结果；支持暂停、刷新续跑、历史列表和岗位筛选             |
| GitHub MCP   | 发现并调用只读工具，读取公开仓库信息、README 和最近提交                    |
| GitHub Agent | 模型按问题选择工具，检查结果后回答或继续；展示实际工具记录和原文引用       |
| GitHub 快照  | 保存读取时间、README blob SHA、提交 SHA 和来源链接；相同内容复用已有快照   |
| 项目资料核对 | 报告关联固定快照，逐条核对 README 是否有明确描述；独立保存理由、引用和版本 |

文档匹配和 GitHub 项目核对分别统计。`documented` 只表示 README 有具体描述，不代表代码实现正确或候选人的个人贡献已经验证；`insufficient_evidence` 也不等于候选人不具备能力。

## 技术栈与数据流

- 前端：Next.js 16、React 19、TypeScript、Tailwind CSS。
- 后端：Python、FastAPI、Pydantic、SQLAlchemy、asyncpg。
- 数据库：PostgreSQL 16、pgvector，通过 Docker Compose 启动。
- 生成模型：DeepSeek，通过兼容的聊天接口调用；模型名可配置。
- Embedding：百炼 `text-embedding-v3`，当前向量维度固定为 1024。
- Agent 框架：LangChain 模型接口、消息与 StructuredTool；LangGraph StateGraph、状态与条件边。
- 工具协议：MCP Python SDK，本地 stdio Server，GitHub REST API。

```mermaid
flowchart LR
    Web[Next.js 页面] --> API[FastAPI]
    API --> DB[(PostgreSQL / pgvector)]
    API --> Embedding[Embedding API]
    API --> LLM[DeepSeek]
    API --> Client[MCP Client]
    Client --> Server[本地 GitHub MCP Server]
    Server --> GitHub[GitHub 公开 API]
```

文档检索流程是「上传 → 提取 → 切分 → 向量化 → 检索 → 带引用生成」。默认每段 800 字符，相邻段重叠 100 字符，不跨 PDF 页面。

GitHub 流程是「发现工具 → 读取公开资料 → 保存快照 → 关联报告 → 核对项目描述」。当前项目核对使用快照中的少量 README 与提交片段做关键词筛选，不使用文档向量检索，也不重新访问 GitHub。

Agent 问答通过 LangGraph 的三个节点与条件边组织「问题 → LangChain 模型选择工具 → StructuredTool 适配 MCP 读取 → 模型检查结果 → 回答校验或继续」。它读取当前公开仓库资料，暂不保存回答、工具记录或快照，也不改变匹配报告。

详细框架分工、状态图和边界见 [LangChain / LangGraph Agent 架构](docs/langchain-agent.md)。本次状态仅在单次请求内保存，没有接入 Agent checkpointer、跨请求恢复或长期记忆；文档 RAG 仍使用原有 Python 与 pgvector 流程。

## 本地运行

以下使用 Windows PowerShell。需要 Python 3.14、Node.js 22 或更新版本、npm、Git 和 Docker Desktop。当前安装流程使用 `apps/api/requirements.txt` 与前端的 `package-lock.json`。

### 1. 获取代码并配置环境变量

```powershell
git clone https://github.com/ANONTOKYOO111/jobpilot.git
cd jobpilot

# 已有本地配置时保留原文件。
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

编辑根目录 `.env`：

| 配置                                                         | 用途                                                      |
| ------------------------------------------------------------ | --------------------------------------------------------- |
| `POSTGRES_PASSWORD`、`DATABASE_URL`                          | 两处数据库密码需保持一致                                  |
| `POSTGRES_IMAGE`                                             | PostgreSQL + pgvector 镜像，默认 `pgvector/pgvector:pg16` |
| `DEEPSEEK_API_KEY`                                           | 岗位解析、问答、文档匹配、项目核对与 Agent                |
| `DEEPSEEK_BASE_URL`、`DEEPSEEK_MODEL`                        | 模型接口地址与账户实际可用的模型名称                      |
| `DASHSCOPE_API_KEY`、`EMBEDDING_BASE_URL`、`EMBEDDING_MODEL` | 文档与查询向量化                                          |

GitHub 工具目前只读取公开仓库，不需要 GitHub Token。未认证请求受 GitHub 的访问频率限制。密钥只放在后端环境变量中，不添加 `NEXT_PUBLIC_` 前缀，不提交本地 `.env`。

### 2. 启动数据库

先打开 Docker Desktop，并等待引擎启动。在仓库根目录执行：

```powershell
docker compose up -d
docker compose ps
```

数据库端口为 `5432`，正常时 `db` 显示为 `healthy`。数据存放在命名卷中。

### 3. 安装并启动后端

首次运行时，在仓库根目录执行：

```powershell
python -m venv apps/api/.venv
& .\apps\api\.venv\Scripts\python.exe -m pip install -r .\apps\api\requirements.txt
```

启动后端，保持此终端运行：

```powershell
& .\apps\api\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir apps/api --reload
```

后端启动时会创建缺失的数据表。该机制不会迁移已有表的字段；后续变更已有表结构需要单独处理迁移。

- 健康检查：[http://localhost:8000/health](http://localhost:8000/health)
- Swagger：[http://localhost:8000/docs](http://localhost:8000/docs)

### 4. 安装并启动前端

另开终端，从仓库根目录执行：

```powershell
cd apps/web
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm ci
npm run dev
```

默认后端地址为 `http://localhost:8000`，可在前端 `.env.local` 中设置 `NEXT_PUBLIC_API_BASE_URL`。本地浏览器使用 `http://localhost:3000`，与当前后端 CORS 配置保持一致。

### 每次重新开工

打开 Docker Desktop，在仓库根目录执行 `docker compose up -d`，然后分别在两个终端启动后端和前端。依赖已安装时不需要重复创建虚拟环境或执行 `npm ci`。

停止前后端时分别按 `Ctrl+C`；数据库可用 `docker compose stop` 停止，保留数据卷。

## 演示流程

可直接使用仓库内的 [标准演示案例](docs/demo/README.md)：包含合成岗位、简历、项目资料、独立的验收预期和待填写的运行记录。上传时只选择指南指定的资料文件，避免把预期答案当作经历证据。

1. 在[录入页](http://localhost:3000)保存一份岗位 JD，进入详情并完成 AI 解析。
2. 到[资料库](http://localhost:3000/documents)上传简历或项目资料，检查提取文字，再完成切分与向量化。
3. 在岗位详情选择资料，创建匹配报告。可逐条分析文档要求，也可继续分析剩余要求，并在当前一条保存后暂停。
4. 到 [GitHub 资料页](http://localhost:3000/github)填写用户和仓库名称，读取并保存快照；仅查看最新资料不会保存。
5. 在尚无文档分析或项目核对结果的报告中关联快照，再手动核对需要补充项目依据的要求。
6. 分别查看文档匹配与项目核对结果，展开理由、建议和原文引用；刷新页面或从历史列表重新打开，确认保存结果可追溯。
7. 到 [GitHub Agent 页](http://localhost:3000/github/agent)，询问「最近三条提交主要改动了什么？只概括提交说明，不推断代码正确性。」核对实际工具记录、提交 SHA 和引用。示例按钮只填入问题，点击运行后才调用模型。

保存任何文档分析或项目核对结果后，报告的快照关联会锁定。若需使用其他资料版本，应保存新快照并创建新报告。GitHub 快照不可证明仓库属于候选人；合成测试资料不代表真实求职经历。

## 工程处理与能力边界

- 模型响应经过 Pydantic 校验，引用必须是提供片段中的连续原文；相关性和语义判断仍需要人工核对。
- 文档判断和项目核对的引用失败时最多纠正一次，两轮共用总超时。网络、鉴权或限流故障不会进入引用纠正流程。
- 报告逐条提交结果；已保存条目可复用。模型请求失败不会删除之前成功保存的结果。
- 关联修改、文档分析和项目核对使用报告行锁；前端也对这些操作进行互斥，处理重复点击和旧响应。
- 保存快照时由后端重新读取资料，并依据内容摘要去重。历史列表和快照详情只查询数据库。
- README 可能截断，最近提交也不是完整历史。项目核对只检查仓库描述，没有执行仓库代码或验证候选人贡献。
- 当前是本地演示版本，尚未实现用户登录、多人数据隔离、后台任务队列或公开部署。
- Agent 只允许在指定公开仓库调用三个只读工具，最多 5 轮模型交互、3 种工具读取；相同工具与参数复用本次结果，改参数重复读取会被拒绝。轮数与总超时共同限制执行，引用校验失败最多纠正一次。
- Agent 页面等待后端完成后再展示实际记录，不提供实时步骤流。停止等待只取消浏览器请求，服务端可能仍在结束运行；页面刷新、请求失败和取消后都不会自动重试模型调用。

开发过程中使用 AI 辅助生成、修改与排错，并结合代码阅读、接口验收、模拟响应和浏览器验证检查结果。AI 生成的代码和结论都需要验证，不能仅以 HTTP 成功或 JSON 格式正确作为验收依据。

## 验证

现有仓库后端测试覆盖岗位管理、JD 解析、文档上传/解析与 GitHub Agent 的部分行为。Agent 离线回归测试共 62 个用例，覆盖工具范围、缓存复用、引用纠正、轮数限制、总超时，以及实际图分支、工具适配和请求状态隔离；模型 HTTP 与 MCP 会话都使用内存模拟，可以独立运行：

```powershell
# 从仓库根目录进入后端目录
cd apps/api
& .\.venv\Scripts\python.exe -m pytest tests/test_github_agent.py -q
```

报告与快照持久化另有 16 项数据库集成测试，覆盖读取续跑、失败回滚、要求快照、快照去重、关联冻结和行锁。每个用例创建随机 schema，表和测试记录只写入该区域，结束后清理；向量使用合成值，查询和事务使用真实 PostgreSQL。打开 Docker Desktop、启动数据库后运行：

```powershell
# 从仓库根目录启动数据库，再进入后端目录
docker compose up -d
cd apps/api
& .\.venv\Scripts\python.exe -m pytest tests/test_report_persistence.py -q
```

默认读取 `.env` 的 `DATABASE_URL`，也可通过 `TEST_DATABASE_URL` 指定独立的 PostgreSQL 测试库；库需已启用 pgvector，账号需有创建 schema 的权限。测试中的 Embedding、模型和 GitHub 读取都使用模拟，不需要 API Key。

GitHub Actions 工作流 [GitHub Agent tests](.github/workflows/github-agent-tests.yml) 会在推送、PR 和手动触发时，使用 Ubuntu + Python 3.14 安装 `apps/api/requirements.txt`，并行运行两个任务：

- **Agent offline regression tests**：62 项 Agent 离线测试，无需数据库。
- **Report and snapshot database tests**：16 项持久化测试，启动独立的 PostgreSQL 16 + pgvector 服务，先执行 `infra/postgres/init.sql` 再运行测试。

CI 无需配置模型密钥或数据库 Secrets。到仓库的 **Actions → GitHub Agent tests** 查看两个任务；XML 报告分别以 `github-agent-test-results` 和 `report-persistence-test-results` 附件保留 7 天。

这项 CI 目前明确运行上述两个测试文件，不代表全部后端测试、真实模型回答质量或真实 GitHub MCP 连接已经验证。运行全部后端测试前需要数据库；其他部分接口测试会创建测试记录并按测试 ID 清理：

```powershell
# 从仓库根目录进入后端目录
cd apps/api
& .\.venv\Scripts\python.exe -m pytest
```

前端检查：

```powershell
# 从仓库根目录进入前端目录
cd apps/web
npm run lint
npm run build
```

报告恢复、MCP、快照、项目核对及 Agent 的手动验收流程见 [验收清单](docs/acceptance.md)。目前没有提交覆盖全部功能的统一自动化测试套件，也没有据此宣称检索或生成的准确率。

## 目录

```text
apps/api/app/             FastAPI 路由、模型、Schema、RAG 与模型服务
apps/api/tests/           已有后端测试
apps/web/src/             前端页面、组件、请求校验和状态管理
mcp-servers/github-evidence/
                         只读 GitHub MCP Server 与独立验证脚本
infra/postgres/          pgvector 初始化
docs/                    功能说明与验收清单
compose.yaml             本地 PostgreSQL 服务
```

## 后续完善

后续可补充更多接口与前端回归测试，完善真实服务的演示案例和评估记录。当前 Agent 没有读取代码差异、执行仓库代码或验证候选人个人贡献的能力。

## License

[MIT](LICENSE)
