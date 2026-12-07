// stat-plots3: the legend's and the title's font on a FLAT statistics figure and on the marginal plot's corner key
// (#1297 left both open). The request the real stage builds carries `text_fonts` (points) equal to the wire fixture
// `tests/fixtures/wire/stat_facet_text_fonts.json` (Python half: `tests/test_stat_plots3.py`, which draws the flat
// figures with matplotlib and reads the fonts back); the flat canvas paints its legends with the same fields, and the
// corner key takes the size, weight and style, its rows spaced to the size. A lone histogram's count-axis break is
// driven through the same real stage.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, render, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsHistogram } from "../../lib/api";
import { exportStatplotFigure } from "../../lib/api/figures";
import type { DataStruct, Dataset } from "../../lib/types";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import { keyCtxFont, paintWithLegendFont } from "./statLegendFont";
import { drawMarginalKey } from "./statRenderMarginalKey";
import StatStagePlot from "./StatStagePlot";
import { useStatStage } from "./useStatStage";
import { FIGURE_FAMILY } from "../../lib/figureFont";

vi.mock("../../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api")>()), statsHistogram: vi.fn() }));
vi.mock("../../lib/api/figures", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api/figures")>()), exportStatplotFigure: vi.fn() }));
const { seen } = vi.hoisted(() => ({ seen: [] as string[] }));
vi.mock("./statRender", async (importOriginal) => {
  const real = await importOriginal<typeof import("./statRender")>();
  const font = await import("./statLegendFont");
  return { ...real, draw: () => void seen.push(font.legendCtxFont()) }; // what a legend row would set, read during the canvas' own paint
});

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
const here = dirname(fileURLToPath(import.meta.url));
const FIX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_facet_text_fonts.json"), "utf-8")) as {
  view: { titleFont: { size: number; bold?: boolean }; legendFont: { size: number; italic?: boolean } };
  text_fonts: Record<string, unknown>;
};
const rows = Array.from({ length: 12 }, (_, i) => [i % 2, 1 + i * 0.6 + (i % 3)]);
const DS: Dataset = {
  id: "ff", name: "flat.csv",
  data: { time: rows.map((_, i) => i), values: rows, labels: ["grp", "v"], units: ["", ""], metadata: {}, cat_levels: { 0: ["A", "B"] } } as DataStruct,
};

beforeEach(() => {
  vi.resetAllMocks();
  seen.length = 0;
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  const init = useApp.getInitialState();
  useApp.setState({
    datasets: [DS], activeId: "ff", statMode: true, statPicks: {}, plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId,
    history: [], future: [], titleFont: FIX.view.titleFont, legendFont: FIX.view.legendFont,
  } as never);
});

function useWiredStage(yBreaks: readonly (readonly [number, number])[] | null = null) {
  return useStatStage({
    active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null,
    onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks, yBreaks,
  });
}
async function flat(mode: "box" | "histogram", yBreaks: readonly (readonly [number, number])[] | null = null, fit: string | null = null) {
  if (mode === "histogram") {
    vi.mocked(statsHistogram).mockResolvedValue({
      edges: [0, 2, 4, 6, 8], counts: [3, 5, 2, 1], density: !!fit, centers: [1, 3, 5, 7],
      ...(fit ? { fit: { x: [0, 8], pdf: [0.1, 0.1], dist: fit } } : {}),
    } as never);
  }
  const hook = renderHook(() => useWiredStage(yBreaks));
  act(() => {
    hook.result.current.setMode(mode);
    hook.result.current.setValueCol(1);
    if (mode === "box") hook.result.current.setGroupCol(0);
    if (fit) hook.result.current.setFit(fit);
  });
  await waitFor(() => expect(hook.result.current.draw?.mode).toBe(mode));
  await act(async () => {
    await hook.result.current.exportFigure("svg");
  });
  return vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0];
}

describe("a flat figure's request", () => {
  it("carries the fonts the wire fixture names", async () => {
    expect((await flat("box")).text_fonts).toEqual(FIX.text_fonts);
    expect((await flat("histogram")).text_fonts).toEqual(FIX.text_fonts);
  });
  it("carries none when no font is set", async () => {
    useApp.setState({ titleFont: undefined, legendFont: undefined } as never);
    expect((await flat("box")).text_fonts).toBeUndefined();
  });
});

describe("the flat canvas", () => {
  const box = { mode: "box" as const, boxes: [], valueLabel: "v", groupLabel: "g" };
  it("paints with the legend font, and a plot with none keeps the painters' own", () => {
    render(<StatStagePlot draw={box} drawFacets={null} theme="dark" accent="violet" sel={null} right={0} legendFont={FIX.view.legendFont} />);
    expect(seen.at(-1)).toBe(`italic 16px ${FIGURE_FAMILY}`);
    render(<StatStagePlot draw={box} drawFacets={null} theme="dark" accent="violet" sel={null} right={0} />);
    expect(seen.at(-1)).toBe(`11px ${FIGURE_FAMILY}`);
  });
});

describe("the marginal corner key", () => {
  const rec = () => {
    const fonts: string[] = [];
    const ys: number[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? () => ({ width: 5 }) : k === "fillText" ? (_s: string, _x: number, y: number) => ys.push(y) : () => undefined),
      set: (t, k: string, v) => { t[k] = v; if (k === "font") fonts.push(String(v)); return true; },
    }) as unknown as CanvasRenderingContext2D;
    return { ctx, fonts, ys };
  };
  const key = { groups: { ids: [0, 1], labels: ["a", "b"], more: 0 } };
  const cell = { x: 0, y: 0, w: 120, h: 160 };

  it("keeps its own 9 px and 11 px rows with no font set", () => {
    expect(keyCtxFont()).toEqual({ font: `9px ${FIGURE_FAMILY}`, row: 11, scale: 1 });
    const r = rec();
    drawMarginalKey(r.ctx, cell, key, () => "#888", "#000", "#666");
    expect(r.fonts[0]).toBe(`9px ${FIGURE_FAMILY}`);
    expect(r.ys[1] - r.ys[0]).toBe(11);
  });

  it("takes the legend font's size, weight and style, and spaces its rows to the size", () => {
    const r = rec();
    paintWithLegendFont({ size: 20, bold: true }, () => drawMarginalKey(r.ctx, cell, key, () => "#888", "#000", "#666"));
    expect(r.fonts[0]).toBe(`bold 20px ${FIGURE_FAMILY}`);
    expect(r.ys[1] - r.ys[0]).toBe(25); // 1.25 x the size
    expect(keyCtxFont().row).toBe(11); // one paint only
  });
});

describe("a lone histogram's count-axis break, through the real stage", () => {
  const BREAKS: [number, number][] = [[2.5, 4.5]];
  it("posts the break (overlaid form) with no fit, and none with a fit", async () => {
    const spec = await flat("histogram", BREAKS);
    expect(spec.dist3).toMatchObject({ type: "stack", stack: false, breaks: BREAKS });
    expect(spec.fit ?? null).toBeNull();
    const fitted = await flat("histogram", BREAKS, "norm");
    expect(fitted.dist3).toBeUndefined();
  });
  it("posts nothing without a saved break", async () => {
    expect((await flat("histogram")).dist3).toBeUndefined();
  });
});
