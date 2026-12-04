// Plan item 61, W56 through the real result window: the Recalculation select beside Recalculate sets the fit's own mode in one undo
// step; Never says "Frozen" (with "data changed" when it did) and disables Recalculate with the reason; When asked reads Out of date after
// an edit and the numbers stay; choosing a mode never turns the result into "Record changed".
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { fitAnalysisResult } from "../../../lib/fitAnalysisResultLive";
import type { Dataset, FitSpec } from "../../../lib/types";

vi.mock("../../overlays/ToolWindow", () => ({
  default: ({ title, children }: { title: string; children: React.ReactNode }) => <section aria-label={title}>{children}</section>,
}));

import AnalysisResultPanel from "./AnalysisResultPanel";
import { useApp } from "../../../store/useApp";

const SPEC: FitSpec = { model: "Linear", xKey: null, yKey: 0, params: [2, 1], nPoints: 3, range: [0, 2], fittedAt: "2026-11-23T00:00:00Z" };
const source = (v = 1): Dataset => ({ id: "src", name: "Trace", fitSpec: SPEC, data: { time: [0, 1, 2], values: [[v], [3 * v], [5 * v]], labels: ["Signal"], units: ["V"], metadata: {} } });

beforeAll(async () => { await import("../../../store/fitRecalcSet"); });
beforeEach(() => {
  const s = source();
  useApp.setState({
    datasets: [s], activeId: "src", analysisResults: [fitAnalysisResult(s, SPEC)], openAnalysisResultId: "analysis-fit-src",
    staleDatasets: [], staleFits: [], recalcMode: "manual", history: [], future: [], status: "",
  });
});
const select = (): HTMLSelectElement => screen.getByLabelText("Recalculation mode of this fit") as HTMLSelectElement;
const edit = (v: number): void => {
  act(() => {
    useApp.setState((st) => ({ datasets: st.datasets.map((d) => ({ ...d, data: source(v).data })) }));
    useApp.getState().touchDataset("src");
  });
};

describe("Recalculation select of a saved fit", () => {
  it("shows the mode in force (the project's, for a file without one) and changes it in one undo step", async () => {
    render(<AnalysisResultPanel />);
    expect(select().value).toBe("manual"); // the project is on When asked
    expect(screen.getByText("Current")).toBeInTheDocument();
    fireEvent.change(select(), { target: { value: "auto" } });
    await waitFor(() => expect(useApp.getState().datasets[0].fitSpec?.recalc).toBe("auto"));
    expect(useApp.getState().history.length).toBe(1);
    expect(screen.getByText("Current")).toBeInTheDocument(); // still the recorded fit: the mode is not part of "Record changed"
    act(() => useApp.getState().undo());
    expect(useApp.getState().datasets[0].fitSpec?.recalc).toBeUndefined();
  });

  it("Never says Frozen, disables Recalculate with the reason, and is not marked out of date by an edit; it says when the data changed", async () => {
    render(<AnalysisResultPanel />);
    fireEvent.change(select(), { target: { value: "off" } });
    await waitFor(() => expect(screen.getByText("Frozen")).toBeInTheDocument());
    const recalc = screen.getByRole("button", { name: "Recalculate" });
    expect(recalc).toBeDisabled();
    expect(recalc).toHaveAttribute("title", expect.stringMatching(/Never recalculate/));
    edit(5);
    expect(useApp.getState().staleFits).toEqual([]);
    expect(screen.getByText("Frozen, data changed")).toBeInTheDocument();
    expect(useApp.getState().datasets[0].fitSpec?.params).toEqual([2, 1]); // numbers untouched
  });

  it("When asked reads Out of date after an edit, the numbers stay, and Recalculate stays available", async () => {
    render(<AnalysisResultPanel />);
    fireEvent.change(select(), { target: { value: "auto" } });
    await waitFor(() => expect(useApp.getState().datasets[0].fitSpec?.recalc).toBe("auto"));
    fireEvent.change(select(), { target: { value: "manual" } });
    await waitFor(() => expect(useApp.getState().datasets[0].fitSpec?.recalc).toBe("manual"));
    edit(5);
    expect(await screen.findByText("Out of date")).toBeInTheDocument();
    expect(useApp.getState().datasets[0].fitSpec?.params).toEqual([2, 1]);
    expect(screen.getByRole("button", { name: "Recalculate" })).toBeEnabled();
  });
});
