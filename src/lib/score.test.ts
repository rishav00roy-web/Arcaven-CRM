import { expect, test } from "vitest";
import { byImportance, tenScore } from "./score";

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

test("shows every score on 1 to 10", () => {
  expect([100, 93, 61, 9, 7.5, 10].map(tenScore)).toEqual([10, 9.3, 6.1, 9, 7.5, 10]);
});
