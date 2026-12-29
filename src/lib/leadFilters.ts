/**
 * The extra filters on the clients page (market, owner, score, contact, and
 * the extra columns some lists have, such as Helpdesk or Segment).
 * Pure functions so they can be tested without a browser.
 */

import { rankScore } from "./score";

export type ContactFilter = "" | "email" | "phone" | "any" | "none";

/** Website check result: "" = any, "unchecked" = has a website not checked yet, "nosite" = no website. */
export type SiteFilter = "" | "ok" | "dead" | "blocked" | "unchecked" | "nosite";

export type LeadFilters = {
  market: string; // "" = any market, "-" = no market set
  owner: string; // "" = anyone, "-" = unassigned, else a team member id
  minScore: string; // "" = any; kept as typed so the input stays editable
  contact: ContactFilter;
  site: SiteFilter;
  details: Record<string, string>; // detail label → value ("" = any)
};

export const EMPTY_FILTERS: LeadFilters = { market: "", owner: "", minScore: "", contact: "", site: "", details: {} };

export const NONE = "-";

type FilterableLead = {
  market?: string;
  ownerId?: string;
  score?: number;
  email?: string;
  phone?: string;
  website?: string;
  siteStatus?: "ok" | "dead" | "blocked";
  details?: Array<{ label: string; value: string }>;
};

const norm = (s: string | undefined | null) => (s ?? "").trim();
const key = (s: string | undefined | null) => norm(s).toLowerCase();

/** How many filters are switched on, for the "Filters (2)" button. */
export function activeFilterCount(f: LeadFilters): number {
  return (
    (f.market ? 1 : 0) +
    (f.owner ? 1 : 0) +
    (parseMinScore(f.minScore) !== null ? 1 : 0) +
    (f.contact ? 1 : 0) +
    (f.site ? 1 : 0) +
    Object.values(f.details).filter(Boolean).length
  );
}

function parseMinScore(s: string): number | null {
  if (!s.trim()) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function detailValue(lead: FilterableLead, label: string): string {
  const d = lead.details?.find((x) => key(x.label) === key(label));
  return norm(d?.value);
}

export function matchesFilters(lead: FilterableLead, f: LeadFilters): boolean {
  if (f.market) {
    const m = key(lead.market);
    if (f.market === NONE ? m !== "" : m !== key(f.market)) return false;
  }
  if (f.owner) {
    if (f.owner === NONE ? !!lead.ownerId : lead.ownerId !== f.owner) return false;
  }
  const min = parseMinScore(f.minScore);
  if (min !== null && (lead.score === undefined || rankScore(lead.score) < rankScore(min))) return false;

  const hasEmail = !!norm(lead.email);
  const hasPhone = !!norm(lead.phone);
  switch (f.contact) {
    case "email":
      if (!hasEmail) return false;
      break;
    case "phone":
      if (!hasPhone) return false;
      break;
    case "any":
      if (!hasEmail && !hasPhone) return false;
      break;
    case "none":
      if (hasEmail || hasPhone) return false;
      break;
  }

  if (f.site) {
    const hasSite = !!norm(lead.website);
    if (f.site === "nosite" ? hasSite : !hasSite) return false;
    if (f.site === "unchecked" && lead.siteStatus) return false;
    if ((f.site === "ok" || f.site === "dead" || f.site === "blocked") && lead.siteStatus !== f.site) return false;
  }

  for (const [label, want] of Object.entries(f.details)) {
    if (!want) continue;
    const v = key(detailValue(lead, label));
    if (want === NONE ? v !== "" : v !== key(want)) return false;
  }
  return true;
}

export type Option = { value: string; label: string; count: number };

/** Markets present in these leads, most common first. */
export function marketOptions(leads: FilterableLead[]): Option[] {
  return valueOptions(leads.map((l) => l.market));
}

/**
 * Extra columns worth a dropdown: ones that a few leads share and that have a
 * short list of values (Helpdesk, Segment, Platform...). Free-text columns
 * like "Signal" or "Notes" with a different value on every row are left out.
 */
export function detailFilterFields(
  leads: FilterableLead[],
  maxValues = 25,
): Array<{ label: string; options: Option[] }> {
  const byLabel = new Map<string, { label: string; values: Array<string | undefined> }>();
  for (const lead of leads) {
    for (const d of lead.details ?? []) {
      const k = key(d.label);
      if (!k) continue;
      const entry = byLabel.get(k) ?? { label: norm(d.label), values: [] };
      entry.values.push(d.value);
      byLabel.set(k, entry);
    }
  }
  const fields: Array<{ label: string; options: Option[] }> = [];
  for (const { label, values } of byLabel.values()) {
    const filled = values.filter((v) => norm(v)).length;
    const options = valueOptions(values);
    if (filled < 2 || options.length < 2 || options.length > maxValues) continue;
    // Mostly unique values means free text, not categories.
    if (options.length > Math.max(3, filled * 0.6)) continue;
    fields.push({ label, options });
  }
  return fields.sort((a, b) => a.label.localeCompare(b.label));
}

function valueOptions(values: Array<string | undefined>): Option[] {
  const counts = new Map<string, Option>();
  for (const raw of values) {
    const v = norm(raw);
    if (!v) continue;
    const k = v.toLowerCase();
    const o = counts.get(k);
    if (o) o.count++;
    else counts.set(k, { value: v, label: v, count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
