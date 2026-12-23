import { isEmail, normalizeEmail, type LIMITS } from "./constants";

type Detail = { label: string; value: string };
type Existing = { email?: string; phone?: string; details?: Detail[] };

const SOCIALS: Record<string, string> = {
  linkedin: "LinkedIn",
  instagram: "Instagram",
  facebook: "Facebook",
  x: "X",
  twitter: "X",
};

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** What a Context.dev brand adds to a lead. Never replaces anything already there. */
export function brandToPatch(lead: Existing, raw: unknown, limits: typeof LIMITS) {
  const brand = (raw ?? {}) as {
    email?: unknown;
    phone?: unknown;
    description?: unknown;
    socials?: Array<{ type?: unknown; url?: unknown }> | null;
    industries?: { eic?: Array<{ industry?: unknown }> | null } | null;
  };
  const patch: { email?: string; phone?: string; details?: Detail[] } = {};
  const filled: string[] = [];

  const email = normalizeEmail(text(brand.email));
  if (!lead.email && isEmail(email)) {
    patch.email = email;
    filled.push("Email");
  }
  const phone = text(brand.phone);
  if (!lead.phone && phone && phone.length <= limits.phone) {
    patch.phone = phone;
    filled.push("Phone");
  }

  const found: Array<[string, string]> = [];
  for (const s of Array.isArray(brand.socials) ? brand.socials : []) {
    const label = SOCIALS[text(s?.type)];
    if (label) found.push([label, text(s?.url)]);
  }
  found.push(["Industry", text(brand.industries?.eic?.[0]?.industry)]);
  found.push(["About", text(brand.description)]);

  const details = [...(lead.details ?? [])];
  const have = new Set(details.map((d) => d.label.toLowerCase()));
  for (const [label, value] of found) {
    if (!value || have.has(label.toLowerCase()) || details.length >= limits.details) continue;
    have.add(label.toLowerCase());
    details.push({ label, value: value.slice(0, limits.detailValue) });
    filled.push(label);
  }
  if (details.length > (lead.details?.length ?? 0)) patch.details = details;

  return { patch, filled };
}
