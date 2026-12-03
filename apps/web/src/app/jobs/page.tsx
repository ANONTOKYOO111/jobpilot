import { JobList } from "../components/job-list";
import { WorkspaceShell } from "../components/workspace-shell";

export default function JobsPage() {
  return (
    <WorkspaceShell active="jobs">
      <JobList />
    </WorkspaceShell>
  );
}
