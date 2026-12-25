// The log top axis (item 54): the SAME tick positions and labels as the export (tests/fixtures/wire/axis_top_own.json, also read by tests/test_axis_top_own.py).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { TopAxis } from "./axisFormat";
import { sanitizeAxisExtras } from "./axisFormatRead";
import { topRangeProblem, topTicks } from "./axisTop";
import { logLabel, logRanked } from "./axisTopLog";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/axis_top_own.json");
const CASES = (JSON.parse(readFileSync(FIXTURE, "utf8")) as { cases: { name: string; top: TopAxis; range: [number, number]; ticks: { pos: number; label: string }[] }[] }).cases;

describe("a log top axis", () => {
  it.each(CASES)("$name", ({ top, range, ticks }) => {
    const got = topTicks(top, range[0], range[1]);
    expect(got.map((t) => t.label)).toEqual(ticks.map((t) => t.label));
    got.forEach((t, i) => expect(t.pos).toBeCloseTo(ticks[i].pos, 6));
  });

  it("words and ranks like the export", () => {
    expect([1, 2.5, 100000, 1e6, 2.5e-6, 0.0001, 0.00001].map(logLabel)).toEqual(["1", "2.5", "100000", "1e6", "2.5e-6", "0.0001", "1e-5"]);
    expect([...logRanked(1, 100, 2).keys()].sort((a, b) => a - b)).toEqual([1, 2, 5, 10, 20, 50, 100]);
    expect(logRanked(0, 100, 3).size).toBe(0);
  });

  it("is kept by the sanitizer and refused over values at or below zero", () => {
    expect(sanitizeAxisExtras({ mode: "auto", digits: 2, top: { kind: "linear", factor: 1, log: true } }).top).toMatchObject({ log: true });
    expect(sanitizeAxisExtras({ mode: "auto", digits: 2, top: { kind: "linear", factor: 1 } }).top).not.toHaveProperty("log");
    expect(topRangeProblem({ kind: "linear", factor: 1, shift: -5, log: true }, 0, 5)).toMatch(/above 0/);
    expect(topRangeProblem({ kind: "linear", factor: 1, log: true }, 1, 5)).toBeNull();
  });
});
