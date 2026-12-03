import { JobForm } from "./components/job-form";
import { WorkspaceShell } from "./components/workspace-shell";

export default function Home() {
  return (
    <WorkspaceShell active="new">
      <div className="mb-7">
        <p className="mb-2 text-xs font-semibold uppercase text-[#69707a]">
          岗位库 / 新建
        </p>
        <h1 className="text-2xl font-semibold text-[#17191c] sm:text-3xl">
          录入目标岗位
        </h1>
      </div>

      <JobForm />
    </WorkspaceShell>
  );
}
