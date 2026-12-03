"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { useDocumentPreparation } from "@/hooks/use-document-preparation";
import { ApiError } from "@/lib/api";
import { askDocument, type RagAnswer } from "@/lib/rag-api";
import { DocumentPreparation } from "./document-preparation";

export function DocumentQA({ documentId }: { documentId: string }) {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<RagAnswer | null>(null);
  const preparation = useDocumentPreparation(documentId);
  const answerRequest = useRef<AbortController | null>(null);
  const mustPrepare =
    preparation.state.status === "required" ||
    preparation.state.status === "error";

  useEffect(() => () => answerRequest.current?.abort(), []);

  // 阻止快速重复提交，避免重复调用模型。
  const inFlight = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (inFlight.current || preparation.preparing || mustPrepare) return;

    const question = query.trim();

    if (question.length < 2) {
      setError("请至少输入两个字符。");
      return;
    }

    inFlight.current = true;
    setLoading(true);
    setError("");
    setResult(null);
    const controller = new AbortController();
    answerRequest.current = controller;

    try {
      const answer = await askDocument(documentId, question, controller.signal);

      if (!controller.signal.aborted) setResult(answer);
    } catch (caught) {
      if (controller.signal.aborted) return;
      // 400/409 是后端给出的准备状态，引导用户直接在本页处理。
      if (caught instanceof ApiError && [400, 409].includes(caught.status)) {
        preparation.requirePreparation();
        setError("请先点击上方“准备资料”，完成后再提问。");
        return;
      }
      setError(
        caught instanceof ApiError
          ? caught.message
          : "请求超时或连接失败，请检查服务后重试。",
      );
    } finally {
      inFlight.current = false;
      if (!controller.signal.aborted) setLoading(false);
      if (answerRequest.current === controller) answerRequest.current = null;
    }
  }

  return (
    <section
      aria-label="资料问答"
      className="min-w-0 rounded-lg border border-[#dfe3e8] bg-white p-5"
    >
      <h2 className="font-semibold">向这份资料提问</h2>

      <div className="mt-4">
        <DocumentPreparation
          state={preparation.state}
          disabled={loading}
          onPrepare={() => {
            setError("");
            void preparation.prepare();
          }}
        />
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <label
          htmlFor="document-question"
          className="block text-sm text-[#69707a]"
        >
          你的问题
        </label>

        <textarea
          id="document-question"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="例如：资料中有哪些 Docker 部署实践？"
          required
          minLength={2}
          maxLength={1000}
          rows={3}
          disabled={loading || preparation.preparing}
          className="w-full rounded-md border border-[#cfd4da] p-3 text-sm outline-none focus:border-blue-600 disabled:opacity-60"
        />

        <button
          type="submit"
          disabled={loading || preparation.preparing || mustPrepare}
          className="rounded-md bg-[#17191c] px-4 py-2 text-sm font-semibold text-white disabled:cursor-wait disabled:opacity-50"
        >
          {loading ? "正在检索并生成回答…" : "提问"}
        </button>
      </form>

      {loading && (
        <p role="status" className="mt-4 text-sm text-[#69707a]">
          正在查找相关原文，请稍候。
        </p>
      )}

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error}
        </p>
      )}

      {result && (
        <div className="mt-6 space-y-4" aria-live="polite">
          {/* 显示实际提交的问题，避免与后来编辑的输入内容混淆。 */}
          <p className="break-words text-sm font-medium">
            问题：{result.query}
          </p>

          {result.insufficient_evidence && (
            <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
              当前资料不足以支持确定结论，请查看回答说明。
            </p>
          )}

          {/* 回答作为纯文本展示，不执行其中可能出现的 HTML。 */}
          <p className="whitespace-pre-wrap break-words text-sm leading-7">
            {result.answer}
          </p>

          <div className="border-t border-[#e6e9ed] pt-4">
            <h3 className="mb-3 text-sm font-semibold">引用原文</h3>

            {result.sources.length === 0 ? (
              <p className="text-sm text-[#69707a]">本次回答没有可用引用。</p>
            ) : (
              <ul className="space-y-3">
                {result.sources.map((source, index) => (
                  <li
                    key={`${source.chunk_id}-${index}`}
                    className="rounded-md border border-[#dfe3e8] p-3"
                  >
                    <p className="break-all text-xs text-[#69707a]">
                      来源 {source.source_index}：{source.filename}
                      {" · "}第 {source.page} 页{" · "}片段 {source.chunk_index}
                    </p>

                    <blockquote className="mt-2 whitespace-pre-wrap break-words border-l-2 border-blue-200 pl-3 text-sm leading-6 text-[#363a40]">
                      {source.quote}
                    </blockquote>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
