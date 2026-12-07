import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { userError } from "./access";
import { LIMITS, isEmail, isIsoDate, normalizeEmail } from "./constants";

/** Trim a text field; empty becomes undefined. Throws a friendly error if too long. */
export function cleanText(value: string | null | undefined, label: string, max: number): string | undefined {
  if (value === null || value === undefined) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > max) userError(`${label} is too long (max ${max} characters).`);
  return trimmed;
}

export function cleanName(value: string): string {
  const name = cleanText(value, "Client name", LIMITS.name);
  if (!name) userError("Client name is required.");
  return name;
}

export function cleanEmail(value: string | null | undefined): string | undefined {
  const email = cleanText(value, "Email", LIMITS.email);
  if (email === undefined) return undefined;
  const normalized = normalizeEmail(email);
  if (!isEmail(normalized)) userError(`"${email}" is not a valid email address.`);
  return normalized;
}

export function cleanDate(value: string | null | undefined, label: string): string | undefined {
  if (value === null || value === undefined || value.trim() === "") return undefined;
  const d = value.trim();
  if (!isIsoDate(d)) userError(`${label} must be a valid date.`);
  if (d < "2000-01-01" || d > "2100-12-31") userError(`${label} looks wrong (${d}).`);
  return d;
}

export async function checkOwner(
  ctx: MutationCtx,
  ownerId: Id<"teamMembers"> | null | undefined,
): Promise<Id<"teamMembers"> | undefined> {
  if (!ownerId) return undefined;
  const owner = await ctx.db.get(ownerId);
  if (!owner || owner.removedAt !== undefined) userError("That owner is not on the team.");
  return ownerId;
}
