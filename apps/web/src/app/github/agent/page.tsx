import { GitHubAgentWorkspace } from "../../components/github-agent-workspace";
import { WorkspaceShell } from "../../components/workspace-shell";

export default function GitHubAgentPage() {
  return (
    <WorkspaceShell active="github">
      <GitHubAgentWorkspace />
    </WorkspaceShell>
  );
}
