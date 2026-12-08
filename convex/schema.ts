import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const clientStatus = v.union(
  v.literal("not_emailed"),
  v.literal("email_sent"),
  v.literal("replied"),
  v.literal("in_talks"),
  v.literal("won"),
  v.literal("lost"),
);

export const invoiceStatus = v.union(v.literal("unpaid"), v.literal("paid"));

// Dates the team picks (emailed on, follow-up, ...) are stored as "YYYY-MM-DD"
// strings. Created/updated times use Convex's built-in _creationTime and
// numbers in milliseconds.

export default defineSchema({
  // users, authAccounts, authSessions, ... managed by Convex Auth.
  ...authTables,

  // The team list. Only these people can sign up and use the CRM.
  // Added with the admin:addTeamMember function (see README), never from the app.
  teamMembers: defineTable({
    email: v.string(), // lower case
    fullName: v.string(),
    userId: v.optional(v.id("users")), // set the first time they set a password
    removedAt: v.optional(v.number()), // set when access is removed; keeps names on old notes
  })
    .index("by_email", ["email"])
    .index("by_userId", ["userId"]),

  // Kinds of leads, e.g. "Shopify stores", "Hiring signals", "Realtors – NZ".
  // Shown in the sidebar like ClickUp lists.
  leadLists: defineTable({
    name: v.string(),
    nameKey: v.string(), // lower case, kept unique
    createdBy: v.optional(v.id("teamMembers")),
  }).index("by_nameKey", ["nameKey"]),

  clients: defineTable({
    name: v.string(),
    listId: v.optional(v.id("leadLists")),
    website: v.optional(v.string()),
    websiteKey: v.optional(v.string()), // bare domain, e.g. "acme.com", for spotting duplicates
    market: v.optional(v.string()), // country / market, e.g. "US", "UK", "NZ"
    score: v.optional(v.number()),
    notes: v.optional(v.string()),
    // Extra columns that only some kinds of leads have (Helpdesk, Segment, Signal...).
    details: v.optional(v.array(v.object({ label: v.string(), value: v.string() }))),
    contactPerson: v.optional(v.string()),
    email: v.optional(v.string()), // lower case
    phone: v.optional(v.string()),
    status: clientStatus,
    ownerId: v.optional(v.id("teamMembers")),
    emailedOn: v.optional(v.string()),
    repliedOn: v.optional(v.string()),
    followUpOn: v.optional(v.string()),
    // Last website check (Check websites button). Cleared when the website changes.
    siteStatus: v.optional(v.union(v.literal("ok"), v.literal("dead"), v.literal("blocked"))),
    siteNote: v.optional(v.string()),
    siteCheckedAt: v.optional(v.number()),
    createdBy: v.optional(v.id("teamMembers")),
    updatedAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_followUpOn", ["followUpOn"])
    .index("by_email", ["email"])
    .index("by_websiteKey", ["websiteKey"])
    .index("by_listId", ["listId"])
    .index("by_ownerId", ["ownerId"]),

  // Extra phrases that mark a website as dead when found in its page title or
  // text, or in the lead's name (e.g. "store closed"). Added by the team in the app.
  deadSiteKeywords: defineTable({
    phrase: v.string(),
    phraseKey: v.string(), // lower case, kept unique
    createdBy: v.optional(v.id("teamMembers")),
  }).index("by_phraseKey", ["phraseKey"]),

  activities: defineTable({
    clientId: v.id("clients"),
    authorId: v.optional(v.id("teamMembers")),
    occurredOn: v.string(),
    note: v.string(),
  }).index("by_client", ["clientId", "occurredOn"]),

  invoices: defineTable({
    clientId: v.id("clients"),
    invoiceNumber: v.string(),
    invoiceNumberKey: v.string(), // trimmed + lower case, kept unique
    invoiceDate: v.string(),
    amountPaise: v.number(), // whole number of paise (₹1 = 100), so amounts are exact
    status: invoiceStatus,
    storageId: v.optional(v.id("_storage")),
    fileName: v.optional(v.string()),
    fileSize: v.optional(v.number()),
    uploadedBy: v.optional(v.id("teamMembers")),
    updatedAt: v.number(),
  })
    .index("by_client", ["clientId", "invoiceDate"])
    .index("by_number_key", ["invoiceNumberKey"]),

  // Short-lived links for opening invoice PDFs (used from step 4).
  invoiceLinks: defineTable({
    tokenHash: v.string(),
    invoiceId: v.id("invoices"),
    createdBy: v.id("teamMembers"),
    expiresAt: v.number(),
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_expiresAt", ["expiresAt"]),
});
