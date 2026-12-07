// @vitest-environment node
import { describe, expect, it, test } from "vitest";
import { websiteKey } from "@convex/lib/constants";
import { clientsToRows, planImport } from "./clientCsv";
import { parseCsv, toCsv } from "./csv";
import { followUpState, formatDate, formatShortDate, parseFlexibleDate } from "./dates";

const team = [
  { _id: "m1", fullName: "Rishav", email: "rishav@arcaven.solutions", active: true },
  { _id: "m2", fullName: "Gone", email: "g@x.co", active: false },
];
const none = { emails: [], websiteKeys: [] };

// --- CSV --------------------------------------------------------------------

test("csv: quotes, commas, newlines, CRLF, BOM", () => {
  const t = '﻿Name,Note\r\n"Acme, Inc","He said ""hi""\nnext line"\r\nBeta,plain\r\n\r\n';
  expect(parseCsv(t)).toEqual([["Name", "Note"], ["Acme, Inc", 'He said "hi"\nnext line'], ["Beta", "plain"]]);
});

test("csv: semicolon files and tab-separated paste from Google Sheets", () => {
  expect(parseCsv("Name;Email\nA;a@x.co\n")).toEqual([["Name", "Email"], ["A", "a@x.co"]]);
  expect(parseCsv("Store\tCountry\nOliver Logan\tUS")).toEqual([["Store", "Country"], ["Oliver Logan", "US"]]);
});

test("csv: round trip and formula injection guard", () => {
  const rows = [["Name", "Note"], ["A, B", 'q"uote'], ["x", "line\nbreak"]];
  expect(parseCsv(toCsv(rows))).toEqual(rows);
  const out = toCsv([['=HYPERLINK("x")', "+91 98", "-5", "@a", "safe"]]);
  expect(out).toContain(`"'=HYPERLINK(""x"")"`);
  expect(out).toContain("'+91 98");
  expect(out).toContain("'@a");
});

// --- Dates ------------------------------------------------------------------

test("dates: many formats, day first", () => {
  expect(parseFlexibleDate("2026-12-07")).toBe("2026-12-07");
  expect(parseFlexibleDate("07/12/2026")).toBe("2026-12-07");
  expect(parseFlexibleDate("7-12-26")).toBe("2026-12-07");
  expect(parseFlexibleDate("7 Dec 2026")).toBe("2026-12-07");
  expect(parseFlexibleDate("07-December-2026")).toBe("2026-12-07");
  expect(parseFlexibleDate("")).toBe("");
  expect(parseFlexibleDate("31/02/2026")).toBeNull();
  expect(parseFlexibleDate("tomorrow")).toBeNull();
});

test("dates: display and follow-up state", () => {
  expect(formatDate("2026-12-07")).toBe("7 Dec 2026");
  expect(formatShortDate("2026-12-07", "2026-01-01")).toBe("7 Dec");
  expect(formatShortDate("2025-03-01", "2026-01-01")).toBe("1 Mar 2025");
  expect(followUpState({ followUpOn: "2026-12-06", status: "email_sent" }, "2026-12-07")).toBe("overdue");
  expect(followUpState({ followUpOn: "2026-12-07", status: "replied" }, "2026-12-07")).toBe("today");
  expect(followUpState({ followUpOn: "2026-12-06", status: "won" }, "2026-12-07")).toBeNull();
});

// --- Import: the team's real sheet layouts ----------------------------------

