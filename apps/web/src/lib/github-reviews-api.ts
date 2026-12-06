import { API_BASE_URL, ApiError } from "./api";
import type { GitHubSnapshotSummary } from "./github-snapshots-api";
import type { JobRequirement } from "./job-assessment-api";

export type GitHubReviewSource = {
  source_index: number;
  source_kind: "readme" | "commit_message";
  source_url: string;
  quote: string;
  readme_blob_sha: string | null;
  commit_sha: string | null;
};
export type GitHubReview = {
  report_id: string;
  snapshot_id: string;
  requirement: JobRequirement;
  status: "documented" | "insufficient_evidence";
  reason: string;
  suggestion: string;
  sources: GitHubReviewSource[];
  created_at: string;
  scope: "repository_content";
  notice: string;
};
export type GitHubReviewContext = {
  reportId: string;
  requirements: JobRequirement[];
  snapshot: GitHubSnapshotSummary | null;
};

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function validSource(value: unknown, snapshot: GitHubSnapshotSummary): boolean {
  if (
    !object(value) ||
    !Number.isInteger(value.source_index) ||
    (value.source_index as number) < 1 ||
    typeof value.quote !== "string" ||
    !value.quote.trim() ||
    Array.from(value.quote).length > 1200 ||
    typeof value.source_url !== "string"
  )
    return false;
  try {
    const url = new URL(value.source_url);
    const prefix = `/${snapshot.owner}/${snapshot.repo}`.toLowerCase();
    if (
      url.protocol !== "https:" ||
      url.hostname !== "github.com" ||
      url.username ||
      url.password ||
      url.port
    )
      return false;
    if (value.source_kind === "readme")
      return (
        value.readme_blob_sha === snapshot.readme_blob_sha &&
        value.commit_sha === null &&
        url.pathname.toLowerCase().startsWith(`${prefix}/blob/`)
      );
    if (value.source_kind === "commit_message")
      return (
        value.readme_blob_sha === null &&
        typeof value.commit_sha === "string" &&
        /^[0-9a-f]{40,64}$/i.test(value.commit_sha) &&
        url.pathname.toLowerCase() ===
          `${prefix}/commit/${value.commit_sha.toLowerCase()}`
      );
    return false;
  } catch {
    return false;
  }
}
function validateReview(
  body: unknown,
  context: GitHubReviewContext,
): GitHubReview {
  const snapshot = context.snapshot;
  if (
    !object(body) ||
    !snapshot ||
    typeof body.report_id !== "string" ||
    body.report_id.toLowerCase() !== context.reportId.toLowerCase() ||
    typeof body.snapshot_id !== "string" ||
    body.snapshot_id.toLowerCase() !== snapshot.id.toLowerCase() ||
    !object(body.requirement) ||
    typeof body.requirement.id !== "string" ||
    body.scope !== "repository_content" ||
    !["documented", "insufficient_evidence"].includes(String(body.status)) ||
    typeof body.reason !== "string" ||
    !body.reason.trim() ||
    typeof body.suggestion !== "string" ||
    !body.suggestion.trim() ||
    typeof body.notice !== "string" ||
    typeof body.created_at !== "string" ||
    Number.isNaN(Date.parse(body.created_at)) ||
    !Array.isArray(body.sources) ||
    body.sources.length > 5 ||
    !body.sources.every((item) => validSource(item, snapshot)) ||
    (body.status === "documented" &&
      !body.sources.some(
        (item) => object(item) && item.source_kind === "readme",
      ))
  )
    throw new Error(
      "项目核对结果与报告、关联快照或引用版本不一致，请刷新关联和核对记录。",
    );
  const requirement = context.requirements.find(
    (item) => item.id === (body.requirement as Record<string, unknown>).id,
  );
  if (
    !requirement ||
    requirement.category !== body.requirement.category ||
    requirement.description !== body.requirement.description
  )
    throw new Error("项目核对结果与报告保存的要求不一致，已停止展示。");
  return body as GitHubReview;
}
async function request(
  path: string,
  signal: AbortSignal,
  method: "GET" | "POST" = "GET",
): Promise<unknown> {
  const response = await fetch(`${API_BASE_URL}/api/match-reports${path}`, {
    method,
    cache: "no-store",
    signal: AbortSignal.any([
      signal,
      AbortSignal.timeout(method === "GET" ? 15000 : 100000),
    ]),
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = object(body) ? body.detail : null;
    throw new ApiError(
      typeof detail === "string"
        ? detail
        : `项目核对请求失败（HTTP ${response.status}），请刷新后重试。`,
      response.status,
    );
  }
  return body;
}
export async function listGitHubReviews(
  context: GitHubReviewContext,
  signal: AbortSignal,
): Promise<GitHubReview[]> {
  const body = await request(
    `/${encodeURIComponent(context.reportId)}/github-reviews`,
    signal,
  );
  if (
    !object(body) ||
    typeof body.report_id !== "string" ||
    body.report_id.toLowerCase() !== context.reportId.toLowerCase() ||
    !Array.isArray(body.items)
  )
    throw new Error("项目核对列表格式不完整，或属于其他报告。");
  const items = body.items.map((item) => validateReview(item, context));
  if (new Set(items.map((item) => item.requirement.id)).size !== items.length)
    throw new Error("项目核对记录存在重复要求编号。");
  return items;
}
export async function createGitHubReview(
  context: GitHubReviewContext,
  requirementId: string,
  signal: AbortSignal,
): Promise<GitHubReview> {
  if (!context.snapshot) throw new Error("请先关联 GitHub 资料快照。");
  const body = await request(
    `/${encodeURIComponent(context.reportId)}/requirements/${encodeURIComponent(requirementId)}/github-review`,
    signal,
    "POST",
  );
  const result = validateReview(body, context);
  if (result.requirement.id !== requirementId)
    throw new Error("返回了其他要求的项目核对结果。");
  return result;
}
