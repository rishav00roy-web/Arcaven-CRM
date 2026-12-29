import { expect, test } from "vitest";
import { byImportance, formatScore } from "./score";

test("ranks both score scales together, unscored leads last", () => {
  const leads = [
    { name: "none b" },
    { name: "None a" },
    { name: "seventy-six", score: 76 },
    { name: "nine of ten", score: 9 },
    { name: "hundred", score: 100 },
    { name: "Ninety", score: 90 },
    { name: "seven and a half", score: 7.5 },
  ];
  expect(leads.sort(byImportance).map((l) => l.name)).toEqual([
    "hundred",
    "nine of ten",
    "Ninety",
    "seventy-six",
    "seven and a half",
    "None a",
    "none b",
  ]);
});

test("shows which scale a score uses", () => {
  expect(formatScore(7.5)).toBe("7.5/10");
  expect(formatScore(93)).toBe("93");
});
