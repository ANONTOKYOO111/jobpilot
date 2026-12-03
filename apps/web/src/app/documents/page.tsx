import { DocumentsWorkspace } from "../components/documents-workspace";
import { WorkspaceShell } from "../components/workspace-shell";

export default function DocumentsPage() {
  return (
    <WorkspaceShell active="documents">
      <div className="mb-7">
        <p className="mb-2 text-xs font-semibold text-[#69707a]">资料库</p>
        <h1 className="text-2xl font-semibold sm:text-3xl">简历与项目资料</h1>
        <p className="mt-3 text-sm leading-6 text-[#69707a]">
          上传后检查提取文本，为后续岗位匹配准备资料。
        </p>
      </div>
      <DocumentsWorkspace />
    </WorkspaceShell>
  );
}
