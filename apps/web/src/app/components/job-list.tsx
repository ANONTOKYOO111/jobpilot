"use client";

import { ArrowRight, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useApiData } from "@/hooks/use-api-data";
import { formatJobDate, type JobListResponse } from "@/lib/jobs-api";
import { LoadingState, RequestError } from "./request-state";

const PAGE_SIZE = 10;

export function JobList() {
  const [page, setPage] = useState(1);
  // 前端页码从 1 开始；后端 offset 表示跳过多少条记录。
  const offset = (page - 1) * PAGE_SIZE;
  const { state, reload } = useApiData<JobListResponse>(
    `/api/jobs?offset=${offset}&limit=${PAGE_SIZE}`,
  );

  return (
    <>
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-semibold text-[#69707a]">岗位库</p>
          <h1 className="text-2xl font-semibold sm:text-3xl">已保存的岗位</h1>
        </div>
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-md bg-[#17191c] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#30343a]"
        >
          <Plus aria-hidden="true" className="size-4" />
          录入岗位
        </Link>
      </div>

      <section
        aria-label="岗位列表"
        className="overflow-hidden rounded-lg border border-[#dfe3e8] bg-white"
      >
        {state.status === "loading" && <LoadingState />}
        {state.status === "error" && (
          <RequestError message={state.error.message} retry={reload} />
        )}
        {state.status === "success" && (
          <>
            <div className="flex items-center justify-between border-b border-[#e6e9ed] px-5 py-4 text-sm text-[#69707a]">
              <span>共 {state.data.total} 个岗位</span>
              <button
                type="button"
                onClick={reload}
                className="rounded px-2 py-1 hover:bg-[#f4f6f8] hover:text-[#17191c]"
              >
                刷新列表
              </button>
            </div>
            {state.data.items.length === 0 ? (
              <div className="p-12 text-center">
                <p className="mb-4 text-sm text-[#69707a]">
                  {page === 1 ? "还没有保存岗位" : "这一页暂无岗位"}
                </p>
                <Link
                  href="/"
                  className="text-sm font-medium text-blue-700 hover:underline"
                >
                  录入第一个目标岗位
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-[#e6e9ed]">
                {state.data.items.map((job) => (
                  <li key={job.id}>
                    <Link
                      href={`/jobs/${job.id}`}
                      className="group flex items-center justify-between gap-4 px-5 py-5 transition-colors hover:bg-[#fafbfc] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-600 sm:px-6"
                    >
                      <div className="min-w-0">
                        <h2 className="break-words font-semibold group-hover:text-blue-700">
                          {job.title}
                        </h2>
                        <p className="mt-1 break-words text-sm text-[#69707a]">
                          {job.company || "未填写公司"}
                        </p>
                        <p className="mt-2 line-clamp-2 break-words text-sm leading-6 text-[#69707a]">
                          {job.description}
                        </p>
                        <time
                          dateTime={job.created_at}
                          className="mt-2 block text-xs text-[#7b828c]"
                        >
                          {formatJobDate(job.created_at)}
                        </time>
                      </div>
                      <ArrowRight
                        aria-hidden="true"
                        className="size-4 shrink-0 text-[#7b828c]"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e6e9ed] px-5 py-4 text-sm">
              <p className="text-[#69707a]">
                第 {page} /{" "}
                {Math.max(1, Math.ceil(state.data.total / PAGE_SIZE))} 页
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((value) => value - 1)}
                  className="rounded-md border border-[#cfd4da] px-3 py-2 hover:bg-[#f4f6f8] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  上一页
                </button>
                <button
                  type="button"
                  disabled={offset + PAGE_SIZE >= state.data.total}
                  onClick={() => setPage((value) => value + 1)}
                  className="rounded-md border border-[#cfd4da] px-3 py-2 hover:bg-[#f4f6f8] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  下一页
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </>
  );
}
