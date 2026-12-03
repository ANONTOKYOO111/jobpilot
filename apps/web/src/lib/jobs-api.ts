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
