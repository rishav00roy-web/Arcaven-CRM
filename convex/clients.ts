import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { memberMutation, memberQuery, userError } from "./lib/access";
import { LIMITS, STATUS_LABELS, todayIST, websiteKey, type ClientStatus } from "./lib/constants";
import {
  checkList,
  checkOwner,
  cleanDate,
  cleanDetails,
  cleanEmail,
  cleanName,
  cleanScore,
  cleanText,
  cleanWebsite,
} from "./lib/validate";
import { clientStatus } from "./schema";

// Optional field that can also be cleared: undefined = leave as is, null = clear.
const clearable = v.optional(v.union(v.string(), v.null()));

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

/** All clients. The team has hundreds, not millions, so the app filters and counts in the browser. */
export const list = memberQuery({
  args: {},
  handler: async (ctx) => {
    const clients = await ctx.db.query("clients").collect();
    return clients.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  },
});

export const get = memberQuery({
  args: { id: v.id("clients") },
  handler: async (ctx, { id }) => ctx.db.get(id),
});

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

const detail = v.object({ label: v.string(), value: v.string() });

/** Fields a lead can be created or imported with. */
const leadFields = {
  name: v.string(),
  listId: v.optional(v.id("leadLists")),
  contactPerson: v.optional(v.string()),
  email: v.optional(v.string()),
  phone: v.optional(v.string()),
  website: v.optional(v.string()),
  market: v.optional(v.string()),
  score: v.optional(v.number()),
  notes: v.optional(v.string()),
  details: v.optional(v.array(detail)),
  status: v.optional(clientStatus),
  ownerId: v.optional(v.id("teamMembers")),
  emailedOn: v.optional(v.string()),
  repliedOn: v.optional(v.string()),
  followUpOn: v.optional(v.string()),
};

type LeadInput = {
  name: string;
  listId?: Id<"leadLists">;
  contactPerson?: string;
  email?: string;
  phone?: string;
  website?: string;
  market?: string;
  score?: number;
  notes?: string;
  details?: Array<{ label: string; value: string }>;
  status?: ClientStatus;
  ownerId?: Id<"teamMembers">;
  emailedOn?: string;
  repliedOn?: string;
  followUpOn?: string;
};

/** Checks and tidies every field; throws a friendly message on bad input. */
async function buildLead(ctx: MutationCtx, input: LeadInput, createdBy: Id<"teamMembers">) {
  const { website, websiteKey } = cleanWebsite(input.website);
  return {
    name: cleanName(input.name),
    listId: await checkList(ctx, input.listId),
    contactPerson: cleanText(input.contactPerson, "Contact person", LIMITS.contactPerson),
    email: cleanEmail(input.email),
    phone: cleanText(input.phone, "Phone", LIMITS.phone),
    website,
    websiteKey,
    market: cleanText(input.market, "Market", LIMITS.market),
    score: cleanScore(input.score),
    notes: cleanText(input.notes, "Notes", LIMITS.notes),
    details: cleanDetails(input.details),
    status: input.status ?? ("not_emailed" as const),
    ownerId: await checkOwner(ctx, input.ownerId),
    emailedOn: cleanDate(input.emailedOn, "Emailed on"),
    repliedOn: cleanDate(input.repliedOn, "Replied on"),
    followUpOn: cleanDate(input.followUpOn, "Follow-up date"),
    createdBy,
    updatedAt: Date.now(),
  };
}

/** Is there already a lead with this email or website? */
async function findDuplicate(
  ctx: MutationCtx,
  email: string | undefined,
  siteKey: string | undefined,
): Promise<Doc<"clients"> | null> {
  if (email) {
    const byEmail = await ctx.db
      .query("clients")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();
    if (byEmail) return byEmail;
  }
  if (siteKey) {
    const bySite = await ctx.db
      .query("clients")
      .withIndex("by_websiteKey", (q) => q.eq("websiteKey", siteKey))
      .first();
    if (bySite) return bySite;
  }
  return null;
}

export const create = memberMutation({
  args: leadFields,
  handler: async (ctx, args) => {
    const id = await ctx.db.insert("clients", await buildLead(ctx, args, ctx.member._id));
    await logActivity(ctx, id, ctx.member._id, "Client added");
    return id;
  },
});

