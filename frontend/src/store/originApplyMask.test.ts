// F-550: an imported page draws no point for a masked cell. Through `applyOriginFigure` (the Library "Open"), the real store.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset, DataStruct, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
beforeAll(async () => { await loadOriginApplyLibs(); });

const N = 8;
const book = (masked: Record<string, unknown[]> | undefined): DataStruct => ({
  time: Array.from({ length: N }, (_, i) => i + 1),
  values: Array.from({ length: N }, (_, i) => [i * 10 + 1, i * 100 + 1]),
  labels: ["B", "C"],
  units: ["", ""],
  metadata: {
    origin_book: "Book1", x_column_name: "A", origin_column_names: ["B", "C"],
    column_designations: { A: "X", B: "Y", C: "Y" },
    ...(masked ? { origin_masked_cells: masked } : {}),
  },
});
// B is masked on rows 0 and 1 (values 1 and 11), C on none
const MASK = { B: [1, 11] };
const fig: OriginFigure = {
  name: "Graph2", x_from: 0, x_to: 9, x_log: false, y_from: 0, y_to: 100, y_log: false, n_curves: 1, annotations: [],
  curves: [{ book: "Book1", x: "A", y: "B" }],
};

function open(data: DataStruct) {
  const ds: Dataset = { id: "d1", name: "P:Book1", data };
  useApp.setState({
    datasets: [ds], activeId: null, history: [], future: [], macroSteps: [], xKey: null, yKeys: null,
    hiddenChannels: [], errKeys: {}, rowRange: undefined,
    plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1",
    originFigures: [{ id: fig.name, stem: "P", datasetId: "d1", siblingIds: ["d1"], figure: fig }],
  });
  useApp.getState().applyOriginFigure("Graph2");
  return useApp.getState();
}

describe("applyOriginFigure: masked cells", () => {
  beforeEach(() => vi.clearAllMocks());

  it("plots an overlay whose masked cells are blank, and leaves the worksheet untouched", () => {
    const s = open(book(MASK));
    const page = s.datasets.find((d) => d.id === s.activeId)!;
    expect(page.data.metadata.origin_overlay).toBe(true);
    expect(page.data.values.map((r) => r[0])).toEqual([NaN, NaN, 21, 31, 41, 51, 61, 71]);
    const sheet = s.datasets.find((d) => d.id === "d1")!;
    expect(sheet.data.values.map((r) => r[0])).toEqual([1, 11, 21, 31, 41, 51, 61, 71]);
    expect(sheet.excludedRows).toBeUndefined();
  });

  it("draws the same page as before when nothing is masked", () => {
    const s = open(book(undefined));
    const page = s.datasets.find((d) => d.id === s.activeId)!;
    expect(page.data.metadata.origin_overlay).toBeUndefined(); // the plain path, as before
    expect(s.activeId).toBe("d1");
  });
});
