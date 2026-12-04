// Readable labels on a date axis (lib/dateLabelFit.ts): pinned by a wire fixture that the export's pytest loads too
// (tests/test_date_label_fit.py, calc/date_label_fit.py). The ticks never move; only the text is chosen.
//
// Regenerate only after a DELIBERATE rule change:
//   DATE_LABELS_FIXTURE_WRITE=1 npx vitest run src/lib/dateLabelFit.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { fitDateLabels, shortDateLabels } from "./dateLabelFit";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "date_labels.json");
const at = (y: number, mo: number, d: number, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h, mi) / 1000;
const DAY = 86400;
const CHAR = 7; // a synthetic font: every character is 7 px wide, the gap one character

const longText = (t: number): string => new Date(t * 1000).toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "short", day: "2-digit" });
const days = (start: number, step: number, n: number) => Array.from({ length: n }, (_, i) => start + i * step * DAY);

interface Case { name: string; ticks: number[]; full: string[]; auto: boolean; px_per_day: number }
const CASES: Case[] = [
  { name: "ten-day ticks of a three-month page", ticks: days(at(2022, 6, 7), 10, 9), full: days(at(2022, 6, 7), 10, 9).map(longText), auto: true, px_per_day: 8.7 },
  { name: "two-day ticks of a month", ticks: days(at(2026, 1, 1), 2, 15), full: days(at(2026, 1, 1), 2, 15).map(longText), auto: true, px_per_day: 26.5 },
  { name: "yearly ticks that already fit stay as they are", ticks: days(at(2016, 12, 20), 365, 5), full: days(at(2016, 12, 20), 365, 5).map(longText), auto: true, px_per_day: 0.43 },
  { name: "ticks on the first of the month", ticks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((m) => at(2025 + Math.floor((m - 1) / 12), ((m - 1) % 12) + 1, 1)), full: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((m) => longText(at(2025 + Math.floor((m - 1) / 12), ((m - 1) % 12) + 1, 1))), auto: true, px_per_day: 2.2 },
  { name: "ticks on the first of January", ticks: [2020, 2021, 2022, 2023].map((y) => at(y, 1, 1)), full: [2020, 2021, 2022, 2023].map((y) => longText(at(y, 1, 1))), auto: true, px_per_day: 0.2 },
  { name: "a column's own pattern is only thinned", ticks: days(at(2026, 1, 1), 2, 15), full: days(at(2026, 1, 1), 2, 15).map((t) => new Date(t * 1000).toISOString().slice(0, 10)), auto: false, px_per_day: 26.5 },
  { name: "ticks at a time of day are only thinned", ticks: Array.from({ length: 12 }, (_, i) => at(2026, 3, 1, 9, 10 * i)), full: Array.from({ length: 12 }, (_, i) => `Mar 01, 2026, 09:${String(10 * i).padStart(2, "0")}`), auto: true, px_per_day: 4000 },
  { name: "the year changes on a day axis", ticks: days(at(2022, 12, 20), 5, 6), full: days(at(2022, 12, 20), 5, 6).map(longText), auto: true, px_per_day: 16 },
  { name: "a blank label has no place", ticks: days(at(2026, 1, 1), 2, 6), full: ["Jan 01, 2026", "", "Jan 05, 2026", "", "Jan 09, 2026", ""], auto: true, px_per_day: 40 },
];

const run = (c: Case) => fitDateLabels({ ticks: c.ticks, full: c.full.map((l) => (l === "" ? null : l)), auto: c.auto, size: (l) => l.length * CHAR, pos: (t) => ((t - c.ticks[0]) / DAY) * c.px_per_day, gap: CHAR });
const computed = CASES.map((c) => ({ ...c, labels: run(c) }));

describe("date label wire fixture", () => {
  it("matches the fixture the export loads", () => {
    if (process.env.DATE_LABELS_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(computed, null, 1)}\n`);
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(computed)));
  });

  it("states the rules", () => {
    const by = (n: string) => computed.find((c) => c.name.includes(n))!;
    expect(by("ten-day").labels.slice(0, 3)).toEqual(["Jun 07, 2022", "Jun 17", "Jun 27"]); // the year once, the form shorter
    expect(by("yearly").labels).toEqual(by("yearly").full); // fits: untouched
    expect(by("two-day").labels.filter((l) => l).length).toBeLessThan(15); // the short form touched its neighbour: thinned
    expect(by("two-day").labels[0]).toBe("Jan 01, 2026");
    expect(by("first of the month").labels[0]).toBe("Jan 2025");
    expect(by("first of January").labels).toEqual(["2020", "2021", "2022", "2023"]);
    expect(by("a column's own").labels.every((l) => l === null || /^2026-01-\d\d$/.test(l))).toBe(true); // never reworded
    expect(by("the year changes").labels).toContain("Jan 04, 2023");
    expect(by("a blank").labels[1]).toBeNull();
  });

  it("never drops a tick, only its text, and keeps the first label", () => {
    for (const c of computed) {
      expect(c.labels.length).toBe(c.ticks.length);
      if (c.full[0]) expect(c.labels[0]).not.toBeNull();
    }
  });

  it("writes a short form only for whole days", () => {
    expect(shortDateLabels([at(2026, 3, 1, 9)])).toBeNull();
    expect(shortDateLabels([at(2026, 3, 1), at(2026, 4, 1)])).toEqual(["Mar 2026", "Apr"]);
  });
});
