import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("enrich fills only empty fields, and only for team members", async () => {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const ua = await ctx.db.insert("users", { email: "a@arcaven.test" });
    const us = await ctx.db.insert("users", { email: "stranger@evil.test" });
    await ctx.db.insert("teamMembers", { email: "a@arcaven.test", fullName: "Member A", userId: ua });
    return { ua, us };
  });
  const a = t.withIdentity({ subject: `${ids.ua}|a` });
  const stranger = t.withIdentity({ subject: `${ids.us}|s` });
  const id = await a.mutation(api.clients.create, { name: "Acme", website: "https://acme.example/x", phone: "123" });
  const etsy = await a.mutation(api.clients.create, { name: "Etsy shop", website: "etsy.com/shop/abc" });

  const fetchMock = vi.fn(async () =>
    Response.json({
      brand: {
        email: "Hi@Acme.example",
        phone: "999",
        socials: [{ type: "instagram", url: "https://instagram.com/acme" }],
      },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);

  await expect(a.action(api.enrich.lead, { id })).rejects.toThrow(/CONTEXT_DEV_API_KEY/);
  vi.stubEnv("CONTEXT_DEV_API_KEY", "test-key");
  await expect(stranger.action(api.enrich.lead, { id })).rejects.toThrow(/access/i);
  await expect(a.action(api.enrich.lead, { id: etsy })).rejects.toThrow(/own website/i);
  expect(fetchMock).not.toHaveBeenCalled();

  expect(await a.action(api.enrich.lead, { id })).toEqual({ filled: ["Email", "Instagram"] });
  const saved = await t.run((ctx) => ctx.db.get(id));
  expect(saved?.email).toBe("hi@acme.example");
  expect(saved?.phone).toBe("123");
  expect(await a.action(api.enrich.lead, { id })).toEqual({ filled: [] });
});
