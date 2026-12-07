import {
  getAuthSessionId,
  getAuthUserId,
  invalidateSessions,
  modifyAccountCredentials,
  retrieveAccount,
} from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { MIN_PASSWORD_LENGTH } from "./lib/constants";

/** Change your own password. Needs the current one, then signs out your other devices. */
export const changePassword = action({
  args: { currentPassword: v.string(), newPassword: v.string() },
  handler: async (ctx, { currentPassword, newPassword }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError({ code: "UNAUTHENTICATED", message: "Please sign in again." });

    const member = await ctx.runQuery(internal.team.memberForUser, { userId });
    if (!member) throw new ConvexError({ code: "FORBIDDEN", message: "You don't have access." });

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      throw new ConvexError({ code: "INVALID", message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
    }
    if (newPassword === currentPassword) {
      throw new ConvexError({ code: "INVALID", message: "The new password is the same as the current one." });
    }

    try {
      await retrieveAccount(ctx, {
        provider: "password",
        account: { id: member.email, secret: currentPassword },
      });
    } catch {
      throw new ConvexError({ code: "INVALID", message: "Your current password is wrong." });
    }

    await modifyAccountCredentials(ctx, {
      provider: "password",
      account: { id: member.email, secret: newPassword },
    });

    const sessionId = await getAuthSessionId(ctx);
    await invalidateSessions(ctx, { userId, except: sessionId ? [sessionId] : [] });
    return null;
  },
});
