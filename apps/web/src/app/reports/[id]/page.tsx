import { Suspense } from "react";

import { MatchReportDetail } from "../../components/match-report-detail";
import { LoadingState } from "../../components/request-state";
import { WorkspaceShell } from "../../components/workspace-shell";

export default function MatchReportPage() {
  return (
    <WorkspaceShell active="reports">
      {/* Cache Components 开启时，未知报告 ID 的客户端路由需放在 Suspense 内。 */}
      <Suspense fallback={<LoadingState label="正在读取报告…" />}>
        <MatchReportDetail />
      </Suspense>
    </WorkspaceShell>
  );
}
