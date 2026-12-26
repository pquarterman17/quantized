// Opening a graph again keeps what the user made (F-1613), also where layers that share their axes are drawn as one (F-1661):
// the one plot carries the first layer's id, whichever layer's row is opened, and holds the notes and lines of all of them.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { askConfirm } from "../components/overlays/ConfirmDialog";
import { buildOriginFigureEntries } from "../lib/originFigureEntries";
import { forgetPagesShown } from "../lib/originSamePage";
import { defaultPlotView } from "../lib/plotview";
import type { Dataset, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";
import { useToasts } from "./toasts";
import { mainWindow } from "./windowDefaults";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
beforeAll(async () => { await loadOriginApplyLibs(); });

const books: Dataset[] = [1, 2, 3].map((i) => ({
  id: `d${i}`, name: `P:B${i}`,
  data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: [`y${i}`], units: [""], metadata: { origin_book: `B${i}`, x_column_name: "A", origin_column_names: ["B"] } },
}));
const TOP = { left: 1000, top: 500, right: 6000, bottom: 3000 };
const LOW = { left: 1000, top: 3400, right: 6000, bottom: 5900 };
const layer = (name: string, n: number, k: number, frame = TOP): OriginFigure => ({
  name, layer: n, frame, page: { width: 7000, height: 6400 }, x_from: 0, x_to: 4, x_log: false, y_from: 0, y_to: 4, y_log: false, n_curves: 1,
  annotations: [`note ${n}`], annotation_marks: [{ text: `note ${n}`, x: 2, y: 2 }], ref_lines: [{ axis: "x", value: n }], curves: [{ book: `B${k}`, x: "A", y: "B" }],
}) as OriginFigure;
const FIGURES = buildOriginFigureEntries("P", [layer("One", 1, 1), layer("One", 2, 2), layer("Page", 1, 1), layer("Page", 2, 2), layer("Page", 3, 3, LOW), layer("Plain", 1, 1), layer("Plain", 2, 3, LOW),
  layer("TwoY", 1, 1), { ...layer("TwoY", 2, 2), y_to: 900 } as OriginFigure], books);
const id = (name: string, n: number): string => FIGURES.find((f) => f.figure.name === name && f.figure.layer === n)!.id;
const app = () => useApp.getState();
const open = (name: string, n: number) => app().applyOriginFigure(id(name, n));
const NOTE = { id: "mine", x: 1, y: 1, text: "my note" };
/** The user's: a note, a line and the legend font. */
const edit = () => useApp.setState((s) => ({
  annotations: [...s.annotations, NOTE], refLines: [...s.refLines, { id: "my-line", axis: "x", value: 3.5 }], legendFont: { size: 22 },
}) as never);
const texts = () => app().annotations.map((a) => a.text);

beforeEach(() => {
  forgetPagesShown();
  useToasts.setState({ toasts: [] });
  useApp.setState({
    ...defaultPlotView(), datasets: books, originFigures: FIGURES, activeId: null, composition: null, stageTab: "plot",
    plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1", windowArrangements: {}, history: [], future: [], macroSteps: [],
  });
});

describe("a graph whose layers are drawn as one, opened again", () => {
  it.each([[1, 1], [1, 2], [2, 1], [2, 2]])("from layer %i's row, then layer %i's: the user's objects stay, the page's stand once", (first, second) => {
    open("One", first);
    expect(app().datasets.find((d) => d.id === app().activeId)!.data.labels).toHaveLength(2); // both layers' curves
    expect(texts()).toEqual(["note 1", "note 2"]);
    edit();
    open("One", second);
    expect(texts().sort()).toEqual(["my note", "note 1", "note 2"]);
    expect(app().refLines.map((r) => r.value).sort()).toEqual([1, 2, 3.5]);
    expect(app().legendFont).toEqual({ size: 22 });
    expect(app().datasets.filter((d) => d.data.metadata?.origin_overlay)).toHaveLength(1); // the one overlay, refreshed
  });

  it.each([[1, 1], [1, 2], [2, 1], [2, 2]])("asks before edits on its one sheet are lost: opened from layer %i, then layer %i", (first, second) => {
    vi.mocked(askConfirm).mockReset().mockResolvedValue(false);
    open("One", first);
    const sheet = app().activeId;
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === sheet ? { ...d, excludedRows: [1] } : d)) }));
    open("One", second);
    expect(askConfirm).toHaveBeenCalledTimes(1);
    expect(app().datasets.find((d) => d.id === sheet)?.excludedRows).toEqual([1]);
  });

  it.each([[1, 2], [2, 1]])("asks on a page with two Y axes over two books too: layer %i, then layer %i", (first, second) => {
    vi.mocked(askConfirm).mockReset().mockResolvedValue(false);
    open("TwoY", first);
    const sheet = app().activeId;
    expect(app().datasets.find((d) => d.id === sheet)?.data.metadata?.origin_overlay).toBe(true);
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === sheet ? { ...d, excludedRows: [1] } : d)) }));
    open("TwoY", second);
    expect(askConfirm).toHaveBeenCalledTimes(1);
  });

  it("after another graph it starts from the page's own, and says what it took off", () => {
    open("Page", 1);
    edit();
    open("One", 2);
    expect(texts()).toEqual(["note 1", "note 2"]);
    expect(useToasts.getState().toasts.map((t) => t.msg).join()).toContain("taken off");
  });

  it.each([1, 2, 3])("a page of panels with two joined layers, opened again from layer %i's row, keeps them too", (n) => {
    open("Page", 1);
    const panels = () => { const c = app().composition; return c?.kind === "spatial" ? c.panels.map((p) => p.sourceFigureIds) : []; };
    expect(panels()).toEqual([[id("Page", 1)], [id("Page", 3)]]);
    edit();
    open("Page", n);
    expect(panels()).toEqual([[id("Page", 1)], [id("Page", 3)]]);
    expect(texts()).toEqual(["my note"]); // the page's own notes are on its panels
    expect(app().legendFont).toEqual({ size: 22 });
  });

  it.each([1, 2])("a page of plain panels on two sheets, opened again from layer %i's row, keeps them", (n) => {
    open("Plain", 1);
    edit();
    open("Plain", n);
    expect(texts()).toEqual(["my note"]);
    expect(app().refLines.map((r) => r.value)).toEqual([3.5]);
    expect(app().legendFont).toEqual({ size: 22 });
  });
});
