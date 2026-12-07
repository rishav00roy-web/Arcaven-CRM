import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { todayIST } from "./lib/constants";
import schema from "./schema";
import { modules } from "./test.setup";

/**
 * Sets up 4 people:
 *  A, B     – team members
 *  stranger – has a login but is NOT on the team list
 *  removed  – was on the team, access removed
 */
async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const ua = await ctx.db.insert("users", { email: "a@arcaven.test" });
    const ub = await ctx.db.insert("users", { email: "b@arcaven.test" });
    const us = await ctx.db.insert("users", { email: "stranger@evil.test" });
    const ur = await ctx.db.insert("users", { email: "gone@arcaven.test" });
    const ma = await ctx.db.insert("teamMembers", { email: "a@arcaven.test", fullName: "Member A", userId: ua });
    const mb = await ctx.db.insert("teamMembers", { email: "b@arcaven.test", fullName: "Member B", userId: ub });
    await ctx.db.insert("teamMembers", { email: "gone@arcaven.test", fullName: "Gone", userId: ur, removedAt: 1 });
    return { ua, ub, us, ur, ma, mb };
  });
  // Convex Auth puts "<userId>|<sessionId>" in the token subject.
  return {
    t,
    ids,
    a: t.withIdentity({ subject: `${ids.ua}|session-a` }),
    b: t.withIdentity({ subject: `${ids.ub}|session-b` }),
    stranger: t.withIdentity({ subject: `${ids.us}|session-s` }),
    removed: t.withIdentity({ subject: `${ids.ur}|session-r` }),
  };
}

describe("who can get in", () => {
  test("logged-out visitors are refused", async () => {
    const { t } = await setup();
    await expect(t.query(api.clients.list, {})).rejects.toThrow(/sign in/i);
    await expect(t.mutation(api.clients.create, { name: "Spam" })).rejects.toThrow(/sign in/i);
    expect(await t.query(api.team.me, {})).toBeNull();
  });

  test("a stranger with a login sees and changes nothing", async () => {
    const { a, stranger } = await setup();
    const id = await a.mutation(api.clients.create, { name: "Acme" });

    expect(await stranger.query(api.team.me, {})).toBeNull();
    await expect(stranger.query(api.clients.list, {})).rejects.toThrow(/access/i);
    await expect(stranger.query(api.clients.get, { id })).rejects.toThrow(/access/i);
    await expect(stranger.query(api.team.list, {})).rejects.toThrow(/access/i);
    await expect(stranger.query(api.activities.listForClient, { clientId: id })).rejects.toThrow(/access/i);
    await expect(stranger.mutation(api.clients.create, { name: "Spam" })).rejects.toThrow(/access/i);
    await expect(stranger.mutation(api.clients.update, { id, name: "Hacked" })).rejects.toThrow(/access/i);
    await expect(stranger.mutation(api.clients.markEmailed, { id })).rejects.toThrow(/access/i);
    await expect(stranger.mutation(api.clients.remove, { id })).rejects.toThrow(/access/i);
    expect((await a.query(api.clients.get, { id }))?.name).toBe("Acme");
  });

  test("a removed member is locked out", async () => {
    const { removed } = await setup();
    expect(await removed.query(api.team.me, {})).toBeNull();
    await expect(removed.query(api.clients.list, {})).rejects.toThrow(/access/i);
  });

  test("team members see and edit everyone's clients", async () => {
    const { a, b, ids } = await setup();
    const id = await a.mutation(api.clients.create, { name: "Acme", ownerId: ids.ma });
    expect(await b.query(api.clients.list, {})).toHaveLength(1);
    await b.mutation(api.clients.update, { id, followUpOn: "2027-01-15" });
    expect((await a.query(api.clients.get, { id }))?.followUpOn).toBe("2027-01-15");
    expect((await a.query(api.team.me, {}))?.fullName).toBe("Member A");
  });
});

