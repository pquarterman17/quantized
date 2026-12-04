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

interface Case {
  name: string;
  columns: number[][];
  axes: number[];
  bars: boolean[];
  floats?: ("low" | "high")[];
  errors?: number[];
  horizontal?: boolean;
  stack?: boolean;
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
  const opts = buildOpts(payload, { width: 600, height: 400, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: vi.fn(), seriesStyles, errorSpans, ...over });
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

  it("a histogram brings none (it sizes itself)", async () => {
    const c = CASES[0];
    const u = await canvas(c, {}, [{ bars: true, hist: { begin: 0, end: 6, width: 1, closed: "left", lastBin: "full" } }]);
    expect(range(u, "y")[0]).toBeGreaterThan(0);
  });
});
