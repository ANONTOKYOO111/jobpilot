import { API_BASE_URL, ApiError } from "./api";

export type AnswerSource = {
  source_index: number;
  chunk_id: string;
  filename: string;
  page: number;
  chunk_index: number;
  quote: string;
};

export type RagAnswer = {
  query: string;
  answer: string;
  insufficient_evidence: boolean;
  sources: AnswerSource[];
};

export async function askDocument(
  documentId: string,
  query: string,
  signal?: AbortSignal,
): Promise<RagAnswer> {
  const response = await fetch(`${API_BASE_URL}/api/retrieval/answer`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      document_id: documentId,
      query,
      top_k: 3,
    }),
    // 一次请求包含向量检索和回答生成，需要比普通查询等待更久。
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(100000)])
      : AbortSignal.timeout(100000),
  });

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const detail =
      typeof body === "object" && body !== null && "detail" in body
        ? body.detail
        : null;

    throw new ApiError(
      typeof detail === "string" ? detail : "问答请求失败，请稍后重试。",
      response.status,
    );
  }

  return body as RagAnswer;
}
