import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalMutation, internalQuery } from "./_generated/server";
import { logActivity } from "./clients";
import { userError } from "./lib/access";
import { LIMITS, websiteKey } from "./lib/constants";
import { brandToPatch } from "./lib/enrich";

const ENDPOINT = "https://api.context.dev/v1/brand/retrieve";
const TIMEOUT_MS = 30_000;

/**
 * "Enrich" button: looks up one lead's domain on Context.dev and fills only
 * what is empty. Each lookup uses credits. The key is CONTEXT_DEV_API_KEY in the
 * Convex dashboard and never reaches the browser.
 */
export const lead = action({
  args: { id: v.id("clients") },
  handler: async (ctx, { id }): Promise<{ filled: string[] }> => {
    const userId = await getAuthUserId(ctx);
    // Checks team membership before anything else happens.
    const { website } = await ctx.runQuery(internal.enrich.target, { userId: userId ?? undefined, id });

    const key = process.env.CONTEXT_DEV_API_KEY;
    if (!key) userError("Enrich isn't set up yet: add CONTEXT_DEV_API_KEY in the Convex dashboard.");
    const domain = websiteKey(website);
    // A "/" means a page on a shared site (Etsy, Instagram...), which would
    // return the shared site's details, not the lead's.
    if (!domain || domain.includes("/")) userError("Enrich needs the lead's own website domain.");

    let res: Response;
    try {
      res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ type: "by_domain", domain }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      userError("Context.dev didn't answer. Try again.");
    }
    if (res.status === 401 || res.status === 403) userError("Context.dev refused the API key.");
    if (res.status === 429) userError("Context.dev limit reached. Try again later.");
    if (!res.ok) userError(`Context.dev couldn't look up ${domain} (error ${res.status}).`);

    const data = (await res.json().catch(() => null)) as { brand?: unknown } | null;
    if (!data?.brand) userError(`Nothing found for ${domain}.`);

    return ctx.runMutation(internal.enrich.apply, { userId: userId!, id, domain, brand: data.brand });
  },
});

export const target = internalQuery({
  args: { userId: v.optional(v.id("users")), id: v.id("clients") },
  handler: async (ctx, { userId, id }) => {
    const member = userId
      ? await ctx.db.query("teamMembers").withIndex("by_userId", (q) => q.eq("userId", userId)).unique()
      : null;
    if (!member || member.removedAt !== undefined) userError("You don't have access to the Arcaven CRM.");
    const client = await ctx.db.get(id);
    if (!client) userError("This client no longer exists.");
    return { website: client.website };
  },
});

export const apply = internalMutation({
  args: { userId: v.id("users"), id: v.id("clients"), domain: v.string(), brand: v.any() },
  handler: async (ctx, { userId, id, domain, brand }) => {
    const member = await ctx.db
      .query("teamMembers")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    const client = await ctx.db.get(id);
    if (!member || !client) userError("This client no longer exists.");
    // The website may have been edited while Context.dev was answering.
    if (websiteKey(client.website) !== domain) userError("The website changed. Click Enrich again.");

    const { patch, filled } = brandToPatch(client, brand, LIMITS);
    if (patch.email) {
      const other = await ctx.db.query("clients").withIndex("by_email", (q) => q.eq("email", patch.email)).first();
      if (other) {
        delete patch.email;
        filled.splice(filled.indexOf("Email"), 1);
      }
    }
    if (filled.length > 0) {
      await ctx.db.patch(id, { ...patch, updatedAt: Date.now() });
      await logActivity(ctx, id, member._id, `Enriched from Context.dev: ${filled.join(", ")}`);
    }
    return { filled };
  },
});
