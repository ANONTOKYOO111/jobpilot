"use client";

import { CheckCircle2, Circle, LoaderCircle } from "lucide-react";

import type { PreparationState } from "@/hooks/use-document-preparation";

export function DocumentPreparation({
  state,
  disabled,
  onPrepare,
}: {
  state: PreparationState;
  disabled: boolean;
  onPrepare: () => void;
}) {
  const preparing = state.status === "chunking" || state.status === "embedding";
  const ready = state.status === "ready";
  const chunked =
    ready ||
    state.status === "embedding" ||
    (state.status === "error" && state.step === "embedding");
  const steps = [
    { label: "整理文本", active: state.status === "chunking", done: chunked },
    { label: "准备检索", active: state.status === "embedding", done: ready },
  ];

  return (
    <div className="rounded-md border border-[#dfe3e8] bg-[#fafbfc] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">资料准备</h3>
        <button
          type="button"
          onClick={onPrepare}
          disabled={disabled || preparing || ready}
          className="inline-flex min-h-9 items-center justify-center gap-2 rounded-md border border-[#cfd4da] bg-white px-3 py-2 text-sm font-medium hover:bg-[#edf1f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {preparing && (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          )}
          {ready
            ? "已准备，可提问"
            : preparing
              ? "正在准备…"
              : state.status === "error"
                ? "重试准备"
                : "准备资料"}
        </button>
      </div>
      <ol
        aria-label="资料准备进度"
        className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-[#69707a]"
      >
        {steps.map((step, index) => (
          <li
            key={step.label}
            aria-current={step.active ? "step" : undefined}
            className={`flex items-center gap-2 ${step.done ? "text-[#16794a]" : step.active ? "text-blue-700" : ""}`}
          >
            {step.done ? (
              <CheckCircle2 aria-hidden="true" className="size-4" />
            ) : step.active ? (
              <LoaderCircle
                aria-hidden="true"
                className="size-4 animate-spin"
              />
            ) : (
              <Circle aria-hidden="true" className="size-4" />
            )}
            {index + 1}. {step.label}
            {step.done ? "（已完成）" : step.active ? "（处理中）" : ""}
          </li>
        ))}
      </ol>
      <p role="status" className="mt-3 text-xs leading-5 text-[#69707a]">
        {ready
          ? `已准备 ${state.result.total} 个片段，本次新增 ${state.result.created} 个，复用 ${state.result.reused} 个。`
          : state.status === "required"
            ? "这份资料尚未准备完成，请先点击“准备资料”，完成后再提问。"
            : preparing
              ? "准备耗时取决于资料长度，完成后即可提问。"
              : state.status === "error"
                ? "准备未完成，可以重试；已完成的结果会复用。"
                : "新资料请先准备；已经准备过的资料可以直接提问。首次准备会调用模型服务。"}
      </p>
      {state.status === "error" && (
        <p
          role="alert"
          className="mt-2 break-words text-sm leading-6 text-red-700"
        >
          {state.message}
        </p>
      )}
    </div>
  );
}
