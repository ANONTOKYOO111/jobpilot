"use client";

import Link from "next/link";
import { useState } from "react";

import { useApiData } from "@/hooks/use-api-data";
import type {
  DocumentListResponse,
  DocumentSummary,
} from "@/lib/documents-api";
import { formatJobDate } from "@/lib/jobs-api";
import { LoadingState, RequestError } from "./request-state";

const PAGE_SIZE = 5;

export function AssessmentDocumentPicker({
  selected,
  disabled,
  onSelect,
}: {
  selected: DocumentSummary | null;
  disabled: boolean;
  onSelect: (document: DocumentSummary) => void;
}) {
  const [page, setPage] = useState(1);
  const { state, reload } = useApiData<DocumentListResponse>(
    `/api/documents?offset=${(page - 1) * PAGE_SIZE}&limit=${PAGE_SIZE}`,
  );

  return (
    <section
      aria-label="选择匹配资料"
      className="rounded-md border border-[#dfe3e8] bg-white"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[#e6e9ed] px-4 py-3">
        <h3 className="text-sm font-semibold">选择资料</h3>
        <Link
          href="/documents"
          className="text-xs font-medium text-blue-700 hover:underline"
        >
          上传或准备资料
        </Link>
      </div>
      {state.status === "loading" && <LoadingState label="正在读取资料…" />}
      {state.status === "error" && (
        <RequestError message={state.error.message} retry={reload} />
      )}
      {state.status === "success" && (
        <>
          {state.data.items.length === 0 ? (
            <div className="p-4 text-sm text-[#69707a]">
              <p>
                {page === 1
                  ? "还没有资料，请先上传并准备一份简历或项目文档。"
                  : "这一页暂无资料，请返回上一页。"}
              </p>
              <button
                type="button"
                onClick={reload}
                disabled={disabled}
                className="mt-3 rounded border border-[#cfd4da] px-3 py-1.5 disabled:opacity-50"
              >
                刷新资料
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-[#e6e9ed]">
              {state.data.items.map((document) => (
                <li key={document.id}>
                  <button
                    type="button"
                    aria-pressed={selected?.id === document.id}
                    disabled={disabled}
                    onClick={() => onSelect(document)}
                    className={`w-full px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-600 disabled:opacity-60 ${selected?.id === document.id ? "bg-blue-50" : "hover:bg-[#f4f6f8]"}`}
                  >
                    <span className="block break-all text-sm font-medium">
                      {document.filename}
                    </span>
                    <span className="mt-1 block text-xs text-[#69707a]">
                      {document.char_count} 字符 · 上传于{" "}
                      {formatJobDate(document.created_at)}
                      {selected?.id === document.id ? " · 已选择" : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e6e9ed] px-4 py-3 text-xs text-[#69707a]">
            <span>
              共 {state.data.total} 份 · 第 {page} 页
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={disabled || page <= 1}
                onClick={() => setPage((value) => value - 1)}
                className="rounded border border-[#cfd4da] px-2 py-1.5 disabled:opacity-40"
              >
                上一页
              </button>
              <button
                type="button"
                disabled={disabled || page * PAGE_SIZE >= state.data.total}
                onClick={() => setPage((value) => value + 1)}
                className="rounded border border-[#cfd4da] px-2 py-1.5 disabled:opacity-40"
              >
                下一页
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
