// F-1613: what only the user can have made (an inset graph, the legend font, an axis title's font, a mark of a statistics plot ...) is never
// lost in silence and never lands on another Origin page. Every case goes through the app's own functions: the real `applyOriginFigure`,
// the real Library open, undo, and a real save and reopen of the `.dwk`.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { openOriginFigure } from "../components/Library/libraryOpen";
import { buildStageFigureSpec } from "../lib/figureSpecStage";
import { pageEditedSinceApply } from "../lib/originSamePage";
import type { Dataset, OriginCurve, OriginFigure } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../lib/pageOpenSign", () => ({ openPageWithSign: (run: () => unknown) => Promise.resolve(run()) }));
beforeAll(async () => { await loadOriginApplyLibs(); });

const VIEWPORT = { width: 1280, height: 800 };
const sheet: Dataset = {
  id: "d1", name: "P:One",
  data: { time: [1, 2, 3, 4], values: [[1, 2], [2, 1], [3, 1], [1, 1]], labels: ["B", "C"], units: ["", ""],
    metadata: { origin_book: "One", x_column_name: "A", origin_column_names: ["B", "C"] } },
};
const page = (name: string, over: Partial<OriginFigure> = {}) => ({
  id: `fig-${name}`, stem: "P", datasetId: "d1", siblingIds: ["d1"],
  figure: { name, layer: 1, x_from: 0, x_to: 4, x_log: false, y_from: 0, y_to: 4, y_log: false, n_curves: 1, annotations: [],
    curves: [{ book: "One", x: "A", y: "B", style: "line" }], ...over } as OriginFigure,
});
const box = [{ book: "One", x: "A", y: "B", style: "line", plotType: "box" } as Partial<OriginCurve>] as OriginCurve[];
/** A sheet with a Text X: its column chart is drawn from a data set of its own, joined by category. */
const texts: Dataset = {
  id: "d2", name: "P:Two",
  data: { time: [1, 2], values: [[1, 2], [2, 3]], labels: ["B", "C"], units: ["", ""],
    metadata: { origin_book: "Two", x_column_name: "", origin_column_names: ["B", "C"], origin_text_columns: { A: ["x", "y"] }, column_designations: { A: "X", B: "Y", C: "Y" } } },
};
const bar = (y: string, color: string) => ({ book: "Two", x: "A", y, plotType: "column", xRecorded: true, color, barEdge: "#000000", barCluster: 80 }) as Partial<OriginCurve> as OriginCurve;
const PAGES = [
  page("A", { plot_title: "Imported" }), page("B"),
  page("Hidden", { x_title_hidden: true }),
  { ...page("Bars", { bar_layout: "grouped", bar_categories: true, legend_labels: ["Control", "Treated"], curves: [bar("B", "#ff0000"), bar("C", "#0000ff")] } as never), datasetId: "d2", siblingIds: ["d1", "d2"] },
  page("Violin", { curves: [{ ...box[0], plotType: "violin" }], stat_box: { whisker: 7 } as never }),
  page("Box", { curves: box, stat_box: { whisker: 7 } as never }),
];

const app = () => useApp.getState();
const open = (name: string) => app().applyOriginFigure(`fig-${name}`);
const fromLibrary = (name: string) => openOriginFigure(`fig-${name}`);
const windowOf = (id: string) => app().windowsForSave().find((w) => w.id === id)!;
const said = () => useToasts.getState().toasts.map((t) => t.msg).join("\n");

const X24 = { x: { size: 24, bold: true } };
const MARKS = { box: { jitterWidth: 0.4 } };
const MINE = {
  axisLabelStyles: X24, statMarks: MARKS, legendFont: { size: 22 }, inset: { x: [1, 2] },
  layers: [{ id: "layer-1", kind: "table", x: 0.1, y: 0.1, w: 0.3, h: 0.2, cells: [["a", "b"]] }],
};
const edit = () => useApp.setState(MINE as never);
const five = (s: object) => Object.fromEntries(Object.keys(MINE).map((k) => [k, (s as Record<string, unknown>)[k]]));

