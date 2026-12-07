import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { memberMutation, memberQuery, userError } from "./lib/access";
import { LIMITS, STATUS_LABELS, todayIST, type ClientStatus } from "./lib/constants";
import { checkOwner, cleanDate, cleanEmail, cleanName, cleanText } from "./lib/validate";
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

export const create = memberMutation({
  args: {
    name: v.string(),
    contactPerson: v.optional(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    status: v.optional(clientStatus),
    ownerId: v.optional(v.id("teamMembers")),
    emailedOn: v.optional(v.string()),
    repliedOn: v.optional(v.string()),
    followUpOn: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const id = await ctx.db.insert("clients", {
      name: cleanName(args.name),
      contactPerson: cleanText(args.contactPerson, "Contact person", LIMITS.contactPerson),
      email: cleanEmail(args.email),
      phone: cleanText(args.phone, "Phone", LIMITS.phone),
      status: args.status ?? "not_emailed",
      ownerId: await checkOwner(ctx, args.ownerId),
      emailedOn: cleanDate(args.emailedOn, "Emailed on"),
      repliedOn: cleanDate(args.repliedOn, "Replied on"),
      followUpOn: cleanDate(args.followUpOn, "Follow-up date"),
      createdBy: ctx.member._id,
      updatedAt: Date.now(),
    });
    await logActivity(ctx, id, ctx.member._id, "Client added");
    return id;
  },
});

/** Edit any details. Send null to clear a field; leave a field out to keep it. */
export const update = memberMutation({
  args: {
    id: v.id("clients"),
    name: v.optional(v.string()),
    contactPerson: clearable,
    email: clearable,
    phone: clearable,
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
    if (fields.contactPerson !== undefined)
      patch.contactPerson = cleanText(fields.contactPerson, "Contact person", LIMITS.contactPerson);
    if (fields.email !== undefined) patch.email = cleanEmail(fields.email);
    if (fields.phone !== undefined) patch.phone = cleanText(fields.phone, "Phone", LIMITS.phone);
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
