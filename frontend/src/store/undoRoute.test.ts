import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { withMenuAvailability } from "../commands/menuAvailability";
import { pendingViews } from "../lib/pendingView";
import { commitViewAxis } from "./axisGestureCommit";
import { scrollAxisTo } from "./graphBrowserActions";
import { createPopupSession } from "./popupSession";
import { scrubDatasetsFromHistory } from "./removeDatasets";
import { smartScale } from "./smartScale";
import { useToasts } from "./toasts";
import { commitTypedLim } from "./typedLimits";
import { BURST_MS } from "./undoRoute";
import { redoLast, undoLast, undoRoute } from "./undoRouteLazy";
import { app, notices, picture, sheet, twoGraphs, zoom } from "../test/undoGraphs";
import { useApp } from "./useApp";

const button = (): void => useToasts.getState().toasts.at(-1)!.action!.onClick();

beforeEach(() => {
  twoGraphs();
  vi.useFakeTimers();
});
afterEach(() => {
  pendingViews.clear();
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
});

describe("the guarantee: no import, delete or data edit is undone while a newer view step exists", () => {
  it.each([
    ["import", () => app().addDataset(sheet("c"))],
    ["delete", () => app().removeDatasets(["a"])],
    ["cell edit", () => app().setCellValue("b", 0, 0, 99)],
  ])("%s, then a zoom: Ctrl+Z takes the zoom", (_name, edit) => {
    edit();
    const after = picture();
    zoom([1, 2]);
    undoLast();
    expect(picture()).toEqual(after);
    expect(app().history).toHaveLength(1);
    undoLast();
    expect(app().history).toHaveLength(0);
  });

  it("nor when the newer zoom is on another graph: nothing happens, and the notice says where it is", () => {
    app().focusWindow("A");
    app().setCellValue("a", 0, 0, 99);
    zoom([1, 2]);
    app().focusWindow("B");
    const before = picture();
    undoLast();
    undoLast();
    expect(picture()).toEqual(before);
    expect(notices()).toEqual([expect.stringMatching(/^The last step is a zoom on "a"/)]);
    // In front again, the order goes on where it was.
    app().focusWindow("A");
    undoLast();
    expect(app().xLim).toBeNull();
    undoLast();
    expect(app().datasets[0].data.values[0][0]).toBe(10);
  });

  it("the notice's button is the way past, for that step only and until it moves again", () => {
    app().setCellValue("a", 0, 0, 98);
    app().setCellValue("a", 0, 0, 99);
    app().focusWindow("A");
    zoom([1, 2]);
    app().focusWindow("B");
    undoLast();
    button();
    expect(app().datasets[0].data.values[0][0]).toBe(98);
    app().focusWindow("B");
    undoLast(); // told once: the same zoom is not asked about again
    expect(app().datasets[0].data.values[0][0]).toBe(10);
    redoLast();
    app().focusWindow("A");
    app().backView();
    app().forwardView();
    app().focusWindow("B");
    undoLast();
    expect(app().datasets[0].data.values[0][0]).toBe(98);
  });

  it("the button refuses once something else has been done", () => {
    app().setCellValue("a", 0, 0, 99);
    app().focusWindow("A");
    zoom([1, 2]);
    app().focusWindow("B");
    undoLast();
    const go = useToasts.getState().toasts.at(-1)!.action!.onClick;
    app().setCellValue("b", 0, 0, 50);
    go();
    expect(app().datasets[1].data.values[0][0]).toBe(50);
    expect(app().history).toHaveLength(2);
  });

  it("the button refuses after a newer zoom too, which the notice did not name", () => {
    app().setCellValue("a", 0, 0, 99);
    app().focusWindow("A");
    zoom([1, 2]);
    app().focusWindow("B");
    undoLast();
    zoom([1, 3]);
    button();
    expect(app().datasets[0].data.values[0][0]).toBe(99);
  });

  it("a zoom that showing other data dropped is not jumped back into, and still holds the import back", () => {
    app().addDataset(sheet("c"));
    zoom([1, 3]);
    zoom([1, 2]);
    app().setActive("a"); // records nothing, and the axes go to auto
    app().setActive("c");
    expect(app().xLim).toBeNull();
    undoLast();
    expect(app().xLim).toBeNull();
    expect(app().datasets).toHaveLength(3);
    expect(notices().at(-1)).toMatch(/^There was a zoom on "c" after "add dataset c"/);
    button();
    expect(app().datasets).toHaveLength(2);
  });
});

