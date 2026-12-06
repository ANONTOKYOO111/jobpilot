import { GitHubWorkspace } from "../components/github-workspace";
import { WorkspaceShell } from "../components/workspace-shell";

export default function GitHubPage() {
  return (
    <WorkspaceShell active="github">
      <GitHubWorkspace />
    </WorkspaceShell>
  );
}
