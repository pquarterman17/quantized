// Reopening a result into a tool WITHOUT its own range (Surface fit, Ellipse fit) is driven by state, never a timer: the
// recorded window is written at once (a tool that never seeds a slot of its own reads it from there), and a
// tool that seeds on mount, replacing the slot, gets it back the moment it seeds, however long that takes. One that
// closes first is left alone. A range tool's slot is never touched.

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FIT_MODEL_PRODUCER } from "../lib/fitModelRecipe";
import { TIME_SERIES_RESULT } from "../lib/toolResultKinds";
import { analysisDataFingerprint } from "../lib/analysisResultFreshness";
import type { Dataset } from "../lib/types";
import { useAnalysisCommit } from "../components/workshops/resultcommit/useAnalysisCommit";
import type { AnalysisOutputCommit } from "./analysisOutputCommit";
import { seedAnalysisSelection, toolSelectionOf, useAnalysisSelection, worksheetSelection } from "./analysisSelection";
import { reopenOnRecordedRows } from "./recordedRangeNav";
import { rangeToolOfProducer } from "./savedRowRange";
import { useApp } from "./useApp";
import { openWorksheetRowRange } from "./worksheetAnalysisHandoff";

const SHEET: Dataset = {
  id: "d1", name: "run.csv",
  data: { time: [0, 1, 2, 3, 4, 5], values: [[1], [2], [3], [4], [5], [6]], labels: ["v"], units: [""], metadata: {} },
};
const request: AnalysisOutputCommit = {
  producer: { id: "surface-fit", label: "Surface fit", version: 1 }, sourceId: "d1", computedOn: analysisDataFingerprint(SHEET),
  settings: { a: 1 }, output: () => ({ name: "out", data: { time: [0], values: [[1]], labels: ["o"], units: [""], metadata: {} } }),
};
const WINDOW = { from: 1, to: 3 };

/** A Surface fit output saved under worksheet rows 2-4, then the window closed. */
function savedUnderRows() {
  act(() => openWorksheetRowRange("d1", [1, 2, 3]));
  const { result } = renderHook(() => useAnalysisCommit(request));
  act(() => { expect(result.current.commit()).toMatchObject({ kind: "created" }); });
  const saved = useApp.getState().analysisResults[0]!;
  const output = useApp.getState().datasets.find((d) => d.id === saved.outputs[0]?.datasetId);
  act(() => useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} }));
  useApp.setState({ activeId: "d1" }); // the commit made the output the active sheet; the tool reads the source
  return { saved, meta: output?.data.metadata };
}
const window_ = () => worksheetSelection(useAnalysisSelection.getState())?.items[0]?.rowRange ?? null;
const open = { on: false };

beforeEach(() => {
  open.on = false;
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useApp.setState({ datasets: [SHEET], activeId: "d1", analysisResults: [], history: [], future: [], status: "", staleDatasets: [], selection: null });
  vi.useFakeTimers({ toFake: ["setTimeout", "setInterval"] });
});
afterEach(() => vi.useRealTimers());

const reopen = (saved: ReturnType<typeof savedUnderRows>) =>
  reopenOnRecordedRows(saved.saved, saved.meta, () => { open.on = true; }, () => open.on);

describe("a tool without its own range", () => {
  it("that is opening holds the window at once and again after its mount's seed, however long that takes (no timer)", () => {
    const saved = savedUnderRows();
    expect(reopen(saved)).toBe(true);
    expect(window_()).toEqual(WINDOW); // a tool that never seeds reads it from here
    vi.advanceTimersByTime(60_000); // far past the old 1.5 s wait
    expect(useApp.getState().status).toMatch(/reopened on the recorded rows 2-4/);
    act(() => { seedAnalysisSelection("surface-fit", "tool-default"); }); // the tool mounts and seeds its slot, with no window
    expect(window_()).toEqual(WINDOW);
  });

  it("says it reopened on the recorded rows only once the slot holds them, even with no worksheet selection at all", () => {
    const saved = savedUnderRows();
    useApp.getState().setStatus("");
    reopen(saved);
    expect(window_()).toEqual(WINDOW);
    expect(useApp.getState().status).toMatch(/reopened on the recorded rows 2-4/);
  });

  it("that was already open takes the window at once", () => {
    const saved = savedUnderRows();
    open.on = true;
    act(() => { seedAnalysisSelection("surface-fit", "tool-default"); });
    expect(window_()).toBeNull();
    expect(reopen(saved)).toBe(true);
    expect(window_()).toEqual(WINDOW);
  });

  it("puts the window back once if the mount's seed replaces what was filled", () => {
    const saved = savedUnderRows();
    open.on = true;
    act(() => { seedAnalysisSelection("surface-fit", "tool-default"); });
    reopen(saved);
    act(() => { seedAnalysisSelection("surface-fit", "tool-default"); }); // a re-seed carries no window
    expect(window_()).toEqual(WINDOW);
  });

  it("that closes before it seeded is left alone: a later selection gets no window", () => {
    const saved = savedUnderRows();
    reopen(saved);
    open.on = false; // closed before it ever mounted
    act(() => { seedAnalysisSelection("surface-fit", "tool-default"); });
    expect(window_()).toBeNull();
    act(() => { seedAnalysisSelection("surface-fit", "tool-default"); });
    expect(window_()).toBeNull();
  });

  it("never writes the window into a range tool's slot", () => {
    const saved = savedUnderRows();
    act(() => { seedAnalysisSelection("peaks", "tool-default"); });
    act(() => useAnalysisSelection.getState().updateItem("d1", { rowRange: { from: 0, to: 4 } }, "peaks"));
    reopen(saved);
    act(() => { seedAnalysisSelection("surface-fit", "tool-default"); });
    expect(window_()).toEqual(WINDOW);
    expect(toolSelectionOf(useAnalysisSelection.getState(), "peaks")?.items[0]?.rowRange).toEqual({ from: 0, to: 4 });
  });
});

describe("the producers whose tool has its own range (Fit Y by X, Variability, Fit Model, Tabulate, Time series)", () => {
  it("are all routed to that tool's own slot, never the shared one", () => {
    const own: Record<string, string> = {
      "fit-y-by-x": "fit-y-by-x", "variability-analysis": "variability", [FIT_MODEL_PRODUCER]: "fit-model",
      "fit-model-columns": "fit-model", tabulate: "tabulate", [TIME_SERIES_RESULT]: "time-series", "time-series": "time-series",
    };
    for (const [id, tool] of Object.entries(own)) expect(rangeToolOfProducer(id), id).toBe(tool);
  });
});