/** Warn before adding a lead that already exists (used by the Add client form). */
export const findExisting = memberQuery({
  args: { email: v.optional(v.string()), website: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const email = args.email?.trim().toLowerCase() || undefined;
    const siteKey = websiteKey(args.website);
    if (email) {
      const c = await ctx.db.query("clients").withIndex("by_email", (q) => q.eq("email", email)).first();
      if (c) return { _id: c._id, name: c.name, match: "email" as const };
    }
    if (siteKey) {
      const c = await ctx.db.query("clients").withIndex("by_websiteKey", (q) => q.eq("websiteKey", siteKey)).first();
      if (c) return { _id: c._id, name: c.name, match: "website" as const };
    }
    return null;
  },
});

/**
 * CSV / paste import, in batches of up to 100 rows (the app sends several).
 * Every row is checked again here. Rows whose email or website already
 * belongs to a lead are skipped, not duplicated.
 */
export const importMany = memberMutation({
  args: { listId: v.optional(v.id("leadLists")), rows: v.array(v.object(leadFields)) },
  handler: async (ctx, { listId, rows }) => {
    if (rows.length > 100) userError("Too many rows in one batch (max 100).");
    let created = 0;
    let skipped = 0;
    for (const row of rows) {
      const lead = await buildLead(ctx, { ...row, listId: listId ?? row.listId }, ctx.member._id);
      if (await findDuplicate(ctx, lead.email, lead.websiteKey)) {
        skipped++;
        continue;
      }
      const id = await ctx.db.insert("clients", lead);
      await logActivity(ctx, id, ctx.member._id, "Imported");
      created++;
    }
    return { created, skipped };
  },
});

/** Edit any details. Send null to clear a field; leave a field out to keep it. */
export const update = memberMutation({
  args: {
    id: v.id("clients"),
    name: v.optional(v.string()),
    listId: v.optional(v.union(v.id("leadLists"), v.null())),
    contactPerson: clearable,
    email: clearable,
    phone: clearable,
    website: clearable,
    market: clearable,
    score: v.optional(v.union(v.number(), v.null())),
    notes: clearable,
    details: v.optional(v.union(v.array(detail), v.null())),
    status: v.optional(clientStatus),
    ownerId: v.optional(v.union(v.id("teamMembers"), v.null())),
    emailedOn: clearable,
    repliedOn: clearable,
    followUpOn: clearable,
  },
  handler: async (ctx, { id, ...fields }) => {
    const client = await mustGetClient(ctx, id);
    const patch: Partial<Doc<"clients">> = { updatedAt: Date.now() };

    if (fields.name !== undefined) patch.name = cleanName(fields.name);
    if (fields.listId !== undefined) patch.listId = await checkList(ctx, fields.listId);
    if (fields.contactPerson !== undefined)
      patch.contactPerson = cleanText(fields.contactPerson, "Contact person", LIMITS.contactPerson);
    if (fields.email !== undefined) patch.email = cleanEmail(fields.email);
    if (fields.phone !== undefined) patch.phone = cleanText(fields.phone, "Phone", LIMITS.phone);
    if (fields.website !== undefined) {
      const site = cleanWebsite(fields.website);
      Object.assign(patch, site);
      if (site.website !== client.website) {
        // A new address needs a new check.
        Object.assign(patch, { siteStatus: undefined, siteNote: undefined, siteCheckedAt: undefined });
      }
    }
    if (fields.market !== undefined) patch.market = cleanText(fields.market, "Market", LIMITS.market);
    if (fields.score !== undefined) patch.score = cleanScore(fields.score);
    if (fields.notes !== undefined) patch.notes = cleanText(fields.notes, "Notes", LIMITS.notes);
    if (fields.details !== undefined) patch.details = cleanDetails(fields.details);
    if (fields.ownerId !== undefined) patch.ownerId = await checkOwner(ctx, fields.ownerId);
    if (fields.emailedOn !== undefined) patch.emailedOn = cleanDate(fields.emailedOn, "Emailed on");
    if (fields.repliedOn !== undefined) patch.repliedOn = cleanDate(fields.repliedOn, "Replied on");
    if (fields.followUpOn !== undefined) patch.followUpOn = cleanDate(fields.followUpOn, "Follow-up date");
    if (fields.status !== undefined) patch.status = fields.status;

    await ctx.db.patch(id, patch);
    if (fields.status !== undefined && fields.status !== client.status) {
      await logStatusChange(ctx, id, client.status, fields.status);
    }
    return null;
  },
});

