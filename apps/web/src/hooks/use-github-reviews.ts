"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { githubError } from "@/lib/github-api";
import {
  createGitHubReview,
  listGitHubReviews,
  type GitHubReview,
  type GitHubReviewContext,
} from "@/lib/github-reviews-api";

type State =
  | { status: "loading" }
  | { status: "ready"; items: GitHubReview[] }
  | { status: "error"; message: string };

export function useGitHubReviews(
  context: GitHubReviewContext | null,
  operationLockRef: RefObject<symbol | null>,
) {
  const [result, setResult] = useState<{ key: string; state: State } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const requestRef = useRef<AbortController | null>(null);
  // 相同要求与快照共用请求键，文档分析进度变化不自动重复查询项目记录。
  const key = context ? JSON.stringify(context) : "waiting";
  const contextRef = useRef(context);
  useEffect(() => {
    contextRef.current = context;
  }, [context]);
  useEffect(() => {
    if (!contextRef.current || key === "waiting") return;
    const controller = new AbortController();
    requestRef.current = controller;
    listGitHubReviews(contextRef.current, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setResult({ key, state: { status: "ready", items } });
          setUncertain(false);
        }
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted)
          setResult({
            key,
            state: { status: "error", message: githubError(caught) },
          });
      })
      .finally(() => {
        if (requestRef.current === controller) requestRef.current = null;
      });
    return () => {
      controller.abort();
      requestRef.current?.abort();
    };
  }, [key]);
  const state: State =
    result?.key === key ? result.state : { status: "loading" };

  async function refresh() {
    if (!context || requestRef.current || operationLockRef.current) return;
    const token = Symbol("github-reviews-refresh");
    operationLockRef.current = token;
    const controller = new AbortController();
    requestRef.current = controller;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const items = await listGitHubReviews(context, controller.signal);
      if (!controller.signal.aborted) {
        setResult({ key, state: { status: "ready", items } });
        setUncertain(false);
        setMessage("已读取保存的项目核对记录。");
      }
    } catch (caught) {
      if (!controller.signal.aborted) {
        setError(githubError(caught));
        setUncertain(true);
      }
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      if (operationLockRef.current === token) operationLockRef.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function review(requirementId: string) {
    if (
      !context?.snapshot ||
      requestRef.current ||
      operationLockRef.current ||
      state.status !== "ready" ||
      uncertain
    )
      return;
    const token = Symbol("github-review");
    operationLockRef.current = token;
    const controller = new AbortController();
    requestRef.current = controller;
    setBusy(true);
    setCurrentId(requirementId);
    setError("");
    setMessage("");
    try {
      // 先读取其他页面已保存的结果；不自动重复发送可能计费的模型请求。
      let items = await listGitHubReviews(context, controller.signal);
      if (controller.signal.aborted) return;
      setResult({ key, state: { status: "ready", items } });
      if (items.some((item) => item.requirement.id === requirementId)) {
        setMessage("该要求已有项目核对结果，已读取保存的记录。");
        return;
      }
      const saved = await createGitHubReview(
        context,
        requirementId,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      items = [...items, saved];
      setResult({ key, state: { status: "ready", items } });
      setUncertain(false);
      setMessage("本条项目资料核对已保存；文档匹配结果和进度保持不变。");
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(`${githubError(caught)} 已停止核对，不自动重试模型请求。`);
      setUncertain(true);
      try {
        const items = await listGitHubReviews(context, controller.signal);
        if (!controller.signal.aborted) {
          setResult({ key, state: { status: "ready", items } });
          setUncertain(false);
        }
      } catch {
        /* 保留旧结果，在确认服务端状态前禁止更换关联或再次核对。 */
      }
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      if (operationLockRef.current === token) operationLockRef.current = null;
      if (!controller.signal.aborted) {
        setBusy(false);
        setCurrentId(null);
      }
    }
  }

  return { state, busy, currentId, error, message, uncertain, refresh, review };
}
