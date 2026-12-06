"use client";

import { LoaderCircle, Workflow } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  agentInputError,
  askGitHubAgent,
  type GitHubAgentResponse,
} from "@/lib/github-agent-api";
import { githubError } from "@/lib/github-api";
import { formatJobDate } from "@/lib/jobs-api";

const EXAMPLES = [
  {
    label: "概括最近提交",
    question: "最近三条提交主要改动了什么？只概括提交说明，不推断代码正确性。",
  },
  {
    label: "查看 README 介绍",
    question:
      "请根据 README 总结项目已实现的功能和当前限制，不要把规划中的功能写成已经完成。",
  },
];
const TRACE_STATUS = {
  success: { label: "读取成功", style: "bg-[#e7f5ed] text-[#16794a]" },
  error: { label: "读取失败", style: "bg-red-50 text-red-800" },
  reused: { label: "复用本次结果", style: "bg-[#edf1f5] text-[#4e555f]" },
};
const SOURCE_LABELS = {
  repository_metadata: "仓库基本信息",
  readme: "README 原文",
  commit_message: "提交说明",
};

export function GitHubAgentWorkspace() {
  const [owner, setOwner] = useState("ANONTOKYOO111");
  const [repo, setRepo] = useState("jobpilot");
  const [limit, setLimit] = useState("3");
  const [question, setQuestion] = useState(EXAMPLES[0].question);
  const [result, setResult] = useState<GitHubAgentResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const requestRef = useRef<AbortController | null>(null);
  useEffect(() => () => requestRef.current?.abort(), []);

  function clearResult() {
    setResult(null);
    setError("");
    setMessage("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (requestRef.current) return;
    const input = {
      owner: owner.trim(),
      repo: repo.trim(),
      question: question.trim(),
      commit_limit: Number(limit),
    };
    const invalid = agentInputError(input);
    if (invalid) {
      setError(invalid);
      return;
    }
    const controller = new AbortController();
    requestRef.current = controller;
    setBusy(true);
    clearResult();
    try {
      const response = await askGitHubAgent(input, controller.signal);
      if (!controller.signal.aborted) setResult(response);
    } catch (caught) {
      if (!controller.signal.aborted)
        setError(
          `${githubError(caught)} 未自动重试；重新运行可能再次产生模型调用。`,
        );
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        if (!controller.signal.aborted) setBusy(false);
      }
    }
  }

  function cancel() {
    requestRef.current?.abort();
    requestRef.current = null;
    setBusy(false);
    setMessage("已停止等待。服务端可能仍在结束模型与工具请求；不会自动重试。");
  }

  return (
    <>
      <Link
        href="/github"
        className="mb-5 inline-block text-sm text-blue-700 hover:underline"
      >
        返回 GitHub 资料
      </Link>
      <div className="mb-7">
        <p className="mb-2 text-xs font-semibold text-[#69707a]">Agent 问答</p>
        <h1 className="flex items-center gap-3 text-2xl font-semibold sm:text-3xl">
          <Workflow aria-hidden="true" className="size-7 shrink-0" />向 GitHub
          Agent 提问
        </h1>
        <p className="mt-3 text-sm leading-7 text-[#69707a]">
          根据问题选择必要的只读工具，读取仓库资料后回答，并展示实际执行记录与引用。
        </p>
      </div>
      <section
        aria-label="GitHub Agent 提问"
        className="rounded-lg border border-[#dfe3e8] bg-white p-5 sm:p-6"
      >
        <h2 className="font-semibold">指定仓库和问题</h2>
        <form onSubmit={submit} noValidate className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_160px]">
            <label className="min-w-0 text-sm font-medium">
              用户或组织
              <input
                value={owner}
                onChange={(event) => {
                  setOwner(event.target.value);
                  clearResult();
                }}
                disabled={busy}
                autoCapitalize="none"
                spellCheck={false}
                className="mt-2 block w-full rounded-md border border-[#cfd4da] px-3 py-2.5 font-normal disabled:bg-[#f4f6f8]"
              />
            </label>
            <label className="min-w-0 text-sm font-medium">
              仓库名称
              <input
                value={repo}
                onChange={(event) => {
                  setRepo(event.target.value);
                  clearResult();
                }}
                disabled={busy}
                autoCapitalize="none"
                spellCheck={false}
                className="mt-2 block w-full rounded-md border border-[#cfd4da] px-3 py-2.5 font-normal disabled:bg-[#f4f6f8]"
              />
            </label>
            <label className="min-w-0 text-sm font-medium">
              最多读取提交数
              <input
                type="number"
                min="1"
                max="10"
                step="1"
                value={limit}
                onChange={(event) => {
                  setLimit(event.target.value);
                  clearResult();
                }}
                disabled={busy}
                className="mt-2 block w-full rounded-md border border-[#cfd4da] px-3 py-2.5 font-normal disabled:bg-[#f4f6f8]"
              />
            </label>
          </div>
          <label className="block text-sm font-medium">
            问题
            <textarea
              value={question}
              onChange={(event) => {
                setQuestion(event.target.value);
                clearResult();
              }}
              disabled={busy}
              rows={4}
              maxLength={1000}
              aria-describedby="agent-question-help"
              className="mt-2 block w-full resize-y rounded-md border border-[#cfd4da] px-3 py-2.5 font-normal leading-7 disabled:bg-[#f4f6f8]"
            />
          </label>
          <p id="agent-question-help" className="text-xs text-[#69707a]">
            {Array.from(question).length} / 1000 字符 · 例如询问 README
            中的功能说明或最近提交记录。
          </p>
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((example) => (
              <button
                key={example.label}
                type="button"
                onClick={() => {
                  setQuestion(example.question);
                  clearResult();
                }}
                disabled={busy}
                className="rounded-md border border-[#cfd4da] px-3 py-2 text-xs text-[#4e555f] hover:bg-[#f4f6f8] disabled:opacity-40"
              >
                {example.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-md bg-[#17191c] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy && (
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
              )}
              {busy
                ? "Agent 正在运行…"
                : error
                  ? "重新运行 Agent"
                  : "运行 Agent"}
            </button>
            {busy && (
              <button
                type="button"
                onClick={cancel}
                className="rounded-md border border-[#cfd4da] px-3 py-2 text-sm"
              >
                停止等待
              </button>
            )}
          </div>
          <p className="text-xs leading-6 text-[#69707a]">
            运行会调用模型并按需访问 GitHub，最多 5
            轮模型交互。结果暂不保存，刷新后需重新运行；不会自动保存快照或更新匹配报告。
          </p>
        </form>
        {busy && (
          <p role="status" className="mt-4 text-sm leading-6 text-blue-800">
            正在选择工具、读取资料并生成回答。完成后会显示实际工具记录，请稍候。
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="mt-4 break-words rounded-md bg-red-50 p-3 text-sm leading-6 text-red-800"
          >
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="mt-4 text-sm leading-6 text-[#69707a]">
            {message}
          </p>
        )}
      </section>
      {result && <AgentResult result={result} />}
    </>
  );
}

function AgentResult({ result }: { result: GitHubAgentResponse }) {
  return (
    <section aria-label="GitHub Agent 运行结果" className="mt-6 space-y-5">
      <section
        aria-label="Agent 最终回答"
        className="rounded-lg border border-[#dfe3e8] bg-white p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">最终回答</h2>
          <span
            className={`rounded px-2.5 py-1 text-xs font-semibold ${result.insufficient_evidence ? "bg-amber-50 text-amber-800" : "bg-blue-50 text-blue-800"}`}
          >
            {result.insufficient_evidence
              ? "资料不足或仅能部分回答"
              : "已依据工具资料回答"}
          </span>
        </div>
        <p className="mt-3 break-all text-sm text-[#69707a]">
          仓库：{result.owner}/{result.repo}
        </p>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-[#69707a]">
          问题：{result.question}
        </p>
        {/* 模型答案和引文都按文本展示，不执行 HTML，也不自动生成任意外链。 */}
        <p className="mt-5 whitespace-pre-wrap break-words text-sm leading-8 [overflow-wrap:anywhere]">
          {result.answer}
        </p>
        <p className="mt-4 text-xs leading-6 text-[#7b828c]">
          {result.model_rounds} 轮模型交互 · {result.tool_calls.length}{" "}
          条工具记录 · 完成于 {formatJobDate(result.finished_at)}
        </p>
        <p className="mt-3 rounded-md bg-[#f4f6f8] p-3 text-xs leading-6 text-[#69707a]">
          {result.notice}
        </p>
      </section>
      <section
        aria-label="Agent 工具执行记录"
        className="rounded-lg border border-[#dfe3e8] bg-white p-5 sm:p-6"
      >
        <h2 className="font-semibold">工具执行记录</h2>
        <p className="mt-2 text-xs leading-6 text-[#69707a]">
          展示本次实际选择的工具、参数和结果状态。
        </p>
        {result.tool_calls.length ? (
          <ol className="mt-4 space-y-3">
            {result.tool_calls.map((trace) => (
              <li
                key={trace.step}
                className="min-w-0 rounded-md border border-[#dfe3e8] bg-[#fafbfc] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="break-all font-mono text-sm font-semibold">
                    {trace.step}. {trace.tool_name}
                  </h3>
                  <span
                    className={`rounded px-2.5 py-1 text-xs font-semibold ${TRACE_STATUS[trace.status].style}`}
                  >
                    {TRACE_STATUS[trace.status].label}
                  </span>
                </div>
                <p className="mt-3 break-words text-sm leading-6 text-[#4e555f]">
                  {trace.message}
                </p>
                <details className="mt-3">
                  <summary className="cursor-pointer text-xs text-blue-700">
                    查看调用参数
                  </summary>
                  <pre className="mt-2 whitespace-pre-wrap break-all text-xs leading-6">
                    {JSON.stringify(trace.arguments, null, 2)}
                  </pre>
                </details>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-4 text-sm text-[#69707a]">
            本次未调用工具，请结合回答中的资料不足说明判断。
          </p>
        )}
      </section>
      <section
        aria-label="Agent 原文引用"
        className="rounded-lg border border-[#dfe3e8] bg-white p-5 sm:p-6"
      >
        <h2 className="font-semibold">引用与来源</h2>
        <p className="mt-2 text-xs leading-6 text-[#69707a]">
          引文来自本次工具结果；README
          描述和提交说明都不等于实现正确或个人贡献已验证。文件链接可能显示仓库当前版本。
        </p>
        {result.sources.length ? (
          <ul className="mt-4 space-y-3">
            {result.sources.map((source, index) => (
              <li
                key={`${source.source_index}-${index}`}
                className="min-w-0 rounded-md border border-[#dfe3e8] bg-[#fafbfc] p-4"
              >
                <h3 className="break-words text-sm font-semibold">
                  来源 {source.source_index} ·{" "}
                  {SOURCE_LABELS[source.source_kind]}
                </h3>
                <p className="mt-2 break-all text-xs text-[#69707a]">
                  {source.label}
                </p>
                {(source.readme_blob_sha || source.commit_sha) && (
                  <p className="mt-2 break-all font-mono text-xs text-[#7b828c]">
                    {source.readme_blob_sha
                      ? `README 版本：${source.readme_blob_sha}`
                      : `提交 SHA：${source.commit_sha}`}
                  </p>
                )}
                <blockquote className="mt-3 whitespace-pre-wrap break-words border-l-2 border-blue-200 pl-3 text-sm leading-7 [overflow-wrap:anywhere]">
                  {source.quote}
                </blockquote>
                <a
                  href={source.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-block break-all text-sm text-blue-700 underline"
                >
                  在 GitHub 查看来源
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-[#69707a]">
            本次没有可用引用，不能据此推断候选人能力。
          </p>
        )}
      </section>
    </section>
  );
}
