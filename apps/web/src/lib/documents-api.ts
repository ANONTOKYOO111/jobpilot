import { API_BASE_URL, ApiError } from "./api";

export type DocumentSummary = {
  id: string;
  filename: string;
  file_type: "pdf" | "txt" | "md";
  file_size: number;
  page_count: number;
  char_count: number;
  warnings: string[];
  created_at: string;
};

export type DocumentDetail = DocumentSummary & {
  text_content: string;
  pages: { page: number; text: string }[];
};

export type DocumentListResponse = {
  items: DocumentSummary[];
  total: number;
  offset: number;
  limit: number;
};

export type PreparationStep = "chunking" | "embedding";

export type PreparationResult = {
  document_id: string;
  total: number;
  created: number;
  reused: number;
};

async function postPreparation(
  path: string,
  signal: AbortSignal,
  timeoutMs: number,
): Promise<unknown> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
  });
  // 网关故障时可能返回 HTML；仍然保留 HTTP 状态，不让 JSON 解析错误掩盖它。
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail =
      typeof body === "object" && body !== null && "detail" in body
        ? body.detail
        : null;
    throw new ApiError(
      typeof detail === "string"
        ? detail
        : `准备资料失败（HTTP ${response.status}），请稍后重试。`,
      response.status,
    );
  }
  return body;
}

export async function prepareDocument(
  documentId: string,
  signal: AbortSignal,
  onStep: (step: PreparationStep) => void,
): Promise<PreparationResult> {
  const basePath = `/api/documents/${encodeURIComponent(documentId)}`;
  onStep("chunking");
  const chunks = await postPreparation(`${basePath}/chunks`, signal, 30000);
  if (!Array.isArray(chunks) || chunks.length === 0) {
    throw new Error("没有可用的文本片段，请检查资料内容后重试。");
  }

  // 只有切分成功才调用向量接口；切换资料、取消等待后不再发起下一步。
  signal.throwIfAborted();
  onStep("embedding");
  // 后端逐段处理，每段最多等待 30 秒；按片段数留足等待时间。
  const timeoutMs = Math.max(60000, chunks.length * 35000 + 10000);
  const body = await postPreparation(
    `${basePath}/embeddings`,
    signal,
    timeoutMs,
  );
  if (typeof body !== "object" || body === null) {
    throw new Error("准备结果格式不正确，请重试确认。");
  }
  const result = body as Partial<PreparationResult>;
  const validCount = (value: unknown): value is number =>
    typeof value === "number" && Number.isInteger(value) && value >= 0;
  if (
    result.document_id !== documentId ||
    !validCount(result.total) ||
    !validCount(result.created) ||
    !validCount(result.reused) ||
    result.total !== chunks.length ||
    result.created + result.reused !== result.total
  ) {
    throw new Error("准备结果与当前资料不一致，请重试确认。");
  }
  return result as PreparationResult;
}

export async function uploadDocument(file: File): Promise<DocumentDetail> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch(`${API_BASE_URL}/api/documents`, {
    method: "POST",
    body: form,
    // 不手动设置 Content-Type：浏览器会生成 multipart/form-data 所需的 boundary。
    signal: AbortSignal.timeout(60000),
  });
  const body: unknown = await response.json();
  if (!response.ok) {
    const detail =
      typeof body === "object" && body !== null && "detail" in body
        ? body.detail
        : null;
    throw new ApiError(
      typeof detail === "string" ? detail : "上传失败，请稍后重试。",
      response.status,
    );
  }
  return body as DocumentDetail;
}
