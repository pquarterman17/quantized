// The Pareto cumulative line's dash (F-930) through the real Statistics stage: the control and its tooltip, the saved sparse key
// (the .dwk round trip is `cleanDist2Extra`), the export field, the painter's stroke, the import seed, and the page's typed text
// sizes reaching the right axis the control row has no size field for (the Axis popup's size is the one text-size control, F-931).

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { cleanDist2Extra } from "../../lib/statDist2Extra";
import { paretoStatState } from "../../lib/originParetoState";
import { paretoSeries } from "../../lib/statPareto";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";
import { confirmExportDialog } from "./statExportDialogTestUtil";
import { drawPareto } from "./statRenderPareto";

vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const DS: Dataset = {
  id: "pp", name: "pp.csv",
  data: { time: [1, 2, 3, 4], values: [[3, 0], [9, 1], [5, 2], [1, 3]], labels: ["cost", "kind"], units: ["", ""], metadata: {}, cat_levels: { 1: ["bolt", "nut", "washer", "Other"] } },
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  useApp.setState({
    statMode: true, theme: "dark", accent: "violet", datasets: [DS], activeId: "pp", selection: null, yKeys: [0], xKey: null,
    seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: {}, history: [], future: [],
  });
});

describe("Pareto line dash control", () => {
  it("is solid by default, has a one-sentence tooltip, saves sparse and reaches the export", async () => {
    render(<StatStage />);
    await userEvent.click(screen.getByRole("radio", { name: "Pareto" }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "category" }), "kind");
    await userEvent.click(screen.getByRole("radio", { name: "Sum of" }));
    const dash = screen.getByRole("combobox", { name: "Pareto line dash" });
    const tip = dash.closest("span[title]")?.getAttribute("title") ?? "";
    expect(tip.length).toBeGreaterThan(15);
    expect(tip.match(/[.!?](\s|$)/g)?.length ?? 0).toBeLessThanOrEqual(1);
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();
    await userEvent.click(dash);
    await userEvent.click(screen.getByRole("option", { name: /^Dot$/ }));
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ paretoLineDash: "dotted" });
    await userEvent.click(screen.getByRole("button", { name: /Export/ }));
    await confirmExportDialog();
    await waitFor(() => expect(vi.mocked(exportStatplotFigure).mock.calls.length).toBe(1));
    expect(vi.mocked(exportStatplotFigure).mock.calls[0][0].dist3).toMatchObject({ type: "pareto", line_dash: "dotted" });
    await userEvent.click(screen.getByRole("combobox", { name: "Pareto line dash" }));
    await userEvent.click(screen.getByRole("option", { name: /^Solid$/ }));
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined(); // back at the default: nothing saved
  });
});

it("a saved value keeps only a well-formed, non-solid kind (the .dwk round trip)", () => {
  expect(cleanDist2Extra({ paretoLineDash: "dashdot" })).toEqual({ paretoLineDash: "dashdot" });
  expect(cleanDist2Extra({ paretoLineDash: "solid" })).toEqual({});
  expect(cleanDist2Extra({ paretoLineDash: "custom" })).toEqual({});
  expect(cleanDist2Extra({ paretoLineDash: 3 })).toEqual({});
});

it("an imported page's line dash seeds the saved options, and none leaves them as they were", () => {
  const curve = { book: "B", x: "A", y: "B", plotType: "pareto" } as never;
  const ds = { id: "d", name: "d", data: { time: [0], values: [[1]], labels: ["B"], units: [""], metadata: { origin_book: "B", origin_column_names: ["B"], origin_text_columns: { A: ["x"] } } } } as never;
  expect(paretoStatState(curve, ds, ["B"], { pareto_line_dash: "dotted" }).statPicks?.dist2Extra).toEqual({ paretoLineDash: "dotted" });
  expect(paretoStatState(curve, ds, ["B"], {}).statPicks?.dist2Extra).toBeUndefined();
});

function recorder() {
  const strokes: { dash: number[] }[] = [];
  const texts: { text: string; font: string }[] = [];
  const st: Record<string, unknown> = { dash: [] as number[] };
  const ctx = new Proxy(st, {
    get: (t, k: string) => {
      if (k === "measureText") return () => ({ width: 5 });
      if (k === "setLineDash") return (d: number[]) => { t.dash = d; };
      if (k === "stroke") return () => { strokes.push({ dash: t.dash as number[] }); };
      if (k === "fillText") return (text: string) => { texts.push({ text, font: String(t.font) }); };
      return k in t ? t[k] : () => {};
    },
    set: (t, k: string, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, strokes, texts };
}
const series = paretoSeries(["a", "a", "a", "b", "b", "c"], null);
const draw = { mode: "pareto" as const, series, rows: { labels: [], values: null }, leftOut: 0, table: false, valueLabel: "Count", groupLabel: "A" } as never;

describe("the painter", () => {
  it("strokes the cumulative line solid unless a dash is saved", () => {
    const rect = { x: 0, y: 0, w: 300, h: 200 };
    const plain = recorder();
    drawPareto(plain.ctx, rect, draw, "#fff", "#888");
    const dashed = recorder();
    drawPareto(dashed.ctx, rect, { ...(draw as object), lineDash: "dotted" } as never, "#fff", "#888");
    const lineOf = (r: ReturnType<typeof recorder>) => r.strokes.find((s) => s.dash.length > 0);
    expect(lineOf(plain)).toBeUndefined();
    expect(lineOf(dashed)?.dash.length).toBeGreaterThan(0);
  });

  it("draws the right axis ticks and title at the page's typed sizes", () => {
    const t = { tick: 22, title: 25, legend: 20, note: 18 };
    const r = recorder();
    drawPareto(r.ctx, { x: 0, y: 0, w: 300, h: 200, t } as never, draw, "#fff", "#888");
    for (const label of ["100%", "Cumulative %"]) {
      const hit = r.texts.find((x) => x.text === label);
      expect(hit?.font).toMatch(label === "100%" ? /22px/ : /25px/);
    }
  });
});
