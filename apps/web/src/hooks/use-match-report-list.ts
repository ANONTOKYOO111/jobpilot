"use client";

import { useEffect, useState } from "react";

import {
  listMatchReports,
  type MatchReportListResponse,
} from "@/lib/match-reports-api";

type ListState =
  | { status: "loading" }
  | { status: "ready"; data: MatchReportListResponse }
  | { status: "error"; message: string };

export function useMatchReportList(page: number, jobId?: string) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    state: ListState;
  } | null>(null);
  const key = `${jobId ?? "all"}:${page}:${attempt}`;

  useEffect(() => {
    const controller = new AbortController();
    listMatchReports(
      { offset: (page - 1) * 10, limit: 10, jobId },
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted)
          setResult({ key, state: { status: "ready", data } });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          error instanceof TypeError
            ? "无法连接报告服务，请检查网络和后端后重试。"
            : error instanceof Error && error.name === "TimeoutError"
              ? "读取报告列表超时，请重试。"
              : error instanceof Error
                ? error.message
                : "无法读取报告列表，请重试。";
        setResult({ key, state: { status: "error", message } });
      });
    // 翻页、切换岗位或离开页面时取消旧请求，防止慢响应覆盖当前列表。
    return () => controller.abort();
  }, [page, jobId, key]);

  const state: ListState =
    result?.key === key ? result.state : { status: "loading" };
  return { state, reload: () => setAttempt((value) => value + 1) };
}
