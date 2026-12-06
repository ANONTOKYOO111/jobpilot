"use client";

import Link from "next/link";
import { useCallback, useState, type FormEvent } from "react";
import { useGitHubSnapshotData } from "@/hooks/use-github-snapshot-data";
import type { useReportGitHubSnapshot } from "@/hooks/use-report-github-snapshot";
import {
  listGitHubSnapshots,
  snapshotFilterError,
  type SnapshotFilter,
} from "@/lib/github-snapshots-api";
import { formatJobDate } from "@/lib/jobs-api";
import { LoadingState, RequestError } from "./request-state";

export function ReportGitHubSnapshotPanel({
  link,
  editable,
  disabled,
  lockReason,
  onReportConflict,
}: {
  link: ReturnType<typeof useReportGitHubSnapshot>;
  editable: boolean;
  disabled: boolean;
  lockReason?: string;
  onReportConflict: () => Promise<void>;
}) {
  const [showPicker, setShowPicker] = useState(false);
  const canEdit = editable && !link.serverLocked;
  const busy = disabled || link.busy;

  async function change(id: string | null) {
    if (!canEdit || disabled) return;
    const result = await link.change(id);
    if (result === "saved") setShowPicker(false);
    if (result === "conflict") await onReportConflict();
  }

  return (
    <section
      aria-label="报告 GitHub 参考资料"
      className="border-b border-[#e6e9ed] p-5 sm:p-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">GitHub 项目参考资料</h2>
        <Link
          href="/github/snapshots"
          className="text-sm text-blue-700 hover:underline"
        >
          查看快照历史
        </Link>
      </div>
      <p className="mt-2 text-xs leading-6 text-[#69707a]">
        可选关联一份已保存快照，供下方的 GitHub
        项目资料核对使用。项目核对与基于上传文档的匹配判断分别保存、分别展示。
      </p>
      {link.state.status === "loading" && (
        <LoadingState label="正在读取报告的快照关联…" />
      )}
      {link.state.status === "error" && (
        <RequestError
          message={link.state.message}
          retry={() => void link.refresh()}
        />
      )}
      {link.state.status === "ready" && (
        <>
          {link.state.data.snapshot ? (
            <div className="mt-4 rounded-md border border-[#dfe3e8] bg-[#fafbfc] p-4">
              <p className="text-xs font-medium text-[#69707a]">
                已关联的参考快照
              </p>
              <h3 className="mt-2 break-all text-sm font-semibold">
                {link.state.data.snapshot.full_name}
              </h3>
              <p className="mt-2 break-all font-mono text-xs text-[#69707a]">
                README 版本：{link.state.data.snapshot.readme_blob_sha}
              </p>
              <p className="mt-2 text-xs leading-6 text-[#69707a]">
                资料读取于 {formatJobDate(link.state.data.snapshot.fetched_at)}{" "}
                · {link.state.data.snapshot.commit_count} 条提交
              </p>
              <p className="mt-1 text-xs text-[#69707a]">
                关联于{" "}
                {link.state.data.attached_at
                  ? formatJobDate(link.state.data.attached_at)
                  : "未知时间"}
              </p>
              <div className="mt-3 flex flex-wrap gap-4">
                <Link
                  href={`/github/snapshots/${link.state.data.snapshot.id}`}
                  className="text-sm font-semibold text-blue-700 hover:underline"
                >
                  打开关联快照
                </Link>
                <span className="text-xs text-[#69707a]">
                  核对仓库描述，不验证个人贡献
                </span>
              </div>
            </div>
          ) : (
            <p className="mt-4 rounded-md bg-[#fafbfc] p-4 text-sm text-[#69707a]">
              当前报告未关联 GitHub 快照。
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {canEdit && (
              <button
                type="button"
                onClick={() => setShowPicker((value) => !value)}
                disabled={busy || link.needsRefresh}
                className="rounded-md border border-[#cfd4da] px-3 py-2 text-sm disabled:opacity-40"
              >
                {showPicker
                  ? "收起快照选择"
                  : link.state.data.snapshot
                    ? "更换参考快照"
                    : "选择参考快照"}
              </button>
            )}
            {canEdit && link.state.data.snapshot && (
              <button
                type="button"
                onClick={() => void change(null)}
                disabled={busy || link.needsRefresh}
                className="rounded-md border border-[#cfd4da] px-3 py-2 text-sm disabled:opacity-40"
              >
                取消关联
              </button>
            )}
            <button
              type="button"
              onClick={() => void link.refresh()}
              disabled={busy}
              className="text-sm text-blue-700 disabled:opacity-40"
            >
              {link.busy ? "正在处理关联…" : "刷新关联"}
            </button>
          </div>
          {!canEdit && (
            <p className="mt-3 text-xs leading-6 text-[#69707a]">
              {lockReason ??
                "报告已有分析或项目核对，项目资料关联已锁定。如需更换，请创建新报告。"}
            </p>
          )}
          {canEdit && (
            <p className="mt-3 text-xs leading-6 text-[#69707a]">
              保存文档分析或项目核对后不能更换或取消快照；关联操作只读写数据库，不调用
              GitHub 或大模型。
            </p>
          )}
          {link.needsRefresh && (
            <p className="mt-3 text-sm text-amber-800">
              关联状态尚未确认，请先点击「刷新关联」。
            </p>
          )}
          {showPicker && canEdit && (
            <SnapshotPicker
              disabled={busy || link.needsRefresh}
              currentId={link.state.data.snapshot?.id}
              onChoose={change}
            />
          )}
        </>
      )}
      {link.error && (
        <p
          role="alert"
          className="mt-3 break-words rounded-md bg-red-50 p-3 text-sm leading-6 text-red-800"
        >
          {link.error}
        </p>
      )}
      {link.message && (
        <p role="status" className="mt-3 text-sm leading-6 text-[#16794a]">
          {link.message}
        </p>
      )}
    </section>
  );
}

function SnapshotPicker({
  disabled,
  currentId,
  onChoose,
}: {
  disabled: boolean;
  currentId?: string;
  onChoose: (id: string) => Promise<void>;
}) {
  const [page, setPage] = useState(1);
  const [owner, setOwner] = useState("");
  const [repo, setRepo] = useState("");
  const [filter, setFilter] = useState<SnapshotFilter>({});
  const [error, setError] = useState("");
  const load = useCallback(
    (signal: AbortSignal) => listGitHubSnapshots(page, filter, signal),
    [page, filter],
  );
  const { state, reload } = useGitHubSnapshotData(
    `${filter.owner ?? ""}/${filter.repo ?? ""}:${page}`,
    load,
  );

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const next = {
      owner: owner.trim() || undefined,
      repo: repo.trim() || undefined,
    };
    const invalid = snapshotFilterError(next);
    if (invalid) {
      setError(invalid);
      return;
    }
    setError("");
    setFilter(next);
    setPage(1);
  }

  return (
    <section
      aria-label="选择报告参考快照"
      className="mt-5 rounded-md border border-[#dfe3e8]"
    >
      <form
        onSubmit={apply}
        className="flex flex-wrap items-end gap-3 border-b border-[#e6e9ed] p-4"
      >
        <label className="w-full min-w-0 text-xs text-[#69707a] sm:w-auto sm:flex-1">
          用户或组织
          <input
            value={owner}
            onChange={(event) => {
              setOwner(event.target.value);
              setError("");
            }}
            disabled={disabled}
            placeholder="留空查看全部"
            className="mt-2 block w-full rounded-md border border-[#cfd4da] px-3 py-2 text-sm"
          />
        </label>
        <label className="w-full min-w-0 text-xs text-[#69707a] sm:w-auto sm:flex-1">
          仓库名称
          <input
            value={repo}
            onChange={(event) => {
              setRepo(event.target.value);
              setError("");
            }}
            disabled={disabled}
            placeholder="留空查看全部"
            className="mt-2 block w-full rounded-md border border-[#cfd4da] px-3 py-2 text-sm"
          />
        </label>
        <button
          type="submit"
          disabled={disabled}
          className="rounded-md border border-[#cfd4da] px-3 py-2 text-sm disabled:opacity-40"
        >
          筛选快照
        </button>
        <button
          type="button"
          onClick={reload}
          disabled={disabled || state.status === "loading"}
          className="px-2 py-2 text-sm text-blue-700 disabled:opacity-40"
        >
          刷新快照列表
        </button>
        {error && (
          <p role="alert" className="w-full text-sm text-red-800">
            {error}
          </p>
        )}
      </form>
      {state.status === "loading" && (
        <LoadingState label="正在读取已保存快照…" />
      )}
      {state.status === "error" && (
        <RequestError message={state.message} retry={reload} />
      )}
      {state.status === "ready" && (
        <>
          {state.data.items.length ? (
            <ul className="divide-y divide-[#e6e9ed]">
              {state.data.items.map((item) => (
                <li key={item.id} className="min-w-0 p-4">
                  <p className="break-all text-sm font-semibold">
                    {item.full_name}
                  </p>
                  <p className="mt-2 break-all font-mono text-xs text-[#69707a]">
                    README：{item.readme_blob_sha.slice(0, 12)} ·{" "}
                    {item.commit_count} 条提交
                  </p>
                  <p className="mt-2 text-xs text-[#69707a]">
                    读取于 {formatJobDate(item.fetched_at)}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <Link
                      href={`/github/snapshots/${item.id}`}
                      className="text-sm text-blue-700 hover:underline"
                    >
                      查看快照内容
                    </Link>
                    <button
                      type="button"
                      onClick={() => void onChoose(item.id)}
                      disabled={
                        disabled ||
                        currentId?.toLowerCase() === item.id.toLowerCase()
                      }
                      className="rounded-md border border-[#cfd4da] px-3 py-2 text-sm disabled:opacity-40"
                    >
                      {currentId?.toLowerCase() === item.id.toLowerCase()
                        ? "已关联此快照"
                        : "关联此快照"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-5 text-sm text-[#69707a]">
              <p>没有可选择的快照，请调整筛选条件或先保存项目资料。</p>
              <Link
                href="/github"
                className="mt-3 inline-block text-blue-700 hover:underline"
              >
                前往读取并保存快照
              </Link>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e6e9ed] p-4 text-xs text-[#69707a]">
            <p>
              共 {state.data.total} 份 · 第 {page} /{" "}
              {Math.max(1, Math.ceil(state.data.total / 10))} 页
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={disabled || page <= 1}
                onClick={() => setPage((value) => value - 1)}
                className="rounded border border-[#cfd4da] px-3 py-2 disabled:opacity-40"
              >
                上一页
              </button>
              <button
                type="button"
                disabled={disabled || page * 10 >= state.data.total}
                onClick={() => setPage((value) => value + 1)}
                className="rounded border border-[#cfd4da] px-3 py-2 disabled:opacity-40"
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
