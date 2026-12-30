import {
  CLIENT_STATUSES,
  LIMITS,
  MAX_SCORE,
  STATUS_LABELS,
  isDateInRange,
  isEmail,
  normalizeEmail,
  websiteKey,
  type ClientStatus,
} from "@convex/lib/constants";
import { tenScore } from "./score";
import { parseFlexibleDate } from "./dates";

type Detail = { label: string; value: string };

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export const CORE_HEADERS = [
  "Name",
  "Contact person",
  "Email",
  "Phone",
  "Website",
  "Market",
  "Score",
  "Status",
  "Owner",
  "Emailed on",
  "Replied on",
  "Follow up",
  "Notes",
] as const;

export type ExportClient = {
  name: string;
  listId?: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  website?: string;
  market?: string;
  score?: number;
  notes?: string;
  details?: Detail[];
  status: ClientStatus;
  ownerId?: string;
  emailedOn?: string;
  repliedOn?: string;
  followUpOn?: string;
  _creationTime: number;
};

/**
 * Rows for the export file: the standard columns, then one column per extra
 * detail (Helpdesk, Segment, …). Dates stay YYYY-MM-DD so the file imports
 * back cleanly.
 */
export function clientsToRows(
  clients: ExportClient[],
  names: { owner: (id: string | undefined) => string; list?: (id: string | undefined) => string },
): string[][] {
  const extraLabels: string[] = [];
  const seen = new Set<string>();
  for (const c of clients) {
    for (const d of c.details ?? []) {
      const key = d.label.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        extraLabels.push(d.label);
      }
    }
  }
  const header = [...CORE_HEADERS, ...(names.list ? ["List"] : []), "Created", ...extraLabels];
  return [
    header,
    ...clients.map((c) => {
      const details = new Map((c.details ?? []).map((d) => [d.label.toLowerCase(), d.value]));
      return [
        c.name,
        c.contactPerson ?? "",
        c.email ?? "",
        c.phone ?? "",
        c.website ?? "",
        c.market ?? "",
        c.score === undefined ? "" : String(tenScore(c.score)),
        STATUS_LABELS[c.status],
        names.owner(c.ownerId),
        c.emailedOn ?? "",
        c.repliedOn ?? "",
        c.followUpOn ?? "",
        c.notes ?? "",
        ...(names.list ? [names.list(c.listId)] : []),
        new Date(c._creationTime + 5.5 * 3600 * 1000).toISOString().slice(0, 10),
        ...extraLabels.map((l) => details.get(l.toLowerCase()) ?? ""),
      ];
    }),
  ];
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

type Field =
  | "name"
  | "contactPerson"
  | "email"
  | "phone"
  | "website"
  | "market"
  | "score"
  | "notes"
  | "status"
  | "owner"
  | "emailedOn"
  | "repliedOn"
  | "followUpOn";

const HEADER_ALIASES: Record<Field, string[]> = {
  name: [
    "name", "client", "client name", "company", "company name", "brand", "brand name",
    "store", "store name", "business", "business name", "agency", "agency name", "lead", "lead name",
  ],
  contactPerson: [
    "contact person", "contact", "contact name", "who to contact", "person", "poc",
    "founder", "decision maker", "agent", "agent name", "realtor", "realtor name",
  ],
  email: ["email", "e mail", "email address", "mail", "primary email", "work email"],
  phone: ["phone", "phone number", "mobile", "mobile number", "whatsapp", "contact number", "tel", "telephone"],
  website: ["website", "url", "site", "domain", "store url", "web", "website url", "homepage"],
  market: ["market", "country", "region"],
  score: ["score"], // also anything starting with "score", e.g. "Score /10"
  notes: ["notes", "note", "comments", "comment"],
  status: ["status", "stage"],
  owner: ["owner", "assigned to", "owner email", "owner name", "assignee"],
  emailedOn: ["emailed on", "emailed", "email sent on", "date emailed", "first emailed"],
  repliedOn: ["replied on", "replied", "reply date", "date replied"],
  followUpOn: ["follow up", "follow up on", "follow up date", "next follow up", "followup", "followup date"],
};

/** Columns we never import: row numbers, our own export columns, and unverified email guesses. */
function shouldSkip(header: string): boolean {
  if (!header || header === "#" || header === "no" || header === "sr no" || header === "s no") return true;
  if (header === "created" || header === "list") return true;
  return /\bguess|not verified|unverified\b/.test(header);
}

