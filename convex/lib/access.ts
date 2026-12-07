import { getAuthUserId } from "@convex-dev/auth/server";
import { customCtx, customMutation, customQuery } from "convex-helpers/server/customFunctions";
import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "../_generated/server";

/**
 * The one access rule of the CRM: you must be signed in AND on the team list
 * (and not removed). Every public query and mutation that touches CRM data is
 * built with memberQuery / memberMutation below, so the check can't be forgotten.
 */
export async function getMember(ctx: QueryCtx | MutationCtx): Promise<Doc<"teamMembers"> | null> {
  const userId = await getAuthUserId(ctx);
  if (!userId) return null;
  const member = await ctx.db
    .query("teamMembers")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .unique();
  if (!member || member.removedAt !== undefined) return null;
  return member;
}

export async function requireMember(ctx: QueryCtx | MutationCtx): Promise<Doc<"teamMembers">> {
  const userId = await getAuthUserId(ctx);
  if (!userId) {
    throw new ConvexError({ code: "UNAUTHENTICATED", message: "Please sign in again." });
  }
  const member = await getMember(ctx);
  if (!member) {
    throw new ConvexError({ code: "FORBIDDEN", message: "You don't have access to the Arcaven CRM." });
  }
  return member;
}

/** A query that only team members can run. `ctx.member` is the caller. */
export const memberQuery = customQuery(
  query,
  customCtx(async (ctx) => ({ member: await requireMember(ctx) })),
);

/** A mutation that only team members can run. `ctx.member` is the caller. */
export const memberMutation = customMutation(
  mutation,
  customCtx(async (ctx) => ({ member: await requireMember(ctx) })),
);

/** Throw a message that is safe and friendly to show in the app. */
export function userError(message: string): never {
  throw new ConvexError({ code: "INVALID", message });
}
