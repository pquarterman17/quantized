// Reopening a result into a tool WITHOUT its own range (Tabulate and the like) is driven by state, never a timer: a tool
// that was already open takes the recorded window at once; one that is opening takes it the moment it seeds its slot,
// however long that takes; one that closes first gives up and says so. A range tool's slot is never touched.

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { analysisDataFingerprint } from "../lib/analysisResultFreshness";
import type { Dataset } from "../lib/types";
import { useAnalysisCommit } from "../components/workshops/resultcommit/useAnalysisCommit";
import type { AnalysisOutputCommit } from "./analysisOutputCommit";
import { seedAnalysisSelection, toolSelectionOf, useAnalysisSelection, worksheetSelection } from "./analysisSelection";
import { reopenOnRecordedRows } from "./recordedRangeNav";
import { useApp } from "./useApp";
import { openWorksheetRowRange } from "./worksheetAnalysisHandoff";

const SHEET: Dataset = {
  id: "d1", name: "run.csv",
  data: { time: [0, 1, 2, 3, 4, 5], values: [[1], [2], [3], [4], [5], [6]], labels: ["v"], units: [""], metadata: {} },
};
const request: AnalysisOutputCommit = {
  producer: { id: "tabulate", label: "Tabulate", version: 1 }, sourceId: "d1", computedOn: analysisDataFingerprint(SHEET),
  settings: { a: 1 }, output: () => ({ name: "out", data: { time: [0], values: [[1]], labels: ["o"], units: [""], metadata: {} } }),
};
const WINDOW = { from: 1, to: 3 };

/** A Tabulate output saved under worksheet rows 2-4, then the window closed. */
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
  it("that is opening takes the window the moment it seeds, however long that takes (no timer)", () => {
    const saved = savedUnderRows();
    expect(reopen(saved)).toBe(true);
    expect(window_()).toBeNull(); // nothing to fill yet
    vi.advanceTimersByTime(60_000); // far past the old 1.5 s wait
    expect(useApp.getState().status).not.toMatch(/did not take/);
    act(() => { seedAnalysisSelection("tabulate", "tool-default"); }); // the tool mounts and seeds its slot
    expect(window_()).toEqual(WINDOW);
  });

  it("that was already open takes the window at once", () => {
    const saved = savedUnderRows();
    open.on = true;
    act(() => { seedAnalysisSelection("tabulate", "tool-default"); });
    expect(window_()).toBeNull();
    expect(reopen(saved)).toBe(true);
    expect(window_()).toEqual(WINDOW);
  });

  it("puts the window back once if the mount's seed replaces what was filled", () => {
    const saved = savedUnderRows();
    open.on = true;
    act(() => { seedAnalysisSelection("tabulate", "tool-default"); });
    reopen(saved);
    act(() => { seedAnalysisSelection("tabulate", "tool-default"); }); // a re-seed carries no window
    expect(window_()).toEqual(WINDOW);
  });

  it("that closes before it seeded gives up, says so, and applies nothing to a later selection", () => {
    const saved = savedUnderRows();
    reopen(saved);
    open.on = false; // closed before it ever mounted
    act(() => { seedAnalysisSelection("tabulate", "tool-default"); });
    expect(useApp.getState().status).toMatch(/did not take the recorded rows/);
    expect(window_()).toBeNull();
    act(() => { seedAnalysisSelection("tabulate", "tool-default"); });
    expect(window_()).toBeNull();
  });

  it("never writes the window into a range tool's slot", () => {
    const saved = savedUnderRows();
    act(() => { seedAnalysisSelection("peaks", "tool-default"); });
    act(() => useAnalysisSelection.getState().updateItem("d1", { rowRange: { from: 0, to: 4 } }, "peaks"));
    reopen(saved);
    act(() => { seedAnalysisSelection("tabulate", "tool-default"); });
    expect(window_()).toEqual(WINDOW);
    expect(toolSelectionOf(useAnalysisSelection.getState(), "peaks")?.items[0]?.rowRange).toEqual({ from: 0, to: 4 });
  });
});
