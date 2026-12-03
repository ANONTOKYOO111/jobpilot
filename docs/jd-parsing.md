# DeepSeek 岗位解析

## 运行和使用

后端从项目根目录 `.env` 读取配置：

```dotenv
DEEPSEEK_API_KEY=在本地填写你的密钥
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=deepseek-flash
DEEPSEEK_TIMEOUT_SECONDS=45
```

修改 `.env` 后重启 FastAPI。模型密钥只配置在后端，不放入 `apps/web/.env.local`。

1. 运行 Docker 数据库和 FastAPI，再启动 Next.js。
2. 打开 `/jobs`，进入任意岗位详情。
3. 点击“解析岗位”，等待结构化信息出现。
4. 刷新页面，确认解析结果仍然显示。

只有首次点击解析会调用模型。读取详情、刷新页面和重复请求已解析岗位都会复用数据库结果。第一版不提供强制重新解析功能。

## 代码阅读顺序

| 文件 | 作用 |
| --- | --- |
| `apps/api/app/schemas/job_analysis.py` | 用 Pydantic 定义模型输出字段和取值范围 |
| `apps/api/app/services/job_parser.py` | 调用 DeepSeek，校验 JSON，处理超时和一次格式重试 |
| `apps/api/app/models/job_analysis.py` | 定义保存结果的 `job_analyses` 表 |
| `apps/api/app/api/job_analyses.py` | 先查询缓存，解析成功后保存，提供 GET/POST 接口 |
| `apps/web/src/app/components/job-analysis.tsx` | 展示加载、错误、解析按钮和结果 |

请求流程：

```text
点击解析 → POST /api/jobs/{id}/analysis
         → 查询岗位和已有结果
         → 首次解析调用 DeepSeek
         → Pydantic 校验
         → 保存到 PostgreSQL
         → 页面展示

刷新页面 → GET /api/jobs/{id}/analysis → 直接读取 PostgreSQL
```

`job_analyses.job_id` 是指向 `jobs.id` 的外键，同时也是主键。这样每个岗位只能保存一份结果。启动时 `create_all` 会创建这张新表；它不会修改现有表结构。以后修改已有字段需要引入数据库迁移。

## 为什么要二次校验

DeepSeek JSON 模式保证输出是 JSON，但不能保证字段存在、类型正确或数值合理。例如每周到岗 9 天会被 Pydantic 拒绝。空白、截断或格式错误的输出最多重试一次，两次都失败则不保存。

格式通过也不等于事实正确。测试时要对照原始 JD，检查必备技术和加分项是否被混淆、薪资单位是否完整、未提及的字段是否保留为 `null`。

第一版在 HTTP 请求内等待模型，模型调用期间持有当前岗位的数据库行锁，用于避免同一岗位并发重复解析。以后增加并发用户时可以改为后台任务队列。

## 验证

在 `apps/api` 目录运行：

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

测试使用模拟模型响应，不消耗 API 额度；集成测试需要本地 PostgreSQL，并自动清理自己创建的数据。

官方参考：

- [模型名称与服务地址](https://api-docs.deepseek.com/quick_start/pricing)
- [JSON 输出](https://api-docs.deepseek.com/guides/json_mode)
- [思考模式开关](https://api-docs.deepseek.com/guides/thinking_mode)
