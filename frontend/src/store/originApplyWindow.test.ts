// F-480: an imported page whose curves share one Origin data range opens with `PlotView.rowRange` set to it, or refuses.
// Through `applyOriginFigure` (the Library "Open" and the migration cockpit's entry), the real store and the focused window.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { windowRows } from "../lib/plotRowWindow";
import type { PlotPayload } from "../lib/plotdata";
import type { Dataset, DataStruct, OriginFigure } from "../lib/types";
import { figureWindow } from "./originApplyWindow";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
beforeAll(async () => { await loadOriginApplyLibs(); });

const N = 30;
const book: DataStruct = {
  time: Array.from({ length: N }, (_, i) => i + 1),
  values: Array.from({ length: N }, (_, i) => [i * 10, i * 100]),
  labels: ["B", "C"],
  units: ["", ""],
  metadata: { origin_book: "Book1", x_column_name: "A", origin_column_names: ["B", "C"], column_designations: { A: "X", B: "Y", C: "Y" } },
};
const ds: Dataset = { id: "d1", name: "P:Book1", data: book };

const figure = (name: string, extra: Partial<OriginFigure> = {}): OriginFigure => ({
  name, x_from: 0, x_to: 31, x_log: false, y_from: 0, y_to: 3000, y_log: false, n_curves: 2, annotations: [],
  curves: [{ book: "Book1", x: "A", y: "B" }, { book: "Book1", x: "A", y: "C" }], ...extra,
});
const entry = (f: OriginFigure) => ({ id: f.name, stem: "P", datasetId: "d1", siblingIds: ["d1"], figure: f });

function reset(figs: OriginFigure[], data: Dataset = ds) {
  useApp.setState({
    datasets: [data], activeId: null, history: [], future: [], macroSteps: [], xKey: null, yKeys: null,
    hiddenChannels: [], errKeys: {}, rowRange: undefined,
    plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1", originFigures: figs.map(entry),
  });
}

describe("applyOriginFigure: Origin's plot range", () => {
  beforeEach(() => reset([figure("ranged", { row_range: { from: 5, to: 14 } }), figure("plain")]));

  it("sets the plot's row window and plots the page's own columns", () => {
    useApp.getState().applyOriginFigure("ranged");
    const s = useApp.getState();
    expect(s.rowRange).toEqual({ from: 5, to: 14 });
    expect(s.yKeys).toEqual([0, 1]);
  });

  it("hides every row outside it on the drawn payload and keeps the source index of the rest", () => {
    useApp.getState().applyOriginFigure("ranged");
    const range = useApp.getState().rowRange!;
    const payload = { data: [book.time, book.values.map((r) => r[0]), book.values.map((r) => r[1])] } as unknown as PlotPayload;
    const out = windowRows(payload, range, N).data as (number | null)[][];
    const drawn = out[0].map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0);
    expect(drawn).toEqual(Array.from({ length: 10 }, (_, i) => i + 5));
    expect(out[1][5]).toBe(50);
    expect(out[1][4]).toBeNull();
    expect(out[1][15]).toBeNull();
  });

  it("applying a page without a range afterwards draws every row again", () => {
    useApp.getState().applyOriginFigure("ranged");
    useApp.getState().applyOriginFigure("plain");
    expect(useApp.getState().rowRange).toBeUndefined();
  });

  it("refuses a window past the worksheet: an empty plot with the reason, never every row", () => {
    reset([figure("past", { row_range: { from: 5, to: N + 20 } })]);
    useApp.getState().applyOriginFigure("past");
    const s = useApp.getState();
    expect(s.rowRange).toBeUndefined();
    expect(s.yKeys).toEqual([]);
  });
});

