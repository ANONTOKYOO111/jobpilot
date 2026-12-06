"use client";

import { ExternalLink, FolderGit2, LoaderCircle, Plug } from "lucide-react";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import {
  discoverGitHubTools,
  fetchGitHubEvidence,
  githubError,
  repositoryInputError,
  type GitHubEvidence,
  type GitHubTools,
} from "@/lib/github-api";
import { formatJobDate } from "@/lib/jobs-api";
import {
  saveGitHubSnapshot,
  type GitHubSnapshotSaveResult,
} from "@/lib/github-snapshots-api";

function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 break-all text-sm text-blue-700 hover:underline"
    >
      {children}
      <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
    </a>
  );
}

export function GitHubWorkspace() {
  const [owner, setOwner] = useState("ANONTOKYOO111");
  const [repo, setRepo] = useState("jobpilot");
  const [limit, setLimit] = useState("3");
  const [tools, setTools] = useState<GitHubTools | null>(null);
  const [data, setData] = useState<GitHubEvidence | null>(null);
  const [toolsError, setToolsError] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<GitHubSnapshotSaveResult | null>(null);
  const [busy, setBusy] = useState<"tools" | "evidence" | "save" | null>(null);
  const [message, setMessage] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  function clearResult() {
    // 修改目标仓库后立即清除旧资料，避免把 A 仓库的结果误认为属于 B 仓库。
    setData(null);
    setSaved(null);
    setError("");
    setMessage("");
  }

  async function discover() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy("tools");
    setToolsError("");
    setTools(null);
    setMessage("");
    try {
      const result = await discoverGitHubTools(controller.signal);
      if (!controller.signal.aborted) setTools(result);
    } catch (caught) {
      if (!controller.signal.aborted) setToolsError(githubError(caught));
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(null);
      }
    }
  }

  async function read(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await load(false);
  }

  async function load(save: boolean) {
    if (request.current) return;
    const input = {
      owner: owner.trim(),
      repo: repo.trim(),
      commit_limit: Number(limit),
    };
    const invalid = repositoryInputError(input);
    if (invalid) {
      setError(invalid);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy(save ? "save" : "evidence");
    setData(null);
    setSaved(null);
    setError("");
    setMessage("");
    try {
      if (save) {
        const result = await saveGitHubSnapshot(input, controller.signal);
        if (!controller.signal.aborted) {
          setSaved(result);
          setData(result.snapshot.evidence);
        }
      } else {
        const result = await fetchGitHubEvidence(input, controller.signal);
        if (!controller.signal.aborted) setData(result);
      }
    } catch (caught) {
      if (!controller.signal.aborted)
        setError(
          githubError(caught) +
            (save ? " 可先查看快照历史确认保存情况，再决定是否重试。" : ""),
        );
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(null);
      }
    }
  }

  function cancel() {
    // 取消本页等待，不声称客户端取消就会撤销服务端已经发出的 GitHub 请求。
    const wasSaving = busy === "save";
    request.current?.abort();
    request.current = null;
    setBusy(null);
    setMessage(
      wasSaving
        ? "已停止等待，服务端可能仍在保存。请先查看快照历史确认结果。"
        : "已停止等待。服务端可能仍在结束当前读取，可稍后重试。",
    );
  }

  return (
    <>
      <div className="mb-7">
        <p className="mb-2 text-xs font-semibold text-[#69707a]">项目资料</p>
        <h1 className="flex items-center gap-3 text-2xl font-semibold sm:text-3xl">
          <FolderGit2 aria-hidden="true" className="size-7" />
          GitHub 项目资料
        </h1>
        <p className="mt-3 text-sm leading-6 text-[#69707a]">
          读取公开仓库的项目说明和最近提交，查看可追溯的资料来源。
        </p>
        <Link
          href="/github/snapshots"
          className="mt-4 inline-block text-sm font-semibold text-blue-700 hover:underline"
        >
          查看快照历史
        </Link>
        <Link
          href="/github/agent"
          className="ml-5 mt-4 inline-block text-sm font-semibold text-blue-700 hover:underline"
        >
          向 Agent 提问
        </Link>
      </div>

      <section
        aria-label="GitHub 工具连接"
        className="mb-5 rounded-lg border border-[#dfe3e8] bg-white p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-semibold">
            <Plug aria-hidden="true" className="size-4" />
            工具连接
          </h2>
          <button
            type="button"
            onClick={discover}
            disabled={busy !== null}
            className="rounded-md border border-[#cfd4da] px-3 py-2 text-sm hover:bg-[#f4f6f8] disabled:opacity-40"
          >
            {busy === "tools"
              ? "正在发现工具…"
              : toolsError
                ? "重试连接工具"
                : tools
                  ? "重新检查工具"
                  : "检查可用工具"}
          </button>
        </div>
        <p className="mt-2 text-xs leading-5 text-[#69707a]">
          检查连接后，可查看当前提供的三个只读工具及参数。读取仓库时也会自动检查工具是否可用。
        </p>
        {toolsError && (
          <p role="alert" className="mt-3 break-words text-sm text-red-800">
            {toolsError}
          </p>
        )}
        {tools && (
          <div className="mt-4">
            <p role="status" className="text-sm text-[#16794a]">
              已连接 · {tools.tools.length} 个只读工具
            </p>
            <div className="mt-3 grid gap-3 lg:grid-cols-3">
              {tools.tools.map((tool) => (
                <details
                  key={tool.name}
                  className="min-w-0 rounded-md border border-[#dfe3e8] bg-[#fafbfc] p-3"
                >
                  <summary className="cursor-pointer break-all text-sm font-semibold">
                    {tool.name}
                  </summary>
                  <p className="mt-3 text-xs leading-5 text-[#69707a]">
                    {tool.description}
                  </p>
                  <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-all text-xs leading-5">
                    {JSON.stringify(tool.input_schema, null, 2)}
                  </pre>
                </details>
              ))}
            </div>
          </div>
        )}
      </section>

      <section
        aria-label="读取 GitHub 仓库"
        className="rounded-lg border border-[#dfe3e8] bg-white p-5 sm:p-6"
      >
        <h2 className="font-semibold">选择公开仓库</h2>
        <form onSubmit={read} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_140px]">
            <label className="min-w-0 text-sm font-medium">
              用户或组织
              <input
                value={owner}
                onChange={(event) => {
                  setOwner(event.target.value);
                  clearResult();
                }}
                disabled={busy !== null}
                placeholder="ANONTOKYOO111"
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
                disabled={busy !== null}
                placeholder="jobpilot"
                autoCapitalize="none"
                spellCheck={false}
                className="mt-2 block w-full rounded-md border border-[#cfd4da] px-3 py-2.5 font-normal disabled:bg-[#f4f6f8]"
              />
            </label>
            <label className="min-w-0 text-sm font-medium">
              最近提交数量
              <input
                value={limit}
                onChange={(event) => {
                  setLimit(event.target.value);
                  clearResult();
                }}
                disabled={busy !== null}
                type="number"
                min="1"
                max="10"
                step="1"
                className="mt-2 block w-full rounded-md border border-[#cfd4da] px-3 py-2.5 font-normal disabled:bg-[#f4f6f8]"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void load(true)}
              disabled={busy !== null}
              className="inline-flex items-center gap-2 rounded-md bg-[#17191c] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy === "save" && (
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
              )}
              {busy === "save" ? "正在读取并保存…" : "读取并保存快照"}
            </button>
            <button
              type="submit"
              disabled={busy !== null}
              className="inline-flex items-center gap-2 rounded-md border border-[#cfd4da] px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
            >
              {busy === "evidence" && (
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
              )}
              {busy === "evidence"
                ? "正在读取仓库…"
                : error
                  ? "重试读取"
                  : data
                    ? "重新读取资料"
                    : "仅查看最新资料"}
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
          <p className="text-xs leading-5 text-[#69707a]">
            每次读取都会访问
            GitHub。保存会重新读取当前版本；相同内容复用已有快照，历史版本保持不变。「仅查看」的结果刷新后不保留。两种操作都不调用大模型或更新匹配报告。
          </p>
        </form>
        {busy && (
          <p role="status" className="mt-4 text-sm text-[#69707a]">
            {busy === "tools"
              ? "正在连接工具服务器，请稍候。"
              : busy === "save"
                ? "正在读取仓库信息、README 和最近提交，并保存资料快照。"
                : "正在读取仓库信息、README 和最近提交，请稍候。"}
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

      {saved && (
        <section
          aria-label="快照保存结果"
          className="mt-5 rounded-lg border border-green-200 bg-green-50 p-5"
        >
          <p role="status" className="text-sm font-semibold text-[#16794a]">
            {saved.reused
              ? "内容未变，已复用已有快照。"
              : "已保存新的资料快照。"}
          </p>
          <p className="mt-2 text-xs leading-6 text-[#4e555f]">
            资料读取于 {formatJobDate(saved.snapshot.fetched_at)}；保存于{" "}
            {formatJobDate(saved.snapshot.created_at)}。
            {saved.reused ? "复用时保留原始读取与保存时间。" : ""}
          </p>
          <p className="mt-2 break-all text-xs text-[#69707a]">
            快照编号：{saved.snapshot.id}
          </p>
          <div className="mt-3 flex flex-wrap gap-4">
            <Link
              href={`/github/snapshots/${saved.snapshot.id}`}
              className="text-sm font-semibold text-blue-700 hover:underline"
            >
              打开已保存快照
            </Link>
            <Link
              href={`/github/snapshots?owner=${encodeURIComponent(saved.snapshot.owner)}&repo=${encodeURIComponent(saved.snapshot.repo)}`}
              className="text-sm text-blue-700 hover:underline"
            >
              查看此仓库的快照历史
            </Link>
          </div>
        </section>
      )}

      {data && <GitHubResults data={data} />}
    </>
  );
}

