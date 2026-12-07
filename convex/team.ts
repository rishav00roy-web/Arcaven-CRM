import { v } from "convex/values";
import { internalQuery, query } from "./_generated/server";
import { getMember, memberQuery } from "./lib/access";

/**
 * Who am I? Used by the app right after login.
 * Returns null (instead of an error) when signed in but not on the team list,
 * so the app can show a friendly "no access" screen.
 */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const member = await getMember(ctx);
    if (!member) return null;
    return { _id: member._id, email: member.email, fullName: member.fullName };
  },
});

/** The team list, for the Owner dropdown and author names. Includes removed people (marked). */
export const list = memberQuery({
  args: {},
  handler: async (ctx) => {
    const members = await ctx.db.query("teamMembers").collect();
    return members
      .map((m) => ({
        _id: m._id,
        fullName: m.fullName,
        email: m.email,
        active: m.removedAt === undefined,
      }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  },
});

/** Used by actions (which can't read the database directly). */
export const memberForUser = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const member = await ctx.db
      .query("teamMembers")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    if (!member || member.removedAt !== undefined) return null;
    return member;
  },
});
