// Plan item 54 (P12-P15, P18, P19, P91): the axis line, tick look, opposite side and the grid's width and minor look,
// screen == export, as a SHARED wire fixture (`tests/fixtures/wire/axis_lines.json`): the validator's cases, what the
// canvas draws for each (in points) and the export request for a real view; `tests/test_axis_lines.py` asserts the same
// numbers from `calc/axis_lines.py` and from a real matplotlib draw of that request.
//
// Regenerate only after a DELIBERATE rule change:
//   AXIS_LINES_FIXTURE_WRITE=1 npx vitest run src/lib/axisLinesFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { loadAxisExtras } from "./axisExtrasHook";
import { cleanLines } from "./axisLines";
import { labelPlan } from "./axisLabelsDraw";
import { linesPlan, type TickExtent } from "./axisLinesDraw";
import { createFigureDocument } from "./figureDocument";
import { buildFigureSpecFromDocument } from "./figureSpec";
import { defaultPlotView } from "./plotview";
import { buildOpts } from "./uplotOpts";
import type { AxisFormat, Dataset } from "./types";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "axis_lines.json");
const PX_PER_PT = 96 / 72;

/** [lines as stored, AxisFormat.ticks, minor count] */
const CASES: [unknown, "in" | "out" | "both" | undefined, number][] = [
  [{ line: { width: 2, color: "#CC0000" }, major: { dir: "both", length: 8, width: 1.5 } }, undefined, 0],
  [{ major: { dir: "in", length: 6 }, minor: { dir: "out", length: 3, width: 0.5 } }, undefined, 4],
  [{ major: { dir: "none" } }, undefined, 0],
  [{ line: { show: false } }, undefined, 0],
  [{ line: { width: 1 }, opposite: { line: true, ticks: true, labels: true } }, undefined, 0],
  [{ major: { length: 5 } }, "in", 3], // the older Direction field still sets both kinds
  [{ line: { width: -1, color: "red" }, major: { dir: "up", length: 99 }, opposite: { line: "yes" } }, undefined, 0], // invalid: nothing left
  [{ minor: { length: 4 } }, undefined, 2],
];

/** [lines, rotate, axis index]: tick labels and special ticks (item 54, P21-P24, P30). */
const LABEL_CASES: [unknown, number | undefined, number][] = [
  [{ labels: { color: "#CC0000", bold: true } }, undefined, 0],
  [{ labels: { show: false } }, undefined, 1],
  [{ labels: { family: "DejaVu Serif" } }, 30, 0],
  [{}, 45, 1], // a Y axis' labels turn (uPlot cannot: drawn here)
  [{}, 45, 0], // an X axis' labels turn through uPlot's own: no plan
  [{ special: [{ at: 5, color: "#00AA00", length: 12, grid: { color: "#0000FF", width: 2, dash: "dashdot" } }, { at: 5, color: "#ff0000" }, { at: 7, length: 99 }, { at: "x" }] }, undefined, 0],
  [{ labels: { family: "Bad;Font", color: "red", show: "no" }, special: "x" }, undefined, 0], // invalid: nothing left
];

const pt = (t: TickExtent) => ({ on: t.on, outPt: t.out / PX_PER_PT, inPt: t.inn / PX_PER_PT, widthPt: t.width / PX_PER_PT });
const round = (v: number) => Math.round(v * 1e6) / 1e6;
const rounded = <T extends object>(o: T): T => JSON.parse(JSON.stringify(o, (_k, v) => (typeof v === "number" ? round(v) : v)));

const GRID = { major: true, minor: true, color: "#336699", dash: "dash", width: 1.5, minorColor: "#996633", minorWidth: 0.5, minorDash: "dashdot" } as const;

const ds = (): Dataset => ({ id: "d1", name: "A", data: { time: [0, 3, 6, 9], values: [[1], [2], [3], [4]], labels: ["S"], units: ["u"], metadata: {} } });
const XFMT: AxisFormat = {
  mode: "auto", digits: 2, minor: 4, custom: { at: [0, 3, 6, 9] }, grid: GRID,
  lines: {
    line: { width: 2, color: "#cc0000" }, major: { dir: "both", length: 8, width: 1.5 }, minor: { dir: "in", length: 4 },
    opposite: { line: true, ticks: true, labels: true },
    labels: { color: "#0033cc", bold: true },
    special: [{ at: 3, color: "#aa0000", length: 12, grid: { color: "#00aa00", width: 1, dash: "dashdot" } }],
  },
};
const YFMT: AxisFormat = { mode: "auto", digits: 2, ticks: "in", rotate: 45, lines: { line: { width: 1.5 }, major: { length: 6 }, opposite: { ticks: true }, labels: { color: "#334455" } } };

