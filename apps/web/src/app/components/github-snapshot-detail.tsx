"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useState } from "react";
import { useGitHubSnapshotData } from "@/hooks/use-github-snapshot-data";
import { getGitHubSnapshot } from "@/lib/github-snapshots-api";
import { formatJobDate } from "@/lib/jobs-api";
import { UUID_PATTERN } from "@/lib/match-reports-api";
import { GitHubResults } from "./github-workspace";
import { LoadingState, RequestError } from "./request-state";

export function GitHubSnapshotDetail() {
  const { id } = useParams<{ id: string }>();
  if (!UUID_PATTERN.test(id))
    return (
      <>
        <RequestError message="快照编号无效，请检查链接中的 UUID。" />
        <Link
          href="/github/snapshots"
          className="text-sm text-blue-700 underline"
        >
          返回快照历史
        </Link>
      </>
    );
  return <SnapshotContent key={id} id={id} />;
}

function SnapshotContent({ id }: { id: string }) {
  const load = useCallback(
    (signal: AbortSignal) => getGitHubSnapshot(id, signal),
    [id],
  );
  const { state, reload } = useGitHubSnapshotData(id, load);
  const [copyMessage, setCopyMessage] = useState("");

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopyMessage("快照链接已复制。");
    } catch {
      setCopyMessage("无法复制，请复制浏览器地址栏中的链接。");
    }
  }

  return (
    <>
      <Link
        href="/github/snapshots"
        className="mb-5 inline-block text-sm text-blue-700 hover:underline"
      >
        返回快照历史
      </Link>
      {state.status === "loading" && (
        <LoadingState label="正在读取已保存快照…" />
      )}
      {state.status === "error" && (
        <RequestError message={state.message} retry={reload} />
      )}
      {state.status === "ready" && (
        <>
          <section
            aria-label="已保存的 GitHub 快照"
            className="rounded-lg border border-[#dfe3e8] bg-white p-5 sm:p-6"
          >
            <p className="text-xs font-semibold text-[#69707a]">
              已保存的 GitHub 资料
            </p>
            <h1 className="mt-2 break-all text-2xl font-semibold">
              {state.data.full_name}
            </h1>
            <p className="mt-3 text-sm leading-6 text-[#69707a]">
              这份快照保留当时的资料。打开和刷新只读取数据库，不访问
              GitHub；来源链接可能显示仓库当前内容。
            </p>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-[#69707a]">资料读取时间</dt>
                <dd className="mt-1">{formatJobDate(state.data.fetched_at)}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#69707a]">快照保存时间</dt>
                <dd className="mt-1">{formatJobDate(state.data.created_at)}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#69707a]">README 版本</dt>
                <dd className="mt-1 break-all font-mono text-xs">
                  {state.data.readme_blob_sha}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#69707a]">提交读取范围</dt>
                <dd className="mt-1">
                  最近 {state.data.commit_limit} 条，实际保存{" "}
                  {state.data.commit_count} 条
                </dd>
              </div>
            </dl>
            <p className="mt-4 break-all text-xs text-[#7b828c]">
              快照编号：{state.data.id}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={copyLink}
                className="rounded-md border border-[#cfd4da] px-3 py-2 text-sm"
              >
                复制快照链接
              </button>
              <button
                type="button"
                onClick={reload}
                className="text-sm text-blue-700 hover:underline"
              >
                重新读取已保存快照
              </button>
              <Link
                href={`/github/snapshots?owner=${encodeURIComponent(state.data.owner)}&repo=${encodeURIComponent(state.data.repo)}`}
                className="text-sm text-blue-700 hover:underline"
              >
                此仓库的快照历史
              </Link>
              <Link
                href="/github"
                className="text-sm text-blue-700 hover:underline"
              >
                前往读取最新资料
              </Link>
            </div>
            {copyMessage && (
              <p role="status" className="mt-3 text-xs text-[#69707a]">
                {copyMessage}
              </p>
            )}
          </section>
          <GitHubResults data={state.data.evidence} />
        </>
      )}
    </>
  );
}
