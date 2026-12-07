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
} as const;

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