describe("one order per graph", () => {
  it("Previous and Next view are offered only where the graph in front has such a view", () => {
    const off = (id: string) => {
      const run = () => {};
      const [a] = withMenuAvailability([{ id, group: "Plot", label: id, run }], app);
      return typeof a.disabled === "function" ? a.disabled() : !!a.disabled;
    };
    app().focusWindow("A");
    zoom([1, 2]);
    expect([off("view-back"), off("view-forward")]).toEqual([false, true]);
    app().focusWindow("B");
    expect([off("view-back"), off("view-forward")]).toEqual([true, true]);
    app().focusWindow("A");
    app().backView();
    expect([off("view-back"), off("view-forward")]).toEqual([true, false]);
  });

  it("zooming and going back thousands of times leaves an older edit undoable", () => {
    app().setCellValue("b", 0, 0, 99);
    for (let i = 0; i < 5000; i++) {
      zoom([1, 2 + i], [3, 4], [5, 6]);
      app().backView();
    }
    zoom([1, 2], [3, 4], [5, 6]);
    undoLast();
    undoLast();
    expect(app().datasets[1].data.values[0][0]).toBe(10);
    expect(app().y2Lim).toEqual([0, 5]); // as drawn: what Previous view left
  });

  it("edits and view steps come back newest first, and go again in the same order", () => {
    const seen = [picture()];
    const step = (fn: () => void) => (fn(), seen.push(picture()));
    step(() => zoom([1, 3]));
    step(() => app().setPlotTitle("t"));
    step(() => zoom([1, 2]));
    step(() => app().setCellValue("b", 0, 0, 99));
    for (let i = seen.length - 2; i >= 0; i--) {
      undoLast();
      expect(picture()).toEqual(seen[i]);
    }
    for (let i = 1; i < seen.length; i++) {
      redoLast();
      expect(picture()).toEqual(seen[i]);
    }
  });

  it("a restyling of the graph in front is undone past a newer zoom elsewhere, which keeps its ranges, right axis included", () => {
    app().setPlotTitle("mine");
    app().focusWindow("A");
    zoom([1, 2], [3, 4], [5, 6]);
    app().focusWindow("B");
    undoLast();
    expect(app().plotTitle).toBe("");
    app().focusWindow("A");
    expect([app().xLim, app().yLim, app().y2Lim]).toEqual([[1, 2], [3, 4], [5, 6]]);
  });

  it("Previous view walks the graph in front only", () => {
    app().focusWindow("A");
    zoom([1, 2]);
    app().focusWindow("B");
    app().backView();
    expect(app().xLim).toBeNull();
    expect(app().viewHistory).toHaveLength(1);
    app().focusWindow("A");
    expect(app().xLim).toEqual([1, 2]);
    app().backView();
    expect(app().xLim).toEqual([0, 4]);
  });

  it("two graphs of the same data have their own steps", () => {
    app().focusWindow("A");
    app().setActive("b");
    zoom([1, 2]);
    app().focusWindow("B");
    app().backView();
    undoLast();
    expect(app().viewHistory).toHaveLength(1);
    expect(app().xLim).toBeNull();
    app().focusWindow("A");
    expect(app().xLim).toEqual([1, 2]);
  });

  it("a closed graph's zoom waits: it returns with the graph", () => {
    zoom([1, 2]);
    app().closeWindow("B");
    undoLast();
    expect([app().focusedWindowId, app().xLim]).toEqual(["B", [1, 2]]);
    undoLast();
    expect(app().xLim).toBeNull();
  });

  it("a graph closed without a step left in the stack holds nothing back", () => {
    app().setCellValue("a", 0, 0, 99);
    zoom([1, 2]);
    app().closeWindow("B");
    useApp.setState((s) => ({ history: s.history.slice(0, 1) })); // its close was evicted
    undoLast();
    expect(app().datasets[0].data.values[0][0]).toBe(10);
  });

  it("a deleted dataset's zoom is undone after the delete is", () => {
    zoom([1, 2]);
    app().removeDatasets(["b"]);
    undoLast();
    expect([app().activeId, app().xLim]).toEqual(["b", [1, 2]]);
    undoLast();
    expect(app().xLim).toBeNull();
  });

  it("another document's steps are not this one's, until its opening is undone", () => {
    zoom([1, 2]);
    app().recordHistory("open workspace");
    useApp.setState({ docEpoch: app().docEpoch + 1 });
    app().backView();
    expect(app().xLim).toEqual([1, 2]);
    undoLast();
    undoLast();
    expect(app().xLim).toBeNull();
  });

  it("at the depth limit the oldest step of each kind goes, and the rest keep their order", () => {
    app().setPlotTitle("t");
    for (let i = 0; i < 60; i++) zoom([1, 100 + i]);
    for (let i = 0; i < 50; i++) undoLast();
    expect([app().xLim, app().plotTitle]).toEqual([[1, 109], "t"]);
    undoLast();
    expect([app().xLim, app().plotTitle]).toEqual([[1, 109], ""]);
  });
});

