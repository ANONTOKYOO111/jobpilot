"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";

import type { DocumentSummary } from "@/lib/documents-api";
import { formatJobDate } from "@/lib/jobs-api";
import {
  createMatchReport,
  readReportLinks,
  rememberReport,
  reportLinksSnapshot,
  subscribeReportLinks,
  reportError,
  UUID_PATTERN,
  type ReportLink,
} from "@/lib/match-reports-api";

export function MatchReportLauncher({
  jobId,
  document,
  disabled,
  onCreatingChange,
}: {
  jobId: string;
  document: DocumentSummary | null;
  disabled: boolean;
  onCreatingChange: (creating: boolean) => void;
}) {
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const snapshot = useSyncExternalStore(
    subscribeReportLinks,
    reportLinksSnapshot,
    () => "[]",
  );
  const links = readReportLinks(snapshot).filter(
    (item) => item.job_id === jobId,
  );
  const [openId, setOpenId] = useState("");
  const [created, setCreated] = useState<ReportLink | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    return () => request.current?.abort();
  }, []);

  async function create() {
    if (request.current || disabled || !document) return;
    const controller = new AbortController();
    request.current = controller;
    setCreating(true);
    onCreatingChange(true);
    setError("");
    try {
      const report = await createMatchReport(
        jobId,
        document.id,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      rememberReport(report);
      const link = {
        id: report.id,
        job_id: report.job_id,
        document_name: report.document_name,
        created_at: report.created_at,
      };
      setCreated(link);
    } catch (caught) {
      if (!controller.signal.aborted)
        setError(
          reportError(caught) +
            " 如果创建请求已发出，请先确认报告是否已创建，避免重复创建。",
        );
    } finally {
      if (!controller.signal.aborted) {
        setCreating(false);
        onCreatingChange(false);
      }
      request.current = null;
    }
  }

  function openExisting(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = openId.trim();
    if (!UUID_PATTERN.test(id)) {
      setError("请填写有效的报告 UUID。");
      return;
    }
    // 仅允许 UUID 拼成本站路径，不接受任意跳转地址。
    router.push(`/reports/${encodeURIComponent(id)}`);
  }

  return (
    <section
      aria-label="保存匹配报告"
      className="rounded-md border border-[#dfe3e8] bg-[#fafbfc] p-4"
    >
      <h3 className="text-sm font-semibold">创建可继续的匹配报告</h3>
      <p className="mt-2 text-xs leading-5 text-[#69707a]">
        报告保存全部岗位要求，分析结果逐条入库。创建本身不调用模型，进入报告后可选择继续分析。
      </p>
      <button
        type="button"
        onClick={create}
        disabled={creating || disabled || !document}
        className="mt-3 rounded-md bg-[#17191c] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        {creating ? "正在创建报告…" : "创建新报告"}
      </button>
      {created && (
        <p role="status" className="mt-3 break-words text-sm text-[#16794a]">
          已创建 · {created.document_name}　
          <Link
            href={`/reports/${created.id}`}
            className="font-semibold text-blue-700 underline"
          >
            打开已创建报告
          </Link>
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 break-words text-sm text-red-800">
          {error}
        </p>
      )}
      {links.length > 0 && (
        <div className="mt-4 border-t border-[#dfe3e8] pt-3">
          <p className="text-xs text-[#69707a]">本浏览器最近访问的报告</p>
          <ul className="mt-2 space-y-2">
            {links.slice(0, 5).map((item) => (
              <li key={item.id}>
                <Link
                  href={`/reports/${item.id}`}
                  className="break-words text-sm text-blue-700 hover:underline"
                >
                  {item.document_name} · {formatJobDate(item.created_at)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <form
        onSubmit={openExisting}
        className="mt-4 flex flex-wrap items-end gap-2"
      >
        <label className="min-w-0 flex-1 text-xs text-[#69707a]">
          已有报告编号
          <input
            value={openId}
            onChange={(event) => setOpenId(event.target.value)}
            placeholder="粘贴报告 UUID"
            disabled={creating || disabled}
            className="mt-1 block w-full rounded-md border border-[#cfd4da] bg-white p-2 text-sm text-[#17191c]"
          />
        </label>
        <button
          type="submit"
          disabled={creating || disabled || !openId.trim()}
          className="rounded-md border border-[#cfd4da] bg-white px-3 py-2 text-sm disabled:opacity-40"
        >
          打开报告
        </button>
      </form>
    </section>
  );
}
