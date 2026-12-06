"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

import {
  assessReportItem,
  getMatchReport,
  reportError,
  type MatchReport,
} from "@/lib/match-reports-api";

type ReportState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; report: MatchReport };

export function useMatchReport(
  reportId: string,
  operationLockRef: RefObject<symbol | null>,
) {
  const [state, setState] = useState<ReportState>({ status: "loading" });
  const [busy, setBusy] = useState(false);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pausing, setPausing] = useState(false);
  const request = useRef<AbortController | null>(null);
  const pauseAfterCurrent = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    // 打开报告只 GET，不自动创建或分析；刷新也不会产生模型调用。
    getMatchReport(reportId, controller.signal)
      .then((report) => {
        if (controller.signal.aborted) return;
        setState({ status: "ready", report });
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted)
          setState({ status: "error", message: reportError(caught) });
      })
      .finally(() => {
        if (request.current === controller) request.current = null;
      });
    return () => {
      controller.abort();
      request.current?.abort();
    };
  }, [reportId]);

  async function refresh() {
    if (request.current || operationLockRef.current) return;
    const token = Symbol("report-refresh");
    operationLockRef.current = token;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const report = await getMatchReport(reportId, controller.signal);
      if (!controller.signal.aborted) {
        setState({ status: "ready", report });
        setMessage("已读取服务端最新保存进度。");
      }
    } catch (caught) {
      if (!controller.signal.aborted) setError(reportError(caught));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      if (request.current === controller) request.current = null;
      if (operationLockRef.current === token) operationLockRef.current = null;
    }
  }

  async function analyze(requirementId?: string) {
    if (request.current || operationLockRef.current || state.status !== "ready")
      return;
    // 与快照关联共用同步锁，避免同一轮点击在 React 更新按钮前同时启动两种操作。
    const token = Symbol("report-analysis");
    operationLockRef.current = token;
    const controller = new AbortController();
    request.current = controller;
    pauseAfterCurrent.current = false;
    setBusy(true);
    setPausing(false);
    setError("");
    setMessage("");
    try {
      // 继续前先刷新，吸收其他页面或上次超时后已保存的结果，减少重复请求。
      let latest = await getMatchReport(reportId, controller.signal);
      if (controller.signal.aborted) return;
      setState({ status: "ready", report: latest });
      const done = new Set(latest.results.map((item) => item.requirement.id));
      const remaining = latest.requirements.filter(
        (item) =>
          !done.has(item.id) && (!requirementId || item.id === requirementId),
      );

      for (const requirement of remaining) {
        if (controller.signal.aborted || pauseAfterCurrent.current) break;
        setCurrentId(requirement.id);
        latest = await assessReportItem(
          latest,
          requirement.id,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        // 每条响应都已由后端提交，立即展示并保存最新进度，不等全部结束。
        setState({ status: "ready", report: latest });
      }
      if (!controller.signal.aborted) {
        setMessage(
          latest.status === "completed"
            ? "全部要求已分析并保存。"
            : pauseAfterCurrent.current
              ? "已暂停，完成的结果已保存，可稍后继续。"
              : remaining.length
                ? "本条结果已保存。"
                : "所选要求已有结果，无需重复分析。",
        );
      }
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(`${reportError(caught)} 已停止后续分析；已保存结果保留。`);
      // 请求超时不代表服务端没保存。只 GET 同步，不自动重试可能计费的 POST。
      try {
        const latest = await getMatchReport(reportId, controller.signal);
        if (!controller.signal.aborted)
          setState({ status: "ready", report: latest });
      } catch {
        /* 保留最近一次成功获取的进度，用户可以手动刷新。 */
      }
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false);
        setCurrentId(null);
        setPausing(false);
      }
      if (request.current === controller) request.current = null;
      if (operationLockRef.current === token) operationLockRef.current = null;
    }
  }

  function pause() {
    // 不取消当前 POST，等待它保存后再停，避免误以为客户端取消等于服务端撤销。
    pauseAfterCurrent.current = true;
    setPausing(true);
  }

  return {
    state,
    busy,
    currentId,
    message,
    error,
    pausing,
    refresh,
    analyze,
    pause,
  };
}
