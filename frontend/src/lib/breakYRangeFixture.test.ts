// The shared Y range of an X-break plot, screen == export, pinned as a SHARED wire fixture
// (`tests/fixtures/wire/break_y_range.json`; the backend half is `tests/test_export_break_y_range.py`).
//
// THE RULE (`lib/breakYRange.ts`; the export's `calc/figure_break_range.py`): every panel of an x-break
// shares ONE y range. It covers the drawn series AND both ends of every drawn error bar, on every panel,
// so nothing is clipped; it is then padded as an unbroken plot's y is (`rangeNum`, or `rangeLog`'s decade
// snap on a log y). Hidden series, reference lines and the bar ends under the log floor are not counted.
//
// The screen half runs the REAL `renderBreakPanels` and reads each panel's settled y scale; the request half
// pins the exact Stage export request. Regenerate only after a DELIBERATE rule change:
//   BREAK_Y_RANGE_FIXTURE_WRITE=1 npx vitest run src/lib/breakYRangeFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const g = globalThis as { Path2D?: unknown };
  g.Path2D ??= class { moveTo() {} lineTo() {} rect() {} arc() {} closePath() {} addPath() {} bezierCurveTo() {} };
  const mq = { matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} };
  window.matchMedia ??= (() => mq) as unknown as typeof window.matchMedia;
});

import uPlot from "uplot";

import "./uplotPaths"; // provides uPlot's range helpers, as every canvas loads it

import { renderBreakPanels } from "../components/Stage/breakPanelRender";
import { breakPanelsOf } from "./composition";
import { sharedYDomain } from "./facetDomains";
import type { ErrorBinding } from "./errorRoles";
import { breakCompositionFromData } from "./facet";
import { createFigureDocument } from "./figureDocument";
import { buildFigureSpecFromDocument } from "./figureSpec";
import { defaultPlotView, type PlotView } from "./plotview";
import type { AxisScale, Dataset } from "./types";
import { useApp } from "../store/useApp";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "break_y_range.json");

// x = 0..4 and 20..24, broken at 4..20. Channels: 0 S1, 1 dS1 (S1's y error), 2 S2, 3 R (a log-y series).
const X = [0, 1, 2, 3, 4, 10, 20, 21, 22, 23, 24]; // x = 10 sits inside the elided 4..20 gap
const S1 = [1, 2.25, 3, 2.75, 5.5, 900, 3.5, 2, 4.25, 5, 4]; // the gap row (900) is drawn by neither side
const D_S1 = [0.5, 0.5, 4, 0.5, 0.5, 0.5, 0.5, 6, 0.5, 0.5, 0.5]; // row 2 reaches 3 - 4 = -1, row 7 reaches 2 + 6 = 8
const S2 = [100, 90, 80, 70, 60, 55, 50, 40, 30, 20, 10];
const R = [1000, 100, 10, 0, 50, 7, 5000, 20, 2, 300, 40]; // the 0 row is not drawable on a log y
const D_R = [1, 1, 9.99, 0, 1, 1, 4000, 1, 1.99, 1, 1]; // rows 2 and 8 would reach 0.01 (under the floor); row 6 reaches 9000
const dataset = (errors: ErrorBinding[] = [], reversed = false, blankS1At = -1): Dataset => {
  const rows = X.map((_v, r) => r);
  if (reversed) rows.reverse(); // a scan taken from high x to low
  return {
  id: "d1", name: "breaks", errorRoles: errors,
  data: {
    time: rows.map((r) => X[r]!), values: rows.map((r) => [r === blankS1At ? NaN : S1[r]!, D_S1[r]!, S2[r]!, R[r]!, D_R[r]!]),
    labels: ["S1", "dS1", "S2", "R", "dR"], units: ["", "", "", "", ""], metadata: {},
  },
  };
};
const BREAKS: [number, number][] = [[4, 20]];
const Y_ERR: ErrorBinding = { channel: 1, target: 0, axis: "y", side: "both" };
const R_ERR: ErrorBinding = { channel: 4, target: 3, axis: "y", side: "both" };