describe("clients", () => {
  test("bad data is rejected with a clear message", async () => {
    const { a } = await setup();
    await expect(a.mutation(api.clients.create, { name: "   " })).rejects.toThrow(/name is required/i);
    await expect(a.mutation(api.clients.create, { name: "X", email: "nope" })).rejects.toThrow(/not a valid email/i);
    await expect(a.mutation(api.clients.create, { name: "X", followUpOn: "2027-02-30" })).rejects.toThrow(/valid date/i);
  });

  test("null clears a field, missing keeps it", async () => {
    const { a } = await setup();
    const id = await a.mutation(api.clients.create, { name: "Acme", email: "Hello@Acme.test", phone: "123" });
    expect((await a.query(api.clients.get, { id }))?.email).toBe("hello@acme.test");
    await a.mutation(api.clients.update, { id, email: null });
    const c = await a.query(api.clients.get, { id });
    expect(c?.email).toBeUndefined();
    expect(c?.phone).toBe("123");
  });

  test("status changes are logged as the person who made them", async () => {
    const { a, b } = await setup();
    const id = await a.mutation(api.clients.create, { name: "Acme" });
    await b.mutation(api.clients.setStatus, { id, status: "in_talks" });
    const log = await a.query(api.activities.listForClient, { clientId: id });
    const entry = log.find((x) => x.note === "Status: Not emailed → In talks");
    expect(entry?.authorName).toBe("Member B");
  });

  test("Mark emailed moves Not emailed → Email sent and logs one entry", async () => {
    const { a } = await setup();
    const id = await a.mutation(api.clients.create, { name: "Acme" });
    await a.mutation(api.clients.markEmailed, { id });
    const c = await a.query(api.clients.get, { id });
    expect(c?.status).toBe("email_sent");
    expect(c?.emailedOn).toBe(todayIST());
    const log = await a.query(api.activities.listForClient, { clientId: id });
    expect(log.map((x) => x.note)).toEqual([
      "Marked as emailed (status: Not emailed → Email sent)",
      "Client added",
    ]);
  });

  test("Mark emailed never moves a client backwards", async () => {
    const { a } = await setup();
    const id = await a.mutation(api.clients.create, { name: "Acme", status: "in_talks" });
    await a.mutation(api.clients.markEmailed, { id });
    const c = await a.query(api.clients.get, { id });
    expect(c?.status).toBe("in_talks");
    expect(c?.emailedOn).toBe(todayIST());
    const log = await a.query(api.activities.listForClient, { clientId: id });
    expect(log[0]?.note).toBe("Marked as emailed");
  });

  test("Mark replied moves Email sent → Replied, keeps Lost as Lost", async () => {
    const { a } = await setup();
    const sent = await a.mutation(api.clients.create, { name: "Sent", status: "email_sent" });
    const lost = await a.mutation(api.clients.create, { name: "Lost", status: "lost" });
    await a.mutation(api.clients.markReplied, { id: sent });
    await a.mutation(api.clients.markReplied, { id: lost });
    expect((await a.query(api.clients.get, { id: sent }))?.status).toBe("replied");
    expect((await a.query(api.clients.get, { id: lost }))?.status).toBe("lost");
    expect((await a.query(api.clients.get, { id: lost }))?.repliedOn).toBe(todayIST());
  });

  test("a client with invoices can't be deleted; one without can, with its notes", async () => {
    const { t, a } = await setup();
    const withInvoice = await a.mutation(api.clients.create, { name: "Billed" });
    const plain = await a.mutation(api.clients.create, { name: "Plain" });
    await t.run(async (ctx) => {
      await ctx.db.insert("invoices", {
        clientId: withInvoice,
        invoiceNumber: "ARC-001",
        invoiceNumberKey: "arc-001",
        invoiceDate: "2026-12-01",
        amountPaise: 1250050,
        status: "unpaid",
        updatedAt: Date.now(),
      });
    });
    await expect(a.mutation(api.clients.remove, { id: withInvoice })).rejects.toThrow(/delete the invoices first/i);

    await a.mutation(api.clients.remove, { id: plain });
    expect(await a.query(api.clients.get, { id: plain })).toBeNull();
    const leftover = await t.run((ctx) =>
      ctx.db.query("activities").withIndex("by_client", (q) => q.eq("clientId", plain)).collect(),
    );
    expect(leftover).toHaveLength(0);
  });

  test("owner must be a current team member", async () => {
    const { t, a } = await setup();
    const goneId = await t.run(async (ctx) =>
      (await ctx.db.query("teamMembers").withIndex("by_email", (q) => q.eq("email", "gone@arcaven.test")).unique())!._id,
    );
    await expect(a.mutation(api.clients.create, { name: "X", ownerId: goneId })).rejects.toThrow(/not on the team/i);
  });
});

describe("CSV import", () => {
  test("imports rows, skips existing emails, logs each import", async () => {
    const { a, ids } = await setup();
    await a.mutation(api.clients.create, { name: "Existing", email: "old@client.test" });
    const result = await a.mutation(api.clients.importMany, {
      rows: [
        { name: "New One", email: "New@One.test", status: "replied", ownerId: ids.mb, followUpOn: "2027-01-02" },
        { name: "Dup", email: "OLD@client.test" },
        { name: "No email" },
      ],
    });
    expect(result).toEqual({ created: 2, skipped: 1 });
    const all = await a.query(api.clients.list, {});
    expect(all.map((c) => c.name)).toEqual(["Existing", "New One", "No email"]);
    const newOne = all.find((c) => c.name === "New One")!;
    expect(newOne.email).toBe("new@one.test");
    expect(newOne.ownerId).toBe(ids.mb);
    const log = await a.query(api.activities.listForClient, { clientId: newOne._id });
    expect(log.map((x) => x.note)).toEqual(["Imported"]);
  });

  test("bad rows stop the batch with a clear message; strangers can't import", async () => {
    const { a, stranger } = await setup();
    await expect(
      a.mutation(api.clients.importMany, { rows: [{ name: "Ok" }, { name: "Bad", email: "nope" }] }),
    ).rejects.toThrow(/not a valid email/i);
    expect(await a.query(api.clients.list, {})).toHaveLength(0);
    await expect(stranger.mutation(api.clients.importMany, { rows: [{ name: "X" }] })).rejects.toThrow(/access/i);
  });
});