test("hiring-signal sheet: email guesses are NOT imported; other columns kept as details", () => {
  const table = parseCsv(
    [
      '#,Brand,Website,Market,Score /10,Signal (what we saw),Why now,Who to contact,Find on LinkedIn,"Email (guess, NOT verified)",LinkedIn note (first touch),Email draft (send 2-3 days after LinkedIn),Source,Status',
      '1,Kate McLeod,katemcleod.com,US,9,Hiring part-time CX,Weekend cover,Founder/CEO,search link,kate@katemcleod.com,Hi Kate,Subject: ...,LinkedIn Jobs,Not contacted',
      '6,Heart & Soil,heartandsoil.co,US,9,First CX manager,New role,Head of Ops,,ops@heartandsoil.co,,,Indeed,"Not contacted (batch 2, 3 Dec)"',
    ].join("\n"),
  );
  const p = planImport(table, team, none);
  expect(p.fatal).toBeUndefined();
  expect(p.skippedColumns).toEqual(["Email (guess, NOT verified)"]);
  expect(p.detailColumns).toEqual([
    "Signal (what we saw)", "Why now", "Find on LinkedIn", "LinkedIn note (first touch)",
    "Email draft (send 2-3 days after LinkedIn)", "Source",
  ]);
  expect(p.ready).toHaveLength(2);
  const kate = p.ready[0]!;
  expect(kate).toMatchObject({ name: "Kate McLeod", website: "katemcleod.com", market: "US", score: 9, contactPerson: "Founder/CEO", status: "not_emailed" });
  expect(kate.email).toBeUndefined();
  expect(kate.details?.find((d) => d.label === "Why now")?.value).toBe("Weekend cover");
  expect(kate.details?.some((d) => /kate@/.test(d.value))).toBe(false);
  // "Not contacted (batch 2, 3 Dec)" → Not emailed, original text kept
  expect(p.ready[1]!.status).toBe("not_emailed");
  expect(p.ready[1]!.details).toContainEqual({ label: "Original status", value: "Not contacted (batch 2, 3 Dec)" });
  expect(p.warnings).toEqual([]);
});

test("Shopify sheet: store, country, score /100, extra columns, duplicates by website", () => {
  const table = parseCsv(
    [
      "Score,Store,Website,Country,Products,Helpdesk,Review app,Email,Other emails,Instagram,Why it fits,Segment,Status,Notes",
      "100,Oliver Logan,https://oliverlogan.com,US,83,Gorgias,judge.me,hello@oliverlogan.com,,@oliverlogan,US store,A: on Gorgias/Zendesk,To contact,",
      "93,KIKI THE BRAND,kikithebrand.com,US,286,(none),judgeme,,,@kiki,Founder inbox,B: founder-run inbox,To contact,call first",
      "90,Oliver Logan copy,www.oliverlogan.com/,US,83,,,,,,,,To contact,",
      "80,Already here,existing.com,UK,10,,,,,,,,To contact,",
    ].join("\n"),
  );
  const p = planImport(table, team, { emails: [], websiteKeys: ["existing.com"] });
  expect(p.ready.map((r) => r.name)).toEqual(["Oliver Logan", "KIKI THE BRAND"]);
  expect(p.ready[0]).toMatchObject({ score: 100, market: "US", email: "hello@oliverlogan.com", status: "not_emailed" });
  expect(p.ready[0]!.details).toContainEqual({ label: "Segment", value: "A: on Gorgias/Zendesk" });
  expect(p.ready[0]!.details).toContainEqual({ label: "Original status", value: "To contact" });
  expect(p.ready[1]!.notes).toBe("call first");
  expect(p.duplicates.map((d) => [d.line, d.reason])).toEqual([
    [4, "Same website as row 2"],
    [5, "A lead with the website existing.com already exists"],
  ]);
});

