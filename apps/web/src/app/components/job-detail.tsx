"use client";

import { ArrowLeft, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";

import { useApiData } from "@/hooks/use-api-data";
import { ApiError, formatJobDate, type Job } from "@/lib/jobs-api";
import { LoadingState, RequestError } from "./request-state";
import { JobAnalysisPanel } from "./job-analysis";
import { JobAssessmentPanel } from "./job-assessment";

export function JobDetail() {
  // [id] 文件夹对应 URL 中的岗位编号，例如 /jobs/e778ae27-...。
  const { id } = useParams<{ id: string }>();
  const { state, reload } = useApiData<Job>(
    `/api/jobs/${encodeURIComponent(id)}`,
  );

  return (
    <>
      <Link
        href="/jobs"
        className="mb-6 inline-flex items-center gap-2 text-sm text-[#69707a] hover:text-[#17191c]"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        返回岗位库
      </Link>
      <article className="rounded-lg border border-[#dfe3e8] bg-white">
        {state.status === "loading" && <LoadingState />}
        {state.status === "error" && (
          <RequestError
            message={state.error.message}
            // 无效编号或不存在的岗位无法通过重试找回，返回岗位库即可。
            retry={
              state.error instanceof ApiError &&
              [404, 422].includes(state.error.status)
                ? undefined
                : reload
            }
          />
        )}
        {state.status === "success" && (
          <>
            <header className="border-b border-[#e6e9ed] p-5 sm:p-8">
              <p className="mb-3 text-xs font-semibold text-[#69707a]">
                岗位详情
              </p>
              <h1 className="break-words text-2xl font-semibold sm:text-3xl">
                {state.data.title}
              </h1>
              <p className="mt-3 break-words text-[#69707a]">
                {state.data.company || "未填写公司"}
              </p>
              <p className="mt-3 text-sm text-[#7b828c]">
                保存于{" "}
                <time dateTime={state.data.created_at}>
                  {formatJobDate(state.data.created_at)}
                </time>
              </p>
              {state.data.source_url && (
                <a
                  href={state.data.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-blue-700 hover:underline"
                >
                  查看原始岗位
                  <ExternalLink aria-hidden="true" className="size-3.5" />
                </a>
              )}
            </header>
            <JobAnalysisPanel key={state.data.id} jobId={state.data.id} />
            <JobAssessmentPanel
              key={`assessment-${state.data.id}`}
              jobId={state.data.id}
            />
            <section className="p-5 sm:p-8" aria-label="完整岗位描述">
              <h2 className="mb-4 text-sm font-semibold">岗位描述</h2>
              {/* 保留原始换行；直接渲染文本，避免将 JD 当作 HTML 执行。 */}
              <p className="whitespace-pre-wrap break-words text-sm leading-7 text-[#363a40]">
                {state.data.description}
              </p>
            </section>
            <footer className="border-t border-[#e6e9ed] px-5 py-4 text-xs text-[#7b828c] sm:px-8">
              岗位编号：
              <span className="break-all font-mono">{state.data.id}</span>
            </footer>
          </>
        )}
      </article>
    </>
  );
}
