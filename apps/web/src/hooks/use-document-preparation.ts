"use client";

import { useEffect, useRef, useState } from "react";

import {
  prepareDocument,
  type PreparationResult,
  type PreparationStep,
} from "@/lib/documents-api";

export type PreparationState =
  | { status: "unconfirmed" }
  | { status: "required" }
  | { status: "chunking" | "embedding" }
  | { status: "ready"; result: PreparationResult }
  | { status: "error"; step: PreparationStep; message: string };

export function useDocumentPreparation(documentId: string) {
  // 后端没有查询向量状态的接口，初始不假定资料未处理。
  const [state, setState] = useState<PreparationState>({
    status: "unconfirmed",
  });
  const activeRequest = useRef<AbortController | null>(null);

  useEffect(() => () => activeRequest.current?.abort(), []);

  async function prepare() {
    // ref 立即生效，阻止双击造成两次模型请求。
    if (activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    let step: PreparationStep = "chunking";

    try {
      const result = await prepareDocument(
        documentId,
        controller.signal,
        (next) => {
          step = next;
          if (!controller.signal.aborted) setState({ status: next });
        },
      );
      if (!controller.signal.aborted) setState({ status: "ready", result });
    } catch (error) {
      // 切换资料时停止更新，旧请求不会覆盖另一份文档的状态。
      if (controller.signal.aborted) return;
      const message =
        error instanceof Error && error.name === "TimeoutError"
          ? "等待准备结果超时。服务端可能仍在处理，稍后点击重试确认，已完成的结果会复用。"
          : error instanceof TypeError
            ? "连接中断，请检查后端服务后重试，已完成的结果会复用。"
            : error instanceof Error
              ? error.message
              : "准备失败，请稍后重试。";
      setState({ status: "error", step, message });
    } finally {
      if (activeRequest.current === controller) activeRequest.current = null;
    }
  }

  return {
    state,
    prepare,
    preparing: state.status === "chunking" || state.status === "embedding",
    requirePreparation: () => setState({ status: "required" }),
  };
}