describe("lists and lead fields", () => {
  test("lists: create reuses same name, rename, can't delete while used", async () => {
    const { a } = await setup();
    const shopify = await a.mutation(api.lists.create, { name: "Shopify stores" });
    expect(await a.mutation(api.lists.create, { name: "shopify STORES" })).toBe(shopify);
    const realtors = await a.mutation(api.lists.create, { name: "Realtors – NZ" });
    await expect(a.mutation(api.lists.rename, { id: realtors, name: "Shopify stores" })).rejects.toThrow(/already a list/i);

    await a.mutation(api.clients.create, { name: "Oliver Logan", listId: shopify });
    await expect(a.mutation(api.lists.remove, { id: shopify })).rejects.toThrow(/still has leads/i);
    await a.mutation(api.lists.remove, { id: realtors });
    expect((await a.query(api.lists.list, {})).map((l) => l.name)).toEqual(["Shopify stores"]);
  });

  test("website, market, score, notes and extra details are stored and tidied", async () => {
    const { a } = await setup();
    const id = await a.mutation(api.clients.create, {
      name: "Oliver Logan",
      website: " https://www.OliverLogan.com/ ",
      market: "US",
      score: 100,
      details: [
        { label: "Helpdesk", value: "Gorgias" },
        { label: "Segment", value: "A: on Gorgias/Zendesk" },
        { label: "Empty", value: "  " },
        { label: "helpdesk", value: "duplicate label ignored" },
      ],
    });
    const c = await a.query(api.clients.get, { id });
    expect(c?.website).toBe("https://www.OliverLogan.com/");
    expect(c?.websiteKey).toBe("oliverlogan.com");
    expect(c?.score).toBe(100);
    expect(c?.details).toEqual([
      { label: "Helpdesk", value: "Gorgias" },
      { label: "Segment", value: "A: on Gorgias/Zendesk" },
    ]);
    await a.mutation(api.clients.update, { id, details: null, score: null });
    const after = await a.query(api.clients.get, { id });
    expect(after?.details).toBeUndefined();
    expect(after?.score).toBeUndefined();
  });

  test("import skips the same website, and findExisting warns about it", async () => {
    const { a } = await setup();
    const list = await a.mutation(api.lists.create, { name: "Shopify stores" });
    await a.mutation(api.clients.create, { name: "Oliver Logan", website: "oliverlogan.com" });
    const r = await a.mutation(api.clients.importMany, {
      listId: list,
      rows: [{ name: "Oliver Logan again", website: "https://www.oliverlogan.com/products" }, { name: "Kiln Frog", website: "kilnfrog.com" }],
    });
    expect(r).toEqual({ created: 1, skipped: 1 });
    const frog = (await a.query(api.clients.list, {})).find((c) => c.name === "Kiln Frog");
    expect(frog?.listId).toBe(list);
    expect((await a.query(api.clients.findExisting, { website: "www.kilnfrog.com" }))?.name).toBe("Kiln Frog");
    expect(await a.query(api.clients.findExisting, { email: "nobody@x.test" })).toBeNull();
  });
});

describe("activities", () => {
  test("notes are written as yourself and only the author can delete them", async () => {
    const { a, b } = await setup();
    const clientId = await a.mutation(api.clients.create, { name: "Acme" });
    const noteId = await a.mutation(api.activities.add, { clientId, note: "Called them" });

    const seenByB = await b.query(api.activities.listForClient, { clientId });
    const note = seenByB.find((x) => x._id === noteId);
    expect(note?.authorName).toBe("Member A");
    expect(note?.isMine).toBe(false);

    await expect(b.mutation(api.activities.remove, { id: noteId })).rejects.toThrow(/your own notes/i);
    await a.mutation(api.activities.remove, { id: noteId });
    const after = await a.query(api.activities.listForClient, { clientId });
    expect(after.find((x) => x._id === noteId)).toBeUndefined();
  });

  test("empty notes are rejected", async () => {
    const { a } = await setup();
    const clientId = await a.mutation(api.clients.create, { name: "Acme" });
    await expect(a.mutation(api.activities.add, { clientId, note: "   " })).rejects.toThrow(/write a note/i);
  });
});
