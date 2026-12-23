// The shared Y of an x-break, driven through the real MultiPanelStage (store -> composition -> panels): one range
// for every panel, covering the error bars and padded as an unbroken plot's y is (`lib/breakYRange.ts`; the export's
// twin and the wire fixture are `tests/fixtures/wire/break_y_range.json`). Real uPlot supplies `rangeNum`; jsdom
// lacks `matchMedia` and `Path2D`, stubbed before the import.
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const g = globalThis as { Path2D?: unknown };
  g.Path2D ??= class { moveTo() {} lineTo() {} rect() {} arc() {} closePath() {} addPath() {} bezierCurveTo() {} };
  const mq = { matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} };
  window.matchMedia ??= (() => mq) as unknown as typeof window.matchMedia;
});

const { calls } = vi.hoisted(() => ({ calls: [] as { yLim?: [number, number] | null }[] }));
vi.mock("../../lib/uplotOpts", async (orig) => {
  const m = await orig<typeof import("../../lib/uplotOpts")>();
  return {
    ...m,
    buildOpts: (payload: Parameters<typeof m.buildOpts>[0], args: Parameters<typeof m.buildOpts>[1]) => {
      calls.push({ yLim: args.yLim });
      return m.buildOpts(payload, args);
    },
  };
});

import "../../lib/uplotPaths"; // provides uPlot's range helpers, as every canvas loads it

import { createFigureDocument } from "../../lib/figureDocument";
import { defaultPlotView } from "../../lib/plotview";
import type { ErrorBinding } from "../../lib/errorRoles";
import { useActiveDataset, useApp } from "../../store/useApp";
import RealMultiPanelStage from "./MultiPanelStage";
import { useEffectiveComposition } from "./useEffectiveComposition";

function MultiPanelStage() {
  const active = useActiveDataset();
  return <RealMultiPanelStage composition={useEffectiveComposition(active)} />;
}

// x 0..4 | 20..24 broken at 5..19; channel 0 = A (1..5.5 with a 0.5 .. 2.25 sweep), 1 = dA (its y error).
const X = [0, 1, 2, 3, 4, 20, 21, 22, 23, 24];
const A = [1, 2.25, 3, 2.75, 5.5, 3.5, 2, 4.25, 5, 4];
const D_A = [0, 0, 0, 0, 0, 0, 3, 0, 0, 0]; // row 6 (x = 21) reaches 2 - 3 = -1 and 2 + 3 = 5
const ROLES: ErrorBinding[] = [{ channel: 1, target: 0, axis: "y", side: "both" }];

function open(reversed: boolean, errors: boolean): void {
  const rows = X.map((_x, r) => r);
  if (reversed) rows.reverse();
  const view = { ...defaultPlotView(), yKeys: [0] };
  useApp.setState({
    datasets: [{
      id: "d1", name: "ds1", errorRoles: errors ? ROLES : [],
      data: { time: rows.map((r) => X[r]), values: rows.map((r) => [A[r], D_A[r]]), labels: ["A", "dA"], units: ["", ""], metadata: {} },
    }],
    activeId: "d1", xKey: null, yKeys: [0], y2Keys: null, seriesOrder: null, hiddenChannels: [], stackMode: false,
    composition: null, facetKey: null, groupKey: null, seriesStyles: {}, seriesLabels: {}, polarMode: false, statMode: false,
    plotWindows: [{
      id: "w1", kind: "plot", title: "", datasetId: "d1", geometry: { x: 0, y: 0, w: 480, h: 360 }, z: 0, winState: "normal",
      bg: "theme", linkGroup: null, pinned: false, view,
      document: createFigureDocument({ id: "fig-w1", name: "w1", datasetId: "d1", view, axisBreaks: { x: [[5, 19]] }, errors: errors ? ROLES : [] }),
    }],
    focusedWindowId: "w1",
  });
}

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal("ResizeObserver", class { observe(): void {} disconnect(): void {} });
});
afterEach(() => {
  cleanup(); // unmount while the stubs still stand: a late lazy chunk re-renders what is mounted
  vi.unstubAllGlobals();
  useApp.setState({ plotWindows: [], focusedWindowId: null, composition: null });
});

async function panelLimits(): Promise<[number, number][]> {
  render(<MultiPanelStage />);
  // The last pair: a rebuild (an on-demand plot part landing) builds both panels again, so the total depends on timing.
  await waitFor(() => expect(calls.length).toBeGreaterThanOrEqual(2));
  return calls.slice(-2).map((c) => c.yLim as [number, number]);
}

describe("MultiPanelStage: the shared Y of an axis break", () => {
  it("an ascending x takes uPlot's own padding on every panel (1..5.5 reads 0.5..6)", async () => {
    open(false, false);
    const [a, b] = await panelLimits();
    expect(a[0]).toBeCloseTo(0.5, 12);
    expect(a[1]).toBeCloseTo(6, 12);
    expect(b).toEqual(a);
  });

  it("covers the error bars of the second panel on the first panel too", async () => {
    open(false, true);
    const [a, b] = await panelLimits();
    // Data 1..5.5, bars -1..5: the extent -1..5.5, padded by 10 % (0.65) to -1.65..6.15 and snapped out to a tenth: -1.7..6.2.
    expect(a[0]).toBeCloseTo(-1.7, 12);
    expect(a[1]).toBeCloseTo(6.2, 12);
    expect(b).toEqual(a);
  });

  it("an x scanned from high to low takes the unbroken plot's 10 % scan pad (0.55..5.95)", async () => {
    open(true, false);
    const [a, b] = await panelLimits();
    expect(a[0]).toBeCloseTo(0.55, 12);
    expect(a[1]).toBeCloseTo(5.95, 12);
    expect(b).toEqual(a);
  });
});
