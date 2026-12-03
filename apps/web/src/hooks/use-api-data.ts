"use client";

import { useEffect, useState } from "react";

import { ApiError, readApi } from "@/lib/jobs-api";

type LoadState<T> =
  | { status: "loading" }
  | { status: "success"; data: T }
  | { status: "error"; error: Error };

export function useApiData<T>(path: string) {
  const [attempt, setAttempt] = useState(0);
  const requestKey = `${path}:${attempt}`;
  const [result, setResult] = useState<{
    key: string;
    state: LoadState<T>;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    readApi<T>(path, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setResult({ key: requestKey, state: { status: "success", data } });
        }
      })
      .catch((error: unknown) => {
        // 翻页或离开页面时会主动取消请求，这不属于需要展示的错误。
        if (controller.signal.aborted) return;

        const message =
          error instanceof Error && error.name === "TimeoutError"
            ? "请求超时，请重试。"
            : "无法读取岗位，请检查网络和后端服务后重试。";
        setResult({
          key: requestKey,
          state: {
            status: "error",
            error: error instanceof ApiError ? error : new Error(message),
          },
        });
      });

    // 防止慢请求在离开页面后继续更新状态，或覆盖新一页的数据。
    return () => controller.abort();
  }, [path, requestKey]);

  // 地址或重试次数改变时，旧结果不再属于当前请求，立即显示加载状态。
  const state: LoadState<T> =
    result?.key === requestKey ? result.state : { status: "loading" };

  return { state, reload: () => setAttempt((value) => value + 1) };
}
