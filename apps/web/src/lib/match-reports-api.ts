import { API_BASE_URL, ApiError, readApi } from "./api";
import {
  validateAssessment,
  type JobRequirement,
  type RequirementAssessment,
} from "./job-assessment-api";

export type MatchReport = {
  id: string;
  job_id: string;
  document_id: string;
  job_title: string;
  document_name: string;
  status: "pending" | "in_progress" | "completed";
  requirements: JobRequirement[];
  results: RequirementAssessment[];
  created_at: string;
};

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MatchReportSummary = Omit<
  MatchReport,
  "requirements" | "results"
> & {
  total_requirements: number;
  completed_requirements: number;
};

export type MatchReportListResponse = {
  items: MatchReportSummary[];
  total: number;
  offset: number;
  limit: number;
};

export async function listMatchReports(
  options: { offset: number; limit: number; jobId?: string },
  signal: AbortSignal,
): Promise<MatchReportListResponse> {
  const params = new URLSearchParams({
    offset: String(options.offset),
    limit: String(options.limit),
  });
  if (options.jobId) params.set("job_id", options.jobId);
  const body = await readApi<unknown>(`/api/match-reports?${params}`, signal);
  if (typeof body !== "object" || body === null)
    throw new Error("报告列表格式不正确，请重新加载。");
  const data = body as Partial<MatchReportListResponse>;
  if (
    !Array.isArray(data.items) ||
    !Number.isSafeInteger(data.total) ||
    (data.total ?? -1) < 0 ||
    data.offset !== options.offset ||
    data.limit !== options.limit ||
    data.items.length > options.limit
  )
    throw new Error("报告列表分页信息不完整，请重新加载。");

  // 展示前核对摘要和筛选条件，避免把其他岗位或异常进度展示给用户。
  const ids = new Set<string>();
  for (const item of data.items) {
    if (
      !item ||
      typeof item.id !== "string" ||
      !UUID_PATTERN.test(item.id) ||
      ids.has(item.id.toLowerCase()) ||
      typeof item.job_id !== "string" ||
      !UUID_PATTERN.test(item.job_id) ||
      typeof item.document_id !== "string" ||
      !UUID_PATTERN.test(item.document_id) ||
      (options.jobId &&
        item.job_id.toLowerCase() !== options.jobId.toLowerCase()) ||
      typeof item.job_title !== "string" ||
      typeof item.document_name !== "string" ||
      typeof item.created_at !== "string" ||
      Number.isNaN(Date.parse(item.created_at)) ||
      !Number.isSafeInteger(item.total_requirements) ||
      item.total_requirements < 1 ||
      !Number.isSafeInteger(item.completed_requirements) ||
      item.completed_requirements < 0 ||
      item.completed_requirements > item.total_requirements
    )
      throw new Error("报告摘要或筛选结果异常，请重新加载。");
    const expectedStatus =
      item.completed_requirements === item.total_requirements
        ? "completed"
        : item.completed_requirements
          ? "in_progress"
          : "pending";
    if (item.status !== expectedStatus)
      throw new Error("报告状态与保存进度不一致，请重新加载。");
    ids.add(item.id.toLowerCase());
  }
  return data as MatchReportListResponse;
}

