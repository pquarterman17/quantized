// #1276 remainder: the plot title's and the legend's font on the statistics facet grids. The request the real
// stage builds carries `text_fonts` (points) for a box grid and a bar grid, equal to the wire fixture
// `tests/fixtures/wire/stat_facet_text_fonts.json` (Python half: `tests/test_stat_facet_text_fonts.py`, which draws
// every facet kind with matplotlib); the screen styles each panel's title and each canvas legend with the same fields.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportCategoricalFigure, exportStatplotFigure } from "../../lib/api/figures";
import type { DataStruct, Dataset } from "../../lib/types";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import { legendCtxFont, paintWithLegendFont } from "./statLegendFont";
import type { StatDrawData } from "./statRender";
import { drawHistogram } from "./statRenderHist";
import StatStagePlot from "./StatStagePlot";
import { useStatStage } from "./useStatStage";
import { FIGURE_FAMILY } from "../../lib/figureFont";

vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
  exportCategoricalFigure: vi.fn(),
}));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const here = dirname(fileURLToPath(import.meta.url));
const FIX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_facet_text_fonts.json"), "utf-8")) as {
  view: { titleFont: { size: number; bold?: boolean }; legendFont: { size: number; italic?: boolean } };
  text_fonts: Record<string, unknown>;
};
// site (S1/S2), grp (A/B), then two value columns
const rows = Array.from({ length: 16 }, (_, i) => [i % 2, Math.floor(i / 2) % 2, 1 + i * 0.6 + (i % 3), 2 + i * 0.4]);
const DS: Dataset = {
  id: "tf", name: "fonts.csv",
  data: {
    time: rows.map((_, i) => i), values: rows, labels: ["site", "grp", "a", "b"], units: ["", "", "", ""], metadata: {},
    cat_levels: { 0: ["S1", "S2"], 1: ["A", "B"] },
  } as DataStruct,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  vi.mocked(exportCategoricalFigure).mockResolvedValue(undefined);
  const init = useApp.getInitialState();
  useApp.setState({
    datasets: [DS], activeId: "tf", statMode: true, statPicks: {}, plotWindows: init.plotWindows,
    focusedWindowId: init.focusedWindowId, history: [], future: [],
    titleFont: FIX.view.titleFont, legendFont: FIX.view.legendFont,
  } as never);
});

function useWiredStage() {
  return useStatStage({
    active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null,
    onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks,
  });
}

async function facetted(mode: "box" | "bar") {
  const hook = renderHook(() => useWiredStage());
  const s = () => hook.result.current;
  act(() => {
    s().setMode(mode);
    s().setGroupCol(1);
    s().setValueCol(2);
    s().setFacetCol(0);
  });
  await waitFor(() => expect(s().drawFacets?.length).toBe(2));
  await act(async () => {
    await s().exportFigure("svg");
  });
}

describe("the request of a statistics facet grid carries the fonts", () => {
  it("a box grid", async () => {
    await facetted("box");
    const spec = vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0];
    expect(spec.facets).toHaveLength(2);
    expect(spec.text_fonts).toEqual(FIX.text_fonts);
  });

  it("a bar grid", async () => {
    await facetted("bar");
    const spec = vi.mocked(exportCategoricalFigure).mock.calls.at(-1)![0];
    expect(spec.facets).toHaveLength(2);
    expect(spec.text_fonts).toEqual(FIX.text_fonts);
  });

  it("a grid with no font set sends none", async () => {
    useApp.setState({ titleFont: undefined, legendFont: undefined } as never);
    await facetted("box");
    expect(vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0].text_fonts).toBeUndefined();
  });
});

describe("the screen draws the same fonts", () => {
  it("a facet panel's title takes the title font; without one it keeps the stylesheet's", () => {
    const facets = [{ label: "S1", draw: null }, { label: "S2", draw: null }] as never;
    const { rerender } = render(<StatStagePlot draw={null} drawFacets={facets} theme="dark" accent="violet" sel={null} right={0} titleFont={FIX.view.titleFont} />);
    const title = screen.getByText("S1");
    expect(title.style.fontSize).toBe("24px");
    expect(title.style.fontWeight).toBe("700");
    rerender(<StatStagePlot draw={null} drawFacets={facets} theme="dark" accent="violet" sel={null} right={0} />);
    expect(screen.getByText("S1").style.fontSize).toBe("10px");
  });

  it("a canvas legend row takes the legend font for one paint only", () => {
    expect(legendCtxFont()).toBe(`11px ${FIGURE_FAMILY}`);
    const fonts: string[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? () => ({ width: 10 }) : () => undefined),
      set: (t, k: string, v) => { t[k] = v; if (k === "font") fonts.push(String(v)); return true; },
    }) as unknown as CanvasRenderingContext2D;
    const d: Extract<StatDrawData, { mode: "histogram" }> = {
      mode: "histogram", edges: [0, 1, 2], counts: [1, 2], density: false, valueLabel: "v",
      series: [{ label: "A", counts: [1, 2] }, { label: "B", counts: [2, 1] }],
    };
    paintWithLegendFont(FIX.view.legendFont, () => drawHistogram(ctx, { x: 0, y: 0, w: 300, h: 200 }, d, "#fff", "#999"));
    expect(fonts).toContain(`italic 16px ${FIGURE_FAMILY}`);
    expect(legendCtxFont()).toBe(`11px ${FIGURE_FAMILY}`);
  });
});
