"use client";

import { useState } from "react";

import { useApiData } from "@/hooks/use-api-data";
import type { DocumentDetail } from "@/lib/documents-api";
import { LoadingState, RequestError } from "./request-state";

export function DocumentPreview({ documentId }: { documentId: string }) {
  const [page, setPage] = useState(0);
  const { state, reload } = useApiData<DocumentDetail>(
    `/api/documents/${encodeURIComponent(documentId)}`,
  );

  return (
    <section
      aria-label="文本预览"
      className="min-w-0 overflow-hidden rounded-lg border border-[#dfe3e8] bg-white"
    >
      {state.status === "loading" && <LoadingState label="正在读取文档…" />}
      {state.status === "error" && (
        <RequestError message={state.error.message} retry={reload} />
      )}
      {state.status === "success" && (
        <>
          <div className="border-b border-[#e6e9ed] p-5">
            <h2 className="break-all font-semibold">{state.data.filename}</h2>
            <p className="mt-2 text-xs text-[#69707a]">
              {state.data.page_count} 页 · {state.data.char_count} 字符 ·
              文本预览
            </p>
            {state.data.warnings.map((warning) => (
              <p
                key={warning}
                role="status"
                className="mt-3 text-sm leading-6 text-amber-800"
              >
                {warning}
              </p>
            ))}
            {state.data.page_count > 1 && (
              <label className="mt-4 flex items-center gap-3 text-sm text-[#69707a]">
                查看范围
                <select
                  value={page}
                  onChange={(event) => setPage(Number(event.target.value))}
                  className="rounded-md border border-[#cfd4da] bg-white px-3 py-2 text-[#17191c]"
                >
                  <option value={0}>全文</option>
                  {state.data.pages.map((item) => (
                    <option key={item.page} value={item.page}>
                      第 {item.page} 页
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {/* 以纯文本显示原始内容，不把 Markdown 或文档内容作为 HTML 执行。 */}
          <div className="max-h-[680px] overflow-y-auto p-5 sm:p-6">
            <p className="whitespace-pre-wrap break-words text-sm leading-7 text-[#363a40]">
              {page === 0
                ? state.data.text_content
                : state.data.pages.find((item) => item.page === page)?.text ||
                  "此页未提取到文字。"}
            </p>
          </div>
        </>
      )}
    </section>
  );
}