interface Case { name: string; view: Partial<PlotView>; errors: ErrorBinding[]; reversed?: boolean; blankS1At?: number }
const CASES: Case[] = [
  { name: "linear, no bars", view: { yKeys: [0] }, errors: [] },
  { name: "error bars reach past the data", view: { yKeys: [0] }, errors: [Y_ERR] },
  { name: "log y keeps its decade rounding", view: { yKeys: [3], yScale: "log" as AxisScale }, errors: [] },
  { name: "log y: bar ends under the floor are skipped, those past the data count", view: { yKeys: [3], yScale: "log" as AxisScale }, errors: [R_ERR] },
  { name: "x scanned from high to low", view: { yKeys: [0] }, errors: [Y_ERR], reversed: true },
  { name: "a panel's first row draws no point", view: { yKeys: [0] }, errors: [], blankS1At: 6 },
  { name: "a reference line outside the data counts for nothing", view: { yKeys: [0], refLines: [{ id: "r", axis: "y", value: 500 }] }, errors: [] },
  { name: "a hidden series counts for nothing", view: { yKeys: [0, 2], hiddenChannels: [2] }, errors: [] },
  { name: "a hidden series' bars count for nothing", view: { yKeys: [0, 2], hiddenChannels: [0] }, errors: [Y_ERR] },
];

const viewOf = (c: Case): PlotView => ({ ...defaultPlotView(), ...c.view });

function setup(c: Case): void {
  const view = viewOf(c);
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({
    datasets: [dataset(c.errors, c.reversed, c.blankS1At)], activeId: "d1", xKey: null, yKeys: view.yKeys, stackMode: false, history: [], future: [], excludedDisplay: "hide",
    plotWindows: [{
      id: "w1", kind: "plot", title: "", datasetId: "d1", geometry: { x: 0, y: 0, w: 480, h: 360 }, z: 0, winState: "normal",
      bg: "theme", linkGroup: null, pinned: false, view,
      document: createFigureDocument({ id: "fig-w1", name: "w1", datasetId: "d1", view, errors: c.errors }),
    }],
    focusedWindowId: "w1", yScale: view.yScale, hiddenChannels: view.hiddenChannels, refLines: view.refLines,
  });
  useApp.getState().breakAtGaps("d1", BREAKS);
}

/** The request the export sends for the same view: the document route (it carries the bars), plus the
 *  `x_breaks` override `figureSpec` emits for the broken view. */
function requestOf(c: Case) {
  const doc = createFigureDocument({ id: "w1", name: "Breaks", datasetId: "d1", view: viewOf(c), errors: c.errors });
  const spec = buildFigureSpecFromDocument(doc, dataset(c.errors, c.reversed, c.blankS1At), "brk", { fmt: "svg" });
  return { ...spec, overrides: { ...spec.overrides, x_breaks: BREAKS } };
}

let plots: uPlot[] = [];
afterEach(() => { plots.forEach((u) => u.destroy()); plots = []; });

type Lim = [number, number];
/** What the screen draws: the real break panels, built the way `useMultiPanelStage` builds them. */
async function screenOf(c: Case): Promise<Lim[]> {
  const view = viewOf(c);
  const panels = breakPanelsOf(breakCompositionFromData(dataset([], c.reversed, c.blankS1At).data, BREAKS, null, view.yKeys))!;
  const host = document.body.appendChild(document.createElement("div"));
  plots = renderBreakPanels(host, {
    panels, seriesLabels: {}, seriesStyles: {}, hiddenChannels: view.hiddenChannels, syncKey: `brk-${c.name}`,
    box: { w: 800, h: 300 }, yAuto: true, errors: { roles: c.errors, errKeys: {} },
    cell: { xScale: "linear", yScale: view.yScale, yLim: sharedYDomain(panels, view.hiddenChannels, view.yScale !== "linear"), tool: "zoom", onReadout: vi.fn() },
  });
  await new Promise((r) => setTimeout(r, 0)); // uPlot commits its scales async
  return plots.map((u) => [u.scales.y.min as number, u.scales.y.max as number]);
}

const round = (v: number): number => Math.round(v * 1e9) / 1e9;

async function make(c: Case) {
  setup(c);
  const limits = (await screenOf(c)).map((l) => l.map(round));
  return { name: c.name, request: requestOf(c), want: limits[0], panels: limits.length };
}

describe("the shared Y of an x-break plot, screen == export (shared wire fixture)", () => {
  it("every panel of the screen shares one range", async () => {
    for (const c of CASES) {
      setup(c);
      const lims = await screenOf(c);
      expect(lims.length).toBe(2);
      expect(lims[1]).toEqual(lims[0]);
      plots.forEach((u) => u.destroy());
      plots = [];
    }
  });

  it("matches the committed wire fixture", async () => {
    const cases = [];
    for (const c of CASES) { cases.push(await make(c)); plots.forEach((u) => u.destroy()); plots = []; }
    const now = JSON.parse(JSON.stringify({ cases }));
    if (process.env.BREAK_Y_RANGE_FIXTURE_WRITE === "1") writeFileSync(FIXTURE, JSON.stringify(now, null, 2) + "\n", "utf8");
    expect(now).toEqual(JSON.parse(readFileSync(FIXTURE, "utf8")));
  });
});