test("import: statuses, owners, dates, bad cells become warnings not lost rows", () => {
  const table = parseCsv(
    [
      "Company,E-mail,Mobile,Stage,Assigned To,Follow-up date",
      "Acme,Hello@Acme.co; second@acme.co,999,In talks,rishav,07/12/2026",
      "Beta,not-an-email,,Maybe,Gone,31/02/2026",
      ",nobody@x.co,,,,",
      ",,,,,",
    ].join("\n"),
  );
  const p = planImport(table, team, none);
  expect(p.ready[0]).toMatchObject({ name: "Acme", email: "hello@acme.co", phone: "999", status: "in_talks", ownerId: "m1", followUpOn: "2026-12-07" });
  expect(p.ready[0]!.details).toContainEqual({ label: "Other emails", value: "second@acme.co" });
  expect(p.ready[1]).toMatchObject({ name: "Beta", status: "not_emailed" });
  expect(p.ready[1]!.email).toBeUndefined();
  expect(p.ready[1]!.details).toContainEqual({ label: "Follow up (as given)", value: "31/02/2026" });
  expect(p.warnings.map((w) => w.line)).toEqual([3, 3, 3, 3]);
  expect(p.errors).toEqual([{ line: 4, message: "The name is empty" }]); // fully empty row 5 ignored
});

test("import: no name column / empty", () => {
  expect(planImport([["Email"], ["a@b.co"]], team, none).fatal).toMatch(/name/i);
  expect(planImport([["Name"]], team, none).fatal).toMatch(/nothing to import/i);
});

test("export → import round trip keeps everything, incl. phone numbers and details", () => {
  const rows = clientsToRows(
    [
      {
        name: "Acme",
        email: "a@acme.co",
        phone: "+91 98765 43210",
        website: "acme.co",
        score: 9,
        status: "replied",
        ownerId: "m1",
        followUpOn: "2026-12-09",
        details: [{ label: "Helpdesk", value: "Gorgias" }],
        listId: "l1",
        _creationTime: Date.UTC(2026, 11, 6, 20, 0),
      },
    ],
    { owner: (id) => (id === "m1" ? "Rishav" : ""), list: (id) => (id === "l1" ? "Shopify" : "") },
  );
  expect(rows[0]).toContain("Helpdesk");
  expect(rows[1]![rows[0]!.indexOf("Created")]).toBe("2026-12-07"); // created date in India time
  const p = planImport(parseCsv(toCsv(rows)), team, none);
  expect(p.ready[0]).toMatchObject({ phone: "+91 98765 43210", status: "replied", ownerId: "m1", score: 9 });
  expect(p.ready[0]!.details).toEqual([{ label: "Helpdesk", value: "Gorgias" }]);
  expect(p.skippedColumns).toEqual(["List", "Created"]);
});

describe("rows the server would reject", () => {
  const plan = (csv: string) => planImport(parseCsv(csv), [], { emails: [], websiteKeys: [] });

  it("keeps out-of-range dates and scores as details instead", () => {
    const row = plan("Name,Follow up,Score\nOld,07/12/1999,99999999").ready[0]!;
    expect(row.followUpOn).toBeUndefined();
    expect(row.score).toBeUndefined();
    expect(row.details).toEqual([
      { label: "Score (as given)", value: "99999999" },
      { label: "Follow up (as given)", value: "07/12/1999" },
    ]);
  });

  it("shortens over-long detail values", () => {
    const row = plan(`Name,Follow up\nAcme,${"x".repeat(2500)}`).ready[0]!;
    expect(row.details![0]!.value).toHaveLength(2000);
  });
});

describe("websites on shared domains", () => {
  it("tells different pages apart and still matches the same page", () => {
    expect(websiteKey("etsy.com/shop/a")).not.toBe(websiteKey("etsy.com/shop/b"));
    expect(websiteKey("https://www.instagram.com/Acme/?hl=en")).toBe(websiteKey("instagram.com/acme"));
    expect(websiteKey("facebook.com/profile.php?id=1")).not.toBe(websiteKey("facebook.com/profile.php?id=2"));
  });

  it("ignores a bare shared domain, and keeps own domains by host", () => {
    expect(websiteKey("instagram.com")).toBeUndefined();
    expect(websiteKey("https://www.Acme.com/shop?x=1")).toBe("acme.com");
    expect(websiteKey("netflix.com/abc")).toBe("netflix.com");
  });
});
