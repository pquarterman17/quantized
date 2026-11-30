// Acceptance pass 22, W2: a Bar with two value columns drew a legend in the export and none on screen. Both now follow
// the plot's own legend setting (`PlotView.showLegend`): drawn only when it is on and the bar has more than one series
// (`tests/fixtures/wire/stat_bar_legend.json`; Python half `tests/test_stat_bar_legend.py`). The screen half draws the
// real bar painter through the real StatStagePlot; the export half is the request the real stage builds.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { render, renderHook, act, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportCategoricalFigure } from "../../lib/api/figures";
import type { DataStruct, Dataset } from "../../lib/types";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import { drawBar } from "./statRenderBar";
import { drawLegendKey, legendRowPitch, paintWithLegendFont } from "./statLegendFont";
import StatStagePlot from "./StatStagePlot";
import { useStatStage } from "./useStatStage";
import type { StatDrawData } from "./statRender";

vi.mock("../../lib/api/figures", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api/figures")>()), exportCategoricalFigure: vi.fn() }));
const { painted } = vi.hoisted(() => ({ painted: [] as unknown[] }));
vi.mock("./statRender", async (importOriginal) => {
  const real = await importOriginal<typeof import("./statRender")>();
  return { ...real, draw: (_c: unknown, _h: unknown, d: unknown) => void painted.push(d) };
});

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
const here = dirname(fileURLToPath(import.meta.url));
const FIX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_bar_legend.json"), "utf-8")) as {
  cases: { name: string; series: string[]; showLegend: boolean; drawn: boolean }[];
};
const barDraw = (series: string[]): Extract<StatDrawData, { mode: "bar" }> => ({
  mode: "bar", valueLabel: "v", groupLabel: "g", stacked: false,
  data: { seriesLabels: series, groups: ["g1", "g2"].map((label) => ({ label, series: series.map((_s, k) => ({ mean: 1 + k, sem: 0.1, n: 4 })) })) },
});

describe("the screen's bar legend follows the wire fixture", () => {
  beforeEach(() => {
    painted.length = 0;
    vi.stubGlobal("ResizeObserver", MockResizeObserver);
  });
  for (const c of FIX.cases) {
    it(c.name, () => {
      render(<StatStagePlot draw={barDraw(c.series)} drawFacets={null} theme="dark" accent="violet" sel={null} right={0} showLegend={c.showLegend} />);
      expect((painted.at(-1) as { showLegend?: boolean }).showLegend).toBe(c.showLegend);
      const texts: string[] = [];
      const ctx = new Proxy({} as Record<string, unknown>, {
        get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? () => ({ width: 40 }) : k === "fillText" ? (s: string) => texts.push(s) : () => undefined),
        set: (t, k: string, v) => { t[k] = v; return true; },
      }) as unknown as CanvasRenderingContext2D;
      drawBar(ctx, { x: 0, y: 0, w: 400, h: 300 }, { ...barDraw(c.series), showLegend: c.showLegend }, "#000", "#666");
      for (const name of c.series) expect(texts.includes(name), name).toBe(c.drawn);
    });
  }

  it("a facet grid draws it on the first panel only, as the export does", () => {
    const facets = ["a", "b"].map((label) => ({ label, draw: barDraw(["alpha_ser", "beta_ser"]) }));
    render(<StatStagePlot draw={null} drawFacets={facets} theme="dark" accent="violet" sel={null} right={0} showLegend />);
    expect(painted.map((d) => (d as { showLegend?: boolean }).showLegend)).toEqual([true, false]);
  });
});

describe("the legend rows follow the legend font", () => {
  it("are 16 px apart by default and 1.25 x the size once the font is bigger", () => {
    expect(legendRowPitch()).toBe(16);
    paintWithLegendFont({ size: 24 }, () => expect(legendRowPitch()).toBe(30));
  });
});

describe("a big legend (pass 22, C1) neither overlaps nor leaves the plot", () => {
  it("spaces the rows by the font size and keeps a wide key inside the frame", () => {
    const ys: number[] = [];
    const xs: number[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? (s: string) => ({ width: 20 * s.length }) : k === "fillRect" ? (x: number) => xs.push(x) : k === "fillText" ? (_s: string, _x: number, y: number) => ys.push(y) : () => undefined),
      set: (t, k: string, v) => { t[k] = v; return true; },
    }) as unknown as CanvasRenderingContext2D;
    const rect = { x: 50, y: 0, w: 400, h: 300 };
    const rowsIn = ["grp = ctl", "grp = low", "grp = high"].map((label) => ({ label, color: "#888" }));
    paintWithLegendFont({ size: 24, bold: true, italic: true }, () => drawLegendKey(ctx, rect, rowsIn, "#000"));
    expect(ys[1] - ys[0]).toBeGreaterThanOrEqual(30); // 1.25 x 24 px
    expect(ys[2] - ys[1]).toBeGreaterThanOrEqual(30);
    expect(xs[0]).toBeGreaterThanOrEqual(rect.x);
    expect(xs[0] + 10 + 6 + 200).toBeLessThanOrEqual(rect.x + rect.w); // label ends inside the frame
    xs.length = 0;
    drawLegendKey(ctx, rect, rowsIn.map((r) => ({ ...r, label: "a" })), "#000"); // short labels keep the painters' own place
    expect(xs[0]).toBe(rect.x + rect.w - 120);
  });
});

const rows = Array.from({ length: 8 }, (_, i) => [1 + i, 2 + i * 0.5, i % 2]);
const DS: Dataset = {
  id: "bl", name: "bar2.csv",
  data: { time: rows.map((_, i) => i), values: rows, labels: ["m1", "m2", "g"], units: ["", "", ""], metadata: {}, cat_levels: { 2: ["A", "B"] } } as DataStruct,
};

const Y_KEYS = [0, 1]; // hoisted: a fresh array per render would re-trigger the hook's compute forever

describe("the bar export carries the plot's legend setting", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(exportCategoricalFigure).mockResolvedValue(undefined);
    const init = useApp.getInitialState();
    useApp.setState({ datasets: [DS], activeId: "bl", statMode: true, statPicks: {}, plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId, history: [], future: [] } as never);
  });
  for (const showLegend of [true, false]) {
    it(`legend ${showLegend ? "on sends nothing (the default)" : "off sends show_legend false"}`, async () => {
      useApp.setState({ showLegend } as never);
      const hook = renderHook(() => useStatStage({ active: useActiveDataset(), yKeys: Y_KEYS, xKey: null, seriesOrder: null, seed: null, onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks }));
      act(() => { hook.result.current.setMode("bar"); hook.result.current.setGroupCol(2); });
      await waitFor(() => expect(hook.result.current.draw?.mode).toBe("bar"));
      expect(hook.result.current.draw).toMatchObject({ data: { seriesLabels: ["m1", "m2"] } });
      await act(async () => { await hook.result.current.exportFigure("svg"); });
      const spec = vi.mocked(exportCategoricalFigure).mock.calls.at(-1)![0];
      expect(spec.series).toEqual(["m1", "m2"]);
      expect(spec.show_legend).toBe(showLegend ? undefined : false);
    });
  }
});
