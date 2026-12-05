// soil deep Graph1 (browser-look37 B1): a violin page plotting A, B, C where A is the book's text X column
// ("0-10 cm" cells). Origin plots a text column at its category positions, so the apply opens the Stat Stage
// on one violin per plotted column, A as 1 / 2 / 3, instead of a line plot of B and C with A dropped.
// A Library double-click opens exactly one window.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { categoryPositions, statTextValueData } from "../lib/originStatTextValues";
import type { Dataset, DataStruct, OriginCurve } from "../lib/types";
import { openOriginFigure } from "../components/Library/libraryOpen";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";
import { pageOpened } from "../test/pageOpened";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
beforeAll(async () => { await loadOriginApplyLibs(); });

const CELLS = ["0-10 cm", "0-10 cm", "0-10 cm", "10-30 cm", "10-30 cm", ">30 cm", ""];
const book: DataStruct = {
  time: [1, 2, 3, 4, 5, 6, 7],
  values: [[0.8, 0.02], [0.7, 0.03], [0.9, NaN], [0.6, 0.01], [0.5, 0.02], [0.7, 0.04], [0.4, 0.05]],
  labels: ["B", "C"], units: ["", ""],
  metadata: {
    origin_book: "Book1", x_column_name: "", origin_column_names: ["B", "C"],
    column_designations: { A: "X", B: "Y", C: "Y" }, origin_text_columns: { A: CELLS },
  },
};
const violin = (...ys: string[]): OriginCurve[] => ys.map((y) => ({ book: "Book1", x: "", y, plotType: "violin" }));
const entry = (id: string, curves: OriginCurve[]) => ({
  id, stem: "P", datasetId: "d1", siblingIds: ["d1"],
  figure: { name: id, x_from: 0.5, x_to: 3.5, x_log: false, y_from: -0.5, y_to: 3.5, y_log: false, n_curves: 0, annotations: [] as string[], curves },
});
const src = (): Dataset => ({ id: "d1", name: "P:Book1", data: book });

beforeEach(() => {
  useApp.setState({
    datasets: [src()], activeId: null, history: [], future: [], macroSteps: [],
    xKey: null, yKeys: null, hiddenChannels: [], errKeys: {}, statMode: false,
    plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1",
    originFigures: [entry("three", violin("A", "B", "C")), entry("plain", violin("B", "C")), entry("badLetter", violin("Z", "B"))],
  });
});

describe("categoryPositions", () => {
  it("numbers distinct cells 1..k in order of first appearance; an empty cell is a gap", () => {
    expect(categoryPositions(CELLS, 7)).toEqual([1, 1, 1, 2, 2, 3, NaN]);
    expect(categoryPositions(["b", "a", "b"], 3)).toEqual([1, 2, 1]);
  });
});

describe("statTextValueData", () => {
  it("carries one channel per plotted column in plot order, the text one as positions", () => {
    const out = statTextValueData(entry("t", violin("A", "B", "C")).figure, book)!;
    expect(out.labels).toEqual(["A", "B", "C"]);
    expect(out.metadata.origin_column_names).toEqual(["A", "B", "C"]);
    expect(out.values.map((r) => r[0])).toEqual([1, 1, 1, 2, 2, 3, NaN]);
    expect(out.values.map((r) => r[1])).toEqual(book.values.map((r) => r[0]));
    expect(out.values.map((r) => r[2])).toEqual(book.values.map((r) => r[1]));
  });
  it("is null when no plotted column is text, or one is not a column at all", () => {
    expect(statTextValueData(entry("t", violin("B", "C")).figure, book)).toBeNull();
    expect(statTextValueData(entry("t", violin("Z", "B")).figure, book)).toBeNull();
  });
});

describe("applyOriginFigure: a violin page that plots a text column", () => {
  it("opens the Stat Stage on three violins, A at its category positions (real apply path)", () => {
    useApp.getState().applyOriginFigure("three");
    const s = useApp.getState();
    expect(s.statMode).toBe(true);
    expect(s.statPicks?.mode).toBe("violin");
    expect(s.yKeys).toEqual([0, 1, 2]);
    const stage = s.datasets.find((d) => d.id === s.activeId)!;
    expect(stage.data.labels).toEqual(["A", "B", "C"]);
    expect(stage.data.values.map((r) => r[0])).toEqual([1, 1, 1, 2, 2, 3, NaN]);
    expect(s.plotWindows).toHaveLength(1);
  });
  it("a Library open (the double-click path) makes exactly one new window and opens the Stat Stage", async () => {
    const before = useApp.getState().plotWindows.length;
    openOriginFigure("three");
    await pageOpened();
    const s = useApp.getState();
    expect(s.plotWindows).toHaveLength(before + 1); // the focused window holds other data: exactly one new window
    expect(s.statMode).toBe(true);
  });
  it("re-applying reuses the derived dataset and adds no window", () => {
    useApp.getState().applyOriginFigure("three");
    const n = useApp.getState().datasets.length;
    useApp.getState().applyOriginFigure("three");
    expect(useApp.getState().datasets).toHaveLength(n);
    expect(useApp.getState().plotWindows).toHaveLength(1);
  });
  it("a page of value columns only still reads the book itself", () => {
    useApp.getState().applyOriginFigure("plain");
    const s = useApp.getState();
    expect(s.statMode).toBe(true);
    expect(s.activeId).toBe("d1");
    expect(s.datasets).toHaveLength(1);
  });
  it("an unknown plotted letter fails closed: no derived dataset, no Stat violin of the rest", () => {
    useApp.getState().applyOriginFigure("badLetter");
    const s = useApp.getState();
    expect(s.datasets).toHaveLength(1);
    expect(s.statMode).toBe(false);
  });
});
