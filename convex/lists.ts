import { v } from "convex/values";
import { memberMutation, memberQuery, userError } from "./lib/access";
import { LIMITS } from "./lib/constants";
import { cleanText } from "./lib/validate";

/** Lead lists for the sidebar, A–Z. */
export const list = memberQuery({
  args: {},
  handler: async (ctx) => {
    const lists = await ctx.db.query("leadLists").collect();
    return lists
      .map((l) => ({ _id: l._id, name: l.name }))
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  },
});

function cleanListName(value: string): { name: string; nameKey: string } {
  const name = cleanText(value, "List name", LIMITS.listName);
  if (!name) userError("Give the list a name.");
  return { name, nameKey: name.toLowerCase() };
}

export const create = memberMutation({
  args: { name: v.string() },
  handler: async (ctx, args) => {
    const { name, nameKey } = cleanListName(args.name);
    const existing = await ctx.db
      .query("leadLists")
      .withIndex("by_nameKey", (q) => q.eq("nameKey", nameKey))
      .unique();
    if (existing) return existing._id; // same name → reuse it
    return ctx.db.insert("leadLists", { name, nameKey, createdBy: ctx.member._id });
  },
});

export const rename = memberMutation({
  args: { id: v.id("leadLists"), name: v.string() },
  handler: async (ctx, args) => {
    const list = await ctx.db.get(args.id);
    if (!list) userError("That list no longer exists.");
    const { name, nameKey } = cleanListName(args.name);
    const clash = await ctx.db
      .query("leadLists")
      .withIndex("by_nameKey", (q) => q.eq("nameKey", nameKey))
      .unique();
    if (clash && clash._id !== args.id) userError(`There's already a list called "${clash.name}".`);
    await ctx.db.patch(args.id, { name, nameKey });
    return null;
  },
});

/** Delete an empty list. Move or delete its leads first, so nothing disappears by accident. */
export const remove = memberMutation({
  args: { id: v.id("leadLists") },
  handler: async (ctx, { id }) => {
    const used = await ctx.db
      .query("clients")
      .withIndex("by_listId", (q) => q.eq("listId", id))
      .first();
    if (used) userError("This list still has leads in it. Move or delete them first.");
    await ctx.db.delete(id);
    return null;
  },
});
