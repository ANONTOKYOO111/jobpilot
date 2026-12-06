"use client";

import { ArrowLeft, Copy, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useRef, useState } from "react";

import { useMatchReport } from "@/hooks/use-match-report";
import { useGitHubReviews } from "@/hooks/use-github-reviews";
import { useReportGitHubSnapshot } from "@/hooks/use-report-github-snapshot";
import { formatJobDate } from "@/lib/jobs-api";
import { UUID_PATTERN, type MatchReport } from "@/lib/match-reports-api";
import { AssessmentResult, STATUS_LABELS } from "./job-assessment";
import { LoadingState, RequestError } from "./request-state";
import { ReportGitHubSnapshotPanel } from "./report-github-snapshot";
import { GitHubReviewPanel } from "./github-review-panel";

export function MatchReportDetail() {
  const { id } = useParams<{ id: string }>();
  if (!UUID_PATTERN.test(id))
    return <RequestError message="报告编号无效，请检查链接中的 UUID。" />;
  // key 让不同报告的状态、请求和展开项完全隔离。
  return <ReportContent key={id} reportId={id} />;
}

function ReportContent({ reportId }: { reportId: string }) {
  const operationLockRef = useRef<symbol | null>(null);
  const report = useMatchReport(reportId, operationLockRef);
  const [snapshotBusy, setSnapshotBusy] = useState(false);
  const attachment = useReportGitHubSnapshot(
    reportId,
    operationLockRef,
    setSnapshotBusy,
  );
  const reviews = useGitHubReviews(
    report.state.status === "ready" && attachment.state.status === "ready"
      ? {
          reportId,
          requirements: report.state.report.requirements,
          snapshot: attachment.state.data.snapshot,
        }
      : null,
    operationLockRef,
  );
  const actionBusy = report.busy || snapshotBusy || reviews.busy;
  const [copyMessage, setCopyMessage] = useState("");

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopyMessage("报告链接已复制，可保存后继续查看。");
    } catch {
      setCopyMessage("无法复制，请手动收藏或复制浏览器地址栏中的报告链接。");
    }
  }

  if (report.state.status === "loading")
    return <LoadingState label="正在读取报告…" />;
  if (report.state.status === "error")
    return (
      <div className="rounded-lg border border-[#dfe3e8] bg-white">
        <RequestError message={report.state.message} retry={report.refresh} />
        {report.error && (
          <p role="alert" className="px-6 pb-6 text-sm text-red-800">
            {report.error}
          </p>
        )}
        <Link
          href="/jobs"
          className="mb-6 ml-6 inline-block text-sm text-blue-700"
        >
          返回岗位库
        </Link>
      </div>
    );

  const data = report.state.report;
  const results = new Map(
    data.results.map((item) => [item.requirement.id, item]),
  );
  const completed = data.results.length;
  const total = data.requirements.length;
  const current = data.requirements.find(
    (item) => item.id === report.currentId,
  );

  return (
    <>
      <Link
        href={`/reports?job_id=${encodeURIComponent(data.job_id)}`}
        className="mb-4 block text-sm text-blue-700 hover:underline"
      >
        查看此岗位的历史报告
      </Link>
      <Link
        href={`/jobs/${data.job_id}`}
        className="mb-6 inline-flex items-center gap-2 text-sm text-[#69707a] hover:text-[#17191c]"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        返回岗位详情
      </Link>
      <article className="min-w-0 rounded-lg border border-[#dfe3e8] bg-white">
        <header className="border-b border-[#e6e9ed] p-5 sm:p-8">
          <p className="mb-3 text-xs font-semibold text-[#69707a]">
            已保存的匹配报告
          </p>
          <h1 className="break-words text-2xl font-semibold sm:text-3xl">
            {data.job_title}
          </h1>
          <p className="mt-3 break-all text-sm text-[#69707a]">
            资料：{data.document_name}
          </p>
          <p className="mt-2 text-xs text-[#7b828c]">
            创建于 {formatJobDate(data.created_at)}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={copyLink}
              className="inline-flex items-center gap-2 rounded-md border border-[#cfd4da] px-3 py-2 text-sm hover:bg-[#f4f6f8]"
            >
              <Copy aria-hidden="true" className="size-4" />
              复制报告链接
            </button>
            <p className="break-all text-xs text-[#7b828c]">编号：{data.id}</p>
          </div>
          {copyMessage && (
            <p role="status" className="mt-2 text-xs text-[#69707a]">
              {copyMessage}
            </p>
          )}
        </header>

        <section
          aria-label="报告进度"
          className="border-b border-[#e6e9ed] bg-[#fafbfc] p-5 sm:p-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">
              {data.status === "completed" ? "报告已完成" : "报告待继续"}
            </h2>
            <p className="text-sm tabular-nums text-[#4e555f]">
              已保存 {completed} / {total} 条
            </p>
          </div>
          <progress
            value={completed}
            max={total}
            aria-label="已保存分析进度"
            className="mt-4 h-2 w-full accent-[#16794a]"
          />
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void report.analyze()}
              disabled={actionBusy || data.status === "completed"}
              className="inline-flex items-center gap-2 rounded-md bg-[#17191c] px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {report.busy && (
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
              )}
              {data.status === "completed"
                ? "全部已保存"
                : report.busy
                  ? "正在处理…"
                  : "继续分析剩余要求"}
            </button>
            {report.busy && (
              <button
                type="button"
                disabled={report.pausing}
                onClick={report.pause}
                className="rounded-md border border-[#cfd4da] bg-white px-3 py-2 text-sm disabled:opacity-50"
              >
                {report.pausing ? "本条保存后暂停…" : "本条完成后暂停"}
              </button>
            )}
            <button
              type="button"
              onClick={() => void report.refresh()}
              disabled={actionBusy}
              className="rounded-md border border-[#cfd4da] bg-white px-3 py-2 text-sm disabled:opacity-50"
            >
              刷新保存进度
            </button>
          </div>
          {current && (
            <p
              role="status"
              className="mt-3 break-words text-sm leading-6 text-blue-800"
            >
              正在分析 {current.id}：{current.description}
            </p>
          )}
          {report.message && (
            <p role="status" className="mt-3 text-sm text-[#16794a]">
              {report.message}
            </p>
          )}
          {report.error && (
            <div className="mt-3 rounded-md bg-red-50 p-3">
              <p
                role="alert"
                className="break-words text-sm leading-6 text-red-800"
              >
                {report.error}
              </p>
              <Link
                href="/documents"
                className="mt-2 inline-block text-sm text-blue-700 underline"
              >
                前往资料库检查资料
              </Link>
            </div>
          )}
          <p className="mt-3 text-xs leading-5 text-[#69707a]">
            此进度只统计文档匹配，GitHub 项目核对在下方单独统计。{" "}
            继续分析会逐条调用模型，已保存的要求会跳过。关闭页面会停止后续请求，当前一条可能仍在服务端保存；重新打开后先刷新进度即可。
          </p>
        </section>

        <ReportGitHubSnapshotPanel
          link={attachment}
          editable={
            data.status === "pending" &&
            data.results.length === 0 &&
            reviews.state.status === "ready" &&
            reviews.state.items.length === 0 &&
            !reviews.uncertain
          }
          disabled={report.busy || reviews.busy}
          lockReason={
            reviews.state.status !== "ready" || reviews.uncertain
              ? "项目核对记录尚未确认，请在下方刷新核对记录后再调整关联。"
              : undefined
          }
          onReportConflict={report.refresh}
        />

        <GitHubReviewPanel
          reportId={reportId}
          requirements={data.requirements}
          attachment={
            attachment.state.status === "ready" ? attachment.state.data : null
          }
          reviews={reviews}
          disabled={report.busy || snapshotBusy}
        />

        <ReportSummary report={data} />

        <section aria-label="报告逐条结果" className="p-5 sm:p-8">
          <h2 className="mb-4 font-semibold">文档匹配：要求与证据</h2>
          <p className="mb-5 text-xs leading-5 text-[#69707a]">
            判断依据为所选资料的描述，不验证经历真实性。证据不足不代表不具备能力；尚未分析的要求不计入任何判断类别。
          </p>
          <ol className="space-y-4">
            {data.requirements.map((requirement) => {
              const result = results.get(requirement.id);
              return (
                <li
                  key={requirement.id}
                  className="min-w-0 rounded-md border border-[#dfe3e8] p-4"
                >
                  <p className="text-xs font-medium text-[#69707a]">
                    {requirement.category === "core" ? "核心条件" : "加分条件"}{" "}
                    · {requirement.id}
                  </p>
                  <h3 className="mt-2 break-words text-sm font-semibold leading-6">
                    {requirement.description}
                  </h3>
                  {result ? (
                    <>
                      <span
                        className={`mt-3 inline-block rounded px-2.5 py-1 text-xs font-semibold ${STATUS_LABELS[result.status].style}`}
                      >
                        {STATUS_LABELS[result.status].label}
                      </span>
                      <details className="mt-3">
                        <summary className="cursor-pointer text-sm font-medium text-blue-700">
                          查看理由、建议和原文引用
                        </summary>
                        <div className="mt-3">
                          <AssessmentResult
                            result={result}
                            filename={data.document_name}
                          />
                        </div>
                      </details>
                    </>
                  ) : (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-[#69707a]">
                        {report.currentId === requirement.id
                          ? "正在分析，完成后自动保存"
                          : "尚未分析"}
                      </p>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void report.analyze(requirement.id)}
                        className="rounded-md border border-[#cfd4da] px-3 py-2 text-sm disabled:opacity-40"
                      >
                        分析并保存本条
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      </article>
    </>
  );
}

function ReportSummary({ report }: { report: MatchReport }) {
  return (
    <section
      aria-label="已保存结果汇总"
      className="border-b border-[#e6e9ed] p-5 sm:p-8"
    >
      <h2 className="font-semibold">文档匹配结果汇总</h2>
      <p className="mt-2 text-xs text-[#69707a]">
        以下仅统计上传文档的匹配判断，按核心条件和加分条件分别计数，未分析项单独显示。
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {(["core", "bonus"] as const).map((category) => {
          const requirements = report.requirements.filter(
            (item) => item.category === category,
          );
          const results = report.results.filter(
            (item) => item.requirement.category === category,
          );
          return (
            <div
              key={category}
              className="rounded-md border border-[#dfe3e8] bg-[#fafbfc] p-4"
            >
              <h3 className="text-sm font-semibold">
                {category === "core" ? "核心条件" : "加分条件"} ·{" "}
                {requirements.length} 条
              </h3>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                {(
                  ["supported", "conflict", "insufficient_evidence"] as const
                ).map((status) => (
                  <div key={status}>
                    <dt className="text-xs text-[#69707a]">
                      {STATUS_LABELS[status].label}
                    </dt>
                    <dd className="mt-1 font-semibold tabular-nums">
                      {results.filter((item) => item.status === status).length}
                    </dd>
                  </div>
                ))}
                <div>
                  <dt className="text-xs text-[#69707a]">尚未分析</dt>
                  <dd className="mt-1 font-semibold tabular-nums">
                    {requirements.length - results.length}
                  </dd>
                </div>
              </dl>
            </div>
          );
        })}
      </div>
    </section>
  );
}
