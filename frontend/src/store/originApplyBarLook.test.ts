// An imported Origin column page opens in the author's fills, borders and patterns (wave 50), on the X-Y stage and on the Stat Stage's
// bar chart, through `applyOriginFigure`: the view, and the export request the view builds (`series_styles` / `series_looks`).

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { buildFigureSpecFromDocument } from "../lib/figureSpec";
import type { DataStruct, Dataset, OriginCurve } from "../lib/types";
import { liveWindowDocument } from "./liveWindowDocument";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

beforeAll(async () => {
  await loadOriginApplyLibs();
});

const book: DataStruct = {
  time: [1, 2, 3],
  values: [[10, 1], [20, 2], [30, 3]],
  labels: ["B", "C"],
  units: ["", ""],
  metadata: { origin_book: "Book1", x_column_name: "A", origin_column_names: ["B", "C"], column_designations: { A: "X", B: "Y", C: "Y" } },
};
const ds: Dataset = { id: "d1", name: "P:Book1", data: book };

const column = (y: string, look: Partial<OriginCurve>): OriginCurve => ({ book: "Book1", x: "A", y, plotType: "column", ...look });
const curves: OriginCurve[] = [
  column("B", { color: "#FFFFFF", barEdge: "#7F469B", barEdgeWidth: 0.5, barPattern: 3, barPatternWidth: 0.25 }),
  column("C", { color: "#C0C0C0", barEdge: "#000000", barEdgeWidth: 1 }),
];
const entry = (id: string, extra: Record<string, unknown>) => ({
  id, stem: "P", datasetId: "d1", siblingIds: ["d1"],
  figure: { name: id, x_from: 0, x_to: 4, x_log: false, y_from: 0, y_to: 40, y_log: false, n_curves: curves.length, annotations: [] as string[], curves, ...extra },
});

beforeEach(() => {
  useApp.setState({
    datasets: [ds], activeId: null, history: [], future: [], macroSteps: [],
    xKey: null, yKeys: null, hiddenChannels: [], errKeys: {}, statMarks: {},
    plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1",
    originFigures: [entry("xy", {}), entry("stat", { bar_layout: "grouped" })],
  });
});

describe("applyOriginFigure: the look of imported columns", () => {
  it("on the X-Y stage: purple hatching on white and a grey bar with a black border, in the view and in the export request", () => {
    useApp.getState().applyOriginFigure("xy");
    const s = useApp.getState();
    expect(s.seriesStyles[0]).toMatchObject({ bars: true, fillColor: "#FFFFFF", fillPattern: "forward", patternColor: "#7F469B", patternWidth: 0.25, edgeColor: "#7F469B", edgeWidth: 0.5, color: "#7F469B" });
    expect(s.seriesStyles[1]).toMatchObject({ bars: true, color: "#C0C0C0", edgeColor: "#000000", edgeWidth: 1 });
    expect(s.seriesStyles[1]?.fillColor).toBeUndefined();
    const win = s.plotWindows.find((w) => w.id === s.focusedWindowId)!;
    const spec = buildFigureSpecFromDocument(liveWindowDocument(s, win)!, ds, "P");
    expect(spec.series_styles?.[0]).toMatchObject({ bars: true, fill_color: "#FFFFFF", fill_pattern: "forward", pattern_color: "#7F469B", edge_color: "#7F469B" });
    expect(spec.series_styles?.[1]).toMatchObject({ bars: true, color: "#c0c0c0", edge_color: "#000000", edge_width: 1 });
  });

  it("on the Stat Stage's bar chart: each series' look is saved by its name on the bar marks", () => {
    useApp.getState().applyOriginFigure("stat");
    const s = useApp.getState();
    expect(s.statMode).toBe(true);
    expect(s.statPicks.mode).toBe("bar");
    expect(s.statMarks.bar?.seriesLooks).toEqual({
      B: { color: "#7F469B", fillColor: "#FFFFFF", fillAlpha: 1, fillPattern: "forward", patternColor: "#7F469B", patternWidth: 0.25, edgeColor: "#7F469B", edgeWidth: 0.5 },
      C: { color: "#C0C0C0", fillAlpha: 1, edgeColor: "#000000", edgeWidth: 1 },
    });
  });

  it("a page whose bars have no decoded look opens as it did (no looks on the marks)", () => {
    useApp.setState({ originFigures: [entry("plain", { bar_layout: "grouped", curves: [column("B", {}), column("C", {})] })] });
    useApp.getState().applyOriginFigure("plain");
    expect(useApp.getState().statMarks.bar?.seriesLooks).toBeUndefined();
  });
});