function request() {
  const view = { ...defaultPlotView(), xLim: [0, 9] as [number, number], xFmt: XFMT, yFmt: YFMT };
  return buildFigureSpecFromDocument(createFigureDocument({ id: "w1", name: "A", datasetId: "d1", view }), ds(), "lines", { fmt: "svg" });
}

/** What buildOpts gives the grid of an axis carrying `grid` (the canvas' numbers, as pt and px). */
function canvasGrid(grid: NonNullable<AxisFormat["grid"]>) {
  const payload = { data: [[0, 3, 6, 9], [1, 2, 3, 4]], series: [{ label: "y", unit: "", axis: 0 }], xLabel: "T", xUnit: "K" };
  const opts = buildOpts(payload as never, { width: 400, height: 300, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: () => {}, xFmt: { mode: "auto", digits: 2, minor: 4, grid } } as never);
  const g = (opts.axes as uPlot.Axis[])[0].grid;
  const minor = opts.plugins?.length ?? 0;
  return { major: { stroke: g?.stroke, widthPt: round((g?.width ?? 0) / PX_PER_PT), dash: g?.dash }, plugins: minor };
}

beforeAll(async () => {
  await loadAxisExtras();
});

const fresh = () => ({
  cases: CASES.map(([lines, ticks, minor]) => {
    const plan = linesPlan(lines, ticks, true);
    return {
      lines,
      ticks: ticks ?? null,
      minor,
      clean: cleanLines(lines) ?? null,
      canvas: plan && { show: plan.show ?? null, lineWidthPt: plan.lineWidth / PX_PER_PT, color: plan.color, major: pt(plan.major), minor: pt(plan.minor), opposite: plan.opposite },
    };
  }),
  grid: { grid: GRID, canvas: canvasGrid(GRID) },
  labels: LABEL_CASES.map(([lines, rotate, idx]) => ({
    lines, rotate: rotate ?? null, idx, clean: cleanLines(lines) ?? null,
    plan: labelPlan(lines, rotate, idx, false),
  })),
  request: request(),
});

describe("axis line, ticks and grid, screen == export (shared wire fixture)", () => {
  it("clean lines keep valid pieces and drop the rest, never repair", () => {
    expect(cleanLines({ line: { width: 2, color: "#CC0000" }, major: { dir: "both", length: 8 } })).toEqual({ line: { width: 2, color: "#cc0000" }, major: { dir: "both", length: 8 } });
    expect(cleanLines({ line: { width: 0 }, major: { dir: "up" }, minor: { length: 25 }, opposite: { line: 1 } })).toBeUndefined();
    expect(cleanLines({ major: { dir: "in", length: Number.NaN, width: 2 } })).toEqual({ major: { dir: "in", width: 2 } });
    expect(cleanLines("x")).toBeUndefined();
  });

  it("a width or colour shows the line; direction none draws no tick; both is symmetric", () => {
    expect(linesPlan({ line: { width: 2 } }, undefined, true)?.show).toBe(true);
    expect(linesPlan({ line: { show: false, width: 2 } }, undefined, true)?.show).toBe(false);
    expect(linesPlan({ major: { dir: "none" } }, undefined, true)?.major.on).toBe(false);
    const both = linesPlan({ major: { dir: "both", length: 6 } }, undefined, true)?.major;
    expect(both?.out).toBeCloseTo(both?.inn ?? -1);
    // unset lengths keep the canvas' old ones (10 px out, 6 px in, minor 3)
    expect(linesPlan({ line: { show: true } }, "both", true)?.major).toMatchObject({ out: 10, inn: 6 });
    expect(linesPlan({ line: { show: true } }, undefined, true)?.minor).toMatchObject({ out: 3, inn: 0 });
  });

  it("the export request carries the lines and the grid look under the same keys", () => {
    const r = request() as { x_fmt?: AxisFormat; y_fmt?: AxisFormat };
    expect(r.x_fmt?.lines).toEqual(XFMT.lines);
    expect(r.x_fmt?.grid).toEqual(GRID);
    expect(r.y_fmt?.lines).toEqual(YFMT.lines);
  });

  it("matches the committed wire fixture", () => {
    const now = rounded(JSON.parse(JSON.stringify(fresh())));
    if (process.env.AXIS_LINES_FIXTURE_WRITE === "1") writeFileSync(FIXTURE, JSON.stringify(now, null, 2) + "\n", "utf8");
    expect(now).toEqual(JSON.parse(readFileSync(FIXTURE, "utf8")));
  });
});
