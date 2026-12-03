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
