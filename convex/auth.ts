import { Password } from "@convex-dev/auth/providers/Password";
import { convexAuth } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { MIN_PASSWORD_LENGTH, isEmail, normalizeEmail } from "./lib/constants";

/**
 * Email + password login.
 *
 * There is no public signup: the "signUp" flow (used the first time someone
 * sets their password) only works for an email that is already on the team
 * list and hasn't set a password yet. Everyone else gets an error and no
 * account is created.
 */
export const { auth, signIn, signOut, store } = convexAuth({
  providers: [
    Password({
      profile(params) {
        const email = normalizeEmail(String(params.email ?? ""));
        if (!isEmail(email)) {
          throw new ConvexError("Enter a valid email address.");
        }
        return { email };
      },
      validatePasswordRequirements(password: string) {
        if (password.length < MIN_PASSWORD_LENGTH) {
          throw new ConvexError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
        }
      },
    }),
  ],
  callbacks: {
    async createOrUpdateUser(genericCtx, args) {
      if (args.existingUserId) return args.existingUserId;

      const ctx = genericCtx as unknown as MutationCtx;
      const email = normalizeEmail(String(args.profile.email ?? ""));
      const member = await ctx.db
        .query("teamMembers")
        .withIndex("by_email", (q) => q.eq("email", email))
        .unique();

      if (!member || member.removedAt !== undefined) {
        throw new ConvexError("This email isn't on the Arcaven team list. Ask Rishav to add you.");
      }
      if (member.userId) {
        throw new ConvexError("This email already has a password. Use Sign in instead.");
      }

      const userId = await ctx.db.insert("users", { email, name: member.fullName });
      await ctx.db.patch(member._id, { userId });
      return userId;
    },
  },
});
