import { BriefcaseBusiness, Database } from "lucide-react";

import { JobForm } from "./components/job-form";

export default function Home() {
  return (
    <main className="min-h-screen bg-[#f4f6f8] text-[#17191c]">
      <header className="border-b border-[#dfe3e8] bg-white">
        <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-md bg-[#17191c] text-white">
              <BriefcaseBusiness aria-hidden="true" className="size-5" />
            </span>
            <div>
              <p className="text-[15px] font-semibold text-[#17191c]">JobPilot</p>
              <p className="text-xs text-[#69707a]">求职工作台</p>
            </div>
          </div>

          <div className="flex h-8 items-center gap-2 rounded-md border border-[#dfe3e8] px-3 text-xs font-medium text-[#4e555f]">
            <Database aria-hidden="true" className="size-3.5" />
            <span className="hidden sm:inline">本地环境</span>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-8 sm:py-10">
        <div className="mb-7">
          <p className="mb-2 text-xs font-semibold uppercase text-[#69707a]">
            岗位库 / 新建
          </p>
          <h1 className="text-2xl font-semibold text-[#17191c] sm:text-3xl">
            录入目标岗位
          </h1>
        </div>

        <JobForm />
      </div>
    </main>
  );
}