function validateReport(body: unknown): MatchReport {
  if (typeof body !== "object" || body === null)
    throw new Error("报告格式不正确。");
  const report = body as Partial<MatchReport>;
  if (
    typeof report.id !== "string" ||
    !UUID_PATTERN.test(report.id) ||
    typeof report.job_id !== "string" ||
    !UUID_PATTERN.test(report.job_id) ||
    typeof report.document_id !== "string" ||
    !UUID_PATTERN.test(report.document_id) ||
    typeof report.job_title !== "string" ||
    typeof report.document_name !== "string" ||
    typeof report.created_at !== "string" ||
    Number.isNaN(Date.parse(report.created_at)) ||
    !["pending", "in_progress", "completed"].includes(report.status ?? "") ||
    !Array.isArray(report.requirements) ||
    report.requirements.length === 0 ||
    !Array.isArray(report.results)
  )
    throw new Error("报告字段不完整，请检查后端返回结果。");

  const requirements = new Map<string, JobRequirement>();
  for (const item of report.requirements) {
    if (
      !item ||
      typeof item.id !== "string" ||
      !item.id ||
      typeof item.description !== "string" ||
      !["core", "bonus"].includes(item.category) ||
      requirements.has(item.id)
    ) {
      throw new Error("报告要求清单存在无效或重复编号。");
    }
    requirements.set(item.id, item);
  }
  const completed = new Set<string>();
  for (const item of report.results) {
    const requirement = requirements.get(item?.requirement?.id);
    if (!requirement || completed.has(requirement.id))
      throw new Error("报告结果存在未知或重复要求。");
    const result = validateAssessment(
      item,
      report.job_id,
      report.document_id,
      requirement.id,
    );
    if (
      result.requirement.description !== requirement.description ||
      result.requirement.category !== requirement.category
    ) {
      throw new Error("报告结果与创建时保存的要求不一致。");
    }
    completed.add(requirement.id);
  }
  const expectedStatus =
    completed.size === requirements.size
      ? "completed"
      : completed.size
        ? "in_progress"
        : "pending";
  if (report.status !== expectedStatus)
    throw new Error("报告状态与已保存结果数量不一致。");
  return report as MatchReport;
}

async function reportRequest(
  path: string,
  signal: AbortSignal,
  method = "GET",
  payload?: unknown,
): Promise<MatchReport> {
  const response = await fetch(`${API_BASE_URL}/api/match-reports${path}`, {
    method,
    cache: "no-store",
    headers: payload ? { "Content-Type": "application/json" } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.any([
      signal,
      AbortSignal.timeout(method === "GET" ? 15000 : 100000),
    ]),
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail =
      typeof body === "object" && body !== null && "detail" in body
        ? body.detail
        : null;
    throw new ApiError(
      typeof detail === "string"
        ? detail
        : `报告请求失败（HTTP ${response.status}）。`,
      response.status,
    );
  }
  return validateReport(body);
}

export async function createMatchReport(
  jobId: string,
  documentId: string,
  signal: AbortSignal,
) {
  const report = await reportRequest("", signal, "POST", {
    job_id: jobId,
    document_id: documentId,
  });
  if (report.job_id !== jobId || report.document_id !== documentId)
    throw new Error("新报告与选择的岗位或资料不一致。");
  return report;
}

export async function getMatchReport(id: string, signal: AbortSignal) {
  const report = await reportRequest(`/${encodeURIComponent(id)}`, signal);
  if (report.id.toLowerCase() !== id.toLowerCase())
    throw new Error("返回了其他报告，已停止展示。");
  return report;
}

export async function assessReportItem(
  report: MatchReport,
  requirementId: string,
  signal: AbortSignal,
) {
  const updated = await reportRequest(
    `/${encodeURIComponent(report.id)}/requirements/${encodeURIComponent(requirementId)}/assessment`,
    signal,
    "POST",
  );
  if (
    updated.id !== report.id ||
    updated.job_id !== report.job_id ||
    updated.document_id !== report.document_id ||
    JSON.stringify(updated.requirements) !==
      JSON.stringify(report.requirements) ||
    !updated.results.some((item) => item.requirement.id === requirementId) ||
    report.results.some(
      (old) =>
        !updated.results.some(
          (item) => item.requirement.id === old.requirement.id,
        ),
    )
  ) {
    throw new Error("报告内容或保存进度异常，请刷新确认后继续。");
  }
  return updated;
}

export function reportError(error: unknown): string {
  if (
    error instanceof Error &&
    (error.name === "TimeoutError" || error instanceof TypeError)
  ) {
    return "请求超时或连接中断。服务端可能已经保存本条结果，请刷新进度后继续。";
  }
  return error instanceof Error ? error.message : "报告请求失败，请重试。";
}
