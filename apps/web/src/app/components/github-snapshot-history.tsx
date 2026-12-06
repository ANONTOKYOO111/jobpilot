"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState, type FormEvent } from "react";
import { useGitHubSnapshotData } from "@/hooks/use-github-snapshot-data";
import {
  listGitHubSnapshots,
  snapshotFilterError,
  type SnapshotFilter,
} from "@/lib/github-snapshots-api";
import { formatJobDate } from "@/lib/jobs-api";
import { LoadingState, RequestError } from "./request-state";

function historyHref(page: number, filter: SnapshotFilter) {
  const params = new URLSearchParams();
  if (filter.owner) params.set("owner", filter.owner);
  if (filter.repo) params.set("repo", filter.repo);
  if (page > 1) params.set("page", String(page));
  return `/github/snapshots${params.size ? `?${params}` : ""}`;
}

export function GitHubSnapshotHistory() {
  const params = useSearchParams();
  const owner = params.get("owner") ?? undefined;
  const repo = params.get("repo") ?? undefined;
  const pageText = params.get("page") ?? "1";
  const page = Number(pageText);
  if (
    snapshotFilterError({ owner, repo }) ||
    !/^[1-9]\d*$/.test(pageText) ||
    !Number.isSafeInteger(page * 10)
  )
    return (
      <>
        <RequestError message="快照列表地址中的仓库参数或页码无效。" />
        <Link
          href="/github/snapshots"
          className="text-sm text-blue-700 underline"
        >
          查看全部快照
        </Link>
      </>
    );
  return (
    <HistoryContent
      key={`${owner ?? ""}/${repo ?? ""}`}
      owner={owner}
      repo={repo}
      page={page}
    />
  );
}

function HistoryContent({
  owner,
  repo,
  page,
}: SnapshotFilter & { page: number }) {
  const load = useCallback(
    (signal: AbortSignal) => listGitHubSnapshots(page, { owner, repo }, signal),
    [page, owner, repo],
  );
  const { state, reload } = useGitHubSnapshotData(
    `${owner ?? ""}/${repo ?? ""}:${page}`,
    load,
  );
  const [ownerInput, setOwnerInput] = useState(owner ?? "");
  const [repoInput, setRepoInput] = useState(repo ?? "");
  const [error, setError] = useState("");
  const router = useRouter();

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = {
      owner: ownerInput.trim() || undefined,
      repo: repoInput.trim() || undefined,
    };
    const invalid = snapshotFilterError(next);
    if (invalid) {
      setError(invalid);
      return;
    }
    setError("");
    router.push(historyHref(1, next));
  }

  return (
    <>
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-semibold text-[#69707a]">
            GitHub 资料
          </p>
          <h1 className="text-2xl font-semibold sm:text-3xl">快照历史</h1>
          <p className="mt-3 text-sm leading-6 text-[#69707a]">
            打开保存时的 README 和提交记录；浏览历史不会访问 GitHub。
          </p>
        </div>
        <Link
          href="/github"
          className="rounded-md bg-[#17191c] px-4 py-2.5 text-sm font-semibold text-white"
        >
          读取并保存新快照
        </Link>
      </div>
      <section
        aria-label="筛选 GitHub 快照"
        className="mb-5 rounded-lg border border-[#dfe3e8] bg-white p-5"
      >
        <form onSubmit={filter} className="flex flex-wrap items-end gap-3">
          <label className="w-full min-w-0 text-sm font-medium sm:w-auto sm:flex-1">
            用户或组织
            <input
              value={ownerInput}
              onChange={(event) => {
                setOwnerInput(event.target.value);
                setError("");
              }}
              placeholder="留空查看全部用户"
              autoCapitalize="none"
              spellCheck={false}
              className="mt-2 block w-full rounded-md border border-[#cfd4da] px-3 py-2 font-normal"
            />
          </label>
          <label className="w-full min-w-0 text-sm font-medium sm:w-auto sm:flex-1">
            仓库名称
            <input
              value={repoInput}
              onChange={(event) => {
                setRepoInput(event.target.value);
                setError("");
              }}
              placeholder="留空查看全部仓库"
              autoCapitalize="none"
              spellCheck={false}
              className="mt-2 block w-full rounded-md border border-[#cfd4da] px-3 py-2 font-normal"
            />
          </label>
          <button
            type="submit"
            className="rounded-md border border-[#cfd4da] px-4 py-2 text-sm font-semibold"
          >
            筛选快照
          </button>
          {(owner || repo) && (
            <Link
              href="/github/snapshots"
              className="px-2 py-2 text-sm text-blue-700 hover:underline"
            >
              查看全部快照
            </Link>
          )}
        </form>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-800">
            {error}
          </p>
        )}
        {(owner || repo) && (
          <p className="mt-3 break-all text-xs text-[#69707a]">
            当前筛选：{owner ?? "全部用户"} / {repo ?? "全部仓库"}
          </p>
        )}
      </section>
      <section
        aria-label="GitHub 快照列表"
        aria-busy={state.status === "loading"}
        className="overflow-hidden rounded-lg border border-[#dfe3e8] bg-white"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e6e9ed] p-5 text-sm text-[#69707a]">
          <h2 className="font-medium">
            已保存快照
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
          <LoadingState label="正在读取快照历史…" />
        )}
        {state.status === "error" && (
          <RequestError message={state.message} retry={reload} />
        )}
        {state.status === "ready" && (
          <>
            {state.data.items.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm text-[#69707a]">
                  {page > 1
                    ? "这一页暂无快照，记录数量可能已变化。"
                    : owner || repo
                      ? "没有符合筛选条件的快照。"
                      : "还没有保存 GitHub 资料快照。"}
                </p>
                <Link
                  href={page > 1 ? historyHref(1, { owner, repo }) : "/github"}
                  className="mt-4 inline-block text-sm text-blue-700 hover:underline"
                >
                  {page > 1 ? "返回第一页" : "读取并保存第一份快照"}
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-[#e6e9ed]">
                {state.data.items.map((item) => (
                  <li key={item.id} className="min-w-0 p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="break-all font-semibold">
                        {item.full_name}
                      </h3>
                      <span className="rounded bg-[#edf1f5] px-2.5 py-1 text-xs text-[#4e555f]">
                        {item.commit_count} 条提交
                      </span>
                    </div>
                    <p className="mt-3 break-all font-mono text-xs text-[#69707a]">
                      README 版本：{item.readme_blob_sha}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#69707a]">
                      <p>读取于 {formatJobDate(item.fetched_at)}</p>
                      <p>保存于 {formatJobDate(item.created_at)}</p>
                    </div>
                    {item.readme_truncated && (
                      <p className="mt-3 text-xs text-amber-800">
                        README 保存了前 20,000 字符，详情含截断说明。
                      </p>
                    )}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <p className="break-all text-xs text-[#7b828c]">
                        编号：{item.id}
                      </p>
                      <Link
                        href={`/github/snapshots/${item.id}`}
                        className="rounded-md border border-[#cfd4da] px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-[#f4f6f8]"
                      >
                        打开快照
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <nav
              aria-label="快照分页"
              className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e6e9ed] p-5 text-sm"
            >
              <p className="text-[#69707a]">
                第 {page} / {Math.max(1, Math.ceil(state.data.total / 10))} 页
              </p>
              <div className="flex gap-2">
                {page > 1 ? (
                  <Link
                    href={historyHref(page - 1, { owner, repo })}
                    className="rounded-md border border-[#cfd4da] px-3 py-2"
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
                    href={historyHref(page + 1, { owner, repo })}
                    className="rounded-md border border-[#cfd4da] px-3 py-2"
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