function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .replace(/[_\-./()]+/g, " ")
    .replace(/[^a-z0-9# ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function fieldForHeader(h: string): Field | undefined {
  const exact = (Object.keys(HEADER_ALIASES) as Field[]).find((f) => HEADER_ALIASES[f].includes(h));
  if (exact) return exact;
  if (h.startsWith("score")) return "score";
  return undefined;
}

export type TeamOption = { _id: string; fullName: string; email: string; active: boolean };

export type ImportRow = {
  line: number; // row number as seen in the spreadsheet (header = 1)
  name: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  website?: string;
  market?: string;
  score?: number;
  notes?: string;
  details?: Detail[];
  status?: ClientStatus;
  ownerId?: string;
  emailedOn?: string;
  repliedOn?: string;
  followUpOn?: string;
};

export type ImportPlan = {
  ready: ImportRow[];
  errors: Array<{ line: number; message: string }>;
  duplicates: Array<{ line: number; name: string; reason: string }>;
  warnings: Array<{ line: number; message: string }>;
  /** Columns kept as extra details on each lead. */
  detailColumns: string[];
  /** Columns left out on purpose (row numbers, email guesses…). */
  skippedColumns: string[];
  fatal?: string;
};

export const MAX_IMPORT_ROWS = 2000;

export function planImport(
  table: string[][],
  team: TeamOption[],
  existing: { emails: Iterable<string>; websiteKeys: Iterable<string> },
): ImportPlan {
  const plan: ImportPlan = {
    ready: [],
    errors: [],
    duplicates: [],
    warnings: [],
    detailColumns: [],
    skippedColumns: [],
  };
  const [header, ...body] = table;
  if (!header || body.length === 0) {
    plan.fatal = "There's nothing to import: the file or pasted text has no rows under the header.";
    return plan;
  }
  if (body.length > MAX_IMPORT_ROWS) {
    plan.fatal = `There are ${body.length} rows. Import at most ${MAX_IMPORT_ROWS} at a time.`;
    return plan;
  }

  // Decide what each column is.
  const columns = new Map<Field, number>();
  const detailCols: Array<{ index: number; label: string }> = [];
  header.forEach((raw, index) => {
    const label = raw.trim();
    const h = normalizeHeader(raw);
    if (shouldSkip(h)) {
      if (label && label !== "#") plan.skippedColumns.push(label);
      return;
    }
    const field = fieldForHeader(h);
    if (field && !columns.has(field)) columns.set(field, index);
    else detailCols.push({ index, label: label.slice(0, LIMITS.detailLabel) });
  });
  plan.detailColumns = detailCols.map((c) => c.label);
  if (!columns.has("name")) {
    plan.fatal =
      "Couldn't find the column with the lead's name. The first row must be column names, and one of them should be Name, Brand, Store, Company or Agency.";
    return plan;
  }

  const takenEmails = new Set(Array.from(existing.emails, (e) => normalizeEmail(e)));
  const takenSites = new Set(existing.websiteKeys);
  const fileEmails = new Map<string, number>();
  const fileSites = new Map<string, number>();
  const activeTeam = team.filter((m) => m.active);

  body.forEach((cells, i) => {
    const line = i + 2;
    const cell = (index: number | undefined) =>
      // Undo the ' our export adds in front of +, -, =, @ (e.g. "+91 98…").
      index === undefined ? "" : (cells[index] ?? "").trim().replace(/^'(?=[=+\-@])/, "");
    const get = (f: Field) => cell(columns.get(f));
    const warn = (message: string) => plan.warnings.push({ line, message });
    const details: Detail[] = [];

    const name = get("name");
    if (!name) {
      // Ignore rows that are empty apart from things like a row number.
      const hasContent = cells.some((c, idx) => c.trim() && !shouldSkip(normalizeHeader(header[idx] ?? "")));
      if (hasContent) plan.errors.push({ line, message: "The name is empty" });
      return;
    }
    if (name.length > LIMITS.name) {
      plan.errors.push({ line, message: `The name is longer than ${LIMITS.name} characters` });
      return;
    }

    // Email: take the first real address; others go to "Other emails".
    let email: string | undefined;
    const rawEmail = get("email");
    if (rawEmail) {
      const found = rawEmail.match(/[^\s@,;<>()"']+@[^\s@,;<>()"']+\.[^\s@,;<>()"']+/g) ?? [];
      const valid = found.map(normalizeEmail).filter(isEmail);
      if (valid.length === 0) warn(`"${rawEmail}" isn't an email address, so it was left out`);
      else {
        email = valid[0];
        if (valid.length > 1) details.push({ label: "Other emails", value: valid.slice(1).join(", ") });
      }
    }

    const website = get("website") || undefined;
    const siteKey = websiteKey(website);

    let score: number | undefined;
    const rawScore = get("score");
    if (rawScore) {
      const m = rawScore.replace(",", ".").match(/-?\d+(\.\d+)?/);
      const value = m ? Number(m[0]) : undefined;
      if (value !== undefined && Math.abs(value) <= MAX_SCORE) score = value;
      else {
        warn(`Score "${rawScore.slice(0, 40)}" isn't a usable number, so it was kept as a detail`);
        details.push({ label: "Score (as given)", value: rawScore });
      }
    }

    // Status: understands common words; the original text is kept if it says more.
    let status: ClientStatus | undefined;
    const rawStatus = get("status");
    if (rawStatus) {
      status = parseStatus(rawStatus);
      if (!status) {
        status = "not_emailed";
        warn(`Status "${rawStatus}" wasn't recognised, so it was set to Not emailed`);
      }
      if (rawStatus.toLowerCase() !== STATUS_LABELS[status].toLowerCase()) {
        details.push({ label: "Original status", value: rawStatus });
      }
    }

    const dates: Partial<Record<"emailedOn" | "repliedOn" | "followUpOn", string>> = {};
    for (const [field, label] of [
      ["emailedOn", "Emailed on"],
      ["repliedOn", "Replied on"],
      ["followUpOn", "Follow up"],
    ] as const) {
      const raw = get(field);
      const parsed = parseFlexibleDate(raw);
      if (parsed === null || (parsed && !isDateInRange(parsed))) {
        warn(`${label} "${raw.slice(0, 40)}" isn't a usable date, so it was kept as a detail`);
        details.push({ label: `${label} (as given)`, value: raw });
      } else if (parsed) {
        dates[field] = parsed;
      }
    }

    let ownerId: string | undefined;
    const rawOwner = get("owner");
    if (rawOwner) {
      const o = rawOwner.toLowerCase();
      const match = activeTeam.find((m) => m.email === o || m.fullName.toLowerCase() === o);
      if (match) ownerId = match._id;
      else warn(`Owner "${rawOwner}" isn't on the team, so it was left empty`);
    }

    for (const col of detailCols) {
      const value = cell(col.index);
      if (value) details.push({ label: col.label, value: value.slice(0, LIMITS.detailValue) });
    }

    // Duplicates: same email or same website, already in the CRM or earlier in this file.
    const dupReason =
      (email && takenEmails.has(email) && `A lead with ${email} already exists`) ||
      (siteKey && takenSites.has(siteKey) && `A lead with the website ${siteKey} already exists`) ||
      (email && fileEmails.has(email) && `Same email as row ${fileEmails.get(email)}`) ||
      (siteKey && fileSites.has(siteKey) && `Same website as row ${fileSites.get(siteKey)}`);
    if (dupReason) {
      plan.duplicates.push({ line, name, reason: dupReason });
      return;
    }
    if (email) fileEmails.set(email, line);
    if (siteKey) fileSites.set(siteKey, line);

    const trimTo = (value: string, max: number) => (value ? value.slice(0, max) : undefined);
    plan.ready.push({
      line,
      name,
      contactPerson: trimTo(get("contactPerson"), LIMITS.contactPerson),
      email,
      phone: trimTo(get("phone"), LIMITS.phone),
      website: website?.slice(0, LIMITS.website),
      market: trimTo(get("market"), LIMITS.market),
      score,
      notes: trimTo(get("notes"), LIMITS.notes),
      details: details.length
        ? dedupeDetails(details)
            .slice(0, LIMITS.details)
            .map((d) => ({ label: d.label, value: d.value.slice(0, LIMITS.detailValue) }))
        : undefined,
      status,
      ownerId,
      ...dates,
    });
  });

  return plan;
}

function dedupeDetails(details: Detail[]): Detail[] {
  const seen = new Set<string>();
  return details.filter((d) => {
    const key = d.label.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const STATUS_WORDS: Array<[ClientStatus, string[]]> = [
  ["not_emailed", ["not emailed", "not contacted", "to contact", "new", "lead", "todo", "to do", "not started", "uncontacted"]],
  ["email_sent", ["email sent", "emailed", "contacted", "sent", "reached out", "messaged", "outreach sent"]],
  ["replied", ["replied", "responded", "reply received", "answered"]],
  ["in_talks", ["in talks", "talking", "call booked", "meeting", "meeting booked", "negotiating", "trial", "in progress", "interested"]],
  ["won", ["won", "closed won", "customer", "signed", "converted", "client"]],
  ["lost", ["lost", "closed lost", "not interested", "dead", "rejected", "no", "declined", "unsubscribed"]],
];

/** "Not contacted (batch 2, 3 Dec)" → not_emailed; "In Talks" → in_talks; unknown → undefined. */
function parseStatus(raw: string): ClientStatus | undefined {
  const r = raw.toLowerCase().replace(/[_\-]+/g, " ").replace(/\s+/g, " ").trim();
  const exact = CLIENT_STATUSES.find((s) => s.replace("_", " ") === r);
  if (exact) return exact;
  // Longest matching phrase at the start wins ("not interested" before "no").
  let best: { status: ClientStatus; length: number } | undefined;
  for (const [status, words] of STATUS_WORDS) {
    for (const w of words) {
      if ((r === w || r.startsWith(w + " ") || r.startsWith(w + "(")) && (!best || w.length > best.length)) {
        best = { status, length: w.length };
      }
    }
  }
  return best?.status;
}