describe("exactness", () => {
  it("an auto axis goes back to auto, and typed tick steps come back", () => {
    useApp.setState({ xStep: 0.5, yStep: 2, y2Lim: [0, 9], y2Step: 3 });
    const before = picture();
    zoom([1, 2], [3, 4], [5, 6]);
    const after = picture();
    undoLast();
    expect(picture()).toEqual(before);
    redoLast();
    expect(picture()).toEqual(after);
  });

  it("a zoom made between an edit's undo and its redo keeps its right-axis range", () => {
    app().setPlotTitle("t");
    undoLast();
    zoom([1, 2], [3, 4], [5, 6]);
    redoLast();
    expect([app().plotTitle, app().y2Lim]).toEqual(["t", [5, 6]]);
    undoLast();
    expect([app().plotTitle, app().y2Lim]).toEqual(["", [5, 6]]);
  });

  it("a right range set after a zoom that never moved it survives the zoom being taken back and brought again", () => {
    commitTypedLim("x", [1, 2]);
    app().setY2Lim([2, 8]);
    app().backView();
    redoLast();
    expect([app().xLim, app().y2Lim]).toEqual([[1, 2], [2, 8]]);
    app().backView();
    app().setY2Lim([3, 9]);
    app().forwardView();
    undoLast();
    expect([app().xLim, app().y2Lim]).toEqual([null, [3, 9]]);
  });

  it("Next view brings a zoom back even when showing other data had dropped it before Previous view", () => {
    zoom([1, 2]);
    app().setActive("a");
    app().setActive("b");
    app().backView();
    app().forwardView();
    expect(app().xLim).toEqual([1, 2]);
  });

  it("an edit undone after Previous view took the zoom before it does not bring that zoom's right range back", () => {
    zoom([1, 2], [3, 4], [5, 6]);
    app().setY2Lim([7, 8]);
    app().backView();
    undoLast();
    expect([app().xLim, app().y2Lim, app().history.length, app().viewHistory.length]).toEqual([[0, 4], null, 0, 0]);
  });

  it("a right range set, then a reset: undone one by one, it goes back to auto", () => {
    app().setY2Lim([2, 8]);
    app().recordView({ xLim: [0, 4], yLim: [0, 40], y2Lim: [2, 8] }, { xLim: null, yLim: null, y2Lim: null });
    undoLast();
    expect(app().y2Lim).toEqual([2, 8]);
    undoLast();
    expect([app().y2Lim, app().history.length]).toEqual([null, 0]);
  });

  it("Next view does not bring back the range of an Axis popup edit undone since", () => {
    zoom([1, 2]);
    createPopupSession(app, "format axis").run(() => (app().setXScale("log"), app().setXLim([5, 6])));
    app().backView();
    undoLast();
    expect(app().xScale).toBe("linear");
    app().forwardView();
    expect(app().xLim).toEqual([1, 2]);
  });

  it("Next view keeps a range that an edit still in force had set, other edits made since or not", () => {
    zoom([1, 2], [3, 4], [5, 6]);
    createPopupSession(app, "format axis").run(() => (app().setXScale("log"), app().setXLim([5, 6])));
    app().setY2Lim([20, 30]);
    app().backView();
    app().setPlotTitle("t");
    app().forwardView();
    expect([app().xLim, app().y2Lim]).toEqual([[5, 6], [20, 30]]);
  });

  it("undoing an edit does not bring back the right range of a zoom taken back, even once a new zoom replaced it", () => {
    zoom([1, 2], [3, 4], [5, 6]);
    app().setCellValue("b", 0, 0, 99);
    app().backView();
    zoom([1, 3], [3, 5], [6, 7]);
    undoLast();
    undoLast();
    expect([app().datasets[1].data.values[0][0], app().y2Lim]).toEqual([10, null]);
  });

  it("after Previous view, undoing an Axis popup range or a smart auto-scale still takes the limits back", () => {
    createPopupSession(app, "format axis").run(() => (app().setXScale("log"), app().setXLim([5, 6]))); // Y stays on auto
    zoom([5.2, 5.8], [1, 2]);
    app().backView();
    undoLast();
    expect([app().xLim, app().yLim, app().history.length]).toEqual([null, null, 0]);
    expect(app().xScale).toBe("linear");
    zoom([1, 2]);
    smartScale([[1, 10, 1000], [1, 2, 3]]);
    zoom([10, 20]);
    app().backView();
    undoLast();
    expect([app().xScale, app().xLim]).toEqual(["linear", [1, 2]]);
  });

  it("Previous view and Redo over a smart auto-scale return to its auto axes", () => {
    zoom([1, 2]);
    smartScale([[1, 10, 1000], [1, 2, 3]]);
    const was = picture();
    app().backView();
    redoLast();
    expect(picture()).toEqual(was);
  });

  it("one set after a zoom that did move it returns too", () => {
    zoom([1, 2], [3, 4], [5, 6]);
    app().setY2Lim([2, 8]);
    const was = picture();
    app().backView();
    redoLast();
    expect(picture()).toEqual(was);
    app().backView();
    app().forwardView();
    expect(picture()).toEqual(was);
  });

  it("an edit that set the right range itself still takes it back past a later zoom", () => {
    app().setY2Lim([2, 8]);
    zoom([1, 2], [3, 4], [5, 6]);
    app().undo(); // the Undo history list, or a notice's button
    expect(app().y2Lim).toBeNull();
  });

  it("the scroller, which writes as it goes, is undone to where it started", () => {
    zoom([1, 2]);
    const before = picture();
    scrollAxisTo("x", { min: 0, max: 10 } as never, 0.5);
    expect(app().xLim).not.toEqual([1, 2]);
    undoLast(); // still held: settled first
    expect(picture()).toEqual(before);
  });
});

