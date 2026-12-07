import { v } from "convex/values";
import { memberMutation, memberQuery, userError } from "./lib/access";
import { LIMITS, todayIST } from "./lib/constants";
import { cleanDate, cleanText } from "./lib/validate";

/** Timeline for one client, newest first, with author names. */
export const listForClient = memberQuery({
  args: { clientId: v.id("clients") },
  handler: async (ctx, { clientId }) => {
    const activities = await ctx.db
      .query("activities")
      .withIndex("by_client", (q) => q.eq("clientId", clientId))
      .order("desc")
      .collect();

    const names = new Map<string, string>();
    for (const m of await ctx.db.query("teamMembers").collect()) names.set(m._id, m.fullName);

    return activities.map((a) => ({
      ...a,
      authorName: a.authorId ? (names.get(a.authorId) ?? "Former member") : "Unknown",
      isMine: a.authorId === ctx.member._id,
    }));
  },
});

/** Add a note. It is always written as you. */
export const add = memberMutation({
  args: { clientId: v.id("clients"), note: v.string(), occurredOn: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const client = await ctx.db.get(args.clientId);
    if (!client) userError("This client no longer exists.");
    const note = cleanText(args.note, "Note", LIMITS.note);
    if (!note) userError("Write a note first.");
    const occurredOn = cleanDate(args.occurredOn, "Date") ?? todayIST();
    return ctx.db.insert("activities", {
      clientId: args.clientId,
      authorId: ctx.member._id,
      occurredOn,
      note,
    });
  },
});

/** Delete one of your own notes. */
export const remove = memberMutation({
  args: { id: v.id("activities") },
  handler: async (ctx, { id }) => {
    const activity = await ctx.db.get(id);
    if (!activity) return null;
    if (activity.authorId !== ctx.member._id) userError("You can only delete your own notes.");
    await ctx.db.delete(id);
    return null;
  },
});
