/**
 * Admin tasks. These are INTERNAL functions: the web app can't call them.
 * Run them from the Convex dashboard: Functions → admin → pick one → Run.
 * (See README → "Managing the team".)
 */
import { invalidateSessions, modifyAccountCredentials } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { LIMITS, MIN_PASSWORD_LENGTH, isEmail, normalizeEmail } from "./lib/constants";

/** Add someone to the team list (or restore / rename them). They then set their own password. */
export const addTeamMember = internalMutation({
  args: { email: v.string(), fullName: v.string() },
  handler: async (ctx, args) => {
    const email = normalizeEmail(args.email);
    const fullName = args.fullName.trim();
    if (!isEmail(email)) throw new ConvexError("That email doesn't look right.");
    if (!fullName || fullName.length > LIMITS.fullName) throw new ConvexError("Enter a name (up to 100 characters).");

    const existing = await ctx.db
      .query("teamMembers")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, { fullName, removedAt: undefined });
      return `Updated ${fullName} <${email}>. ${existing.userId ? "They already have a password." : "They can now set their password on the login page."}`;
    }

    await ctx.db.insert("teamMembers", { email, fullName });
    return `Added ${fullName} <${email}>. They can now open the CRM and choose "First time? Set your password".`;
  },
});

/** Remove someone's access. Their name stays on old notes; they are signed out everywhere. */
export const removeTeamMember = internalAction({
  args: { email: v.string() },
  handler: async (ctx, args): Promise<string> => {
    const result: { userId: Id<"users"> | null; fullName: string } = await ctx.runMutation(
      internal.admin.markRemoved,
      { email: normalizeEmail(args.email) },
    );
    if (result.userId) {
      await invalidateSessions(ctx, { userId: result.userId });
    }
    return `Removed access for ${result.fullName}.`;
  },
});

export const markRemoved = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const member = await ctx.db
      .query("teamMembers")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (!member) throw new ConvexError(`No team member with email ${email}.`);
    await ctx.db.patch(member._id, { removedAt: Date.now() });
    return { userId: member.userId ?? null, fullName: member.fullName };
  },
});

/** Set a new password for someone who forgot theirs, and sign them out everywhere. */
export const resetPassword = internalAction({
  args: { email: v.string(), newPassword: v.string() },
  handler: async (ctx, args): Promise<string> => {
    const email = normalizeEmail(args.email);
    if (args.newPassword.length < MIN_PASSWORD_LENGTH) {
      throw new ConvexError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    }
    const member: { userId?: Id<"users">; fullName: string } | null = await ctx.runQuery(
      internal.admin.findByEmail,
      { email },
    );
    if (!member?.userId) throw new ConvexError(`${email} has no password yet; they can set one on the login page.`);

    await modifyAccountCredentials(ctx, {
      provider: "password",
      account: { id: email, secret: args.newPassword },
    });
    await invalidateSessions(ctx, { userId: member.userId });
    return `New password set for ${member.fullName}. Tell them privately and ask them to change it under Account.`;
  },
});

export const findByEmail = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, { email }) =>
    ctx.db
      .query("teamMembers")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique(),
});