describe("redo", () => {
  it("a new edit ends the redo of a zoom undone before it; Next view still reaches it", () => {
    zoom([1, 2]);
    undoLast();
    app().setPlotTitle("t");
    redoLast();
    expect(app().xLim).toBeNull();
    app().forwardView();
    expect(app().xLim).toEqual([1, 2]);
  });

  it("a zoom does not end the redo of an edit: undo, zoom to look, redo", () => {
    app().setCellValue("b", 0, 0, 99);
    undoLast();
    zoom([1, 2]);
    redoLast();
    expect([app().datasets[1].data.values[0][0], app().xLim]).toEqual([99, [1, 2]]);
    undoLast();
    undoLast();
    expect([app().datasets[1].data.values[0][0], app().xLim]).toEqual([10, null]);
  });

  it("Previous view under a newer edit is an undo of that zoom: Redo brings it back, Undo goes on", () => {
    zoom([1, 2]);
    app().setPlotTitle("t");
    app().backView();
    expect([app().xLim, app().plotTitle]).toEqual([[0, 4], "t"]);
    undoLast();
    expect(app().plotTitle).toBe("");
    redoLast();
    redoLast();
    expect([app().xLim, app().plotTitle]).toEqual([[1, 2], "t"]);
  });
});

describe("steps in both stacks (a drag on an axis strip)", () => {
  const held = { xLim: [0, 4], yLim: [0, 40] } as never;

  it("is one step, under its own name", () => {
    commitViewAxis("x", [1, 2], "pan", held);
    expect(undoRoute.label!(app())).toBe("pan X axis");
    undoLast();
    expect(app().xLim).toBeNull();
    expect(notices()).toEqual(["Undid: pan X axis"]);
    expect([app().history.length, app().viewHistory.length]).toEqual([0, 0]);
    redoLast();
    expect(app().xLim).toEqual([1, 2]);
  });

  it("redone with another graph in front, it moves its own graph", () => {
    app().focusWindow("A");
    commitViewAxis("x", [1, 2], "pan", held);
    undoLast();
    app().focusWindow("B");
    redoLast();
    expect([app().focusedWindowId, app().xLim]).toEqual(["A", [1, 2]]);
    expect([app().future.length, app().viewFuture.length]).toEqual([0, 0]);
    app().focusWindow("B");
    expect(app().xLim).toBeNull();
  });

  it("so does an edit from the Axis popup, whose limits go with it", () => {
    createPopupSession(app, "format axis").run(() => (app().setXScale("log"), app().setXLim([5, 6])));
    app().focusWindow("A");
    undoLast();
    expect([app().focusedWindowId, app().xScale, app().xLim]).toEqual(["B", "linear", null]);
    app().focusWindow("A");
    redoLast();
    expect([app().focusedWindowId, app().xScale, app().xLim]).toEqual(["B", "log", [5, 6]]);
  });

  it("is brought again once, also after its zoom was dropped", () => {
    commitViewAxis("x", [1, 2], "pan", held);
    commitViewAxis("x", [1.2, 1.8], "zoom", held);
    undoLast();
    app().setActive("a");
    app().setActive("b");
    redoLast();
    expect(app().xLim).toEqual([1.2, 1.8]);
    redoLast();
    expect(notices().at(-1)).toBe("nothing to redo");
  });

  it("a plain zoom on one graph leaves another graph's axis drags whole", () => {
    app().focusWindow("A");
    commitViewAxis("x", [1, 2], "pan", held);
    app().focusWindow("B");
    zoom([1, 3]);
    undoLast();
    app().focusWindow("A");
    undoLast();
    expect(app().xLim).toBeNull();
    expect(app().history).toHaveLength(0);
  });

  it("stays one step when a purged dataset is taken out of the snapshots", () => {
    commitViewAxis("x", [1, 2], "pan", held);
    useApp.setState((s) => scrubDatasetsFromHistory(s, ["a"]));
    undoLast();
    expect([app().xLim, app().history.length, app().viewHistory.length]).toEqual([null, 0, 0]);
  });
});