/** Save, then open the file in an app that has just started, the way File > Open does. */
function reopen(change?: (doc: { plotWindows: Record<string, unknown>[] }) => void): void {
  const doc = JSON.parse(serializeWorkspace({ ...app(), plotWindows: app().windowsForSave() })) as { plotWindows: Record<string, unknown>[] };
  change?.(doc);
  const ws = parseWorkspace(JSON.stringify(doc), VIEWPORT);
  useApp.setState(useApp.getInitialState(), true);
  app().loadWorkspace(ws);
}
const older = (doc: { plotWindows: Record<string, unknown>[] }) => { for (const w of doc.plotWindows) delete w.pageId; };

beforeEach(() => {
  useApp.setState(useApp.getInitialState(), true);
  app().loadWorkspace({ datasets: [structuredClone(sheet), structuredClone(texts)], activeId: "d1", originFigures: structuredClone(PAGES) } as never);
  useToasts.setState({ toasts: [] });
});

describe("the same page again", () => {
  it("in the same session: everything the user made stays, in the same window", () => {
    open("A");
    edit();
    const mine = five(app());
    open("A");
    expect(five(app())).toEqual(mine);
    expect(app().plotWindows).toHaveLength(1);
    expect(said()).toBe("");
  });

  it.each(["Library", "Restore"])("after save and reopen, by %s", (how) => {
    open("A");
    edit();
    reopen();
    const mine = five(app());
    expect(mine).toMatchObject({ axisLabelStyles: X24, statMarks: MARKS, legendFont: { size: 22 } }); // the file carries them
    expect((mine.layers as unknown[]).length).toBe(1);
    (how === "Library" ? fromLibrary : open)("A");
    expect(five(app())).toEqual(mine);
    expect(app().plotWindows).toHaveLength(1);
  });

  it("swaps only what the page itself wrote: the hidden title's switch and the box marks of its record", () => {
    open("Hidden");
    const hidden = app().axisLabelStyles;
    expect(hidden.x).toBeDefined();
    useApp.setState({ axisLabelStyles: { ...hidden, y: { size: 24, bold: true } } });
    open("Hidden");
    expect(app().axisLabelStyles).toEqual({ ...hidden, y: { size: 24, bold: true } });

    open("Box");
    const marks = app().statMarks;
    expect(marks.box).toBeDefined();
    useApp.setState({ statMarks: { ...marks, box: { ...marks.box, jitterWidth: 0.4 }, bar: { tierBrackets: true } } });
    open("Box");
    expect(app().statMarks).toEqual({ ...marks, box: { ...marks.box, jitterWidth: 0.4 }, bar: { tierBrackets: true } });
  });
});

