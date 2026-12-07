// Shared by the Convex functions and the web app.

export const CLIENT_STATUSES = [
  "not_emailed",
  "email_sent",
  "replied",
  "in_talks",
  "won",
  "lost",
] as const;

export type ClientStatus = (typeof CLIENT_STATUSES)[number];

export const STATUS_LABELS: Record<ClientStatus, string> = {
  not_emailed: "Not emailed",
  email_sent: "Email sent",
  replied: "Replied",
  in_talks: "In talks",
  won: "Won",
  lost: "Lost",
};

export const INVOICE_STATUSES = ["unpaid", "paid"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const INVOICE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const INVOICE_LINK_SECONDS = 60;
export const MIN_PASSWORD_LENGTH = 10;

export const LIMITS = {
  name: 200,
  contactPerson: 200,
  email: 320,
  phone: 50,
  note: 5000,
  invoiceNumber: 50,
  fullName: 100,
  website: 300,
  market: 60,
  notes: 5000,
  listName: 60,
  detailLabel: 60,
  detailValue: 2000,
  details: 40,
} as const;

// Accepted ranges, shared so the import preview agrees with the server.
export const MIN_DATE = "2000-01-01";
export const MAX_DATE = "2100-12-31";
export const MAX_SCORE = 1_000_000;

export function isDateInRange(iso: string): boolean {
  return iso >= MIN_DATE && iso <= MAX_DATE;
}

// Sites where many different businesses share one domain, so the page matters.
const SHARED_HOSTS =
  /(^|\.)(instagram\.com|facebook\.com|fb\.com|linkedin\.com|twitter\.com|x\.com|tiktok\.com|youtube\.com|pinterest\.com|etsy\.com|ebay\.[a-z.]+|amazon\.[a-z.]+|linktr\.ee|wa\.me|sites\.google\.com|trademe\.co\.nz|realestate\.co\.nz)$/;

/** "https://www.Acme.com/shop?x=1" → "acme.com"; "etsy.com/shop/Abc" → "etsy.com/shop/abc". Used to spot the same store twice. */
export function websiteKey(website: string | undefined | null): string | undefined {
  if (!website) return undefined;
  let s = website.trim().toLowerCase();
  if (!s) return undefined;
  s = s.replace(/^[a-z]+:\/\//, "").replace(/^www\./, "");
  s = s.split(/\s/)[0] ?? "";
  const rawHost = s.split(/[/?#]/)[0] ?? "";
  const host = rawHost.replace(/:\d+$/, "").replace(/\.$/, "");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return undefined;
  if (!SHARED_HOSTS.test(host)) return host;

  // Shared site: keep the page. The bare domain identifies nobody.
  const [pathAndQuery = ""] = s.slice(rawHost.length).split("#");
  const [path = "", query = ""] = pathAndQuery.split("?");
  const page = path.replace(/\/+$/, "");
  // facebook.com/profile.php?id=123 is told apart only by its id.
  const id = page.endsWith("/profile.php") ? new URLSearchParams(query).get("id") : null;
  if (page.endsWith("/profile.php")) return id ? `${host}${page}?id=${id}` : undefined;
  return page ? `${host}${page}` : undefined;
}

/** Today's date in India (YYYY-MM-DD), whatever timezone the server runs in. */
export function todayIST(now: number = Date.now()): string {
  return new Date(now + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function isEmail(value: string): boolean {
  return value.length <= LIMITS.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}
