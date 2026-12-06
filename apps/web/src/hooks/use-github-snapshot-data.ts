"use client";

import { useEffect, useState } from "react";
import { githubError } from "@/lib/github-api";

type State<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "error"; message: string };

// 调用者通过 useCallback 固定 load；请求键变化时立即隐藏旧结果。
export function useGitHubSnapshotData<T>(
  key: string,
  load: (signal: AbortSignal) => Promise<T>,
) {
  const [attempt, setAttempt] = useState(0);
  const requestKey = `${key}:${attempt}`;
  const [result, setResult] = useState<{ key: string; state: State<T> } | null>(
    null,
  );
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted)
          setResult({ key: requestKey, state: { status: "ready", data } });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setResult({
            key: requestKey,
            state: { status: "error", message: githubError(error) },
          });
      });
    // 翻页、切换快照或离开页面时，不接受旧请求的后续响应。
    return () => controller.abort();
  }, [load, requestKey]);
  const state: State<T> =
    result?.key === requestKey ? result.state : { status: "loading" };
  return { state, reload: () => setAttempt((value) => value + 1) };
}
