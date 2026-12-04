import { API_BASE_URL, ApiError } from "./api";
import type { AnswerSource } from "./rag-api";

export type JobRequirement = {
  id: string;
  category: "core" | "bonus";
  description: string;
};

export type JobRequirementsResponse = {
  job_id: string;
  title: string;
  requirements: JobRequirement[];
};

export type AssessmentStatus =
  "supported" | "conflict" | "insufficient_evidence";

export type RequirementAssessment = {
  job_id: string;
  document_id: string;
  requirement: JobRequirement;
  status: AssessmentStatus;
  reason: string;
  suggestion: string;
  sources: AnswerSource[];
  scope: "document_content";
  notice: string;
};

export async function assessJobRequirement(
  jobId: string,
  documentId: string,
  requirementId: string,
  signal: AbortSignal,
): Promise<RequirementAssessment> {
  const response = await fetch(
    `${API_BASE_URL}/api/jobs/${encodeURIComponent(jobId)}/assessment`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        document_id: documentId,
        requirement_id: requirementId,
        top_k: 3,
      }),
      // 一次分析包含问题向量化和 DeepSeek 判断，给两阶段留出等待时间。
      signal: AbortSignal.any([signal, AbortSignal.timeout(100000)]),
    },
  );
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail =
      typeof body === "object" && body !== null && "detail" in body
        ? body.detail
        : null;
    throw new ApiError(
      typeof detail === "string"
        ? detail
        : `分析失败（HTTP ${response.status}），请稍后重试。`,
      response.status,
    );
  }

  return validateAssessment(body, jobId, documentId, requirementId);
}

// 单条判断和持久化报告共用校验，避免展示属于其他岗位或资料的结果。
export function validateAssessment(
  body: unknown,
  jobId: string,
  documentId: string,
  requirementId: string,
): RequirementAssessment {
  if (typeof body !== "object" || body === null) {
    throw new Error("分析结果格式不正确，请重试。");
  }
  const result = body as Partial<RequirementAssessment>;
  // 核对响应属于当前岗位、资料和要求，避免展示串位或不完整的结果。
  if (
    typeof result.job_id !== "string" ||
    result.job_id.toLowerCase() !== jobId.toLowerCase() ||
    typeof result.document_id !== "string" ||
    result.document_id.toLowerCase() !== documentId.toLowerCase() ||
    result.requirement?.id !== requirementId ||
    typeof result.requirement?.description !== "string" ||
    !["core", "bonus"].includes(result.requirement?.category ?? "") ||
    !["supported", "conflict", "insufficient_evidence"].includes(
      result.status ?? "",
    ) ||
    typeof result.reason !== "string" ||
    typeof result.suggestion !== "string" ||
    typeof result.notice !== "string" ||
    result.scope !== "document_content" ||
    !Array.isArray(result.sources) ||
    (result.status !== "insufficient_evidence" &&
      result.sources.length === 0) ||
    !result.sources.every(
      (source) =>
        source !== null &&
        typeof source === "object" &&
        typeof source.filename === "string" &&
        typeof source.quote === "string" &&
        typeof source.chunk_id === "string" &&
        Number.isInteger(source.source_index) &&
        Number.isInteger(source.page) &&
        Number.isInteger(source.chunk_index),
    )
  ) {
    throw new Error(
      "分析结果与所选资料或要求不一致，或返回格式不完整，请重试。",
    );
  }
  return result as RequirementAssessment;
}
