// F-1548 through the REAL apply: a page label is drawn beside its panel on a page of panels; a page that opens as one
// plot has no panel for it and must say that the label is not shown.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
beforeAll(async () => { await loadOriginApplyLibs(); });

const ds: Dataset = {
  id: "d1", name: "P:Book1",
  data: { time: [1, 2, 3], values: [[1, 10], [2, 20], [3, 30]], labels: ["B", "C"], units: ["", ""], metadata: { origin_book: "Book1", x_column_name: "A", origin_column_names: ["B", "C"] } },
};
const layer = (n: number, top: number, y: string, over: Partial<OriginFigure> = {}) => ({
  id: `L${n}`, stem: "P", datasetId: "d1", siblingIds: ["d1"],
  figure: {
    name: "Graph1", layer: n, frame: { left: 1000, top, right: 6000, bottom: top + 2000 }, page: { width: 7000, height: 6400 },
    x_from: 0, x_to: 4, x_log: false, y_from: 0, y_to: n * 40, y_log: false, n_curves: 1, annotations: [] as string[],
    curves: [{ book: "Book1", x: "A", y, style: "line" as const }], ...over,
  } as OriginFigure,
});
const note = (text: string) => ({ text, u: -0.1, v: -0.05 });
const apply = (figs: ReturnType<typeof layer>[]) => {
  useApp.setState({ originFigures: figs });
  useApp.getState().applyOriginFigure("L1");
  return useToasts.getState().toasts.map((t) => t.msg).filter((m) => m.includes("page label"));
};

beforeEach(() => {
  useToasts.setState({ toasts: [] });
  useApp.setState({ datasets: [ds], activeId: null, history: [], future: [], macroSteps: [], xKey: null, yKeys: null, y2Keys: null, composition: null, stackMode: false });
});

describe("page labels of an Origin page that opens as one plot", () => {
  it("one shown layer: names the label it does not draw", () => {
    expect(apply([layer(1, 500, "B", { page_notes: [note("(b)")] })])).toEqual(['Graph1: page label "(b)" is not shown. Only a page of plot panels draws them.']);
  });

  it("a double-Y pair: names them all, in one notice", () => {
    expect(apply([layer(1, 500, "B", { page_notes: [note("Before")] }), layer(2, 500, "C", { page_notes: [note("After")] })]))
      .toEqual(['Graph1: page labels "Before", "After" are not shown. Only a page of plot panels draws them.']);
    expect(useApp.getState().composition).toBeNull();
  });

  it("a page of two panels draws its labels and says nothing; a page without labels neither", () => {
    expect(apply([layer(1, 500, "B", { page_notes: [note("(a)")] }), layer(2, 3400, "C")])).toEqual([]);
    expect(useApp.getState().composition).not.toBeNull();
    expect(apply([layer(1, 500, "B")])).toEqual([]);
  });
});
