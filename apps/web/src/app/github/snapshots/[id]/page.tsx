import { Suspense } from "react";
import { GitHubSnapshotDetail } from "../../../components/github-snapshot-detail";
import { LoadingState } from "../../../components/request-state";
import { WorkspaceShell } from "../../../components/workspace-shell";

export default function GitHubSnapshotPage() {
  return (
    <WorkspaceShell active="github">
      <Suspense fallback={<LoadingState label="正在读取已保存快照…" />}>
        <GitHubSnapshotDetail />
      </Suspense>
    </WorkspaceShell>
  );
}