export function GitHubResults({ data }: { data: GitHubEvidence }) {
  return (
    <section aria-label="GitHub 读取结果" className="mt-6 space-y-5">
      <div className="rounded-lg border border-[#dfe3e8] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="break-all text-xl font-semibold">
              {data.repository.full_name}
            </h2>
            <p className="mt-2 text-xs text-[#7b828c]">
              读取于 {formatJobDate(data.fetched_at)}
            </p>
          </div>
          <SourceLink href={data.repository.source_url}>
            在 GitHub 查看仓库
          </SourceLink>
        </div>
        <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-7 text-[#4e555f]">
          {data.repository.description || "仓库未填写简介。"}
        </p>
        <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-3 text-sm">
          <div>
            <dt className="text-xs text-[#69707a]">主要语言</dt>
            <dd className="mt-1">{data.repository.language || "未识别"}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#69707a]">默认分支</dt>
            <dd className="mt-1 break-all">{data.repository.default_branch}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#69707a]">仓库状态</dt>
            <dd className="mt-1">
              {data.repository.archived ? "已归档" : "未归档"}
            </dd>
          </div>
        </dl>
        <p className="mt-5 rounded-md bg-[#f4f6f8] p-3 text-xs leading-6 text-[#69707a]">
          {data.notice}
        </p>
      </div>

      <section
        aria-label="README 原文"
        className="min-w-0 rounded-lg border border-[#dfe3e8] bg-white p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">README 原文</h2>
          <SourceLink href={data.readme.source_url}>查看原始文件</SourceLink>
        </div>
        <p className="mt-2 break-all text-xs text-[#7b828c]">
          {data.readme.path} · {data.readme.total_chars} 字符 · 版本{" "}
          {data.readme.blob_sha.slice(0, 12)}
        </p>
        {data.readme.truncated && (
          <p
            role="status"
            className="mt-3 rounded-md bg-amber-50 p-3 text-sm leading-6 text-amber-800"
          >
            README 较长，本页仅展示前 20,000 字符。完整内容请查看原始文件。
          </p>
        )}
        {/* README 作为文本展示，禁止执行其中的 HTML 或把内容当作应用指令。 */}
        <pre className="mt-4 max-h-[560px] overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-[#e6e9ed] bg-[#fafbfc] p-4 font-mono text-sm leading-7 [overflow-wrap:anywhere]">
          {data.readme.text || "README 文件为空。"}
        </pre>
        <p className="mt-3 text-xs leading-6 text-[#69707a]">
          {data.readme.notice}
        </p>
      </section>

      <section
        aria-label="GitHub 最近提交"
        className="rounded-lg border border-[#dfe3e8] bg-white p-5 sm:p-6"
      >
        <h2 className="font-semibold">
          最近提交 · {data.commits.items.length} 条
        </h2>
        <p className="mt-2 text-xs leading-6 text-[#69707a]">
          {data.commits.notice}
        </p>
        {data.commits.items.length ? (
          <ol className="mt-4 divide-y divide-[#e6e9ed]">
            {data.commits.items.map((commit, index) => (
              <li
                key={`${commit.sha}-${index}`}
                className="min-w-0 py-4 first:pt-0 last:pb-0"
              >
                <p className="whitespace-pre-wrap break-words text-sm font-medium leading-7 [overflow-wrap:anywhere]">
                  {commit.message}
                </p>
                <p className="mt-2 break-words text-xs text-[#69707a]">
                  作者字段：{commit.author_name || "未提供"} ·{" "}
                  {commit.authored_at
                    ? formatJobDate(commit.authored_at)
                    : "未提供时间"}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <code className="text-xs text-[#7b828c]">
                    {commit.sha.slice(0, 12)}
                  </code>
                  <SourceLink href={commit.source_url}>查看提交</SourceLink>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-4 text-sm text-[#69707a]">没有可展示的提交记录。</p>
        )}
      </section>
    </section>
  );
}
