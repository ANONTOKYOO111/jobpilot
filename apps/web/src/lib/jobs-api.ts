// 与后端 JobRead、JobListResponse 保持一致，列表和详情共用数据类型。
export type Job = {
  id: string;
  title: string;
  company: string | null;
  description: string;
  source_url: string | null;
  created_at: string;
};

export type JobListResponse = {
  items: Job[];
  total: number;
  offset: number;
  limit: number;
};

export type JobExtraction = {
  location: string | null;
  salary: string | null;
  education: string | null;
  work_mode: "现场" | "远程" | "混合" | null;
  work_days_per_week: number | null;
  internship_months: number | null;
  required_skills: string[];
  bonus_skills: string[];
  core_requirements: string[];
  bonus_requirements: string[];
};

export type JobAnalysis = {
  job_id: string;
  model: string;
  result: JobExtraction;
  created_at: string;
};

// 只有用户主动点击才发起 POST；打开或刷新详情只读取数据库缓存。
export async function parseJob(jobId: string): Promise<JobAnalysis> {
  const response = await fetch(
    `${API_BASE_URL}/api/jobs/${encodeURIComponent(jobId)}/analysis`,
    {
      method: "POST",
      // 后端最多进行两次模型调用，每次最多 60 秒。
      signal: AbortSignal.timeout(130000),
    },
  );
  const body: unknown = await response.json();
  if (!response.ok) {
    const detail =
      typeof body === "object" && body !== null && "detail" in body
        ? body.detail
        : null;
    throw new ApiError(
      typeof detail === "string" ? detail : "解析失败，请稍后重试。",
      response.status,
    );
  }
  return body as JobAnalysis;
}

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000"
).replace(/\/$/, "");

// 保留 HTTP 状态码，让详情页可以区分“岗位不存在”和“网络故障”。
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function readApi<T>(
  path: string,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    // 每次打开页面都读取最新数据，不使用浏览器中的旧响应。
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });

  if (!response.ok) {
    const message =
      response.status === 404 || response.status === 422
        ? "岗位不存在或编号无效。"
        : `读取失败（HTTP ${response.status}），请稍后重试。`;
    throw new ApiError(message, response.status);
  }

  return response.json() as Promise<T>;
}

export function formatJobDate(value: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}
