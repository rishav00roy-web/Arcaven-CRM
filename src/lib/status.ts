import { CLIENT_STATUSES, STATUS_LABELS, type ClientStatus } from "@convex/lib/constants";

export { CLIENT_STATUSES, STATUS_LABELS, type ClientStatus };

/** Colours per status: a dot colour plus a soft background for pills and board columns. */
export const STATUS_STYLE: Record<ClientStatus, { dot: string; pill: string; column: string }> = {
  not_emailed: { dot: "bg-slate-400", pill: "bg-slate-100 text-slate-700", column: "border-t-slate-400" },
  email_sent: { dot: "bg-sky-500", pill: "bg-sky-50 text-sky-800", column: "border-t-sky-500" },
  replied: { dot: "bg-violet-500", pill: "bg-violet-50 text-violet-800", column: "border-t-violet-500" },
  in_talks: { dot: "bg-amber-500", pill: "bg-amber-50 text-amber-800", column: "border-t-amber-500" },
  won: { dot: "bg-emerald-500", pill: "bg-emerald-50 text-emerald-800", column: "border-t-emerald-500" },
  lost: { dot: "bg-rose-400", pill: "bg-rose-50 text-rose-800", column: "border-t-rose-400" },
};