describe("what counts as a step", () => {
  it("a zoom ends a run of edits that would fold together", () => {
    const filter = (min: number) => app().recordHistoryCoalesced(`filter ${min}`, "filter:b");
    filter(1);
    zoom([1, 2]);
    filter(2);
    expect(app().history).toHaveLength(2);
    undoLast();
    undoLast();
    expect([app().xLim, app().history.length]).toEqual([null, 1]);
  });

  it("a range typed in the Inspector is one, and the other axis keeps its tick step", () => {
    useApp.setState({ yStep: 2 });
    app().removeDatasets(["a"]);
    commitTypedLim("x", [1, null]);
    expect([app().xLim, app().yStep]).toEqual([[1, null], 2]);
    undoLast();
    expect([app().xLim, app().datasets.length]).toEqual([null, 1]);
    redoLast();
    app().backView();
    app().forwardView();
    expect([app().xLim, app().yStep]).toEqual([[1, null], 2]);
  });

  it("smart auto-scale is one, its cleared limits included", () => {
    zoom([1, 2]);
    smartScale([[1, 10, 1000], [1, 2, 3]]);
    expect([app().xScale, app().xLim, app().history.length]).toEqual(["log", null, 1]);
    undoLast();
    expect([app().xScale, app().xLim]).toEqual(["linear", [1, 2]]);
  });

  it("a zoom of the right axis alone is one", () => {
    app().recordView({ xLim: null, yLim: null, y2Lim: null }, { xLim: null, yLim: null, y2Lim: [1, 2] });
    expect(app().y2Lim).toEqual([1, 2]);
    undoLast();
    expect(app().y2Lim).toBeNull();
  });

  it("a reset of a view already on auto is not one", () => {
    app().recordView({ xLim: [0, 4], yLim: [0, 40] }, { xLim: null, yLim: null });
    expect(app().viewHistory).toHaveLength(0);
  });
});

