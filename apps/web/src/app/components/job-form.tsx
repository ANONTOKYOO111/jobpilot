"use client";

import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Link2,
  LoaderCircle,
  RotateCcw,
  Save,
} from "lucide-react";
import { FormEvent, KeyboardEvent, useState } from "react";
import Link from "next/link";

import type { Job } from "@/lib/jobs-api";

type SubmissionState =
  | { status: "idle" }
  | { status: "submitting" }
  | { status: "success"; job: Job }
  | { status: "error"; message: string };

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

function responseErrorMessage(body: unknown, status: number): string {
  if (typeof body === "object" && body !== null && "detail" in body) {
    const detail = body.detail;

    if (typeof detail === "string") {
      return detail;
    }

    if (Array.isArray(detail)) {
      const messages = detail
        .map((item) => {
          if (typeof item === "object" && item !== null && "msg" in item) {
            return String(item.msg);
          }
          return null;
        })
        .filter(Boolean);

      if (messages.length > 0) {
        return messages.join("；");
      }
    }
  }

  return `请求失败（HTTP ${status}）`;
}

export function JobForm() {
  const [descriptionLength, setDescriptionLength] = useState(0);
  const [submission, setSubmission] = useState<SubmissionState>({
    status: "idle",
  });
  const [copied, setCopied] = useState(false);

  const isSubmitting = submission.status === "submitting";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const formData = new FormData(event.currentTarget);
    const title = String(formData.get("title") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim();

    if (!title) {
      setSubmission({ status: "error", message: "请填写岗位名称。" });
      return;
    }

    if (description.length < 20) {
      setSubmission({
        status: "error",
        message: "岗位描述至少需要 20 个字符。",
      });
      return;
    }

    setSubmission({ status: "submitting" });
    setCopied(false);

    try {
      const response = await fetch(`${API_BASE_URL}/api/jobs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          company: String(formData.get("company") ?? "").trim() || null,
          description,
          source_url: String(formData.get("sourceUrl") ?? "").trim() || null,
        }),
      });

      const body: unknown = await response.json();

      if (!response.ok) {
        throw new Error(responseErrorMessage(body, response.status));
      }

      setSubmission({ status: "success", job: body as Job });
    } catch (error) {
      setSubmission({
        status: "error",
        message:
          error instanceof Error && error.message !== "Failed to fetch"
            ? error.message
            : "无法连接后端，请确认 FastAPI 已在 8000 端口运行。",
      });
    }
  }

  function handleReset(form: HTMLFormElement) {
    form.reset();
    setDescriptionLength(0);
    setSubmission({ status: "idle" });
    setCopied(false);
  }

  function handleDescriptionKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  async function copyJobId(jobId: string) {
    await navigator.clipboard.writeText(jobId);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <form
        className="rounded-lg border border-[#dfe3e8] bg-white"
        onSubmit={handleSubmit}
      >
        <div className="flex h-14 items-center justify-between border-b border-[#e6e9ed] px-5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <FileText aria-hidden="true" className="size-4 text-[#4e555f]" />
            <h2 className="text-sm font-semibold text-[#25282d]">岗位信息</h2>
          </div>
          <button
            type="button"
            aria-label="清空表单"
            title="清空表单"
            className="flex size-8 items-center justify-center rounded-md text-[#69707a] transition-colors hover:bg-[#f0f2f4] hover:text-[#25282d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563eb]"
            onClick={(event) => handleReset(event.currentTarget.form!)}
          >
            <RotateCcw aria-hidden="true" className="size-4" />
          </button>
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block">
              <span className="mb-2 block text-sm font-medium text-[#363a40]">
                岗位名称 <span className="text-[#c13c32]">*</span>
              </span>
              <span className="relative block">
                <FileText
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8a919b]"
                />
                <input
                  name="title"
                  type="text"
                  required
                  maxLength={200}
                  placeholder="AI 全栈开发工程师"
                  className="h-11 w-full rounded-md border border-[#cfd4da] bg-white pl-10 pr-3 text-sm text-[#25282d] outline-none transition-colors placeholder:text-[#9aa1aa] focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/15"
                />
              </span>
            </label>

            <label className="block">
              <span className="mb-2 block text-sm font-medium text-[#363a40]">
                公司名称
              </span>
              <span className="relative block">
                <Building2
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8a919b]"
                />
                <input
                  name="company"
                  type="text"
                  maxLength={200}
                  placeholder="招聘公司"
                  className="h-11 w-full rounded-md border border-[#cfd4da] bg-white pl-10 pr-3 text-sm text-[#25282d] outline-none transition-colors placeholder:text-[#9aa1aa] focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/15"
                />
              </span>
            </label>
          </div>

          <label className="block">
            <span className="mb-2 block text-sm font-medium text-[#363a40]">
              岗位链接
            </span>
            <span className="relative block">
              <Link2
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8a919b]"
              />
              <input
                name="sourceUrl"
                type="url"
                placeholder="https://example.com/jobs/123"
                className="h-11 w-full rounded-md border border-[#cfd4da] bg-white pl-10 pr-3 text-sm text-[#25282d] outline-none transition-colors placeholder:text-[#9aa1aa] focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/15"
              />
            </span>
          </label>

          <label className="block">
            <span className="mb-2 flex items-center justify-between gap-3 text-sm font-medium text-[#363a40]">
              <span>
                岗位描述 <span className="text-[#c13c32]">*</span>
              </span>
              <span className="font-normal tabular-nums text-[#8a919b]">
                {descriptionLength} 字符
              </span>
            </span>
            <textarea
              name="description"
              required
              minLength={20}
              rows={13}
              placeholder="粘贴完整的岗位职责、任职要求和加分项"
              className="min-h-[280px] w-full resize-y rounded-md border border-[#cfd4da] bg-white px-3.5 py-3 text-sm leading-6 text-[#25282d] outline-none transition-colors placeholder:text-[#9aa1aa] focus:border-[#2563eb] focus:ring-2 focus:ring-[#2563eb]/15"
              onChange={(event) =>
                setDescriptionLength(event.target.value.length)
              }
              onKeyDown={handleDescriptionKeyDown}
            />
          </label>
        </div>

        <div className="flex min-h-16 flex-col-reverse gap-3 border-t border-[#e6e9ed] bg-[#fafbfc] px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-xs text-[#69707a]" aria-live="polite">
            {submission.status === "error"
              ? submission.message
              : submission.status === "success"
                ? "状态：已保存"
                : isSubmitting
                  ? "状态：保存中"
                  : "状态：待保存"}
          </p>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex h-10 min-w-32 items-center justify-center gap-2 rounded-md bg-[#17191c] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#30343a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563eb] disabled:cursor-not-allowed disabled:bg-[#858b94]"
          >
            {isSubmitting ? (
              <LoaderCircle
                aria-hidden="true"
                className="size-4 animate-spin"
              />
            ) : (
              <Save aria-hidden="true" className="size-4" />
            )}
            {isSubmitting ? "保存中" : "保存岗位"}
          </button>
        </div>
      </form>

      <aside
        className="rounded-lg border border-[#dfe3e8] bg-white"
        aria-live="polite"
      >
        <div className="flex h-14 items-center gap-2.5 border-b border-[#e6e9ed] px-5">
          <CheckCircle2 aria-hidden="true" className="size-4 text-[#4e555f]" />
          <h2 className="text-sm font-semibold text-[#25282d]">保存状态</h2>
        </div>

        {submission.status === "success" ? (
          <div className="p-5">
            <div className="mb-5 flex items-center gap-2 text-sm font-semibold text-[#16794a]">
              <span className="flex size-7 items-center justify-center rounded-full bg-[#e7f5ed]">
                <Check aria-hidden="true" className="size-4" />
              </span>
              已保存至数据库
            </div>

            {/* 用服务端返回的 ID 打开详情，刷新时仍能从数据库重新读取。 */}
            <Link
              href={`/jobs/${submission.job.id}`}
              className="mb-5 inline-flex rounded-md bg-[#17191c] px-4 py-2 text-sm font-medium text-white hover:bg-[#30343a]"
            >
              查看岗位详情
            </Link>

            <dl className="divide-y divide-[#eceff2] border-y border-[#eceff2] text-sm">
              <div className="py-3">
                <dt className="mb-1 text-xs text-[#7b828c]">岗位</dt>
                <dd className="font-medium text-[#25282d]">
                  {submission.job.title}
                </dd>
              </div>
              <div className="py-3">
                <dt className="mb-1 text-xs text-[#7b828c]">公司</dt>
                <dd className="text-[#363a40]">
                  {submission.job.company || "未填写"}
                </dd>
              </div>
              <div className="py-3">
                <dt className="mb-1 text-xs text-[#7b828c]">保存时间</dt>
                <dd className="text-[#363a40]">
                  {new Intl.DateTimeFormat("zh-CN", {
                    month: "2-digit",
                    day: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  }).format(new Date(submission.job.created_at))}
                </dd>
              </div>
            </dl>

            <div className="mt-4">
              <p className="mb-1.5 text-xs text-[#7b828c]">岗位编号</p>
              <div className="flex h-10 items-center gap-2 rounded-md bg-[#f3f5f7] px-3">
                <code className="min-w-0 flex-1 truncate text-xs text-[#4e555f]">
                  {submission.job.id}
                </code>
                <button
                  type="button"
                  aria-label={copied ? "已复制岗位编号" : "复制岗位编号"}
                  title={copied ? "已复制" : "复制岗位编号"}
                  className="flex size-7 shrink-0 items-center justify-center rounded-md text-[#69707a] hover:bg-white hover:text-[#25282d] focus-visible:outline-2 focus-visible:outline-[#2563eb]"
                  onClick={() => copyJobId(submission.job.id)}
                >
                  {copied ? (
                    <Check
                      aria-hidden="true"
                      className="size-3.5 text-[#16794a]"
                    />
                  ) : (
                    <Copy aria-hidden="true" className="size-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>
        ) : submission.status === "error" ? (
          <div className="p-5">
            <div className="flex items-start gap-3 rounded-md border border-[#efd3cf] bg-[#fff7f5] p-4 text-sm text-[#9d3028]">
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              <p className="leading-5">{submission.message}</p>
            </div>
          </div>
        ) : (
          <div className="flex min-h-52 flex-col items-center justify-center px-6 py-10 text-center">
            {submission.status === "submitting" ? (
              <LoaderCircle
                aria-hidden="true"
                className="mb-4 size-6 animate-spin text-[#2563eb]"
              />
            ) : (
              <FileText
                aria-hidden="true"
                className="mb-4 size-7 text-[#a0a7b0]"
              />
            )}
            <p className="text-sm font-medium text-[#4e555f]">
              {submission.status === "submitting"
                ? "正在写入数据库"
                : "暂无保存记录"}
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}
