import { STATUS_LABELS, STATUS_STYLE, type ClientStatus } from "@/lib/status";
import { cx } from "./ui";

export function StatusDot({ status, className }: { status: ClientStatus; className?: string }) {
  return <span aria-hidden="true" className={cx("inline-block h-2 w-2 shrink-0 rounded-full", STATUS_STYLE[status].dot, className)} />;
}

export function StatusBadge({ status }: { status: ClientStatus }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium",
        STATUS_STYLE[status].pill,
      )}
    >
      <StatusDot status={status} />
      {STATUS_LABELS[status]}
    </span>
  );
}
