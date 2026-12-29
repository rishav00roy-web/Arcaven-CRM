// @vitest-environment node
import { expect, test } from "vitest";
import { EMPTY_FILTERS, NONE, activeFilterCount, detailFilterFields, marketOptions, matchesFilters } from "./leadFilters";

const d = (pairs: Record<string, string>) => Object.entries(pairs).map(([label, value]) => ({ label, value }));
const leads = [
  { market: "US", ownerId: "m1", score: 80, email: "a@x.co", details: d({ Helpdesk: "Gorgias", Signal: "hiring weekend agent" }) },
  { market: "us ", score: 40, phone: "+1 555", details: d({ helpdesk: "Zendesk", Signal: "seasonal role" }) },
  { market: "UK", ownerId: "m2", details: d({ Helpdesk: "Gorgias", Signal: "no chat on site" }) },
  { details: d({ Helpdesk: "", Signal: "x" }) },
];

test("market: case and spaces ignored, 'not set' works", () => {
  expect(leads.filter((l) => matchesFilters(l, { ...EMPTY_FILTERS, market: "US" }))).toHaveLength(2);
  expect(leads.filter((l) => matchesFilters(l, { ...EMPTY_FILTERS, market: NONE }))).toHaveLength(1);
  expect(marketOptions(leads)).toEqual([
    { value: "US", label: "US", count: 2 },
    { value: "UK", label: "UK", count: 1 },
  ]);
});

test("owner, min score and contact", () => {
  expect(leads.filter((l) => matchesFilters(l, { ...EMPTY_FILTERS, owner: NONE }))).toHaveLength(2);
  expect(leads.filter((l) => matchesFilters(l, { ...EMPTY_FILTERS, owner: "m2" }))).toHaveLength(1);
  expect(leads.filter((l) => matchesFilters(l, { ...EMPTY_FILTERS, minScore: "50" }))).toHaveLength(1);
  expect(leads.filter((l) => matchesFilters(l, { ...EMPTY_FILTERS, minScore: "abc" }))).toHaveLength(4);
  // 9 is out of 10, so it passes a minimum of 85 out of 100.
  expect(matchesFilters({ score: 9 }, { ...EMPTY_FILTERS, minScore: "85" })).toBe(true);
  expect(leads.filter((l) => matchesFilters(l, { ...EMPTY_FILTERS, contact: "any" }))).toHaveLength(2);
  expect(leads.filter((l) => matchesFilters(l, { ...EMPTY_FILTERS, contact: "none" }))).toHaveLength(2);
});

test("detail columns: categories get a dropdown, free text doesn't", () => {
  const fields = detailFilterFields(leads);
  expect(fields.map((f) => f.label)).toEqual(["Helpdesk"]);
  expect(fields[0]!.options.map((o) => [o.value, o.count])).toEqual([["Gorgias", 2], ["Zendesk", 1]]);
  const f = { ...EMPTY_FILTERS, details: { Helpdesk: "gorgias" } };
  expect(leads.filter((l) => matchesFilters(l, f))).toHaveLength(2);
  expect(leads.filter((l) => matchesFilters(l, { ...EMPTY_FILTERS, details: { Helpdesk: NONE } }))).toHaveLength(1);
  expect(activeFilterCount({ ...f, market: "US", minScore: "" })).toBe(2);
});

test("website status filter", () => {
  const ls = [
    { website: "a.com", siteStatus: "dead" as const },
    { website: "b.com", siteStatus: "ok" as const },
    { website: "c.com" },
    {},
  ];
  const n = (site: typeof EMPTY_FILTERS.site) => ls.filter((l) => matchesFilters(l, { ...EMPTY_FILTERS, site })).length;
  expect([n("dead"), n("ok"), n("blocked"), n("unchecked"), n("nosite"), n("")]).toEqual([1, 1, 0, 1, 1, 4]);
});
