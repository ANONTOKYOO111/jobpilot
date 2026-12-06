"use client";

import Link from "next/link";
import type { useGitHubReviews } from "@/hooks/use-github-reviews";
import type { GitHubReview } from "@/lib/github-reviews-api";
import type { JobRequirement } from "@/lib/job-assessment-api";
import type { ReportGitHubSnapshot } from "@/lib/report-github-snapshot-api";
import { formatJobDate } from "@/lib/jobs-api";
import { LoadingState, RequestError } from "./request-state";

const LABELS = {
  documented: { label: "README 有明确描述", style: "bg-blue-50 text-blue-800" },
  insufficient_evidence: {
    label: "项目资料不足",
    style: "bg-amber-50 text-amber-800",
  },
};

export function GitHubReviewPanel({
  reportId,
  requirements,
  attachment,
  reviews,
  disabled,
}: {
  reportId: string;
  requirements: JobRequirement[];
  attachment: ReportGitHubSnapshot | null;
  reviews: ReturnType<typeof useGitHubReviews>;
  disabled: boolean;
}) {
  const items = reviews.state.status === "ready" ? reviews.state.items : [];
  const byId = new Map(items.map((item) => [item.requirement.id, item]));
  const blocked = disabled || reviews.busy || reviews.uncertain;
  return (
    <section
      aria-label="GitHub 项目资料核对"
      className="border-b border-[#e6e9ed] bg-[#fafbfc] p-5 sm:p-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">GitHub 项目资料核对</h2>
        <button
          type="button"
          onClick={() => void reviews.refresh()}
          disabled={disabled || reviews.busy || !attachment}
          className="text-sm text-blue-700 disabled:opacity-40"
        >
          {reviews.busy ? "正在处理项目核对…" : "刷新项目核对记录"}
        </button>
      </div>
      <p className="mt-2 text-xs leading-6 text-[#69707a]">
        核对 README
        是否明确描述了相关实践。描述不代表功能实现正确或候选人的个人贡献已验证；这些结果不计入文档匹配状态。
      </p>
      {!attachment && (
        <p className="mt-3 text-sm text-[#69707a]">
          请先确认上方的快照关联状态。
        </p>
      )}
      {attachment && !attachment.snapshot && (
        <p className="mt-3 text-sm text-[#69707a]">
          尚未关联快照，请先在上方选择一份已保存的项目资料。
        </p>
      )}
      {reviews.state.status === "loading" && attachment && (
        <LoadingState label="正在读取已保存的项目核对…" />
      )}
      {reviews.state.status === "error" && (
        <RequestError
          message={reviews.state.message}
          retry={() => void reviews.refresh()}
        />
      )}
      {reviews.state.status === "ready" && (
        <>
          <div
            aria-label="项目核对进度"
            className="mt-4 rounded-md border border-[#dfe3e8] bg-white p-4"
          >
            <p className="text-sm font-semibold">
              项目核对已保存 {items.length} / {requirements.length} 条
            </p>
            <p className="mt-2 text-xs leading-6 text-[#69707a]">
              有明确描述{" "}
              {items.filter((item) => item.status === "documented").length} 条 ·
              资料不足{" "}
              {
                items.filter((item) => item.status === "insufficient_evidence")
                  .length
              }{" "}
              条 · 未核对 {requirements.length - items.length} 条
            </p>
            <p className="mt-2 text-xs leading-5 text-[#69707a]">
              每次手动核对一条会调用模型并保存；打开页面、刷新记录只读数据库。首次保存项目核对后，报告的快照关联将锁定。
            </p>
          </div>
          {attachment?.snapshot && (
            <p className="mt-3 break-all text-xs text-[#69707a]">
              使用快照：
              <Link
                href={`/github/snapshots/${attachment.snapshot.id}`}
                className="text-blue-700 underline"
              >
                {attachment.snapshot.full_name}
              </Link>{" "}
              · README {attachment.snapshot.readme_blob_sha.slice(0, 12)}
            </p>
          )}
          <ol className="mt-4 space-y-3">
            {requirements.map((requirement) => {
              const saved = byId.get(requirement.id);
              return (
                <li
                  key={requirement.id}
                  className="min-w-0 rounded-md border border-[#dfe3e8] bg-white p-4"
                >
                  <p className="text-xs text-[#69707a]">
                    {requirement.category === "core" ? "核心条件" : "加分条件"}{" "}
                    · {requirement.id}
                  </p>
                  <h3 className="mt-2 break-words text-sm font-semibold leading-6">
                    {requirement.description}
                  </h3>
                  {saved ? (
                    <>
                      <span
                        className={`mt-3 inline-block rounded px-2.5 py-1 text-xs font-semibold ${LABELS[saved.status].style}`}
                      >
                        {LABELS[saved.status].label}
                      </span>
                      <details className="mt-3">
                        <summary className="cursor-pointer text-sm font-medium text-blue-700">
                          查看项目核对理由与引用
                        </summary>
                        <GitHubReviewResult
                          result={saved}
                          reportId={reportId}
                        />
                      </details>
                    </>
                  ) : (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-[#69707a]">
                        {reviews.currentId === requirement.id
                          ? "正在核对项目资料…"
                          : "尚未核对项目资料"}
                      </p>
                      <button
                        type="button"
                        onClick={() => void reviews.review(requirement.id)}
                        disabled={blocked || !attachment?.snapshot}
                        className="rounded-md border border-[#cfd4da] px-3 py-2 text-sm disabled:opacity-40"
                      >
                        核对本条项目资料
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}
      {reviews.error && (
        <p
          role="alert"
          className="mt-4 break-words rounded-md bg-red-50 p-3 text-sm leading-6 text-red-800"
        >
          {reviews.error}
        </p>
      )}
      {reviews.uncertain && (
        <p className="mt-3 text-sm text-amber-800">
          保存状态尚未确认，请刷新核对记录；如提示版本不一致，请同时刷新上方的关联。
        </p>
      )}
      {reviews.message && (
        <p role="status" className="mt-3 text-sm leading-6 text-[#16794a]">
          {reviews.message}
        </p>
      )}
    </section>
  );
}

function GitHubReviewResult({
  result,
  reportId,
}: {
  result: GitHubReview;
  reportId: string;
}) {
  return (
    <div aria-label="项目核对详情" className="mt-3 rounded-md bg-[#fafbfc] p-4">
      <p className="text-xs leading-6 text-[#69707a]">{result.notice}</p>
      <p className="mt-2 text-xs text-[#7b828c]">
        保存于 {formatJobDate(result.created_at)}
      </p>
      <h4 className="mt-4 text-sm font-semibold">核对理由</h4>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 [overflow-wrap:anywhere]">
        {result.reason}
      </p>
      <h4 className="mt-4 text-sm font-semibold">需补充或验证的资料</h4>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 [overflow-wrap:anywhere]">
        {result.suggestion}
      </p>
      <h4 className="mt-4 text-sm font-semibold">项目资料引用</h4>
      {result.sources.length ? (
        <ul className="mt-3 space-y-3">
          {result.sources.map((source, index) => (
            <li
              key={`${source.source_index}-${index}`}
              className="min-w-0 rounded-md border border-[#dfe3e8] bg-white p-3"
            >
              <p className="text-xs font-medium text-[#69707a]">
                来源 {source.source_index} ·{" "}
                {source.source_kind === "readme" ? "README 原文" : "提交说明"}
              </p>
              <p className="mt-2 break-all font-mono text-xs text-[#7b828c]">
                {source.source_kind === "readme"
                  ? `README 版本：${source.readme_blob_sha}`
                  : `提交 SHA：${source.commit_sha}`}
              </p>
              {/* 引文按文本展示，外链在 API 层检查 GitHub 域名、仓库与版本元数据。 */}
              <blockquote className="mt-3 whitespace-pre-wrap break-words border-l-2 border-blue-200 pl-3 text-sm leading-7 [overflow-wrap:anywhere]">
                {source.quote}
              </blockquote>
              <a
                href={source.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-block text-sm text-blue-700 underline"
              >
                {source.source_kind === "readme"
                  ? "在 GitHub 查看文件"
                  : "在 GitHub 查看提交"}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-[#69707a]">
          本条没有可用引用，不能据此推断候选人不具备能力。
        </p>
      )}
      <p className="mt-3 text-xs leading-6 text-[#69707a]">
        GitHub 文件链接可能展示当前版本，引用以保存快照为准。
      </p>
      <Link
        href={`/github/snapshots/${result.snapshot_id}`}
        className="mt-2 inline-block text-sm text-blue-700 underline"
      >
        查看本次核对使用的保存快照
      </Link>
      <p className="mt-3 break-all text-xs text-[#7b828c]">报告：{reportId}</p>
    </div>
  );
}
