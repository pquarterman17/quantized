// The title of a window an Origin page is applied TO. `fig_data_SOPvalid` opens a window titled "fig_data_SOPvalid — a"
// (the page's label); opening `old` from the Library applied that page to the SAME window, which kept the stale title
// (it is neither blank nor the dataset's name, so the rebind rule read it as typed by the user). A title the page's own
// label gave the window follows the next page; a title the user typed stays. Through `applyOriginFigure`, the entry every
// Library open, double-click and drop reaches, and through the real window list.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { displayedWindowTitle } from "../lib/plotWindows";
import type { Dataset, DataStruct, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";

beforeAll(async () => {
  await loadOriginApplyLibs();
});

const xs = [0, 1, 2, 3];
const book = (name: string): DataStruct => ({
  time: xs,
  values: xs.map((x) => [10 + x]),
  labels: [name],
  units: [""],
  metadata: { origin_book: name, x_column_name: "A", origin_column_names: ["B"] },
});
const datasets: Dataset[] = [
  { id: "d1", name: "P:Book1", data: book("Book1") },
  { id: "d2", name: "P:Book2", data: book("Book2") },
  { id: "d3", name: "P:Book3", data: book("Book3") },
];
const page = (id: string, datasetId: string, name: string, note?: string) => ({
  id, stem: "P", datasetId, siblingIds: [datasetId],
  figure: {
    name, layer: 1, frame: { left: 548, top: 96, right: 6572, bottom: 2081 }, x_from: 0, x_to: 3, x_log: false, y_from: 0, y_to: 20, y_log: false,
    n_curves: 1, annotations: note ? [note] : [], x_title: "", y_title: "", curves: [{ book: datasetId === "d1" ? "Book1" : datasetId === "d2" ? "Book2" : "Book3", x: "A", y: "B" }],
  } as OriginFigure,
});

const focused = () => {
  const s = useApp.getState();
  return s.plotWindows.find((w) => w.id === s.focusedWindowId)!;
};
const shown = () => displayedWindowTitle(focused(), useApp.getState().datasets);

const { plotWindows, focusedWindowId } = useApp.getState();
beforeEach(() => {
  useApp.setState({
    plotWindows, focusedWindowId,
    datasets, activeId: "d1", history: [], future: [], macroSteps: [], stageTab: "plot",
    originFigures: [page("A", "d1", "fig_data", "a"), page("B", "d2", "old"), page("C", "d3", "Graph3", "note")],
  });
});

describe("a page applied onto the focused window", () => {
  it("renames a window the previous page's label named", () => {
    useApp.getState().applyOriginFigure("A", { newWindow: true });
    expect(shown()).toBe("fig_data — a");
    useApp.getState().applyOriginFigure("B");
    expect(focused().datasetId).toBe("d2");
    expect(shown()).toBe("old");
    useApp.getState().applyOriginFigure("C");
    expect(shown()).toBe("Graph3 — note");
  });

  it("renames a window still named after its dataset", () => {
    useApp.setState((st) => ({ plotWindows: st.plotWindows.map((w) => ({ ...w, datasetId: "d1" })) }));
    useApp.getState().renameWindow(focused().id, "P:Book1");
    useApp.getState().applyOriginFigure("B");
    expect(shown()).toBe("old");
  });

  it("keeps a title the user typed", () => {
    useApp.getState().applyOriginFigure("A", { newWindow: true });
    useApp.getState().renameWindow(focused().id, "My comparison");
    useApp.getState().applyOriginFigure("B");
    expect(focused().datasetId).toBe("d2");
    expect(shown()).toBe("My comparison");
  });

  it("keeps a blank title blank (it already shows the bound data's name)", () => {
    useApp.getState().renameWindow(focused().id, "");
    useApp.getState().applyOriginFigure("B");
    expect(focused().title).toBe("");
  });

  it("dedupes against the other windows' titles", () => {
    useApp.getState().applyOriginFigure("B", { newWindow: true });
    useApp.getState().applyOriginFigure("A", { newWindow: true });
    useApp.getState().applyOriginFigure("B");
    expect(shown()).toBe("old (2)");
  });

  it("is one undo step: undo brings the previous title back with the previous page", () => {
    useApp.getState().applyOriginFigure("A", { newWindow: true });
    useApp.getState().applyOriginFigure("B");
    expect(shown()).toBe("old");
    useApp.getState().undo();
    expect(shown()).toBe("fig_data — a");
    expect(focused().datasetId).toBe("d1");
  });

  it("a new-window apply still titles the new window from its label", () => {
    useApp.getState().applyOriginFigure("B", { newWindow: true });
    expect(shown()).toBe("old");
    expect(useApp.getState().plotWindows).toHaveLength(2);
  });
});

describe("other data opened over a page", () => {
  it("names the window after the worksheet, not after the page it replaced", () => {
    useApp.getState().applyOriginFigure("A", { newWindow: true });
    expect(shown()).toBe("fig_data — a");
    useApp.getState().setActive("d3");
    expect(focused().datasetId).toBe("d3");
    expect(shown()).toBe("P:Book3");
  });

  it("does the same for a dataset dropped on a page's window in the background", () => {
    useApp.getState().applyOriginFigure("A", { newWindow: true });
    const page = focused().id;
    useApp.getState().createWindow("d2");
    useApp.getState().focusWindow(useApp.getState().plotWindows.at(-1)!.id);
    useApp.getState().rebindWindow(page, "d3");
    const win = useApp.getState().plotWindows.find((w) => w.id === page)!;
    expect(displayedWindowTitle(win, useApp.getState().datasets)).toBe("P:Book3");
  });

  it("keeps a title the user typed over a page", () => {
    useApp.getState().applyOriginFigure("A", { newWindow: true });
    useApp.getState().renameWindow(focused().id, "My comparison");
    useApp.getState().setActive("d3");
    expect(shown()).toBe("My comparison");
  });

  it("keeps the page's name while its own data stays active", () => {
    useApp.getState().applyOriginFigure("A", { newWindow: true });
    useApp.getState().setActive("d1");
    expect(shown()).toBe("fig_data — a");
  });
});

describe("a page that lands in another window than the focused one", () => {
  it("names the window it landed in and leaves the pinned one alone", () => {
    // The first window is named after its data (a BLANK one would stay blank, see above).
    useApp.setState((st) => ({ plotWindows: st.plotWindows.map((w) => ({ ...w, datasetId: "d1", title: "P:Book1" })) }));
    useApp.getState().applyOriginFigure("A", { newWindow: true });
    const pinned = focused().id;
    useApp.setState((st) => ({ plotWindows: st.plotWindows.map((w) => (w.id === pinned ? { ...w, pinned: true } : w)) }));
    useApp.getState().applyOriginFigure("B");
    const s = useApp.getState();
    expect(focused().id).not.toBe(pinned);
    expect(shown()).toBe("old");
    expect(displayedWindowTitle(s.plotWindows.find((w) => w.id === pinned)!, s.datasets)).toBe("fig_data — a");
  });
});
