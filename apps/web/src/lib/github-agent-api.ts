import { API_BASE_URL, ApiError } from "./api";
import { repositoryInputError, type GitHubRequest } from "./github-api";

export type GitHubAgentRequest = GitHubRequest & { question: string };
export type GitHubAgentSource = {
  source_index: number;
  source_kind: "repository_metadata" | "readme" | "commit_message";
  label: string;
  source_url: string;
  quote: string;
  readme_blob_sha: string | null;
  commit_sha: string | null;
};
export type GitHubAgentTrace = {
  step: number;
  tool_name: "get_repository" | "get_readme" | "list_recent_commits";
  arguments: { owner: string; repo: string; limit?: number };
  status: "success" | "error" | "reused";
  message: string;
};
export type GitHubAgentResponse = {
  owner: string;
  repo: string;
  question: string;
  answer: string;
  insufficient_evidence: boolean;
  sources: GitHubAgentSource[];
  tool_calls: GitHubAgentTrace[];
  model_rounds: number;
  finished_at: string;
  scope: "live_repository_content";
  notice: string;
};

export function agentInputError(input: GitHubAgentRequest): string {
  const repositoryError = repositoryInputError(input);
  if (repositoryError) return repositoryError;
  if (
    Array.from(input.question.trim()).length < 2 ||
    Array.from(input.question.trim()).length > 1000
  )
    return "问题需为 2～1000 个字符。";
  return "";
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
const TOOLS = new Set(["get_repository", "get_readme", "list_recent_commits"]);
const SHA = /^[0-9a-f]{40,64}$/i;

function validArguments(
  value: unknown,
  name: string,
  input: GitHubAgentRequest,
): value is GitHubAgentTrace["arguments"] {
  if (
    !object(value) ||
    typeof value.owner !== "string" ||
    typeof value.repo !== "string" ||
    value.owner.toLowerCase() !== input.owner.toLowerCase() ||
    value.repo.toLowerCase() !== input.repo.toLowerCase()
  )
    return false;
  const allowed =
    name === "list_recent_commits"
      ? ["owner", "repo", "limit"]
      : ["owner", "repo"];
  if (Object.keys(value).some((key) => !allowed.includes(key))) return false;
  return (
    name !== "list_recent_commits" ||
    (Number.isInteger(value.limit) &&
      (value.limit as number) >= 1 &&
      (value.limit as number) <= input.commit_limit)
  );
}

function validSource(
  value: unknown,
  input: GitHubAgentRequest,
  successfulTools: Set<string>,
): boolean {
  if (
    !object(value) ||
    !Number.isInteger(value.source_index) ||
    (value.source_index as number) < 1 ||
    typeof value.label !== "string" ||
    typeof value.quote !== "string" ||
    !value.quote.trim() ||
    Array.from(value.quote).length > 1200 ||
    typeof value.source_url !== "string"
  )
    return false;
  try {
    const url = new URL(value.source_url);
    const prefix = `/${input.owner}/${input.repo}`.toLowerCase();
    const path = url.pathname.toLowerCase();
    if (
      url.protocol !== "https:" ||
      url.hostname !== "github.com" ||
      url.port ||
      url.username ||
      url.password
    )
      return false;
    if (value.source_kind === "repository_metadata")
      return (
        successfulTools.has("get_repository") &&
        value.readme_blob_sha === null &&
        value.commit_sha === null &&
        (path === prefix || path === `${prefix}/`)
      );
    if (value.source_kind === "readme")
      return (
        successfulTools.has("get_readme") &&
        typeof value.readme_blob_sha === "string" &&
        SHA.test(value.readme_blob_sha) &&
        value.commit_sha === null &&
        path.startsWith(`${prefix}/blob/`)
      );
    if (value.source_kind === "commit_message")
      return (
        successfulTools.has("list_recent_commits") &&
        value.readme_blob_sha === null &&
        typeof value.commit_sha === "string" &&
        SHA.test(value.commit_sha) &&
        path === `${prefix}/commit/${value.commit_sha.toLowerCase()}`
      );
    return false;
  } catch {
    return false;
  }
}

function validateResponse(
  body: unknown,
  input: GitHubAgentRequest,
): GitHubAgentResponse {
  if (
    !object(body) ||
    typeof body.owner !== "string" ||
    body.owner.toLowerCase() !== input.owner.toLowerCase() ||
    typeof body.repo !== "string" ||
    body.repo.toLowerCase() !== input.repo.toLowerCase() ||
    body.question !== input.question ||
    typeof body.answer !== "string" ||
    !body.answer.trim() ||
    Array.from(body.answer).length > 4000 ||
    typeof body.insufficient_evidence !== "boolean" ||
    body.scope !== "live_repository_content" ||
    typeof body.notice !== "string" ||
    typeof body.finished_at !== "string" ||
    Number.isNaN(Date.parse(body.finished_at)) ||
    !Number.isInteger(body.model_rounds) ||
    (body.model_rounds as number) < 1 ||
    (body.model_rounds as number) > 5 ||
    !Array.isArray(body.tool_calls) ||
    body.tool_calls.length > 3 * ((body.model_rounds as number) - 1) ||
    !Array.isArray(body.sources) ||
    body.sources.length > 5
  )
    throw new Error(
      "Agent 返回内容与本次问题、仓库或执行范围不一致，已停止展示。",
    );
  const seen = new Map<string, string>();
  const successfulTools = new Set<string>();
  for (const [index, trace] of body.tool_calls.entries()) {
    if (
      !object(trace) ||
      trace.step !== index + 1 ||
      typeof trace.tool_name !== "string" ||
      !TOOLS.has(trace.tool_name) ||
      !validArguments(trace.arguments, trace.tool_name, input) ||
      typeof trace.message !== "string" ||
      !["success", "error", "reused"].includes(String(trace.status))
    )
      throw new Error(
        "Agent 工具记录包含未知工具、参数或步骤，请检查后端返回结果。",
      );
    const signature = `${trace.arguments.owner.toLowerCase()}/${trace.arguments.repo.toLowerCase()}:${trace.arguments.limit ?? ""}`;
    if (
      trace.status === "reused"
        ? seen.get(trace.tool_name) !== signature
        : seen.has(trace.tool_name)
    )
      throw new Error("Agent 工具复用记录不一致，已停止展示。");
    if (trace.status !== "reused") seen.set(trace.tool_name, signature);
    if (trace.status === "success") successfulTools.add(trace.tool_name);
  }
  if (
    (!body.insufficient_evidence && body.sources.length === 0) ||
    !body.sources.every((item) => validSource(item, input, successfulTools))
  )
    throw new Error(
      "Agent 引用缺少对应工具来源，或链接和版本信息无效，已停止展示。",
    );
  return body as GitHubAgentResponse;
}

export async function askGitHubAgent(
  input: GitHubAgentRequest,
  signal: AbortSignal,
): Promise<GitHubAgentResponse> {
  const error = agentInputError(input);
  if (error) throw new Error(error);
  const response = await fetch(`${API_BASE_URL}/api/github/agent`, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal: AbortSignal.any([signal, AbortSignal.timeout(80000)]),
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = object(body) ? body.detail : null;
    throw new ApiError(
      typeof detail === "string"
        ? detail
        : response.status === 422
          ? "Agent 参数无效，请检查仓库、问题和提交数量。"
          : `Agent 运行失败（HTTP ${response.status}），请检查后端后手动重试。`,
      response.status,
    );
  }
  return validateResponse(body, input);
}
