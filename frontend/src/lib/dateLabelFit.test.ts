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
import { dateTickTexts, type DateMode } from "./dateTickText";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "date_labels.json");
const at = (y: number, mo: number, d: number, h = 0, mi = 0, s = 0) => Date.UTC(y, mo - 1, d, h, mi, s) / 1000;
const DAY = 86400;
const CHAR = 7; // a synthetic font: every character is 7 px wide, the gap one character

const longText = (t: number): string => new Date(t * 1000).toISOString().slice(0, 10);
const days = (start: number, step: number, n: number) => Array.from({ length: n }, (_, i) => start + i * step * DAY);

interface Case { name: string; ticks: number[]; full: string[]; auto: boolean; px_per_day: number; span?: [number, number] }
const CASES: Case[] = [
  { name: "ten-day ticks of a three-month page", ticks: days(at(2022, 6, 7), 10, 9), full: days(at(2022, 6, 7), 10, 9).map(longText), auto: true, px_per_day: 6.5 },
  { name: "two-day ticks of a month", ticks: days(at(2026, 1, 1), 2, 15), full: days(at(2026, 1, 1), 2, 15).map(longText), auto: true, px_per_day: 26.5 },
  { name: "yearly ticks that already fit stay as they are", ticks: days(at(2016, 12, 20), 365, 5), full: days(at(2016, 12, 20), 365, 5).map(longText), auto: true, px_per_day: 0.43 },
  { name: "ticks on the first of the month", ticks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((m) => at(2025 + Math.floor((m - 1) / 12), ((m - 1) % 12) + 1, 1)), full: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((m) => longText(at(2025 + Math.floor((m - 1) / 12), ((m - 1) % 12) + 1, 1))), auto: true, px_per_day: 2.2 },
  { name: "ticks on the first of January", ticks: [2020, 2021, 2022, 2023].map((y) => at(y, 1, 1)), full: [2020, 2021, 2022, 2023].map((y) => longText(at(y, 1, 1))), auto: true, px_per_day: 0.2 },
  { name: "a column's own pattern is only thinned", ticks: days(at(2026, 1, 1), 2, 15), full: days(at(2026, 1, 1), 2, 15).map((t) => new Date(t * 1000).toISOString().slice(0, 10)), auto: false, px_per_day: 26.5 },
  { name: "ticks at a time of day are only thinned", ticks: Array.from({ length: 12 }, (_, i) => at(2026, 3, 1, 9, 10 * i)), full: dateTickTexts(Array.from({ length: 12 }, (_, i) => at(2026, 3, 1, 9, 10 * i)), "datetime") as string[], auto: true, px_per_day: 4000 },
  { name: "the year changes on a day axis", ticks: days(at(2022, 12, 20), 5, 6), full: days(at(2022, 12, 20), 5, 6).map(longText), auto: true, px_per_day: 16 },
  { name: "the last label would be cut at the edge", ticks: days(at(2026, 3, 1), 2, 8), full: days(at(2026, 3, 1), 2, 8).map(longText), auto: true, px_per_day: 40, span: [-40, 590] },
  { name: "the first label would be cut at the edge", ticks: days(at(2026, 3, 1), 2, 8), full: days(at(2026, 3, 1), 2, 8).map(longText), auto: true, px_per_day: 40, span: [-20, 700] },
  { name: "thinned twelve-hour ticks keep the midnights", ticks: Array.from({ length: 8 }, (_, i) => at(2026, 3, 1, 12) + i * 43200), full: dateTickTexts(Array.from({ length: 8 }, (_, i) => at(2026, 3, 1, 12) + i * 43200), "datetime") as string[], auto: true, px_per_day: 120 },
  { name: "thinned months keep a January", ticks: Array.from({ length: 17 }, (_, i) => at(2025 + Math.floor((i + 1) / 12), ((i + 1) % 12) + 1, 1)), full: Array.from({ length: 17 }, (_, i) => longText(at(2025 + Math.floor((i + 1) / 12), ((i + 1) % 12) + 1, 1))), auto: true, px_per_day: 0.9 },
  { name: "a blank label has no place", ticks: days(at(2026, 1, 1), 2, 6), full: ["2026-01-01", "", "2026-01-05", "", "2026-01-09", ""], auto: true, px_per_day: 40 },
];

