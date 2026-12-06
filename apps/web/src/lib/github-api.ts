import { API_BASE_URL, ApiError } from "./api";

export type GitHubTools = {
  transport: "stdio";
  tools: {
    name: string;
    description: string;
    input_schema: Record<string, unknown>;
  }[];
};

export type GitHubEvidence = {
  owner: string;
  repo: string;
  fetched_at: string;
  repository: {
    full_name: string;
    description: string | null;
    language: string | null;
    default_branch: string;
    archived: boolean;
    updated_at: string;
    source_url: string;
    scope: "public_repository_metadata";
  };
  readme: {
    path: string;
    blob_sha: string;
    text: string;
    truncated: boolean;
    total_chars: number;
    source_url: string;
    scope: "repository_readme_description";
    notice: string;
  };
  commits: {
    items: {
      sha: string;
      message: string;
      author_name: string | null;
      authored_at: string | null;
      source_url: string;
    }[];
    scope: "recent_repository_commits";
    notice: string;
  };
  scope: "public_repository_content";
  notice: string;
};

export type GitHubRequest = {
  owner: string;
  repo: string;
  commit_limit: number;
};
const TOOL_NAMES = new Set([
  "get_repository",
  "get_readme",
  "list_recent_commits",
]);

export function repositoryInputError(input: GitHubRequest): string {
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(input.owner))
    return "请填写有效的 GitHub 用户或组织名，例如 ANONTOKYOO111。";
  if (
    !/^[A-Za-z0-9_.-]{1,100}$/.test(input.repo) ||
    [".", ".."].includes(input.repo)
  )
    return "请填写仓库名称，例如 jobpilot；无需填写完整网址。";
  if (
    !Number.isInteger(input.commit_limit) ||
    input.commit_limit < 1 ||
    input.commit_limit > 10
  )
    return "提交数量须为 1～10 的整数。";
  return "";
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
const date = (value: unknown): value is string =>
  typeof value === "string" && !Number.isNaN(Date.parse(value));
const nullableString = (value: unknown) =>
  value === null || typeof value === "string";

function githubUrl(value: unknown, owner: string, repo: string): boolean {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    const prefix = `/${owner}/${repo}`.toLowerCase();
    const path = url.pathname.toLowerCase();
    return (
      url.protocol === "https:" &&
      url.hostname === "github.com" &&
      !url.username &&
      !url.password &&
      !url.port &&
      (path === prefix || path.startsWith(`${prefix}/`))
    );
  } catch {
    return false;
  }
}

export async function githubRequest(
  path: string,
  signal: AbortSignal,
  input?: GitHubRequest,
): Promise<unknown> {
  const response = await fetch(`${API_BASE_URL}/api/github/${path}`, {
    method: input ? "POST" : "GET",
    cache: "no-store",
    headers: input ? { "Content-Type": "application/json" } : undefined,
    body: input ? JSON.stringify(input) : undefined,
    // 后端最多等 65 秒；浏览器多留一些时间接收结果和清理子进程。
    signal: AbortSignal.any([signal, AbortSignal.timeout(80000)]),
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = object(body) ? body.detail : null;
    throw new ApiError(
      typeof detail === "string"
        ? detail
        : response.status === 422
          ? "仓库参数无效，请检查用户、仓库名称和提交数量。"
          : response.status === 404
            ? "未找到 GitHub 接口，请检查后端是否已注册路由。"
            : `读取 GitHub 资料失败（HTTP ${response.status}），请重试。`,
      response.status,
    );
  }
  return body;
}

export async function discoverGitHubTools(
  signal: AbortSignal,
): Promise<GitHubTools> {
  const body = await githubRequest("tools", signal);
  if (
    !object(body) ||
    body.transport !== "stdio" ||
    !Array.isArray(body.tools) ||
    body.tools.length !== TOOL_NAMES.size ||
    new Set(body.tools.map((item) => (object(item) ? item.name : null)))
      .size !== TOOL_NAMES.size ||
    !body.tools.every(
      (item) =>
        object(item) &&
        typeof item.name === "string" &&
        TOOL_NAMES.has(item.name) &&
        typeof item.description === "string" &&
        object(item.input_schema),
    )
  )
    throw new Error("工具列表格式不完整，请检查后端与 MCP Server 版本。");
  return body as GitHubTools;
}

export async function fetchGitHubEvidence(
  input: GitHubRequest,
  signal: AbortSignal,
): Promise<GitHubEvidence> {
  const inputError = repositoryInputError(input);
  if (inputError) throw new Error(inputError);
  const body = await githubRequest("evidence", signal, input);
  return validateGitHubEvidence(body, input);
}

// 最新资料和历史快照共用校验，避免保存后绕过仓库身份与来源链接检查。
export function validateGitHubEvidence(
  body: unknown,
  input: GitHubRequest,
): GitHubEvidence {
  if (
    !object(body) ||
    typeof body.owner !== "string" ||
    body.owner.toLowerCase() !== input.owner.toLowerCase() ||
    typeof body.repo !== "string" ||
    body.repo.toLowerCase() !== input.repo.toLowerCase() ||
    !date(body.fetched_at) ||
    body.scope !== "public_repository_content" ||
    typeof body.notice !== "string" ||
    !object(body.repository) ||
    !object(body.readme) ||
    !object(body.commits)
  )
    throw new Error("资料响应与请求的仓库不一致，或格式不完整。");
  const { repository, readme, commits } = body;
  if (
    typeof repository.full_name !== "string" ||
    repository.full_name.toLowerCase() !==
      `${input.owner}/${input.repo}`.toLowerCase() ||
    !nullableString(repository.description) ||
    !nullableString(repository.language) ||
    typeof repository.default_branch !== "string" ||
    typeof repository.archived !== "boolean" ||
    !date(repository.updated_at) ||
    repository.scope !== "public_repository_metadata" ||
    !githubUrl(repository.source_url, input.owner, input.repo)
  )
    throw new Error("仓库信息或来源链接无效，请重新读取。");
  if (
    typeof readme.path !== "string" ||
    typeof readme.blob_sha !== "string" ||
    typeof readme.text !== "string" ||
    Array.from(readme.text).length > 20000 ||
    typeof readme.truncated !== "boolean" ||
    !Number.isSafeInteger(readme.total_chars) ||
    (readme.total_chars as number) < Array.from(readme.text).length ||
    readme.scope !== "repository_readme_description" ||
    typeof readme.notice !== "string" ||
    !githubUrl(readme.source_url, input.owner, input.repo)
  )
    throw new Error("README 或来源链接格式不完整，请重新读取。");
  if (
    commits.scope !== "recent_repository_commits" ||
    typeof commits.notice !== "string" ||
    !Array.isArray(commits.items) ||
    commits.items.length > input.commit_limit ||
    !commits.items.every(
      (item) =>
        object(item) &&
        typeof item.sha === "string" &&
        /^[0-9a-f]{40,64}$/i.test(item.sha) &&
        typeof item.message === "string" &&
        nullableString(item.author_name) &&
        (item.authored_at === null || date(item.authored_at)) &&
        githubUrl(item.source_url, input.owner, input.repo),
    )
  )
    throw new Error("提交记录或来源链接格式不完整，请重新读取。");
  return body as GitHubEvidence;
}

export function githubError(error: unknown): string {
  if (error instanceof Error && error.name === "TimeoutError")
    return "读取超时，请稍后重试。";
  if (error instanceof TypeError) return "无法连接后端，请检查网络和后端服务。";
  return error instanceof Error ? error.message : "读取失败，请重试。";
}