describe("another graph of the same sheet", () => {
  it.each([["a file of this version", undefined], ["a file whose windows name no page", older]])("opened from the Library after a reopen of %s: its own window, both graphs whole", (_n, change) => {
    open("A");
    edit();
    reopen(change);
    const first = app().focusedWindowId!;
    const mine = five(app());
    fromLibrary("B");
    expect(app().focusedWindowId).not.toBe(first);
    expect(five(windowOf(first).view)).toEqual(mine);
    expect(five(app())).toMatchObject({ axisLabelStyles: {}, statMarks: {}, layers: [], inset: null });
    expect(app().legendFont).toBeUndefined();
  });

  it("Restore over it: drawn in place, nothing carried over, the user is told, and one undo brings all of it back", () => {
    open("A");
    edit();
    reopen();
    const [win, mine] = [app().focusedWindowId, five(app())];
    open("B");
    expect(app().focusedWindowId).toBe(win);
    expect(five(app())).toMatchObject({ axisLabelStyles: {}, statMarks: {}, layers: [], inset: null });
    expect(said()).toContain("legend font");
    expect(said()).toContain("inset graphs, pictures and tables");
    expect(said()).toContain("were taken off. Undo brings the graph back.");
    app().undo();
    expect(five(app())).toEqual(mine);
    open("A"); // and after the undo the window is page A's again
    expect(five(app())).toEqual(mine);
  });

  it("a column chart over text categories holds no marks of the user's until there is one", () => {
    open("Bars");
    expect(Object.keys(app().statMarks.bar?.seriesLooks ?? {})).toEqual(["Control", "Treated"]);
    open("B");
    expect(said()).toBe("");
    open("Bars");
    useApp.setState({ statMarks: { bar: { ...app().statMarks.bar, tierBrackets: true } } });
    open("B");
    expect(said()).toContain("Your marks of the statistics plot on the graph that was here were taken off.");
  });

  it("says was of one thing", () => {
    open("A");
    useApp.setState({ legendFont: { size: 22 } });
    open("B");
    expect(said()).toContain("Your legend font on the graph that was here was taken off.");
  });

  it("a page with nothing of the user's on it is replaced in place, and nothing is said", () => {
    open("Hidden");
    reopen();
    fromLibrary("Box");
    fromLibrary("B");
    expect(app().plotWindows).toHaveLength(1);
    expect(said()).toBe("");
  });
});

describe("a window that cannot say which page it shows (a file of an older version)", () => {
  it("holding the user's own: Restore opens the page beside it and says so", () => {
    open("A");
    edit();
    reopen(older);
    const [first, mine] = [app().focusedWindowId!, five(app())];
    open("A");
    expect(app().focusedWindowId).not.toBe(first);
    expect(five(windowOf(first).view)).toEqual(mine);
    expect(said()).toContain("opened in its own window, so the graph that was here keeps your");
  });

  it.each(["A", "Box", "Violin", "Bars"])("holding nothing of the user's (%s): opens in place, from the Library too", (name) => {
    open(name);
    reopen(older);
    fromLibrary(name);
    expect(app().plotWindows).toHaveLength(1);
    expect(said()).toBe("");
  });

  it("a value of the page's own record the user changed is the user's", () => {
    open("Box");
    expect(app().statMarks.box).toMatchObject({ points: "none" });
    useApp.setState({ statMarks: { box: { ...app().statMarks.box, points: "outliers" } } });
    reopen(older);
    fromLibrary("Box");
    expect(app().plotWindows).toHaveLength(2);
    expect(said()).toContain("marks of the statistics plot");
  });
});

describe("the page a window names", () => {
  it("goes when the window shows another sheet", () => {
    useApp.setState({ datasets: [...app().datasets, { ...structuredClone(sheet), id: "d2", name: "Q" }] });
    open("A");
    const named = () => app().plotWindows.find((w) => w.id === app().focusedWindowId)?.pageId;
    expect(named()).toBe("fig-A");
    app().setActive("d2");
    expect(named()).toBeUndefined();
    app().setActive("d1");
    expect(named()).toBeUndefined();
  });

  it("a replaced project takes the session's notes on the old windows with it", () => {
    open("A");
    const win = app().focusedWindowId!;
    expect(pageEditedSinceApply(win, 1e9)).toBe(true);
    app().loadWorkspace({ datasets: [structuredClone(sheet)], activeId: "d1", originFigures: [] } as never);
    expect(pageEditedSinceApply(win, 1e9)).toBe(false);
  });

  it("marks the export request while its title is the page's own, and no other", () => {
    const sent = () => buildStageFigureSpec(useApp.getState, app().datasets[0], "f", { fmt: "pdf", style: "default", dpi: 300, title: app().plotTitle }).overrides?.title_imported;
    open("A");
    expect(sent()).toBe(true);
    app().setPlotTitle("Typed");
    expect(sent()).toBeUndefined();
    open("B");
    app().setPlotTitle("Imported");
    expect(sent()).toBeUndefined(); // that is page A's
  });
});
