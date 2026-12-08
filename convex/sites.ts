import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action, internalMutation, internalQuery } from "./_generated/server";
import { memberMutation, memberQuery, userError } from "./lib/access";
import { isErrorName, judgeError, judgeResponse, matchKeyword, siteUrl, type SiteVerdict } from "./lib/siteCheck";

const MAX_PER_CALL = 20;
const TIMEOUT_MS = 12_000;
const RETRY_DELAY_MS = 3_000;
const PARALLEL = 5;

const siteStatus = v.union(v.literal("ok"), v.literal("dead"), v.literal("blocked"));

/**
 * Checks the websites of up to 20 leads and saves the result on each lead.
 * The app sends batches one after another and shows progress.
 * A site that looks dead is tried a second time before it is marked dead,
 * so a short outage doesn't count.
 */
export const check = action({
  args: { ids: v.array(v.id("clients")) },
  handler: async (ctx, { ids }) => {
    if (ids.length > MAX_PER_CALL) throw new ConvexError({ code: "INVALID", message: "Too many sites in one batch." });
    const userId = await getAuthUserId(ctx);
    const { leads, keywords } = await ctx.runQuery(internal.sites.websitesFor, { userId: userId ?? undefined, ids });

    const results: Array<{ id: Id<"clients">; status: SiteVerdict["status"]; note: string }> = [];
    let next = 0;
    async function worker() {
      while (next < leads.length) {
        const lead = leads[next++]!;
        const url = siteUrl(lead.website);
        if (!url) continue;
        let verdict = await checkOnce(url, keywords);
        if (verdict.status === "dead") {
          await sleep(RETRY_DELAY_MS);
          verdict = await checkOnce(url, keywords);
        }
        const nameKw = verdict.status !== "dead" ? matchKeyword(lead.name, keywords) : undefined;
        if (nameKw) verdict = { status: "dead", note: `Lead name matches keyword "${nameKw}"` };
        // The lead itself was saved from an error page ("404 Not Found"), so it's junk whatever the site says now.
        if (verdict.status !== "dead" && isErrorName(lead.name)) {
          verdict = { status: "dead", note: `Lead was saved from an error page ("${lead.name.slice(0, 60)}")` };
        }
        results.push({ id: lead._id, ...verdict });
      }
    }
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    await ctx.runMutation(internal.sites.saveResults, { results, checkedAt: Date.now() });
    return {
      checked: results.length,
      dead: results.filter((r) => r.status === "dead").length,
    };
  },
});

async function checkOnce(url: string, keywords: string[]): Promise<SiteVerdict> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
        "Accept-Language": "en",
      },
    });
    const body = await readStart(res, 200_000);
    return judgeResponse(res.status, body, res.url, keywords);
  } catch (err) {
    return judgeError(err, timedOut);
  } finally {
    clearTimeout(timer);
  }
}

/** Reads only the start of the page, so a huge page doesn't slow the check. */
async function readStart(res: Response, maxChars: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  try {
    while (text.length < maxChars) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    // A page that breaks off part way still told us what we need.
  } finally {
    reader.cancel().catch(() => {});
  }
  return text;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Only team members may run checks. Returns the leads' websites. */
export const websitesFor = internalQuery({
  args: { userId: v.optional(v.id("users")), ids: v.array(v.id("clients")) },
  handler: async (ctx, { userId, ids }) => {
    if (!userId) throw new ConvexError({ code: "UNAUTHENTICATED", message: "Please sign in again." });
    const member = await ctx.db
      .query("teamMembers")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    if (!member || member.removedAt !== undefined) {
      throw new ConvexError({ code: "FORBIDDEN", message: "You don't have access to the Arcaven CRM." });
    }
    const out: Array<{ _id: Id<"clients">; name: string; website?: string }> = [];
    for (const id of ids) {
      const c = await ctx.db.get(id);
      if (c) out.push({ _id: c._id, name: c.name, website: c.website });
    }
    const keywords = (await ctx.db.query("deadSiteKeywords").collect()).map((k) => k.phrase);
    return { leads: out, keywords };
  },
});

export const saveResults = internalMutation({
  args: {
    checkedAt: v.number(),
    results: v.array(v.object({ id: v.id("clients"), status: siteStatus, note: v.string() })),
  },
  handler: async (ctx, { results, checkedAt }) => {
    for (const r of results) {
      // The lead may have been deleted while its site was being checked.
      if (await ctx.db.get(r.id)) {
        await ctx.db.patch(r.id, { siteStatus: r.status, siteNote: r.note, siteCheckedAt: checkedAt });
      }
    }
    return null;
  },
});

/**
 * Deletes leads whose website was found dead, up to 50 per call, with their
 * activity entries. Leads that have invoices, or whose site isn't marked dead
 * any more, are skipped and counted.
 */
export const removeDead = memberMutation({
  args: { ids: v.array(v.id("clients")) },
  handler: async (ctx, { ids }) => {
    if (ids.length > 50) userError("Too many leads in one batch (max 50).");
    let deleted = 0;
    let skipped = 0;
    for (const id of ids) {
      const client = await ctx.db.get(id);
      if (!client) continue;
      const invoice = await ctx.db
        .query("invoices")
        .withIndex("by_client", (q) => q.eq("clientId", id))
        .first();
      if (client.siteStatus !== "dead" || invoice) {
        skipped++;
        continue;
      }
      const activities = await ctx.db
        .query("activities")
        .withIndex("by_client", (q) => q.eq("clientId", id))
        .collect();
      for (const a of activities) await ctx.db.delete(a._id);
      await ctx.db.delete(id);
      deleted++;
    }
    return { deleted, skipped };
  },
});

// ---------------------------------------------------------------------------
// Team keywords for the website check
// ---------------------------------------------------------------------------

export const listKeywords = memberQuery({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("deadSiteKeywords").collect();
    return all.map((k) => ({ _id: k._id, phrase: k.phrase })).sort((a, b) => a.phrase.localeCompare(b.phrase));
  },
});

export const addKeyword = memberMutation({
  args: { phrase: v.string() },
  handler: async (ctx, { phrase }) => {
    const clean = phrase.trim().replace(/\s+/g, " ");
    if (clean.length < 3) userError("Keywords need at least 3 characters.");
    if (clean.length > 100) userError("Keywords can be at most 100 characters.");
    const phraseKey = clean.toLowerCase();
    const existing = await ctx.db
      .query("deadSiteKeywords")
      .withIndex("by_phraseKey", (q) => q.eq("phraseKey", phraseKey))
      .first();
    if (existing) return existing._id;
    if ((await ctx.db.query("deadSiteKeywords").collect()).length >= 200) userError("Too many keywords (max 200).");
    return ctx.db.insert("deadSiteKeywords", { phrase: clean, phraseKey, createdBy: ctx.member._id });
  },
});

export const removeKeyword = memberMutation({
  args: { id: v.id("deadSiteKeywords") },
  handler: async (ctx, { id }) => {
    if (await ctx.db.get(id)) await ctx.db.delete(id);
    return null;
  },
});
