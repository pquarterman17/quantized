import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AnalysisTool } from "../lib/analysisCenter";
import type { Dataset } from "../lib/types";
import { launchAnalysisCenterTool } from "./analysisCenterRun";
import { useToasts } from "./toasts";
import { useApp } from "./useApp";
import { seedWorksheetAnalysisSelection, useAnalysisSelection } from "./analysisSelection";

function dataset(id = "d1"): Dataset {
  return {
    id,
    name: `${id}.csv`,
    data: {
      time: [0, 1, 2],
      values: [[1], [2], [3]],
      labels: ["Signal"],
      units: [""],
      metadata: {},
    },
  };
}

function tool(run = vi.fn()): AnalysisTool {
  return {
    action: { id: "curvefit", group: "Analyze", label: "Test tool…", run },
    category: "Fit",
    requiredInputs: "one numeric response",
    datasetRequired: true,
    available: true,
    recommended: true,
    searchText: "test tool",
  };
}

const realResolveDataset = useApp.getState().resolveDataset;

beforeEach(() => {
  useToasts.setState({ toasts: [] });
  useApp.setState({
    datasets: [],
    activeId: null,
    selectedIds: [],
    stageTab: "analysis",
    status: "",
    resolveDataset: realResolveDataset,
  });
  useAnalysisSelection.setState({ toolId: null, selection: null });
});

describe("Analysis Center launch bridge", () => {
  it("returns to the dataset's plot intent and runs the canonical action exactly once", async () => {
    const source = dataset();
    const selected = tool();
    const beforeRun = vi.fn();
    useApp.setState({ datasets: [source], activeId: source.id });

    await launchAnalysisCenterTool(selected, source.id, beforeRun);

    expect(beforeRun).toHaveBeenCalledOnce();
    expect(selected.action.run).toHaveBeenCalledOnce();
    expect(useApp.getState().stageTab).toBe("plot");
  });

  it("adopts an exact worksheet handoff instead of replacing it with plot state", async () => {
    const source = dataset();
    const selected = tool();
    useApp.setState({ datasets: [source], activeId: source.id, selection: { datasetId: source.id, rows: [1] } });
    seedWorksheetAnalysisSelection(source.id, [0], [1]);

    await launchAnalysisCenterTool(selected, source.id, vi.fn());

    expect(useAnalysisSelection.getState()).toMatchObject({
      toolId: "curvefit",
      selection: { source: "worksheet", items: [{ datasetId: source.id, rowIds: [1] }] },
    });
  });

  it("hands a worksheet row range to the Test chooser under its WINDOW id (the command is stats-chooser)", async () => {
    const source = dataset();
    const chooser: AnalysisTool = { ...tool(), action: { id: "stats-chooser", group: "Analyze", label: "Test chooser…", run: vi.fn() } };
    useApp.setState({ datasets: [source], activeId: source.id });
    seedWorksheetAnalysisSelection(source.id, [0], [], { from: 0, to: 1 });

    await launchAnalysisCenterTool(chooser, source.id, vi.fn());

    expect(useAnalysisSelection.getState().toolId).toBe("statschooser");
    expect(useAnalysisSelection.getState().selection?.items[0]?.rowRange).toEqual({ from: 0, to: 1 });
  });

  it("does not launch against a different active worksheet after lazy data resolves", async () => {
    const preview = {
      ...dataset(),
      pending: { kind: "path" as const, path: "C:/project.opju", bookId: "b1", rows: 3000, cols: 1 },
    };
    const full = { ...preview, pending: undefined };
    let finish!: (value: Dataset) => void;
    const resolveDataset = vi.fn(() => new Promise<Dataset>((resolve) => { finish = resolve; }));
    const selected = tool();
    const beforeRun = vi.fn();
    useApp.setState({ datasets: [preview, dataset("d2")], activeId: preview.id, resolveDataset });

    const launch = launchAnalysisCenterTool(selected, preview.id, beforeRun);
    useApp.setState({ activeId: "d2" });
    finish(full);
    await launch;

    expect(beforeRun).not.toHaveBeenCalled();
    expect(selected.action.run).not.toHaveBeenCalled();
    expect(useApp.getState().status).toMatch(/skipped: the active worksheet changed/);
  });

  it("does not launch after the user leaves the Analysis Center while data resolves", async () => {
    const preview = {
      ...dataset(),
      pending: { kind: "path" as const, path: "C:/project.opju", bookId: "b1", rows: 3000, cols: 1 },
    };
    const full = { ...preview, pending: undefined };
    let finish!: (value: Dataset) => void;
    const resolveDataset = vi.fn(() => new Promise<Dataset>((resolve) => { finish = resolve; }));
    const selected = tool();
    const beforeRun = vi.fn();
    useApp.setState({ datasets: [preview], activeId: preview.id, resolveDataset });

    const launch = launchAnalysisCenterTool(selected, preview.id, beforeRun);
    useApp.setState({ stageTab: "plot" });
    finish(full);
    await launch;

    expect(beforeRun).not.toHaveBeenCalled();
    expect(selected.action.run).not.toHaveBeenCalled();
    expect(useApp.getState().status).toMatch(/skipped: the Analysis Center was closed/);
  });

  it("rechecks compatibility against full Origin data before opening the tool", async () => {
    const preview = {
      ...dataset(),
      pending: { kind: "path" as const, path: "C:/project.opju", bookId: "b1", rows: 3000, cols: 1 },
    };
    const full: Dataset = { ...preview, pending: undefined, data: { time: [], values: [], labels: [], units: [], metadata: {} } };
    const resolveDataset = vi.fn(async () => full);
    const selected = tool();
    const beforeRun = vi.fn();
    useApp.setState({ datasets: [preview], activeId: preview.id, resolveDataset });

    await launchAnalysisCenterTool(selected, preview.id, beforeRun);

    expect(beforeRun).not.toHaveBeenCalled();
    expect(selected.action.run).not.toHaveBeenCalled();
    expect(useApp.getState().stageTab).toBe("analysis");
    expect(useApp.getState().status).toMatch(/was not opened: At least two data rows/);
  });

  it("reports when the selected worksheet was removed before launch", async () => {
    const selected = tool();
    const beforeRun = vi.fn();

    await launchAnalysisCenterTool(selected, "removed", beforeRun);

    expect(beforeRun).not.toHaveBeenCalled();
    expect(selected.action.run).not.toHaveBeenCalled();
    expect(useApp.getState().status).toMatch(/dataset is no longer open/);
    expect(useToasts.getState().toasts.at(-1)?.kind).toBe("danger");
  });

  it("keeps the Center open and never runs an action when full Origin data fails to load", async () => {
    const preview = {
      ...dataset(),
      source: { kind: "path" as const, path: "C:/project.opju" },
      pending: { kind: "path" as const, path: "C:/project.opju", bookId: "b1", rows: 3000, cols: 1 },
    };
    const resolveDataset = vi.fn(async () => { throw new Error("network drive offline"); });
    const selected = tool();
    const beforeRun = vi.fn();
    useApp.setState({ datasets: [preview], activeId: preview.id, resolveDataset });

    await launchAnalysisCenterTool(selected, preview.id, beforeRun);

    expect(beforeRun).not.toHaveBeenCalled();
    expect(selected.action.run).not.toHaveBeenCalled();
    expect(useApp.getState().stageTab).toBe("analysis");
    expect(useApp.getState().status).toContain("network drive offline");
  });
});
