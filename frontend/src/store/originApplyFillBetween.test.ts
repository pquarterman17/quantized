// An imported Origin line filled BETWEEN itself and a later plot of its layer (F-950): the curve's decoded `fillBetween`
// becomes the series' `fill: {vs, above, below, alpha}` through `applyOriginFigure`, and the export request carries it.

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
  time: [1, 2, 3, 4],
  values: [[1, 0, -1], [2, 1, -1], [1, 2, -1], [0, 3, -1]],
  labels: ["B", "C", "D"],
  units: ["", "", ""],
  metadata: { origin_book: "Book1", x_column_name: "A", origin_column_names: ["B", "C", "D"], column_designations: { A: "X", B: "Y", C: "Y", D: "Y" } },
};
const ds: Dataset = { id: "d1", name: "P:Book1", data: book };
const FB = { above: "#00FF00", below: "#FF0000", alpha: 0.5 };
const line = (y: string, extra: Partial<OriginCurve> = {}): OriginCurve => ({ book: "Book1", x: "A", y, style: "line", ...extra });

const open = (curves: OriginCurve[], extra: Record<string, unknown> = {}) => {
  useApp.setState({
    originFigures: [{
      id: "g", stem: "P", datasetId: "d1", siblingIds: ["d1"],
      figure: { name: "g", x_from: 0, x_to: 5, x_log: false, y_from: -2, y_to: 4, y_log: false, n_curves: curves.length, annotations: [] as string[], curves, ...extra },
    }],
  });
  useApp.getState().applyOriginFigure("g");
  return useApp.getState().seriesStyles;
};

beforeEach(() => {
  useApp.setState({
    datasets: [ds], activeId: null, history: [], future: [], macroSteps: [],
    xKey: null, yKeys: null, hiddenChannels: [], errKeys: {}, statMarks: {},
    plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1", originFigures: [],
  });
});

describe("applyOriginFigure: a fill between two plots", () => {
  it("offset 0 or 1 fills to the NEXT plot, offset k to the kth after it", () => {
    expect(open([line("B", { fillBetween: { ...FB, offset: 0 } }), line("C"), line("D")])[0]?.fill).toEqual({ vs: 1, above: "#00FF0080", below: "#FF000080" }); // alpha 0.5 -> 0x80
    expect(open([line("B", { fillBetween: { ...FB, offset: 1 } }), line("C"), line("D")])[0]?.fill).toMatchObject({ vs: 1 });
    expect(open([line("B", { fillBetween: { ...FB, offset: 2 } }), line("C"), line("D")])[0]?.fill).toMatchObject({ vs: 2 });
  });

  it("the export request carries both colours, opacity included", () => {
    open([line("B", { fillBetween: { ...FB, offset: 2 } }), line("C"), line("D")]);
    const s = useApp.getState();
    const win = s.plotWindows.find((w) => w.id === s.focusedWindowId)!;
    const spec = buildFigureSpecFromDocument(liveWindowDocument(s, win)!, ds, "P");
    expect(spec.series_styles?.[0]?.fill).toEqual({ vs: 2, above: "#00FF0080", below: "#FF000080" });
  });

  it("a target past the last plot, a left-out curve or another book's curve draws NO fill", () => {
    expect(open([line("B", { fillBetween: { ...FB, offset: 3 } }), line("C"), line("D")])[0]?.fill).toBeUndefined();
    const left = open([line("B", { fillBetween: { ...FB, offset: 0 } }), line("C")], { curve_sheet_omitted: [{ book: "Book1", x: "A", y: "Z", reason: "hidden_in_origin" }] });
    expect(left[0]?.fill).toBeUndefined();
    const other = open([line("B", { fillBetween: { ...FB, offset: 0 } }), { ...line("C"), book: "Book2" }]);
    expect(other[0]?.fill).toBeUndefined();
  });

  it("a plot without the field keeps no fill", () => {
    expect(open([line("B"), line("C")])[0]?.fill).toBeUndefined();
  });
});
