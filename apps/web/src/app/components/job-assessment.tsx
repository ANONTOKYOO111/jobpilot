"use client";

import { LoaderCircle, ScanSearch } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { useApiData } from "@/hooks/use-api-data";
import { ApiError } from "@/lib/api";
import type { DocumentSummary } from "@/lib/documents-api";
import {
  assessJobRequirement,
  type AssessmentStatus,
  type JobRequirement,
  type JobRequirementsResponse,
  type RequirementAssessment,
} from "@/lib/job-assessment-api";
import { AssessmentDocumentPicker } from "./assessment-document-picker";
import { LoadingState, RequestError } from "./request-state";
import { MatchReportLauncher } from "./match-report-launcher";

export const STATUS_LABELS: Record<
  AssessmentStatus,
  { label: string; style: string }
> = {
  supported: { label: "有证据支持", style: "bg-[#e7f5ed] text-[#16794a]" },
  conflict: { label: "条件冲突", style: "bg-red-50 text-red-800" },
  insufficient_evidence: {
    label: "证据不足",
    style: "bg-amber-50 text-amber-800",
  },
};

export function JobAssessmentPanel({ jobId }: { jobId: string }) {
  const { state, reload } = useApiData<JobRequirementsResponse>(
    `/api/jobs/${encodeURIComponent(jobId)}/requirements`,
  );

  return (
    <section
      aria-label="岗位要求匹配"
      className="border-b border-[#e6e9ed] p-5 sm:p-8"
    >
      <h2 className="flex items-center gap-2 font-semibold">
        <ScanSearch aria-hidden="true" className="size-4" />
        岗位要求匹配
      </h2>
      <p className="mt-2 text-sm leading-6 text-[#69707a]">
        选择一份资料和一条要求，查看支持证据、条件冲突或证据缺口。
      </p>
      {state.status === "loading" && <LoadingState label="正在读取岗位要求…" />}
      {state.status === "error" && (
        <RequestError
          message={
            state.error instanceof ApiError && state.error.status === 409
              ? "请先完成上方的 AI 岗位解析，再点击重新加载。"
              : state.error.message
          }
          retry={reload}
        />
      )}
      {state.status === "success" &&
        (state.data.requirements.length === 0 ? (
          <div className="mt-4 rounded-md bg-[#f4f6f8] p-4 text-sm text-[#69707a]">
            <p>
              当前解析结果没有核心条件或加分条件，请对照原始 JD 检查解析结果。
            </p>
            <button
              type="button"
              onClick={reload}
              className="mt-3 rounded border border-[#cfd4da] bg-white px-3 py-2"
            >
              刷新要求
            </button>
          </div>
        ) : (
          <AssessmentForm
            jobId={jobId}
            requirements={state.data.requirements}
            refreshRequirements={reload}
          />
        ))}
    </section>
  );
}

