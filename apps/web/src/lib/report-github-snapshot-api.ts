import { API_BASE_URL, ApiError } from "./api";
import {
  validateGitHubSnapshotSummary,
  type GitHubSnapshotSummary,
} from "./github-snapshots-api";
import { UUID_PATTERN } from "./match-reports-api";

export type ReportGitHubSnapshot = {
  report_id: string;
  snapshot: GitHubSnapshotSummary | null;
  attached_at: string | null;
  usage: "reference_only";
  notice: string;
};

async function request(
  reportId: string,
  method: "GET" | "PUT" | "DELETE",
  signal: AbortSignal,
  snapshotId?: string,
): Promise<ReportGitHubSnapshot> {
  const response = await fetch(
    `${API_BASE_URL}/api/match-reports/${encodeURIComponent(reportId)}/github-snapshot`,
    {
      method,
      cache: "no-store",
      headers:
        method === "PUT" ? { "Content-Type": "application/json" } : undefined,
      body:
        method === "PUT"
          ? JSON.stringify({ snapshot_id: snapshotId })
          : undefined,
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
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
        : `快照关联请求失败（HTTP ${response.status}），请刷新后重试。`,
      response.status,
    );
  }
  if (typeof body !== "object" || body === null)
    throw new Error("关联响应格式不正确。");
  const link = body as Partial<ReportGitHubSnapshot>;
  if (
    typeof link.report_id !== "string" ||
    link.report_id.toLowerCase() !== reportId.toLowerCase() ||
    link.usage !== "reference_only" ||
    typeof link.notice !== "string" ||
    (link.snapshot === null
      ? link.attached_at !== null
      : typeof link.attached_at !== "string" ||
        Number.isNaN(Date.parse(link.attached_at)))
  )
    throw new Error("关联响应与当前报告不一致，或判断范围不明确，请刷新确认。");
  const snapshot =
    link.snapshot === null
      ? null
      : validateGitHubSnapshotSummary(link.snapshot);
  if (
    (method === "PUT" &&
      snapshot?.id.toLowerCase() !== snapshotId?.toLowerCase()) ||
    (method === "DELETE" && snapshot !== null)
  )
    throw new Error("返回的关联结果与本次操作不一致，请刷新确认。");
  return {
    report_id: link.report_id,
    snapshot,
    attached_at: link.attached_at ?? null,
    usage: "reference_only",
    notice: link.notice,
  };
}

export const getReportGitHubSnapshot = (
  reportId: string,
  signal: AbortSignal,
) => request(reportId, "GET", signal);

export function setReportGitHubSnapshot(
  reportId: string,
  snapshotId: string,
  signal: AbortSignal,
) {
  if (!UUID_PATTERN.test(snapshotId)) throw new Error("快照编号无效。");
  return request(reportId, "PUT", signal, snapshotId);
}

export const removeReportGitHubSnapshot = (
  reportId: string,
  signal: AbortSignal,
) => request(reportId, "DELETE", signal);
