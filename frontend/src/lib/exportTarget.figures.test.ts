// Audit 1.1 (WORKBENCH_REPLACEMENT_GAP_AUDIT_2026-12-12): two figure windows ("Raw", "Fit") over ONE
// dataset share the dataset id, so a quick export that pins only the dataset can write the other window.
// The REAL store and spec builder; only the dialog and the network call are replaced.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { askParams } from "../components/overlays/ParamDialog";
import { exportFigure } from "./api/figures";
import { runExportFigureCommand } from "./exportFigureCommand";
import { askConfirm } from "../store/confirmDialog";
import { useApp } from "../store/useApp";
import { exportTarget, exportTargetChange } from "./exportTarget";

vi.mock("./api/figures", () => ({ exportFigure: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../components/overlays/ParamDialog", () => ({ askParams: vi.fn() }));
vi.mock("../store/confirmDialog", () => ({ askConfirm: vi.fn().mockResolvedValue(false) }));

const ANSWERS = { fmt: "pdf", style: "default", dpi: 300, title: "", x_label: "", y_label: "" };
const app = () => useApp.getState();
const ds = { id: "d1", name: "scan.dat", data: { time: [0, 1, 2, 3], values: [[1, 10], [2, 20], [3, 30], [4, 40]], labels: ["A", "B"], units: ["", ""], metadata: {} } };
let rawId = "";
let fitId = "";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(askConfirm).mockResolvedValue(false);
  vi.mocked(askParams).mockResolvedValue(ANSWERS);
  useApp.setState({ datasets: [structuredClone(ds)], activeId: "d1", selectedIds: [], librarySelection: null, plotWindows: [], focusedWindowId: null, editableFigures: [], pages: [], techniqueViewMemory: {}, history: [], future: [], status: "", seriesStyles: {}, xLim: null, yLim: null });
  rawId = app().createWindow("d1", undefined, "Raw");
  app().focusWindow(rawId);
  app().setYKeys([0, 1]);
  app().setXLim([0, 3]);
  fitId = app().createWindow("d1", undefined, "Fit");
  app().focusWindow(fitId);
  app().setYKeys([0]);
  app().setXLim([1, 2]);
  app().focusWindow(rawId);
});

const body = () => vi.mocked(exportFigure).mock.calls[0][0];

describe("quick export is pinned to the figure window it was opened from", () => {
  it("exports Raw's limits and traces, named Raw in the title and the file", async () => {
    await runExportFigureCommand(useApp.getState);
    expect(vi.mocked(askParams).mock.calls[0][0]).toBe("Export figure — Raw (scan.dat)");
    expect(body().overrides?.x_lim).toEqual([0, 3]);
    expect(body().filename).toBe("Raw");
  });

  it("focus moved to Fit while the dialog was open: nothing is written, the reason is given, Cancel leaves both", async () => {
    vi.mocked(askParams).mockImplementationOnce(async () => { app().focusWindow(fitId); return ANSWERS; });
    await runExportFigureCommand(useApp.getState);
    expect(exportFigure).not.toHaveBeenCalled();
    expect(vi.mocked(askConfirm).mock.calls[0][1]).toBe("The figure in front changed from “Raw” to “Fit” while the dialog was open. Export “Fit” instead?");
    expect(app().plotWindows.find((w) => w.id === rawId)?.title).toBe("Raw");
    expect(app().xLim).toEqual([1, 2]); // Fit's own view, untouched
  });

  it("accepting the offer reopens export for the figure now in front", async () => {
    vi.mocked(askConfirm).mockResolvedValueOnce(true);
    vi.mocked(askParams).mockImplementationOnce(async () => { app().focusWindow(fitId); return ANSWERS; });
    await runExportFigureCommand(useApp.getState);
    expect(vi.mocked(askParams).mock.calls[1][0]).toBe("Export figure — Fit (scan.dat)");
    expect(body().overrides?.x_lim).toEqual([1, 2]);
    expect(body().filename).toBe("Fit");
  });

  it("Raw edited while the dialog was open: nothing is written", async () => {
    vi.mocked(askParams).mockImplementationOnce(async () => { app().setXLim([0, 100]); return ANSWERS; });
    await runExportFigureCommand(useApp.getState);
    expect(exportFigure).not.toHaveBeenCalled();
    expect(vi.mocked(askConfirm).mock.calls[0][1]).toContain("“Raw” was edited");
  });

  it("Raw closed while the dialog was open: nothing is written", async () => {
    vi.mocked(askParams).mockImplementationOnce(async () => { app().closeWindow(rawId); return ANSWERS; });
    await runExportFigureCommand(useApp.getState);
    expect(exportFigure).not.toHaveBeenCalled();
    expect(app().status).toContain("Export cancelled");
  });

  it("the different-dataset guard still applies", async () => {
    vi.mocked(askParams).mockImplementationOnce(async () => { useApp.setState({ activeId: "other" }); return ANSWERS; });
    await runExportFigureCommand(useApp.getState);
    expect(exportFigure).not.toHaveBeenCalled();
    expect(app().status).toContain("active graph changed");
  });
});

describe("exportTarget resolver", () => {
  it("pins the focused window, its source and the figure name", () => {
    const t = exportTarget(useApp.getState)!;
    expect([t.id, t.windowId, t.figureName, t.stem]).toEqual(["d1", rawId, "Raw", "Raw"]);
    expect(exportTargetChange(useApp.getState, t)).toBeNull();
  });
  it("a refocus with no edit is not a change once focus returns", () => {
    const t = exportTarget(useApp.getState)!;
    app().focusWindow(fitId);
    expect(exportTargetChange(useApp.getState, t)).toContain("“Fit”");
    app().focusWindow(rawId);
    expect(exportTargetChange(useApp.getState, t)).toBeNull();
  });
  it("a blank-titled window falls back to the dataset name; unsafe characters leave the file name", () => {
    app().renameWindow(rawId, "a/b: c");
    expect(exportTarget(useApp.getState)!.stem).toBe("a_b_ c");
    app().renameWindow(rawId, "");
    const t = exportTarget(useApp.getState)!;
    expect([t.title, t.stem]).toEqual(["Export figure — scan.dat", "scan"]);
  });
  it("a store with no windows keeps the dataset-only target", () => {
    useApp.setState({ plotWindows: [], focusedWindowId: null });
    const t = exportTarget(useApp.getState)!;
    expect([t.windowId, t.revision, t.stem]).toEqual([null, null, "scan"]);
  });
  it("a sheet of a multi-sheet workbook is named <workbook>_<sheet>; a window title the user set wins", () => {
    useApp.setState({ datasets: [{ ...structuredClone(ds), name: "mixed.xlsx:Fit data" }], plotWindows: [], focusedWindowId: null });
    expect(exportTarget(useApp.getState)!.stem).toBe("mixed_Fit data"); // no window: the dataset-only target
    const w = app().createWindow("d1", undefined, "Fig 3/a");
    app().focusWindow(w);
    expect(exportTarget(useApp.getState)!.stem).toBe("Fig 3_a");
  });
});
