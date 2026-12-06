import { readApi } from "./api";
import {
  githubRequest,
  repositoryInputError,
  validateGitHubEvidence,
  type GitHubEvidence,
  type GitHubRequest,
} from "./github-api";
import { UUID_PATTERN } from "./match-reports-api";

export type GitHubSnapshotSummary = {
  id: string;
  owner: string;
  repo: string;
  full_name: string;
  commit_limit: number;
  commit_count: number;
  readme_blob_sha: string;
  readme_truncated: boolean;
  fetched_at: string;
  created_at: string;
};
export type GitHubSnapshot = GitHubSnapshotSummary & {
  evidence: GitHubEvidence;
};
export type GitHubSnapshotSaveResult = {
  reused: boolean;
  snapshot: GitHubSnapshot;
};
export type GitHubSnapshotList = {
  items: GitHubSnapshotSummary[];
  total: number;
  offset: number;
  limit: number;
};
export type SnapshotFilter = { owner?: string; repo?: string };

export function snapshotFilterError(filter: SnapshotFilter) {
  return repositoryInputError({
    owner: filter.owner ?? "x",
    repo: filter.repo ?? "x",
    commit_limit: 3,
  });
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function date(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

export function validateGitHubSnapshotSummary(
  body: unknown,
): GitHubSnapshotSummary {
  if (
    !object(body) ||
    typeof body.id !== "string" ||
    !UUID_PATTERN.test(body.id) ||
    typeof body.owner !== "string" ||
    typeof body.repo !== "string" ||
    snapshotFilterError({ owner: body.owner, repo: body.repo }) ||
    typeof body.full_name !== "string" ||
    body.full_name.toLowerCase() !==
      `${body.owner}/${body.repo}`.toLowerCase() ||
    !Number.isInteger(body.commit_limit) ||
    (body.commit_limit as number) < 1 ||
    (body.commit_limit as number) > 10 ||
    !Number.isInteger(body.commit_count) ||
    (body.commit_count as number) < 0 ||
    (body.commit_count as number) > (body.commit_limit as number) ||
    typeof body.readme_blob_sha !== "string" ||
    !/^[0-9a-f]{40,64}$/i.test(body.readme_blob_sha) ||
    typeof body.readme_truncated !== "boolean" ||
    !date(body.fetched_at) ||
    !date(body.created_at)
  )
    throw new Error("快照摘要格式不完整，请重新加载。");
  return body as GitHubSnapshotSummary;
}

function validateSnapshot(body: unknown): GitHubSnapshot {
  const summary = validateGitHubSnapshotSummary(body);
  if (!object(body)) throw new Error("快照格式不正确。");
  const evidence = validateGitHubEvidence(body.evidence, {
    owner: summary.owner,
    repo: summary.repo,
    commit_limit: summary.commit_limit,
  });
  if (
    summary.full_name.toLowerCase() !==
      evidence.repository.full_name.toLowerCase() ||
    summary.readme_blob_sha !== evidence.readme.blob_sha ||
    summary.readme_truncated !== evidence.readme.truncated ||
    summary.commit_count !== evidence.commits.items.length ||
    Date.parse(summary.fetched_at) !== Date.parse(evidence.fetched_at)
  )
    throw new Error("快照摘要与保存的原文不一致，已停止展示。");
  return { ...summary, evidence };
}

export async function saveGitHubSnapshot(
  input: GitHubRequest,
  signal: AbortSignal,
): Promise<GitHubSnapshotSaveResult> {
  const error = repositoryInputError(input);
  if (error) throw new Error(error);
  const body = await githubRequest("snapshots", signal, input);
  if (!object(body) || typeof body.reused !== "boolean")
    throw new Error("保存响应格式不完整，请先查看快照历史确认结果。");
  const snapshot = validateSnapshot(body.snapshot);
  if (
    snapshot.owner.toLowerCase() !== input.owner.toLowerCase() ||
    snapshot.repo.toLowerCase() !== input.repo.toLowerCase() ||
    snapshot.commit_limit !== input.commit_limit
  )
    throw new Error("保存结果与所选仓库或提交范围不一致，请查看快照历史。");
  return { reused: body.reused, snapshot };
}

export async function getGitHubSnapshot(
  id: string,
  signal: AbortSignal,
): Promise<GitHubSnapshot> {
  const body = await readApi<unknown>(
    `/api/github/snapshots/${encodeURIComponent(id)}`,
    signal,
  );
  const snapshot = validateSnapshot(body);
  if (snapshot.id.toLowerCase() !== id.toLowerCase())
    throw new Error("返回了其他快照，已停止展示。");
  return snapshot;
}

export async function listGitHubSnapshots(
  page: number,
  filter: SnapshotFilter,
  signal: AbortSignal,
): Promise<GitHubSnapshotList> {
  const offset = (page - 1) * 10;
  const params = new URLSearchParams({ offset: String(offset), limit: "10" });
  if (filter.owner) params.set("owner", filter.owner);
  if (filter.repo) params.set("repo", filter.repo);
  const body = await readApi<unknown>(
    `/api/github/snapshots?${params}`,
    signal,
  );
  if (
    !object(body) ||
    !Array.isArray(body.items) ||
    body.items.length > 10 ||
    body.offset !== offset ||
    body.limit !== 10 ||
    !Number.isSafeInteger(body.total) ||
    (body.total as number) < 0
  )
    throw new Error("快照列表分页信息不完整，请重新加载。");
  const items = body.items.map(validateGitHubSnapshotSummary);
  if (
    new Set(items.map((item) => item.id.toLowerCase())).size !== items.length ||
    items.some(
      (item) =>
        (filter.owner !== undefined &&
          item.owner.toLowerCase() !== filter.owner.toLowerCase()) ||
        (filter.repo !== undefined &&
          item.repo.toLowerCase() !== filter.repo.toLowerCase()),
    )
  )
    throw new Error("快照列表与筛选条件不一致，请重新加载。");
  return { items, offset, limit: 10, total: body.total as number };
}
