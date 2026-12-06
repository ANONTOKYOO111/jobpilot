import { Suspense } from "react";

import { MatchReportHistory } from "../components/match-report-history";
import { LoadingState } from "../components/request-state";
import { WorkspaceShell } from "../components/workspace-shell";

export default function ReportsPage() {
  return (
    <WorkspaceShell active="reports">
      {/* 查询参数在客户端读取，放入 Suspense 以支持页面预渲染。 */}
      <Suspense fallback={<LoadingState label="正在读取报告列表…" />}>
        <MatchReportHistory />
      </Suspense>
    </WorkspaceShell>
  );
}
