// A date or time-of-day axis whose column has a display pattern reads its ticks in it: the labels are pinned by a wire
// fixture that the export's pytest (`tests/test_time_patterns.py`, `calc/time_patterns.py`) loads too. The rules: a label
// is made from its VALUE (shuffled ticks give the same text per value); a label equal to the one before it is blank; a
// value a pattern cannot draw (past year 9999) reads as the plain number.
//
// Regenerate only after a DELIBERATE rule change:
//   TIME_PATTERNS_FIXTURE_WRITE=1 npx vitest run src/lib/timeTickLabels.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { DATE_PATTERNS, formatTimeCell, TIME_PATTERNS } from "./columnTime";
import { timeTickTexts } from "./timeTickLabels";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "time_patterns.json");
const at = (y: number, mo: number, d: number, h = 0, mi = 0, s = 0) => Date.UTC(y, mo - 1, d, h, mi, s) / 1000;
const DATES = [0, at(2026, 3, 24, 15, 4, 5), at(2026, 3, 1), at(2026, 12, 31, 23, 59, 59), at(1969, 7, 20, 20, 17, 40), -1, at(1, 1, 1), at(9999, 12, 31, 23, 59, 59), 1774364645.5, 1774364645.999, 1774364645.9999, 253402300800, 1e13, -62135596801];
const CLOCKS = [0, 59.9999, 3600, 15 * 3600 + 4 * 60 + 5.25, 43200, 86399.9996, 86400, 90000, -3600, 12.0004, 1e13];
const TICKS: { name: string; kind: "date" | "time"; pattern: string; ticks: number[] }[] = [
  { name: "daily ticks under a year pattern blank the repeats", kind: "date", pattern: "YYYY", ticks: [at(2026, 3, 1), at(2026, 3, 2), at(2026, 3, 3), at(2027, 1, 1), at(2027, 1, 2)] },
  { name: "monthly ticks, month and year", kind: "date", pattern: "MMM YYYY", ticks: [at(2026, 1, 1), at(2026, 2, 1), at(2026, 3, 1)] },
  { name: "hourly ticks, day first", kind: "date", pattern: "DD.MM.YYYY", ticks: [at(2026, 3, 1, 9), at(2026, 3, 1, 10), at(2026, 3, 2, 9)] },
  { name: "minutes of a clock with AM and PM", kind: "time", pattern: "h:MM AM/PM", ticks: [11 * 3600 + 59 * 60, 12 * 3600, 12 * 3600 + 60, 0] },
  { name: "hours of a clock under a minute pattern", kind: "time", pattern: "HH:MM", ticks: [9 * 3600, 9 * 3600 + 20, 9 * 3600 + 40, 10 * 3600] },
];

const computed = {
  cells: [
    ...DATE_PATTERNS.map((pattern) => ({ kind: "date", pattern, values: DATES, labels: DATES.map((v) => formatTimeCell(v, { kind: "date", pattern })) })),
    ...TIME_PATTERNS.map((pattern) => ({ kind: "time", pattern, values: CLOCKS, labels: CLOCKS.map((v) => formatTimeCell(v, { kind: "time", pattern })) })),
  ],
  ticks: TICKS.map((c) => ({ ...c, labels: timeTickTexts(c.kind, c.pattern, c.ticks) })),
};

describe("time pattern wire fixture", () => {
  it("matches the fixture the export loads", () => {
    if (process.env.TIME_PATTERNS_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(computed, null, 1)}\n`);
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(computed)));
  });

  it("states the rules", () => {
    const by = (n: string) => computed.ticks.find((c) => c.name.startsWith(n))!.labels;
    expect(by("daily")).toEqual(["2026", "", "", "2027", ""]);
    expect(by("monthly")).toEqual(["Jan 2026", "Feb 2026", "Mar 2026"]);
    expect(by("hourly")).toEqual(["01.03.2026", "", "02.03.2026"]);
    expect(by("minutes")).toEqual(["11:59 AM", "12:00 PM", "12:01 PM", "12:00 AM"]);
    expect(formatTimeCell(253402300800, { kind: "date", pattern: "YYYY" })).toBe("253402300800"); // year 10000: the number
  });

  it("labels by value: the order of the ticks does not change a label", () => {
    const ticks = [at(2026, 3, 3), at(2026, 3, 1), at(2027, 1, 1), at(2026, 3, 2)];
    const shuffled = timeTickTexts("date", "YYYY", ticks);
    const sorted = timeTickTexts("date", "YYYY", [...ticks].sort((a, b) => a - b));
    expect(shuffled.filter(Boolean).sort()).toEqual(sorted.filter(Boolean).sort());
    expect(timeTickTexts("date", "YYYY", [at(2026, 3, 2), null as unknown as number, Number.NaN])).toEqual(["2026", null, null]);
  });
});