// The automatic text of the ticks themselves: one wire fixture for the screen and the export (`calc/date_tick_text.py`).
interface TextCase { name: string; mode: DateMode; ticks: number[] }
const TEXT_FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "date_tick_text.json");
const hours = (n: number, step: number, from = at(2026, 3, 1, 9)) => Array.from({ length: n }, (_, i) => from + i * step);
const TEXT_CASES: TextCase[] = [
  { name: "hourly ticks of one afternoon: the date once", mode: "datetime", ticks: hours(5, 3600) },
  { name: "the date format over hours still shows the clock", mode: "date", ticks: hours(4, 7200) },
  { name: "the time format keeps the clock alone", mode: "time", ticks: hours(4, 7200) },
  { name: "ticks across midnight name the new day", mode: "datetime", ticks: hours(5, 6 * 3600, at(2026, 3, 1, 6)) },
  { name: "ticks closer than a minute carry seconds", mode: "datetime", ticks: hours(4, 20, at(2026, 3, 1, 9, 0, 0)) },
  { name: "whole-minute ticks of a whole-minute start carry no seconds", mode: "datetime", ticks: hours(4, 60, at(2026, 3, 1, 9, 3, 0)) },
  { name: "whole-minute ticks that start at 09:03:20 carry the seconds they sit on", mode: "datetime", ticks: hours(4, 60, at(2026, 3, 1, 9, 3, 20)) },
  { name: "midnight ticks have no 00:00", mode: "datetime", ticks: [0, 5, 10, 15].map((d) => at(2026, 3, 1 + d)) },
  { name: "the time format over days reads dates", mode: "time", ticks: [0, 1, 2].map((d) => at(2026, 3, 1 + d)) },
  { name: "ten-day ticks from a noon axis start keep the time (a bare date means midnight)", mode: "datetime", ticks: [0, 10, 20, 30].map((d) => at(2022, 5, 31 + d, 12)) },
  { name: "the first of each month", mode: "date", ticks: [1, 4, 7, 10].map((m) => at(2026, m, 1)) },
  { name: "the first of each year", mode: "datetime", ticks: [2020, 2022, 2024].map((y) => at(y, 1, 1)) },
  { name: "a tick that is no date has no text", mode: "datetime", ticks: [at(2026, 3, 1), 1e300, at(2026, 3, 2)] },
];
const textsOf = TEXT_CASES.map((c) => ({ ...c, texts: dateTickTexts(c.ticks, c.mode) }));

const run = (c: Case) => fitDateLabels({ ticks: c.ticks, full: c.full.map((l) => (l === "" ? null : l)), auto: c.auto, size: (l) => l.length * CHAR, pos: (t) => ((t - c.ticks[0]) / DAY) * c.px_per_day, gap: CHAR, span: c.span });
const computed = CASES.map((c) => ({ ...c, labels: run(c) }));

describe("date label wire fixture", () => {
  it("matches the fixture the export loads", () => {
    if (process.env.DATE_LABELS_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(computed, null, 1)}\n`);
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(computed)));
  });

  it("writes the automatic text of ticks like the export does", () => {
    if (process.env.DATE_LABELS_FIXTURE_WRITE) writeFileSync(TEXT_FIXTURE, `${JSON.stringify(textsOf, null, 1)}
`);
    expect(JSON.parse(readFileSync(TEXT_FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(textsOf)));
    const by = (n: string) => textsOf.find((c) => c.name.includes(n))!.texts;
    expect(by("one afternoon")).toEqual(["2026-03-01 09:00", "10:00", "11:00", "12:00", "13:00"]);
    expect(by("midnight ticks").slice(0, 2)).toEqual(["2026-03-01", "2026-03-06"]);
    expect(by("across midnight")).toEqual(["2026-03-01 06:00", "12:00", "18:00", "2026-03-02 00:00", "06:00"]);
    expect(by("whole-minute start")).toEqual(["2026-03-01 09:03", "09:04", "09:05", "09:06"]);
    expect(by("09:03:20")).toEqual(["2026-03-01 09:03:20", "09:04:20", "09:05:20", "09:06:20"]);
    expect(by("time format keeps")[0]).toBe("09:00");
    expect(by("noon axis start")).toEqual(["2022-05-31 12:00", "2022-06-10 12:00", "2022-06-20 12:00", "2022-06-30 12:00"]);
  });

  it("states the rules", () => {
    const by = (n: string) => computed.find((c) => c.name.includes(n))!;
    expect(by("ten-day").labels.slice(0, 3)).toEqual(["2022-06-07", "06-17", "06-27"]); // the year once, the form shorter
    expect(by("yearly").labels).toEqual(by("yearly").full); // fits: untouched
    expect(by("two-day").labels.filter((l) => l).length).toBeLessThan(15); // the short form touched its neighbour: thinned
    expect(by("two-day").labels[0]).toBe("2026-01-01");
    expect(by("first of the month").labels[0]).toBe("2025-01");
    expect(by("first of January").labels).toEqual(["2020", "2021", "2022", "2023"]);
    expect(by("a column's own").labels.every((l) => l === null || /^2026-01-\d\d$/.test(l))).toBe(true); // never reworded
    expect(by("the year changes").labels).toContain("2023-01-04");
    expect(by("a blank").labels[1]).toBeNull();
    const kept = (n: string) => by(n).labels.flatMap((l, i) => (l ? [by(n).ticks[i]] : []));
    expect(kept("twelve-hour").length).toBeGreaterThan(0);
    expect(kept("twelve-hour").every((t) => t % 86400 === 0)).toBe(true); // the midnights, never the noons between
    expect(by("thinned months").labels.some((l) => l?.startsWith("2026-01"))).toBe(true);
    expect(by("last label").labels.at(-1)).toBeNull(); // 560 px + half of ten characters is past 590
    expect(by("last label").labels.at(-2)).not.toBeNull();
    expect(by("first label").labels[0]).toBeNull(); // 0 px less half of ten characters is before -20
    expect(by("first label").labels.at(-1)).not.toBeNull();
  });

  it("never drops a tick, only its text, and keeps the first label", () => {
    for (const c of computed) {
      expect(c.labels.length).toBe(c.ticks.length);
      if (c.full[0] && !c.span && !c.name.startsWith("thinned")) expect(c.labels[0]).not.toBeNull(); // unless the edge cuts it
    }
  });

  it("writes a short form only for whole days", () => {
    expect(shortDateLabels([at(2026, 3, 1, 9)])).toBeNull();
    expect(shortDateLabels([at(2026, 3, 1), at(2026, 4, 1)])).toEqual(["2026-03", "04"]);
  });
});
