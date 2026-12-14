// Zero in view for bars, screen == export (wave 52). `tests/fixtures/wire/bar_zero.json` states the Y range an automatic axis must have;
// the backend half is `tests/test_export_bar_zero.py`. A bar stands on zero, so a range that begins at the lowest value shows wrong lengths:
// a bar curve brings zero into its own Y axis, unpadded below when every value is positive and above when every one is negative.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const w = window as unknown as Record<string, unknown>;
  w.matchMedia ??= (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  const g = globalThis as unknown as Record<string, unknown>;
  g.Path2D ??= class { moveTo() {} lineTo() {} rect() {} arc() {} closePath() {} bezierCurveTo() {} addPath() {} };
});

import uPlot from "uplot";

import "./uplotPaths"; // provides uPlot's range helpers, as every canvas loads it

import type { PlotPayload } from "./plotdata";
import type { SeriesStyle } from "./seriesStyleTypes";
import { buildOpts } from "./uplotOpts";
import { loadMarks } from "./marksLoader";
import { zeroInView } from "./uplotBarReach";
import { zeroOffAxes } from "./barZeroOff";

interface Case {
  name: string;
  columns: number[][];
  axes: number[];
  bars: boolean[];
  floats?: ("low" | "high")[];
  errors?: number[];
  horizontal?: boolean;
  stack?: boolean;
  off?: number[]; // the Y axes (0 = Y1, 1 = Y2) whose format says `includeZero: false`
  expect: Record<string, [number, number]>;
  canvas?: Record<string, [number, number]>;
}
const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/bar_zero.json"), "utf8")) as { rule: [number[], boolean][]; cases: Case[] };
const CASES = FIX.cases;

beforeAll(loadMarks);

const live: uPlot[] = [];
afterEach(() => { for (const u of live.splice(0)) u.destroy(); });

async function canvas(c: Case, over: Partial<Parameters<typeof buildOpts>[1]> = {}, styles?: SeriesStyle[]): Promise<uPlot> {
  const payload = {
    data: [[1, 2, 3, 4, 5], ...c.columns], xLabel: "x", xUnit: "",
    series: c.columns.map((_, i) => ({ label: `S${i}`, unit: "", axis: c.axes[i] })),
  } as unknown as PlotPayload;
  const seriesStyles = styles ?? c.bars.map((b, i): SeriesStyle => (b ? { bars: c.horizontal ? "horizontal" : true, ...(c.floats ? { float: c.floats[i] } : {}), ...(c.stack ? { stack: true } : {}) } : {}));
  const errorSpans = c.errors ? new Map(c.errors.map((i) => [i + 1, [{ axis: "y" as const, plus: [1, 1, 1, 1, 1], minus: [1, 1, 1, 1, 1] }]])) : undefined;
  const off = (a: number) => (c.off?.includes(a) ? { mode: "auto" as const, digits: 2, includeZero: false as const } : undefined);
  const opts = buildOpts(payload, { width: 600, height: 400, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: vi.fn(), seriesStyles, errorSpans, yFmt: off(0), y2Fmt: off(1), ...over });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const u = new uPlot(opts, payload.data as uPlot.AlignedData, host);
  live.push(u);
  await new Promise((r) => setTimeout(r, 0));
  return u;
}
const range = (u: uPlot, key: string): [number, number] => [u.scales[key].min as number, u.scales[key].max as number];

describe("the rule", () => {
  it("is the export's: both signs, or the smallest |value| under 5/6 of the largest", () => {
    for (const [values, want] of FIX.rule) expect(zeroInView(values), values.join(",")).toBe(want);
    expect(zeroInView([])).toBe(false);
    expect(zeroInView(Array.from({ length: 400_000 }, (_, i) => 1 + i))).toBe(true); // a long column does not overflow the stack
  });
});

describe("a bar curve brings zero into an automatic range, as the export draws it", () => {
  for (const c of CASES) {
    it(c.name, async () => {
      const u = await canvas(c);
      for (const [key, want] of Object.entries(c.canvas ?? c.expect)) {
        const got = range(u, key === "value" ? "y" : key);
        expect(got[0], `${key} low`).toBeCloseTo(want[0], 6);
        expect(got[1], `${key} high`).toBeCloseTo(want[1], 6);
      }
    });
  }

  it("a typed limit stays; a log axis brings no zero", async () => {
    const c = CASES[0];
    const typed = await canvas(c, { yLim: [2, 4] });
    expect(range(typed, "y")).toEqual([2, 4]);
    const log = await canvas(c, { yScale: "log" });
    expect(range(log, "y")[0]).toBeGreaterThan(0);
  });

  it("Include zero is on unless the axis format says false, and is each axis' own", () => {
    const off = { mode: "auto" as const, digits: 2, includeZero: false as const };
    expect(zeroOffAxes(undefined, undefined)).toBeUndefined();
    expect(zeroOffAxes({ mode: "auto", digits: 2 }, null)).toBeUndefined();
    expect([...zeroOffAxes(off, undefined)!]).toEqual([0]);
    expect([...zeroOffAxes(undefined, off)!]).toEqual([1]);
    expect([...zeroOffAxes(undefined, undefined, [{ n: 3, fmt: off } as never])!]).toEqual([2]);
  });

  it("9.9 to 10.4 reads from zero by default, tight with Include zero off, on screen as in the export", async () => {
    const c: Case = { name: "close", columns: [[9.9, 10.4, 10.1, 10.2, 10.3]], axes: [0], bars: [true], expect: {} };
    expect(range(await canvas(c), "y")).toEqual([0, 12]);
    const tight = range(await canvas({ ...c, off: [0] }), "y");
    expect(tight[0]).toBeGreaterThan(9);
  });

  it("a histogram brings none (it sizes itself)", async () => {
    const c = CASES[0];
    const u = await canvas(c, {}, [{ bars: true, hist: { begin: 0, end: 6, width: 1, closed: "left", lastBin: "full" } }]);
    expect(range(u, "y")[0]).toBeGreaterThan(0);
  });
});
