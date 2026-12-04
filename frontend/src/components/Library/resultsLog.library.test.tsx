// The results log through the real writer (`registerAnalysisResult`, store/analysisResultActions.ts) and the real Library group:
// a result committed now is logged once with its numbers; an opened project's old results and an undo/redo are not; the imported
// Origin log is shown apart; Open result, Copy, Export as text and Clear work.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ANALYSIS_RESULT_VERSION, type AnalysisResult } from "../../lib/analysisResult";
import { resultsLogAsText } from "../../lib/resultsLogText";
import { registerAnalysisResult } from "../../store/analysisResultActions";
import { watchResultsLog } from "../../store/resultsLogWatch";
import { useApp } from "../../store/useApp";
import ResultsLogSection from "./ResultsLogSection";

vi.mock("../overlays/ConfirmDialog", () => ({ askConfirm: vi.fn(async () => true) }));

const ds = { id: "d1", name: "run1.dat", data: { time: [0], values: [[1]], labels: ["a"], units: [""], metadata: {} } };
const result = (id: string, createdAt: string): AnalysisResult => ({
  version: ANALYSIS_RESULT_VERSION, id, name: "Curve fit: Gaussian", producer: { id: "curvefit", label: "Curve fit", version: 1 },
  sources: [{ datasetId: "d1", role: "input" }], outputs: [], scalarValues: { x0: 1.23456789, fwhm: 0.5, note: null }, warnings: [], createdAt,
});

let stop: () => void;
beforeAll(async () => { await import("../../store/projectNotesRun"); });
beforeEach(() => {
  useApp.setState({ datasets: [ds as never], analysisResults: [], resultsLog: [], openAnalysisResultId: null, history: [], future: [] });
  stop = watchResultsLog();
});
afterEach(() => stop());

describe("results log", () => {
  it("logs a result committed now, once, with its numbers; Open result opens it", async () => {
    render(<ResultsLogSection />);
    act(() => registerAnalysisResult(result("r1", new Date().toISOString()), false));
    await waitFor(() => expect(useApp.getState().resultsLog).toHaveLength(1));
    const e = useApp.getState().resultsLog[0];
    expect([e.what, e.data, e.summary, e.resultId]).toEqual(["Curve fit: Gaussian", "run1.dat", "x0 = 1.2346, fwhm = 0.5", "r1"]);
    fireEvent.click(await screen.findByRole("button", { name: /Results log/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Open result" }));
    expect(useApp.getState().openAnalysisResultId).toBe("r1");
  });

  it("does not log results that came with an opened project, and never twice for an undo then redo", async () => {
    act(() => useApp.setState({ analysisResults: [result("old", "2020-01-01T00:00:00Z")] }));
    act(() => registerAnalysisResult(result("old2", "2020-01-01T00:00:00Z"), false));
    await new Promise((r) => setTimeout(r, 30));
    expect(useApp.getState().resultsLog).toHaveLength(0);
    const fresh = result("r2", new Date().toISOString());
    act(() => registerAnalysisResult(fresh, false));
    await waitFor(() => expect(useApp.getState().resultsLog).toHaveLength(1));
    act(() => useApp.setState({ analysisResults: [] }));
    act(() => registerAnalysisResult(fresh, false)); // as a redo would
    await new Promise((r) => setTimeout(r, 30));
    expect(useApp.getState().resultsLog).toHaveLength(1);
  });

  it("shows the imported Origin log first and apart, and the Open button only while the result exists", async () => {
    useApp.setState({
      datasets: [{ ...ds, data: { ...ds.data, metadata: { origin_results_log: "[1/1/2019] subtract_line" } } } as never],
      resultsLog: [{ id: "l1", at: Date.UTC(2026, 0, 2), what: "Fit", data: "run1.dat", summary: "a = 1", resultId: "gone" }],
    });
    render(<ResultsLogSection />);
    fireEvent.click(await screen.findByRole("button", { name: /Results log/ }));
    const group = screen.getByTestId("results-log-group");
    const text = group.textContent ?? "";
    expect(text.indexOf("Imported from Origin")).toBeLessThan(text.indexOf("Run in this project"));
    expect(within(group).queryByRole("button", { name: "Open result" })).toBeNull(); // its result is gone
  });

  it("Copy writes the text, Export as text saves a file, Clear empties the log but keeps results", async () => {
    const entries = [{ id: "l1", at: 1_700_000_000_000, what: "Fit", data: "run1.dat", summary: "a = 1" }];
    useApp.setState({ resultsLog: entries, analysisResults: [result("r9", "2020-01-01T00:00:00Z")] });
    const writeText = vi.fn(async () => undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<ResultsLogSection />);
    fireEvent.click(await screen.findByRole("button", { name: /Results log/ }));
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await waitFor(() => expect(useApp.getState().status).toMatch(/copied the results log/));
    expect(writeText).toHaveBeenCalledWith(resultsLogAsText(entries));
    expect(resultsLogAsText(entries)).toMatch(/\] Fit\n {2}data: run1\.dat\n {2}a = 1\n$/);
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    fireEvent.click(screen.getByRole("button", { name: "Export as text" }));
    expect(URL.createObjectURL).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(useApp.getState().resultsLog).toHaveLength(0));
    expect(useApp.getState().analysisResults).toHaveLength(1);
  });
});
