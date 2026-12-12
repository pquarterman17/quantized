// Apply keeps the Export figure window open; Ctrl+Z of that Apply must not strand it ("the plot changed -- Cancel and
// reopen"). With no unapplied edits the session follows the plot; with unapplied edits the changed-plot handling stays.

import { beforeEach, describe, expect, it } from "vitest";

import { createFigureDocument } from "../lib/figureDocument";
import { defaultPlotView, type PlotWindow } from "../lib/plotview";
import { selectSessionExportStale, selectSessionLiveDrifted } from "../components/workshops/figurebuilder/canonicalSession";
import { liveWindowDocument } from "./liveWindowDocument";
import { rebaseFigurePublicationOnLive, selectLibrarySessionMoved } from "./publicationRebase";
import { useApp } from "./useApp";

const win = (): PlotWindow => ({
  id: "w1", kind: "plot", title: "Current plot", datasetId: "d1",
  geometry: { x: 0, y: 0, w: 600, h: 400 }, z: 1, winState: "maximized", view: defaultPlotView(),
  document: createFigureDocument({ id: "figure-w1", name: "Current plot", datasetId: "d1", view: defaultPlotView() }),
  bg: "theme", linkGroup: null, pinned: false,
});

beforeEach(() => {
  useApp.setState({
    datasets: [{ id: "d1", name: "Data", data: { time: [0, 1], values: [[2, 3]], labels: ["Y"], units: [""], metadata: {} } }],
    activeId: "d1", selectedIds: ["d1"], plotWindows: [win()], focusedWindowId: "w1",
    figureDocs: [], editableFigures: [], figurePublicationSession: null, history: [], future: [], ...defaultPlotView(),
  });
});

const title = (t: string) => useApp.getState().patchFigurePublicationDraft((d) => ({ ...d, plot: { ...d.plot, view: { ...d.plot.view, plotTitle: t } } }));
const liveTitle = () => liveWindowDocument(useApp.getState(), useApp.getState().plotWindows[0]!)!.plot.view.plotTitle;

describe("Apply then undo (window target)", () => {
  it("re-baselines silently, shows the undone plot, and a further Apply is one history entry", () => {
    const s = () => useApp.getState();
    s().beginFigurePublicationEdit();
    title("First");
    expect(s().applyFigurePublicationEdit()).toBe(true);
    s().undo();
    expect(liveTitle()).not.toBe("First");
    expect(selectSessionExportStale(s())).toBe(true); // the stale check the view's effect listens to
    rebaseFigurePublicationOnLive();
    expect(selectSessionExportStale(s())).toBe(false);
    expect(selectSessionLiveDrifted(s())).toBe(false);
    expect(s().figurePublicationSession?.staleBaseline).toBeUndefined();
    expect(s().figurePublicationSession?.draft.plot.view.plotTitle).toBe(liveTitle()); // the window shows the plot as it now is
    title("Second");
    const history = s().history.length;
    expect(s().applyFigurePublicationEdit()).toBe(true);
    expect(s().history).toHaveLength(history + 1);
    expect(liveTitle()).toBe("Second");
  });

  it("keeps the changed-plot handling when the user has unapplied edits", () => {
    const s = () => useApp.getState();
    s().beginFigurePublicationEdit();
    title("First");
    s().applyFigurePublicationEdit();
    title("Unapplied");
    s().undo();
    rebaseFigurePublicationOnLive(); // what the view's effect runs; refuses to lose the edit
    expect(s().figurePublicationSession?.draft.plot.view.plotTitle).toBe("Unapplied");
    expect(selectSessionExportStale(s())).toBe(true);
    expect(s().applyFigurePublicationEdit()).toBe(false);
    expect(s().figurePublicationSession?.staleBaseline).toBe(true);
  });
});

describe("Apply then undo (library target)", () => {
  it("follows the saved figure back, then Apply works again as one history entry", () => {
    const s = () => useApp.getState();
    useApp.setState({ editableFigures: [createFigureDocument({ id: "figure-lib-1", name: "Saved figure", datasetId: "d1", view: defaultPlotView() })] });
    expect(s().beginFigurePublicationEditForFigure("figure-lib-1")).toBe(true);
    s().patchFigurePublicationDraft((d) => ({ ...d, name: "Renamed" }));
    s().applyFigurePublicationEdit();
    expect(selectLibrarySessionMoved(s())).toBe(false);
    s().undo();
    expect(selectLibrarySessionMoved(s())).toBe(true);
    rebaseFigurePublicationOnLive();
    expect(selectLibrarySessionMoved(s())).toBe(false);
    expect(s().figurePublicationSession?.draft.name).toBe("Saved figure");
    s().patchFigurePublicationDraft((d) => ({ ...d, name: "Again" }));
    const history = s().history.length;
    expect(s().applyFigurePublicationEdit()).toBe(true);
    expect(s().history).toHaveLength(history + 1);
    expect(s().editableFigures[0]!.name).toBe("Again");
  });
});