/** Change only the status (board drag and drop, "Move to…" menu). */
export const setStatus = memberMutation({
  args: { id: v.id("clients"), status: clientStatus },
  handler: async (ctx, { id, status }) => {
    const client = await mustGetClient(ctx, id);
    if (client.status === status) return null;
    await ctx.db.patch(id, { status, updatedAt: Date.now() });
    await logStatusChange(ctx, id, client.status, status);
    return null;
  },
});

/**
 * "Mark emailed": records today's date and one activity entry.
 * Moves the status to "Email sent" only if it is still "Not emailed";
 * a client who is already further along keeps their status.
 */
export const markEmailed = memberMutation({
  args: { id: v.id("clients") },
  handler: async (ctx, { id }) => {
    const client = await mustGetClient(ctx, id);
    const next: ClientStatus = client.status === "not_emailed" ? "email_sent" : client.status;
    await ctx.db.patch(id, { emailedOn: todayIST(), status: next, updatedAt: Date.now() });
    await logActivity(ctx, id, ctx.member._id, markNote("Marked as emailed", client.status, next));
    return null;
  },
});

/**
 * "Mark replied": records today's date and one activity entry.
 * Moves the status to "Replied" only from "Not emailed" or "Email sent".
 */
export const markReplied = memberMutation({
  args: { id: v.id("clients") },
  handler: async (ctx, { id }) => {
    const client = await mustGetClient(ctx, id);
    const next: ClientStatus =
      client.status === "not_emailed" || client.status === "email_sent" ? "replied" : client.status;
    await ctx.db.patch(id, { repliedOn: todayIST(), status: next, updatedAt: Date.now() });
    await logActivity(ctx, id, ctx.member._id, markNote("Marked as replied", client.status, next));
    return null;
  },
});

/**
 * Delete a client and its activity entries.
 * Blocked while the client has invoices, so invoices are never lost by accident.
 */
export const remove = memberMutation({
  args: { id: v.id("clients") },
  handler: async (ctx, { id }) => {
    await mustGetClient(ctx, id);
    const invoice = await ctx.db
      .query("invoices")
      .withIndex("by_client", (q) => q.eq("clientId", id))
      .first();
    if (invoice) userError("This client has invoices. Delete the invoices first.");

    const activities = await ctx.db
      .query("activities")
      .withIndex("by_client", (q) => q.eq("clientId", id))
      .collect();
    for (const a of activities) await ctx.db.delete(a._id);
    await ctx.db.delete(id);
    return null;
  },
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function mustGetClient(ctx: MutationCtx, id: Id<"clients">): Promise<Doc<"clients">> {
  const client = await ctx.db.get(id);
  if (!client) userError("This client no longer exists. It may have been deleted.");
  return client;
}

export async function logActivity(
  ctx: MutationCtx,
  clientId: Id<"clients">,
  authorId: Id<"teamMembers">,
  note: string,
): Promise<void> {
  await ctx.db.insert("activities", { clientId, authorId, occurredOn: todayIST(), note });
}

async function logStatusChange(
  ctx: MutationCtx & { member: Doc<"teamMembers"> },
  clientId: Id<"clients">,
  from: ClientStatus,
  to: ClientStatus,
): Promise<void> {
  await logActivity(ctx, clientId, ctx.member._id, `Status: ${STATUS_LABELS[from]} → ${STATUS_LABELS[to]}`);
}

function markNote(base: string, from: ClientStatus, to: ClientStatus): string {
  return from === to ? base : `${base} (status: ${STATUS_LABELS[from]} → ${STATUS_LABELS[to]})`;
}
