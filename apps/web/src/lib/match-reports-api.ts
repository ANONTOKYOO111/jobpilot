import { API_BASE_URL, ApiError } from "./api";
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

const HISTORY_KEY = "jobpilot.report-links.v1";
const HISTORY_EVENT = "jobpilot-report-links";
export type ReportLink = {
  id: string;
  job_id: string;
  document_name: string;
  created_at: string;
};

// 后端目前没有报告列表接口，浏览器只保留最近访问的链接，不充当报告数据库。
export function reportLinksSnapshot(): string {
  try {
    return localStorage.getItem(HISTORY_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

export function subscribeReportLinks(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(HISTORY_EVENT, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(HISTORY_EVENT, listener);
  };
}

export function readReportLinks(
  snapshot = reportLinksSnapshot(),
): ReportLink[] {
  try {
    const data: unknown = JSON.parse(snapshot);
    return Array.isArray(data)
      ? data.filter(
          (item): item is ReportLink =>
            item &&
            typeof item.id === "string" &&
            UUID_PATTERN.test(item.id) &&
            typeof item.job_id === "string" &&
            UUID_PATTERN.test(item.job_id) &&
            typeof item.document_name === "string" &&
            typeof item.created_at === "string" &&
            !Number.isNaN(Date.parse(item.created_at)),
        )
      : [];
  } catch {
    return [];
  }
}

export function rememberReport(report: MatchReport) {
  try {
    const link: ReportLink = {
      id: report.id,
      job_id: report.job_id,
      document_name: report.document_name,
      created_at: report.created_at,
    };
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify(
        [
          link,
          ...readReportLinks().filter((item) => item.id !== report.id),
        ].slice(0, 20),
      ),
    );
    // storage 事件只通知其他标签页，同一页面通过自定义事件更新最近链接。
    window.dispatchEvent(new Event(HISTORY_EVENT));
  } catch {
    /* 禁用本地存储不影响服务端报告，用户仍可收藏报告 URL。 */
  }
}