describe("the notice", () => {
  it.each([
    ["zoom", () => zoom([1, 2])],
    ["pan", () => zoom([1, 5])],
    ["reset view", () => (zoom([1, 2]), app().recordView({ xLim: [1, 2], yLim: [0, 40] }, { xLim: null, yLim: null }))],
    ["add dataset c", () => app().addDataset(sheet("c"))],
  ])("names a %s, on undo and on redo", (name, act) => {
    act();
    undoLast();
    expect(notices()).toEqual([`Undid: ${name}`]);
    redoLast();
    expect(notices()).toEqual([`Redid: ${name}`]);
  });

  it("a run of presses keeps one notice; a pause starts another", () => {
    for (let i = 0; i < 6; i++) zoom([1, 10 + i * 3]);
    undoLast();
    const { id } = useToasts.getState().toasts[0];
    vi.advanceTimersByTime(BURST_MS - 1);
    undoLast();
    undoLast();
    expect(useToasts.getState().toasts.map((t) => [t.id, t.msg])).toEqual([[id, "Undid: zoom (3 steps)"]]);
    vi.advanceTimersByTime(BURST_MS);
    undoLast();
    expect(useToasts.getState().toasts).toHaveLength(1);
    expect(useToasts.getState().toasts[0].id).not.toBe(id);
  });

  it("a run that outlasts a notice keeps it, counting on, until the run is over", () => {
    for (let i = 0; i < 9; i++) zoom([1, 10 + i * 3]);
    undoLast();
    const { id } = useToasts.getState().toasts[0];
    for (let i = 0; i < 7; i++) {
      vi.advanceTimersByTime(BURST_MS - 100);
      undoLast();
    }
    expect(useToasts.getState().toasts.map((t) => [t.id, t.msg])).toEqual([[id, "Undid: zoom (8 steps)"]]);
    // Turning round starts a run, and a notice, of its own, which lasts as long.
    vi.advanceTimersByTime(300);
    redoLast();
    const back = useToasts.getState().toasts[0].id;
    for (let i = 0; i < 7; i++) {
      vi.advanceTimersByTime(300);
      redoLast();
    }
    expect(useToasts.getState().toasts.map((t) => [t.id, t.msg])).toEqual([[back, "Redid: zoom (8 steps)"]]);
    vi.advanceTimersByTime(5000);
    expect(notices()).toEqual([]);
  });

  it("says when there is nothing", () => {
    undoLast();
    redoLast();
    expect(notices()).toEqual(["nothing to undo", "nothing to redo"]);
  });
});