describe("figureWindow", () => {
  const f = figure("w", { row_range: { from: 2, to: 4 } });
  it("is nothing for a page without a range", () => {
    expect(figureWindow(figure("p"), ds, false)).toEqual({});
  });
  it("applies a range inside the sheet", () => {
    expect(figureWindow(f, ds, false)).toEqual({ rowRange: { from: 2, to: 4 } });
  });
  it.each([
    ["a missing worksheet", undefined, false],
    ["a worksheet still loading", { ...ds, pending: { rows: 3 } } as unknown as Dataset, false],
    ["a curve drawn against its own X (the overlay has no window)", ds, true],
    ["a range past the end", { ...ds, data: { ...book, time: [1, 2, 3] } }, false],
  ])("refuses %s", (_why, dataset, ownX) => {
    const out = figureWindow(f, dataset as Dataset | undefined, ownX);
    expect(out.rowRange).toBeUndefined();
    expect(out.refusal).toContain("cannot be drawn here");
  });
  it("refuses a page whose X is text: the plain stage would draw an empty frame under a range chip", () => {
    const text = { ...ds, data: { ...book, time: book.time.map(() => NaN) } } as Dataset;
    expect(figureWindow(f, text, false).refusal).toContain("text categories");
  });
  it("refuses a filtered curve", () => {
    const filtered = figure("w", { row_range: { from: 2, to: 4 }, curves: [{ book: "Book1", x: "A", y: "B", rowFilter: { column: "B", op: ">", value: 0, inclusive: false } }] });
    expect(figureWindow(filtered, ds, false).refusal).toContain("worksheet filter");
  });
});

// Figure_20's shape: the channel order puts H beside B, so H's recorded X (G) is not the one the plain path would pick
// (`recordedXConflicts`): the page draws through the overlay, which stacks one block per X.
describe("applyOriginFigure: Origin's plot range on a page of several X columns", () => {
  const names = ["B", "H", "C", "D", "E", "F", "G"];
  const rows = Array.from({ length: N }, (_, i) => names.map((_n, j) => (j + 1) * 1000 + i));
  const multi: Dataset = {
    id: "d1", name: "P:Book1",
    data: {
      time: Array.from({ length: N }, (_, i) => i), values: rows, labels: names, units: names.map(() => ""),
      metadata: {
        origin_book: "Book1", x_column_name: "A", origin_column_names: names,
        column_designations: { A: "X", B: "Y", H: "Y", C: "X", D: "Y", E: "X", F: "Y", G: "X" },
      },
    },
  };
  const page = (extra: Partial<OriginFigure>) => figure("multi", {
    curves: [["A", "B"], ["C", "D"], ["E", "F"], ["G", "H"]].map(([x, y]) => ({ book: "Book1", x, y, xRecorded: true })), ...extra,
  });

  it("blanks the rows outside the window in every curve's own block, and nothing inside it", () => {
    reset([page({ row_range: { from: 5, to: 14 } })], multi);
    useApp.getState().applyOriginFigure("multi");
    const s = useApp.getState();
    const over = s.datasets.find((d) => d.data.metadata?.origin_overlay);
    expect(over).toBeTruthy();
    const data = over!.data;
    expect(s.rowRange).toBeUndefined();
    data.labels.forEach((label, col) => {
      const src = names.indexOf(label.replace("Book1: ", ""));
      const finite = data.values.map((r) => r[col]).filter((v) => Number.isFinite(v));
      expect(finite, label).toEqual(Array.from({ length: 10 }, (_, i) => (src + 1) * 1000 + 5 + i));
    });
    // each block's rows outside the window have no x either
    const xs = data.time.filter((v) => Number.isFinite(v));
    expect(xs.length).toBe(10 * 4);
  });

  it("draws every row again when the page states no range", () => {
    reset([page({})], multi);
    useApp.getState().applyOriginFigure("multi");
    const over = useApp.getState().datasets.find((d) => d.data.metadata?.origin_overlay)!;
    expect(over.data.values.map((r) => r[0]).filter((v) => Number.isFinite(v))).toHaveLength(N);
  });

  it("refuses a window past the sheet: no overlay, an empty plot", () => {
    reset([page({ row_range: { from: 5, to: N + 5 } })], multi);
    useApp.getState().applyOriginFigure("multi");
    const s = useApp.getState();
    expect(s.datasets.some((d) => d.data.metadata?.origin_overlay)).toBe(false);
    expect(s.yKeys).toEqual([]);
  });
});
