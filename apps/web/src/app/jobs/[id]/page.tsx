import { Suspense } from "react";

import { JobDetail } from "../../components/job-detail";
import { LoadingState } from "../../components/request-state";
import { WorkspaceShell } from "../../components/workspace-shell";

export default function JobDetailPage() {
  return (
    <WorkspaceShell active="jobs">
      {/* ID 在访问时才能确定；Suspense 允许构建阶段先生成页面外框。 */}
      <Suspense fallback={<LoadingState />}>
        <JobDetail />
      </Suspense>
    </WorkspaceShell>
  );
}
