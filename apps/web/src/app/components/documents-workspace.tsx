"use client";

import { FileText, LoaderCircle, Upload } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

import { useApiData } from "@/hooks/use-api-data";
import { ApiError } from "@/lib/api";
import { uploadDocument, type DocumentListResponse } from "@/lib/documents-api";
import { formatJobDate } from "@/lib/jobs-api";
import { DocumentPreview } from "./document-preview";
import { LoadingState, RequestError } from "./request-state";
import { DocumentQA } from "./document-qa";

const PAGE_SIZE = 10;
const MAX_BYTES = 10 * 1024 * 1024;

export function DocumentsWorkspace() {
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const { state, reload } = useApiData<DocumentListResponse>(
    `/api/documents?offset=${(page - 1) * PAGE_SIZE}&limit=${PAGE_SIZE}`,
  );

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const form = event.currentTarget;
    const file = new FormData(form).get("file");
    setError("");
    setMessage("");
    if (!(file instanceof File) || file.size === 0) {
      setError("请选择非空文件。");
      return;
    }
    if (!/\.(pdf|txt|md)$/i.test(file.name)) {
      setError("仅支持 PDF、TXT 和 Markdown（.md）文件。");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("文件不能超过 10 MB。");
      return;
    }

    inFlight.current = true;
    setUploading(true);
    try {
      const document = await uploadDocument(file);
      // 保存成功后回到第一页、刷新列表，并打开刚上传的文档预览。
      setPage(1);
      reload();
      setSelectedId(document.id);
      setMessage(`已保存：${document.filename}`);
      form.reset();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "上传请求超时或连接中断。请刷新列表检查是否已保存，再重试。",
      );
    } finally {
      inFlight.current = false;
      setUploading(false);
    }
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
      <div className="min-w-0 space-y-6">
        <form
          onSubmit={handleUpload}
          className="rounded-lg border border-[#dfe3e8] bg-white p-5"
        >
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold">
            <Upload aria-hidden="true" className="size-4" />
            上传资料
          </h2>
          <label
            htmlFor="document-file"
            className="mb-2 block text-sm text-[#4e555f]"
          >
            选择文件
          </label>
          <input
            id="document-file"
            name="file"
            type="file"
            required
            accept=".pdf,.txt,.md"
            disabled={uploading}
            className="block w-full min-w-0 rounded-md border border-[#cfd4da] p-2 text-sm file:mr-2 file:cursor-pointer file:rounded file:border-0 file:bg-[#edf1f5] file:px-2 file:py-1"
          />
          <p className="mt-3 text-xs leading-5 text-[#69707a]">
            PDF、TXT、Markdown，最大 10 MB。文本文件请使用 UTF-8；扫描版 PDF
            需先经过 OCR。
          </p>
          <button
            type="submit"
            disabled={uploading}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#17191c] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#30343a] disabled:cursor-wait disabled:opacity-50"
          >
            {uploading && (
              <LoaderCircle
                aria-hidden="true"
                className="size-4 animate-spin"
              />
            )}
            {uploading ? "正在提取文本…" : "上传并提取文本"}
          </button>
          {error && (
            <p
              role="alert"
              className="mt-3 break-words text-sm leading-6 text-[#9d3028]"
            >
              {error}
            </p>
          )}
          {message && (
            <p role="status" className="mt-3 break-all text-sm text-[#16794a]">
              {message}
            </p>
          )}
        </form>

        <section
          aria-label="资料列表"
          className="overflow-hidden rounded-lg border border-[#dfe3e8] bg-white"
        >
          <div className="flex items-center justify-between border-b border-[#e6e9ed] p-5">
            <h2 className="text-sm font-semibold">已保存资料</h2>
            <button
              type="button"
              onClick={reload}
              className="rounded text-xs text-[#69707a] hover:text-[#17191c]"
            >
              刷新列表
            </button>
          </div>
          {state.status === "loading" && <LoadingState label="正在读取资料…" />}
          {state.status === "error" && (
            <RequestError message={state.error.message} retry={reload} />
          )}
          {state.status === "success" && (
            <>
              {state.data.items.length === 0 ? (
                <p className="p-5 text-sm text-[#69707a]">
                  暂无资料，请先上传。
                </p>
              ) : (
                <ul className="divide-y divide-[#e6e9ed]">
                  {state.data.items.map((document) => (
                    <li key={document.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(document.id)}
                        aria-pressed={selectedId === document.id}
                        className={`w-full p-5 text-left hover:bg-[#f4f6f8] ${selectedId === document.id ? "bg-[#edf1f5]" : ""}`}
                      >
                        <span className="block break-all text-sm font-medium">
                          {document.filename}
                        </span>
                        <span className="mt-2 block text-xs text-[#69707a]">
                          {document.file_type.toUpperCase()} ·{" "}
                          {document.page_count} 页 · {document.char_count} 字符
                        </span>
                        <time
                          dateTime={document.created_at}
                          className="mt-1 block text-xs text-[#7b828c]"
                        >
                          {formatJobDate(document.created_at)}
                        </time>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e6e9ed] p-4 text-xs text-[#69707a]">
                <span>
                  共 {state.data.total} 份 · 第 {page} 页
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((value) => value - 1)}
                    className="rounded border border-[#cfd4da] px-2 py-1.5 disabled:opacity-40"
                  >
                    上一页
                  </button>
                  <button
                    type="button"
                    disabled={page * PAGE_SIZE >= state.data.total}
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
      </div>

      {selectedId ? (
        <div key={selectedId} className="min-w-0 space-y-6">
          <DocumentQA documentId={selectedId} />
          <DocumentPreview documentId={selectedId} />
        </div>
      ) : (
        <section
          aria-label="文本预览"
          className="flex min-h-72 flex-col items-center justify-center rounded-lg border border-[#dfe3e8] bg-white p-8 text-center text-[#69707a]"
        >
          <FileText aria-hidden="true" className="mb-4 size-7 text-[#a0a7b0]" />
          <h2 className="mb-2 text-sm font-semibold">文本预览</h2>
          <p className="text-sm leading-6">
            上传资料或从列表选择文档，检查文字和换行是否正确。
          </p>
        </section>
      )}
    </div>
  );
}
