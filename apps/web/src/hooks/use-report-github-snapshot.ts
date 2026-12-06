"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { ApiError } from "@/lib/api";
import { githubError } from "@/lib/github-api";
import {
  getReportGitHubSnapshot,
  removeReportGitHubSnapshot,
  setReportGitHubSnapshot,
  type ReportGitHubSnapshot,
} from "@/lib/report-github-snapshot-api";

type State =
  | { status: "loading" }
  | { status: "ready"; data: ReportGitHubSnapshot }
  | { status: "error"; message: string };

export function useReportGitHubSnapshot(
  reportId: string,
  operationLockRef: RefObject<symbol | null>,
  onBusyChange: (busy: boolean) => void,
) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [serverLocked, setServerLocked] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    getReportGitHubSnapshot(reportId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ status: "ready", data });
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted)
          setState({ status: "error", message: githubError(caught) });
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
    const controller = new AbortController();
    request.current = controller;
    const token = Symbol("snapshot-refresh");
    operationLockRef.current = token;
    setBusy(true);
    onBusyChange(true);
    setError("");
    setMessage("");
    try {
      const data = await getReportGitHubSnapshot(reportId, controller.signal);
      if (!controller.signal.aborted) {
        setState({ status: "ready", data });
        setNeedsRefresh(false);
        setMessage("已读取服务端保存的关联。");
      }
    } catch (caught) {
      if (!controller.signal.aborted) {
        setError(githubError(caught));
        setNeedsRefresh(true);
      }
    } finally {
      if (request.current === controller) request.current = null;
      if (operationLockRef.current === token) operationLockRef.current = null;
      if (!controller.signal.aborted) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  }

  async function change(
    snapshotId: string | null,
  ): Promise<"saved" | "conflict" | "failed"> {
    if (
      request.current ||
      operationLockRef.current ||
      needsRefresh ||
      serverLocked ||
      state.status !== "ready"
    )
      return "failed";
    const controller = new AbortController();
    request.current = controller;
    const token = Symbol("snapshot-change");
    operationLockRef.current = token;
    setBusy(true);
    onBusyChange(true);
    setError("");
    setMessage("");
    try {
      const data =
        snapshotId === null
          ? await removeReportGitHubSnapshot(reportId, controller.signal)
          : await setReportGitHubSnapshot(
              reportId,
              snapshotId,
              controller.signal,
            );
      if (controller.signal.aborted) return "failed";
      setState({ status: "ready", data });
      setMessage(
        snapshotId
          ? "已保存报告的项目参考资料关联。"
          : "已取消关联，原快照仍保留在历史中。",
      );
      return "saved";
    } catch (caught) {
      if (controller.signal.aborted) return "failed";
      const conflict = caught instanceof ApiError && caught.status === 409;
      setError(
        `${githubError(caught)} 已停止操作；请刷新关联，确认服务端当前记录。`,
      );
      setNeedsRefresh(true);
      if (conflict) setServerLocked(true);
      // 失败或响应丢失时不自动重复写入，也不把旧关联当作本次操作成功。
      return conflict ? "conflict" : "failed";
    } finally {
      if (request.current === controller) request.current = null;
      if (operationLockRef.current === token) operationLockRef.current = null;
      if (!controller.signal.aborted) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  }

  return {
    state,
    busy,
    error,
    message,
    needsRefresh,
    serverLocked,
    refresh,
    change,
  };
}
