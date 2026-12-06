import { Suspense } from "react";
import { GitHubSnapshotHistory } from "../../components/github-snapshot-history";
import { LoadingState } from "../../components/request-state";
import { WorkspaceShell } from "../../components/workspace-shell";

export default function GitHubSnapshotsPage() {
  return (
    <WorkspaceShell active="github">
      <Suspense fallback={<LoadingState label="正在读取快照历史…" />}>
        <GitHubSnapshotHistory />
      </Suspense>
    </WorkspaceShell>
  );
}
