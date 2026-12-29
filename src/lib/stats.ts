import type { ClientStatus } from "@convex/lib/constants";
import { followUpState } from "./dates";

/** The parts of a lead the dashboard counts. */
export type StatLead = {
  _creationTime: number;
  status: ClientStatus;
  listId?: string;
  website?: string;
  contactPerson?: string;
  details?: Array<{ label: string; value: string }>;
  emailedOn?: string;
  repliedOn?: string;
  followUpOn?: string;
  siteStatus?: "ok" | "dead" | "blocked";
};

const DAY = 86_400_000;

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(iso + "T00:00:00Z") + days * DAY).toISOString().slice(0, 10);
}

/** Whole days from a to b. */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / DAY);
}

/** Monday of the week a date falls in. */
export function weekStart(iso: string): string {
  const day = new Date(iso + "T00:00:00Z").getUTCDay();
  return addDays(iso, -((day + 6) % 7));
}

export const hasReplied = (c: StatLead) =>
  !!c.repliedOn || c.status === "replied" || c.status === "in_talks" || c.status === "won";
export const wasEmailed = (c: StatLead) =>
  !!c.emailedOn || hasReplied(c) || c.status === "email_sent";

const CONTACT_DETAILS = ["founder / owner", "ops head"];

/**
 * We know who to write to: a contact person, founder or ops head is filled in.
 * Placeholders such as "Hiring manager not named" or "name not found" don't count.
 */
export const hasContact = (c: StatLead) =>
  (!!c.contactPerson?.trim() && !/\bnot (named|found)\b/i.test(c.contactPerson)) ||
  !!c.details?.some((d) => CONTACT_DETAILS.includes(d.label.trim().toLowerCase()) && d.value.trim());

/** "17%"; a dash when there is nothing to divide by. */
export function percent(part: number, whole: number): string {
  return whole === 0 ? "–" : `${Math.round((part / whole) * 100)}%`;
}

export function leadStats(leads: StatLead[], today: string, now: number = Date.now(), weekCount = 8) {
  const first = addDays(weekStart(today), -7 * (weekCount - 1));
  const weeks = Array.from({ length: weekCount }, (_, i) => ({ start: addDays(first, i * 7), sent: 0, replied: 0 }));
  const week = (iso: string | undefined) => (iso ? weeks[Math.floor(daysBetween(first, iso) / 7)] : undefined);

  const site = { ok: 0, blocked: 0, dead: 0, unchecked: 0, none: 0 };
  const lists = new Map<string, { total: number; emailed: number; replied: number }>();
  let contacts = 0;
  let emailed = 0;
  let replied = 0;
  let talks = 0;
  let won = 0;
  let overdue = 0;
  let dueToday = 0;
  let addedThisWeek = 0;

  for (const c of leads) {
    const list = lists.get(c.listId ?? "none") ?? { total: 0, emailed: 0, replied: 0 };
    lists.set(c.listId ?? "none", list);
    list.total++;
    if (hasContact(c)) contacts++;
    if (wasEmailed(c)) {
      emailed++;
      list.emailed++;
    }
    if (hasReplied(c)) {
      replied++;
      list.replied++;
    }
    if (c.status === "in_talks" || c.status === "won") talks++;
    if (c.status === "won") won++;
    const sentWeek = week(c.emailedOn);
    if (sentWeek) sentWeek.sent++;
    const replyWeek = week(c.repliedOn);
    if (replyWeek) replyWeek.replied++;
    const due = followUpState(c, today);
    if (due === "overdue") overdue++;
    if (due === "today") dueToday++;
    if (now - c._creationTime < 7 * DAY) addedThisWeek++;
    if (!c.website?.trim()) site.none++;
    else site[c.siteStatus ?? "unchecked"]++;
  }

  return { total: leads.length, contacts, emailed, replied, talks, won, overdue, dueToday, addedThisWeek, weeks, site, lists };
}
