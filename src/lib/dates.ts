import type { ClientStatus } from "@convex/lib/constants";
import { isIsoDate, todayIST } from "@convex/lib/constants";

export { todayIST, isIsoDate };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-07" → "7 Dec 2026". Empty → "". Never shifts by timezone. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso || !isIsoDate(iso)) return "";
  const [y, m, d] = iso.split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
}

/** "2026-12-07" → "7 Dec" in the current year, "7 Dec 2025" otherwise. */
export function formatShortDate(iso: string | null | undefined, today: string = todayIST()): string {
  const full = formatDate(iso);
  if (!full || !iso) return "";
  return iso.slice(0, 4) === today.slice(0, 4) ? full.slice(0, full.lastIndexOf(" ")) : full;
}

export type FollowUpState = "overdue" | "today" | "upcoming" | null;

/** Won/Lost clients never count as overdue. */
export function followUpState(
  client: { followUpOn?: string | null; status: ClientStatus },
  today: string = todayIST(),
): FollowUpState {
  if (!client.followUpOn || client.status === "won" || client.status === "lost") return null;
  if (client.followUpOn < today) return "overdue";
  if (client.followUpOn === today) return "today";
  return "upcoming";
}

/**
 * Reads the date formats people actually have in spreadsheets.
 * Day comes first (Indian style) for 07/12/2026, 7-12-2026, 07.12.2026.
 * Returns "" for empty, null if it can't be read.
 */
export function parseFlexibleDate(input: string | null | undefined): string | null {
  const s = (input ?? "").trim();
  if (!s) return "";

  // 2026-12-07 or 2026/12/07
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return toIso(m[1]!, m[2]!, m[3]!);

  // 07/12/2026, 7-12-2026, 07.12.26
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
  if (m) {
    const year = m[3]!.length === 2 ? `20${m[3]}` : m[3]!;
    return toIso(year, m[2]!, m[1]!);
  }

  // 7 Dec 2026, 7-Dec-2026, 07 December 2026
  m = s.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s-,]+(\d{2}|\d{4})$/);
  if (m) {
    const month = MONTHS.findIndex((x) => x.toLowerCase() === m![2]!.slice(0, 3).toLowerCase());
    if (month < 0) return null;
    const year = m[3]!.length === 2 ? `20${m[3]}` : m[3]!;
    return toIso(year, String(month + 1), m[1]!);
  }

  return null;
}

function toIso(y: string, m: string, d: string): string | null {
  const iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  return isIsoDate(iso) ? iso : null;
}
