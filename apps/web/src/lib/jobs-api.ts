import { API_BASE_URL, ApiError } from "./api";

// 保留原有导入入口，已完成的岗位页面可以继续使用同一套错误类型。
export { ApiError, readApi } from "./api";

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

export function formatJobDate(value: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}
