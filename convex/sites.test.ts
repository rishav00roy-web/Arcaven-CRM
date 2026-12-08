import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const ua = await ctx.db.insert("users", { email: "a@arcaven.test" });
    const us = await ctx.db.insert("users", { email: "stranger@evil.test" });
    await ctx.db.insert("teamMembers", { email: "a@arcaven.test", fullName: "Member A", userId: ua });
    return { ua, us };
  });
  return {
    t,
    a: t.withIdentity({ subject: `${ids.ua}|session-a` }),
    stranger: t.withIdentity({ subject: `${ids.us}|session-s` }),
  };
}

afterEach(() => vi.unstubAllGlobals());

test("check marks dead and working sites; only dead ones can be bulk deleted", { timeout: 20_000 }, async () => {
  const { a, stranger, t } = await setup();
  const live = await a.mutation(api.clients.create, { name: "Live", website: "live.example" });
  const parked = await a.mutation(api.clients.create, { name: "Parked", website: "parked.example" });
  const gone = await a.mutation(api.clients.create, { name: "Gone", website: "gone.example" });
  const noSite = await a.mutation(api.clients.create, { name: "No site" });

  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.includes("gone")) throw new Error("getaddrinfo ENOTFOUND gone.example");
      const body = url.includes("parked") ? "This domain is for sale" : "<h1>Shop now</h1>";
      return new Response(body, { status: 200 });
    }),
  );

  await expect(stranger.action(api.sites.check, { ids: [live] })).rejects.toThrow(/access/i);
  const r = await a.action(api.sites.check, { ids: [live, parked, gone, noSite] });
  expect(r).toEqual({ checked: 3, dead: 2 });

  const get = (id: typeof live) => t.run((ctx) => ctx.db.get(id));
  expect((await get(live))?.siteStatus).toBe("ok");
  expect((await get(parked))?.siteNote).toBe("Domain for sale");
  expect((await get(gone))?.siteStatus).toBe("dead");
  expect((await get(noSite))?.siteStatus).toBeUndefined();

  await expect(stranger.mutation(api.sites.removeDead, { ids: [parked] })).rejects.toThrow(/access/i);
  const del = await a.mutation(api.sites.removeDead, { ids: [live, parked, gone] });
  expect(del).toEqual({ deleted: 2, skipped: 1 });
  expect(await get(live)).not.toBeNull();
  expect(await get(parked)).toBeNull();

  // Changing the website clears the old check.
  await a.mutation(api.clients.update, { id: live, website: "new.example" });
  expect((await get(live))?.siteStatus).toBeUndefined();
});
