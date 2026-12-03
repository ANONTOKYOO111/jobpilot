"use client";

import { LoaderCircle, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useApiData } from "@/hooks/use-api-data";
import {
  ApiError,
  formatJobDate,
  parseJob,
  type JobAnalysis,
} from "@/lib/jobs-api";
import { RequestError } from "./request-state";

type ParseState =
  | { status: "idle" }
  | { status: "parsing" }
  | { status: "success"; data: JobAnalysis }
  | { status: "error"; message: string };

export function JobAnalysisPanel({ jobId }: { jobId: string }) {
  const { state, reload } = useApiData<JobAnalysis | null>(
    `/api/jobs/${encodeURIComponent(jobId)}/analysis`,
  );
  const [parsing, setParsing] = useState<ParseState>({ status: "idle" });
  const mounted = useRef(true);
  const inFlight = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function handleParse() {
    // ref 会立即生效，即使按钮还没来得及重新渲染，也能阻止快速重复点击。
    if (inFlight.current) return;
    inFlight.current = true;
    setParsing({ status: "parsing" });
    try {
      const data = await parseJob(jobId);
      if (mounted.current) setParsing({ status: "success", data });
    } catch (error) {
      if (mounted.current) {
        setParsing({
          status: "error",
          message:
            error instanceof ApiError
              ? error.message
              : "解析请求超时或连接中断。请刷新页面检查是否已保存，再重试。",
        });
      }
    } finally {
      inFlight.current = false;
    }
  }

  const analysis =
    parsing.status === "success"
      ? parsing.data
      : state.status === "success"
        ? state.data
        : null;

  return (
    <section
      aria-label="AI 岗位解析"
      className="border-b border-[#e6e9ed] bg-[#fafbfc] p-5 sm:p-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="flex items-center gap-2 font-semibold">
          <Sparkles aria-hidden="true" className="size-4" />
          AI 岗位解析
        </h2>
        {state.status === "success" && !analysis && (
          <button
            type="button"
            disabled={parsing.status === "parsing"}
            onClick={handleParse}
            className="inline-flex items-center gap-2 rounded-md bg-[#17191c] px-4 py-2 text-sm font-semibold text-white hover:bg-[#30343a] disabled:cursor-wait disabled:opacity-50"
          >
            {parsing.status === "parsing" && (
              <LoaderCircle
                aria-hidden="true"
                className="size-4 animate-spin"
              />
            )}
            {parsing.status === "parsing"
              ? "正在解析…"
              : parsing.status === "error"
                ? "重试解析"
                : "解析岗位"}
          </button>
        )}
      </div>
      {state.status === "loading" && (
        <p role="status" className="mt-4 text-sm text-[#69707a]">
          正在读取解析结果…
        </p>
      )}
      {state.status === "error" && (
        <RequestError message={state.error.message} retry={reload} />
      )}
      {parsing.status === "error" && (
        <p role="alert" className="mt-4 text-sm text-[#9d3028]">
          {parsing.message}
        </p>
      )}
      {state.status === "success" && !analysis && (
        <p role="status" className="mt-4 text-sm text-[#69707a]">
          {parsing.status === "parsing"
            ? "正在提取岗位要求，请稍候。"
            : "提取地点、薪资、技术要求和加分项。点击解析会调用模型 API。"}
        </p>
      )}
      {analysis && (
        <div className="mt-5">
          <p className="mb-4 text-xs text-[#69707a]">
            由 {analysis.model} 提取 · {formatJobDate(analysis.created_at)} ·
            请对照原始 JD 核对
          </p>
          <dl className="grid gap-4 rounded-md border border-[#dfe3e8] bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["地点", analysis.result.location],
              ["薪资", analysis.result.salary],
              ["学历", analysis.result.education],
              ["办公方式", analysis.result.work_mode],
              [
                "每周到岗",
                analysis.result.work_days_per_week == null
                  ? null
                  : `${analysis.result.work_days_per_week} 天`,
              ],
              [
                "实习时长",
                analysis.result.internship_months == null
                  ? null
                  : `${analysis.result.internship_months} 个月`,
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="mb-1 text-xs text-[#7b828c]">{label}</dt>
                <dd className="break-words text-sm">{value || "未提及"}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            {[
              { label: "必备技术", values: analysis.result.required_skills },
              { label: "加分技术", values: analysis.result.bonus_skills },
              { label: "核心条件", values: analysis.result.core_requirements },
              { label: "加分条件", values: analysis.result.bonus_requirements },
            ].map(({ label, values }) => (
              <div key={label} className="min-w-0">
                <h3 className="mb-2 text-sm font-semibold">{label}</h3>
                {values.length > 0 ? (
                  <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-[#4e555f]">
                    {values.map((value, index) => (
                      <li key={index} className="break-words">
                        {value}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-[#7b828c]">未提及</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
