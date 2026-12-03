// 前端共享的 API 配置与错误类型，岗位和资料库均使用这里的请求逻辑。
export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000"
).replace(/\/$/, "");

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
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (!response.ok) {
    throw new ApiError(
      response.status === 404 || response.status === 422
        ? "记录不存在或编号无效。"
        : `读取失败（HTTP ${response.status}），请稍后重试。`,
      response.status,
    );
  }
  return response.json() as Promise<T>;
}