function AssessmentForm({
  jobId,
  requirements,
  refreshRequirements,
}: {
  jobId: string;
  requirements: JobRequirement[];
  refreshRequirements: () => void;
}) {
  const [selectedDocument, setSelectedDocument] =
    useState<DocumentSummary | null>(null);
  const [requirementId, setRequirementId] = useState(requirements[0].id);
  const [loading, setLoading] = useState(false);
  const [creatingReport, setCreatingReport] = useState(false);
  const busy = loading || creatingReport;
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    assessment: RequirementAssessment;
    filename: string;
  } | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      request.current ||
      creatingReport ||
      !selectedDocument ||
      !requirementId
    )
      return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    setResult(null);

    try {
      const assessment = await assessJobRequirement(
        jobId,
        selectedDocument.id,
        requirementId,
        controller.signal,
      );
      if (!controller.signal.aborted)
        setResult({ assessment, filename: selectedDocument.filename });
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(
        caught instanceof ApiError ||
          (caught instanceof Error &&
            !(caught instanceof TypeError) &&
            caught.name !== "TimeoutError")
          ? caught.message
          : "分析超时或连接中断，请检查服务后重试。",
      );
    } finally {
      if (!controller.signal.aborted) setLoading(false);
      if (request.current === controller) request.current = null;
    }
  }

  return (
    <div className="mt-5 space-y-5">
      <AssessmentDocumentPicker
        selected={selectedDocument}
        disabled={busy}
        onSelect={(document) => {
          // 资料改变后清除旧结论，避免把 A 资料的分析误认为属于 B 资料。
          setSelectedDocument(document);
          setResult(null);
          setError("");
        }}
      />
      <MatchReportLauncher
        jobId={jobId}
        document={selectedDocument}
        disabled={loading}
        onCreatingChange={setCreatingReport}
      />
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="assessment-requirement"
            className="text-sm font-medium"
          >
            选择岗位要求
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={refreshRequirements}
            className="text-xs text-[#69707a] hover:text-[#17191c] disabled:opacity-40"
          >
            刷新要求
          </button>
        </div>
        <select
          id="assessment-requirement"
          value={requirementId}
          disabled={busy}
          onChange={(event) => {
            setRequirementId(event.target.value);
            setResult(null);
            setError("");
          }}
          className="w-full min-w-0 rounded-md border border-[#cfd4da] bg-white px-3 py-2.5 text-sm disabled:opacity-60"
        >
          {(["core", "bonus"] as const).map((category) => (
            <optgroup
              key={category}
              label={category === "core" ? "核心条件" : "加分条件"}
            >
              {requirements
                .filter((item) => item.category === category)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.id} · {item.description}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <p className="break-words text-sm leading-6 text-[#4e555f]">
          {requirements.find((item) => item.id === requirementId)?.description}
        </p>
        <p className="break-all text-xs text-[#69707a]">
          {selectedDocument
            ? `已选资料：${selectedDocument.filename}`
            : "请先从上方选择一份已准备的资料。"}
        </p>
        <button
          type="submit"
          disabled={busy || !selectedDocument}
          className="inline-flex items-center gap-2 rounded-md bg-[#17191c] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#30343a] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading && (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          )}
          {loading ? "正在检索并判断…" : "分析这条要求"}
        </button>
        <p className="text-xs leading-5 text-[#69707a]">
          每次分析会调用模型服务。本页结果暂不保存，刷新后需要重新分析。
        </p>
      </form>
      {loading && (
        <p role="status" className="text-sm text-[#69707a]">
          正在查找相关经历并核对条件，请稍候。
        </p>
      )}
      {error && (
        <div className="rounded-md border border-red-100 bg-red-50 p-4">
          <p
            role="alert"
            className="break-words text-sm leading-6 text-red-800"
          >
            {error}
          </p>
          <Link
            href="/documents"
            className="mt-2 inline-block text-sm font-medium text-blue-700 hover:underline"
          >
            前往资料库检查或准备资料
          </Link>
        </div>
      )}
      {result && (
        <AssessmentResult
          result={result.assessment}
          filename={result.filename}
        />
      )}
    </div>
  );
}

export function AssessmentResult({
  result,
  filename,
}: {
  result: RequirementAssessment;
  filename: string;
}) {
  const status = STATUS_LABELS[result.status];
  return (
    <section
      aria-label="单条要求分析结果"
      aria-live="polite"
      className="rounded-md border border-[#dfe3e8] bg-[#fafbfc] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-sm font-semibold">分析结果</h3>
        <span
          className={`rounded px-2.5 py-1 text-xs font-semibold ${status.style}`}
        >
          {status.label}
        </span>
      </div>
      {/* 使用响应中的要求和提交时的文件名，让结果明确对应分析时的选择。 */}
      <p className="mt-3 break-words text-sm font-medium">
        {result.requirement.category === "core" ? "核心条件" : "加分条件"} ·{" "}
        {result.requirement.description}
      </p>
      <p className="mt-2 break-all text-xs text-[#69707a]">资料：{filename}</p>
      <p className="mt-3 text-xs leading-5 text-[#69707a]">{result.notice}</p>
      <h4 className="mt-5 text-sm font-semibold">判断理由</h4>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-[#363a40]">
        {result.reason}
      </p>
      <h4 className="mt-4 text-sm font-semibold">下一步建议</h4>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-[#363a40]">
        {result.suggestion}
      </p>
      <h4 className="mt-5 text-sm font-semibold">引用原文</h4>
      {result.sources.length === 0 ? (
        <p className="mt-2 text-sm text-[#69707a]">
          本次没有可用引用，不能据此推断候选人不具备该能力。
        </p>
      ) : (
        <ul className="mt-3 space-y-3">
          {result.sources.map((source, index) => (
            <li
              key={`${source.chunk_id}-${index}`}
              className="rounded-md border border-[#dfe3e8] bg-white p-3"
            >
              <p className="break-all text-xs text-[#69707a]">
                来源 {source.source_index} · {source.filename} · 第{" "}
                {source.page} 页 · 片段 {source.chunk_index}
              </p>
              <blockquote className="mt-2 whitespace-pre-wrap break-words border-l-2 border-blue-200 pl-3 text-sm leading-6 text-[#363a40]">
                {source.quote}
              </blockquote>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
