# 资料上传与文本解析

本阶段完成 RAG 的数据入口：上传、提取、保存、预览。尚未生成向量或进行语义检索。

## 使用

1. 启动 Docker 数据库、FastAPI、Next.js。
2. 打开 `http://localhost:3000/documents`。
3. 选择 PDF、UTF-8 TXT 或 Markdown（`.md`），点击“上传并提取文本”。
4. 检查右侧预览。多页 PDF 可以切换全文或某一页。
5. 刷新页面，从列表重新选择文档，确认文本已经保存。

限制：文件不超过 10 MB、PDF 不超过 100 页、提取文本不超过 200000 字符。不支持扫描件 OCR 或加密 PDF。空白或损坏文件会返回错误；若 PDF 部分页没有文字，预览会显示提示。

## 代码阅读顺序

| 文件 | 作用 |
| --- | --- |
| `apps/api/app/schemas/document.py` | 定义摘要、完整文本和页码数据的返回格式 |
| `apps/api/app/models/document.py` | 定义 PostgreSQL 的 `documents` 表 |
| `apps/api/app/services/document_parser.py` | 校验文件并提取文字，不访问模型 API |
| `apps/api/app/api/documents.py` | 接收上传、调用解析器、保存数据库、查询记录 |
| `apps/web/src/lib/documents-api.ts` | 用 FormData 上传文件 |
| `apps/web/src/app/components/documents-workspace.tsx` | 上传表单、列表、分页和选择文档 |
| `apps/web/src/app/components/document-preview.tsx` | 加载详情、切换页码、展示纯文本 |

请求流程：

```text
浏览器 FormData
  → POST /api/documents
  → UploadFile
  → 校验扩展名、大小和内容
  → 本地提取文字与页码
  → 写入 documents
  → 返回文档 ID
  → GET /api/documents/{id}
  → 网页预览
```

`GET /api/documents` 分页返回摘要，避免每次加载列表时传输完整简历；`GET /api/documents/{id}` 返回正文和页码。

## 为什么保留页码

后续检索到一段经历时，需要告诉用户“来自哪份资料的第几页”。因此 PDF 提取时就保存每页文本。TXT 和 Markdown 暂时统一视为第 1 页。

本阶段只保存提取文本和文件信息，不保存原始二进制文件，也不会调用 DeepSeek。Markdown 作为纯文本预览，不解释为网页 HTML。

`documents` 是新表，启动后端时会自动创建。不需要删除现有数据库或运行 `docker compose down -v`。

## 在 PyCharm 中验证

后端依赖安装到后端解释器：

```powershell
Set-Location "E:\Python-Project\jobpilot\apps\api"
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pytest -q
```

在 `/docs` 中展开 `POST /api/documents`，点击 Try it out 后也可以选择文件上传。正常返回 `201` 和 `text_content`。

先核对预览再做 RAG。双栏 PDF、表格或特殊字体可能改变提取顺序，扫描件可能没有文本层；文字提取成功不代表阅读顺序一定正确。
