"use client";

import { ArrowRight, FileText } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

import { useMatchReportList } from "@/hooks/use-match-report-list";
import { formatJobDate } from "@/lib/jobs-api";
import { UUID_PATTERN } from "@/lib/match-reports-api";
import { LoadingState, RequestError } from "./request-state";

const STATUS_LABELS = {
  pending: { label: "尚未开始", style: "bg-[#edf1f5] text-[#4e555f]" },
  in_progress: { label: "待继续", style: "bg-amber-50 text-amber-800" },
  completed: { label: "已完成", style: "bg-[#e7f5ed] text-[#16794a]" },
};

function historyHref(page: number, jobId?: string) {
  const params = new URLSearchParams();
  if (jobId) params.set("job_id", jobId);
  if (page > 1) params.set("page", String(page));
  return `/reports${params.size ? `?${params}` : ""}`;
}

export function MatchReportHistory() {
  const params = useSearchParams();
  const jobId = params.get("job_id") ?? undefined;
  const pageText = params.get("page") ?? "1";
  const page = Number(pageText);
  if (
    (jobId !== undefined && !UUID_PATTERN.test(jobId)) ||
    !/^[1-9]\d*$/.test(pageText) ||
    !Number.isSafeInteger(page * 10)
  ) {
    return (
      <div>
        <RequestError message="列表地址中的岗位编号或页码无效，请检查链接。" />
        <Link href="/reports" className="text-sm text-blue-700 underline">
          查看全部报告
        </Link>
      </div>
    );
  }
  // 岗位变化后重建筛选表单；页码保留在地址中，刷新和返回都能恢复。
  return (
    <ReportHistoryContent key={jobId ?? "all"} page={page} jobId={jobId} />
  );
}

