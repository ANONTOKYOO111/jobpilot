import { AlertCircle, LoaderCircle } from "lucide-react";

export function LoadingState({ label = "正在读取岗位…" }: { label?: string }) {
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 p-12 text-sm text-[#69707a]"
    >
      <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
      {label}
    </div>
  );
}

export function RequestError({
  message,
  retry,
}: {
  message: string;
  retry?: () => void;
}) {
  return (
    <div className="p-6">
      <p
        role="alert"
        className="flex items-center gap-2 text-sm text-[#9d3028]"
      >
        <AlertCircle aria-hidden="true" className="size-4 shrink-0" />
        {message}
      </p>
      {retry && (
        <button
          type="button"
          onClick={retry}
          className="mt-4 rounded-md border border-[#cfd4da] px-4 py-2 text-sm hover:bg-[#f4f6f8]"
        >
          重新加载
        </button>
      )}
    </div>
  );
}
