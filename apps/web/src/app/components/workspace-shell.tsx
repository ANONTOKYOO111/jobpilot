import { BriefcaseBusiness } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

// 共享页面外框，修改导航时无需分别修改录入页、列表页和详情页。
export function WorkspaceShell({
  active,
  children,
}: {
  active: "new" | "jobs" | "documents" | "reports" | "github";
  children: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-[#f4f6f8] text-[#17191c]">
      <header className="border-b border-[#dfe3e8] bg-white">
        <div className="mx-auto flex min-h-16 max-w-[1180px] flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-8">
          <Link
            href="/jobs"
            className="flex shrink-0 items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <span className="flex size-9 items-center justify-center rounded-md bg-[#17191c] text-white">
              <BriefcaseBusiness aria-hidden="true" className="size-5" />
            </span>
            <span>
              <span className="block text-[15px] font-semibold">JobPilot</span>
              <span className="hidden text-xs text-[#69707a] sm:block">
                求职工作台
              </span>
            </span>
          </Link>
          <nav aria-label="主导航" className="flex flex-wrap gap-1 text-sm">
            {[
              { href: "/jobs", label: "岗位库", key: "jobs" },
              { href: "/", label: "录入岗位", key: "new" },
              { href: "/documents", label: "资料库", key: "documents" },
              { href: "/reports", label: "报告历史", key: "reports" },
              { href: "/github", label: "GitHub 资料", key: "github" },
            ].map((item) => (
              <Link
                key={item.key}
                href={item.href}
                aria-current={active === item.key ? "page" : undefined}
                className={`rounded-md px-2 py-2 font-medium focus-visible:outline-2 focus-visible:outline-blue-600 sm:px-3 ${active === item.key ? "bg-[#edf1f5] text-[#17191c]" : "text-[#69707a] hover:bg-[#f4f6f8]"}`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <div className="mx-auto max-w-[1180px] px-5 py-8 sm:px-8 sm:py-10">
        {children}
      </div>
    </main>
  );
}