function ReportHistoryContent({
  page,
  jobId,
}: {
  page: number;
  jobId?: string;
}) {
  const { state, reload } = useMatchReportList(page, jobId);
  const router = useRouter();
  const [filter, setFilter] = useState(jobId ?? "");
  const [filterError, setFilterError] = useState("");

  function applyFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = filter.trim();
    if (id && !UUID_PATTERN.test(id)) {
      setFilterError("请输入有效的岗位 UUID，或留空查看全部报告。");
      return;
    }
    setFilterError("");
    router.push(historyHref(1, id || undefined));
  }

  return (
    <>
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-semibold text-[#69707a]">报告历史</p>
          <h1 className="text-2xl font-semibold sm:text-3xl">
            已保存的匹配报告
          </h1>
          <p className="mt-3 text-sm leading-6 text-[#69707a]">
            查看已有结论，或继续尚未完成的分析。
          </p>
        </div>
        <Link
          href="/jobs"
          className="rounded-md bg-[#17191c] px-4 py-2.5 text-sm font-semibold text-white"
        >
          前往岗位库创建报告
        </Link>
      </div>

      <section
        aria-label="筛选报告"
        className="mb-5 rounded-lg border border-[#dfe3e8] bg-white p-5"
      >
        <form onSubmit={applyFilter} className="flex flex-wrap items-end gap-3">
          <label className="w-full min-w-0 flex-none text-sm font-medium sm:w-auto sm:flex-1">
            按岗位编号筛选
            <input
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value);
                setFilterError("");
              }}
              aria-invalid={!!filterError}
              aria-describedby={filterError ? "report-filter-error" : undefined}
              placeholder="岗位 UUID，留空查看全部"
              className="mt-2 block w-full rounded-md border border-[#cfd4da] px-3 py-2 text-sm"
            />
          </label>
          <button
            type="submit"
            className="rounded-md border border-[#cfd4da] px-4 py-2 text-sm font-semibold hover:bg-[#f4f6f8]"
          >
            筛选报告
          </button>
          {jobId && (
            <Link
              href="/reports"
              className="px-2 py-2 text-sm text-blue-700 hover:underline"
            >
              查看全部报告
            </Link>
          )}
        </form>
        {filterError && (
          <p
            id="report-filter-error"
            role="alert"
            className="mt-3 text-sm text-red-800"
          >
            {filterError}
          </p>
        )}
        {jobId && (
          <p className="mt-3 break-all text-xs text-[#69707a]">
            当前岗位：{jobId}
          </p>
        )}
      </section>

      <section
        aria-label="报告历史列表"
        aria-busy={state.status === "loading"}
        className="overflow-hidden rounded-lg border border-[#dfe3e8] bg-white"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e6e9ed] px-5 py-4 text-sm text-[#69707a]">
          <h2 className="font-medium">
            {jobId ? "此岗位的报告" : "全部报告"}
            {state.status === "ready" ? ` · ${state.data.total} 份` : ""}
          </h2>
          <button
            type="button"
            onClick={reload}
            disabled={state.status === "loading"}
            className="rounded px-2 py-1 hover:bg-[#f4f6f8] disabled:opacity-40"
          >
            刷新列表
          </button>
        </div>
        {state.status === "loading" && (
          <LoadingState label="正在读取报告列表…" />
        )}
        {state.status === "error" && (
          <RequestError message={state.message} retry={reload} />
        )}
        {state.status === "ready" && (
          <>
            {state.data.items.length === 0 ? (
              <div className="p-8 text-center sm:p-12">
                <FileText
                  aria-hidden="true"
                  className="mx-auto mb-3 size-6 text-[#7b828c]"
                />
                <p className="text-sm text-[#69707a]">
                  {page > 1
                    ? "这一页暂无报告，记录数量可能已变化。"
                    : jobId
                      ? "此岗位还没有已保存的报告。"
                      : "还没有已保存的匹配报告。"}
                </p>
                <Link
                  href={
                    page > 1
                      ? historyHref(1, jobId)
                      : jobId
                        ? `/jobs/${jobId}`
                        : "/jobs"
                  }
                  className="mt-4 inline-block text-sm text-blue-700 hover:underline"
                >
                  {page > 1
                    ? "返回第一页"
                    : jobId
                      ? "前往岗位详情创建报告"
                      : "前往岗位库创建报告"}
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-[#e6e9ed]">
                {state.data.items.map((item) => {
                  const status = STATUS_LABELS[item.status];
                  return (
                    <li key={item.id} className="min-w-0 p-5 sm:p-6">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <h3 className="min-w-0 break-words font-semibold">
                          {item.job_title}
                        </h3>
                        <span
                          className={`shrink-0 rounded px-2.5 py-1 text-xs font-semibold ${status.style}`}
                        >
                          {status.label}
                        </span>
                      </div>
                      <p className="mt-2 break-all text-sm text-[#69707a]">
                        资料：{item.document_name}
                      </p>
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
                        <p className="tabular-nums text-[#4e555f]">
                          已保存 {item.completed_requirements} /{" "}
                          {item.total_requirements} 条
                        </p>
                        <time
                          dateTime={item.created_at}
                          className="text-xs text-[#7b828c]"
                        >
                          创建于 {formatJobDate(item.created_at)}
                        </time>
                      </div>
                      <progress
                        value={item.completed_requirements}
                        max={item.total_requirements}
                        aria-label={`${item.job_title}已保存分析进度`}
                        className="mt-2 h-1.5 w-full accent-[#16794a]"
                      />
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                        <Link
                          href={`/jobs/${item.job_id}`}
                          className="text-sm text-[#69707a] hover:text-blue-700 hover:underline"
                        >
                          查看岗位
                        </Link>
                        <Link
                          href={`/reports/${item.id}`}
                          className="inline-flex items-center gap-2 rounded-md border border-[#cfd4da] px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-[#f4f6f8]"
                        >
                          {item.status === "completed"
                            ? "查看报告"
                            : "继续分析"}
                          <ArrowRight aria-hidden="true" className="size-4" />
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <nav
              aria-label="报告分页"
              className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e6e9ed] px-5 py-4 text-sm"
            >
              <p className="text-[#69707a]">
                第 {page} / {Math.max(1, Math.ceil(state.data.total / 10))} 页
              </p>
              <div className="flex gap-2">
                {page > 1 ? (
                  <Link
                    href={historyHref(page - 1, jobId)}
                    className="rounded-md border border-[#cfd4da] px-3 py-2 hover:bg-[#f4f6f8]"
                  >
                    上一页
                  </Link>
                ) : (
                  <span
                    aria-disabled="true"
                    className="rounded-md border border-[#cfd4da] px-3 py-2 opacity-40"
                  >
                    上一页
                  </span>
                )}
                {page * 10 < state.data.total ? (
                  <Link
                    href={historyHref(page + 1, jobId)}
                    className="rounded-md border border-[#cfd4da] px-3 py-2 hover:bg-[#f4f6f8]"
                  >
                    下一页
                  </Link>
                ) : (
                  <span
                    aria-disabled="true"
                    className="rounded-md border border-[#cfd4da] px-3 py-2 opacity-40"
                  >
                    下一页
                  </span>
                )}
              </div>
            </nav>
          </>
        )}
      </section>
    </>
  );
}
