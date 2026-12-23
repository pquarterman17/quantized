// A SIMS sheet drawn in the multi-panel modes (stack, facet grid, x-break): an element is drawn through its own measured points
// (lib/measuredRows); the rows between them are filled, not measured. The fetch answers as the server does.
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { created, plots } = await vi.hoisted(async () => {
  const { livePlots } = await import("../../test/plotRecorder");
  class NoopPath extends (globalThis as unknown as { Path2D: new () => object }).Path2D {
    moveTo() {}
    lineTo() {}
    addPath() {}
    rect() {}
    arc() {}
    closePath() {}
    bezierCurveTo() {}
  }
  (globalThis as { Path2D?: unknown }).Path2D = NoopPath;
  const mq = { matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} };
  window.matchMedia ??= (() => mq) as unknown as typeof window.matchMedia;
  const plots = livePlots<unknown>();
  return { plots, created: plots.live };
});
vi.mock("uplot", async (orig) => {
  const mod = await orig<{ default: typeof uPlotType }>();
  const Real = mod.default;
  class Spy extends Real {
    constructor(...a: ConstructorParameters<typeof uPlotType>) {
      super(...a);
      plots.add(this, this);
      const destroy = this.destroy; // uPlot sets its methods on the instance, so wrap it there
      this.destroy = () => {
        plots.drop(this);
        destroy.call(this);
      };
    }
  }
  return { ...mod, default: Spy };
});
// The server's answer for a long sheet: every third row (and its row map), flagged decimated. `corrupt` shifts a Y.

// The server's answer: every row, a blank cell as null (the real route's shape).
vi.mock("../../lib/plotdata", async (orig) => {
  const mod = await orig<typeof import("../../lib/plotdata")>();
  return {
    ...mod,
    fetchPlot: async (data: { time: number[]; values: number[][] }, _ly: boolean, _lx: boolean, channels: number[]) => ({
      data: [data.time, ...channels.map((c) => data.values.map((row) => (Number.isFinite(row[c]) ? row[c] : null)))],
      series: channels.map((c) => ({ label: `c${c}`, unit: "", axis: 0 })),
      xLabel: "x", xUnit: "",
    }),
  };
});

import type uPlot from "uplot";
import type uPlotType from "uplot";

import { loadToolPlugins } from "../../lib/axisExtrasHook";
import { FILLED_N, GRID, NY, sims } from "../../test/simsFixture";
import { useToasts } from "../../store/toasts";
import { useApp } from "../../store/useApp";
import MultiPanelStage from "./MultiPanelStage";

const panels = () => created as uPlot[];

beforeAll(() => loadToolPlugins());
beforeEach(() => {
  created.length = 0;
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  useApp.setState(useApp.getInitialState(), true);
  useToasts.setState({ toasts: [] });
});
afterEach(() => {
  [...panels()].forEach((u) => u.destroy()); // a copy: destroy() takes the plot out of the list
  cleanup();
  vi.unstubAllGlobals();
});

describe("a per-channel stack of a SIMS sheet", () => {
  it("draws each element through its own measured points: the rows only filled for it are joined across, never points", async () => {
    useApp.setState({ datasets: [sims()], activeId: "sims", yKeys: [0, 1], xKey: null, stackMode: true });
    render(<MultiPanelStage composition={null} />);
    await waitFor(() => expect(panels().length).toBe(2));
    const n = panels()[0].data; // panel 0 is N: [x, N]
    const drawn = GRID.flatMap((x, i) => (n[1][i] === null || n[1][i] === undefined ? [] : [{ x, y: n[1][i] }]));
    // the 7 measured values are drawn; the 5 rows only filled for N (and the 2 outside its range) are not points
    expect(drawn.map((p) => p.y)).toEqual(NY);
    for (const x of FILLED_N) expect(n[1][GRID.indexOf(x)] ?? null).toBeNull();
  });
});

describe("the shared X of a stack", () => {
  it("reaches every channel's own end points, not only the first panel's", async () => {
    // N is measured from 0.5 to 9, O from 0 to 10: O's first and last points used to be cut off.
    useApp.setState({ datasets: [sims()], activeId: "sims", yKeys: [0, 1], xKey: null, stackMode: true });
    render(<MultiPanelStage composition={null} />);
    await waitFor(() => {
      expect(panels()).toHaveLength(2);
      for (const u of panels()) {
        expect(u.scales.x.min!).toBeLessThanOrEqual(0);
        expect(u.scales.x.max!).toBeGreaterThanOrEqual(10);
      }
    });
  });
});
