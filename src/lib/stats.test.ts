import { expect, test } from "vitest";
import { leadStats, percent, weekStart, type StatLead } from "./stats";

const now = Date.parse("2026-12-23T10:00:00Z");
const lead = (p: Partial<StatLead>): StatLead => ({ _creationTime: 0, status: "not_emailed", ...p });

test("weeks start on Monday", () => {
  expect(weekStart("2026-12-23")).toBe("2026-12-21");
  expect(weekStart("2026-12-21")).toBe("2026-12-21");
  expect(weekStart("2026-12-27")).toBe("2026-12-21");
});

test("counts the funnel, weeks and follow-ups", () => {
  const s = leadStats(
    [
      lead({ _creationTime: now - 1000 }),
      lead({ status: "email_sent", emailedOn: "2026-12-22", followUpOn: "2026-12-20", listId: "a" }),
      lead({ status: "won", emailedOn: "2026-12-14", repliedOn: "2026-12-21", followUpOn: "2026-01-01", listId: "a" }),
      lead({ status: "lost", emailedOn: "2025-01-01", repliedOn: "2027-01-01" }), // outside the 8 weeks
      lead({ status: "in_talks", followUpOn: "2026-12-23", website: "x.com", siteStatus: "dead" }),
    ],
    "2026-12-23",
    now,
  );
  expect(s).toMatchObject({ total: 5, emailed: 4, replied: 3, talks: 2, won: 1, overdue: 1, dueToday: 1, addedThisWeek: 1 });
  expect(s.weeks).toHaveLength(8);
  expect(s.weeks[7]).toEqual({ start: "2026-12-21", sent: 1, replied: 1 });
  expect(s.weeks[6]).toEqual({ start: "2026-12-14", sent: 1, replied: 0 });
  expect(s.lists.get("a")).toEqual({ total: 2, emailed: 2, replied: 1 });
  expect(s.site).toEqual({ ok: 0, blocked: 0, dead: 1, unchecked: 0, none: 4 });
});

test("counts leads where we know who to write to", () => {
  const s = leadStats(
    [
      lead({ contactPerson: "Ana" }),
      lead({ details: [{ label: "Founder / owner", value: "Ben (founder)" }] }),
      lead({ contactPerson: "Cy", details: [{ label: "Ops head", value: "Di" }] }),
      lead({ contactPerson: " ", details: [{ label: "Contact check note", value: "No name found" }] }),
      lead({ contactPerson: "Hiring manager not named (brand of X)" }),
      lead({}),
    ],
    "2026-12-23",
    now,
  );
  expect(s.contacts).toBe(3);
});

test("percent has no divide by zero", () => {
  expect(percent(0, 0)).toBe("–");
  expect(percent(1, 3)).toBe("33%");
});
