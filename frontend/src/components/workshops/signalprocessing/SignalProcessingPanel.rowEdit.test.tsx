// The recipe Signal Processing saves for a subset of rows follows the worksheet's row edits (wave 40, row-shift-recipes).
// Every step is the user's: type a row range in the window, press "Create new worksheet", then insert rows on the
// worksheet. The linked output's recipe moves and the recorded step stores the moved rows for this worksheet, so a recalculation of the output reads
// the same data rows. Sheet y = 3 + 0.5 x, x = row; rows 11 to 40 are x 10..39, sum 457.5 (np.sum(3 + 0.5*np.arange(10, 40))).

import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DataStruct, Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { recomputeDerivedSheet } from "../../../store/derivedWorksheets";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useSignalOperationSeed } from "../../../store/signalOperationSeed";
import { useApp } from "../../../store/useApp";
import SignalProcessingPanel from "./SignalProcessingPanel";

const { correctionMock, askParamsMock } = vi.hoisted(() => ({ correctionMock: vi.fn(), askParamsMock: vi.fn() }));
vi.mock("../../../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../../lib/api")>()), applyCorrections: correctionMock }));
vi.mock("../../overlays/ParamDialog", () => ({ askParams: askParamsMock }));
vi.mock("../../overlays/ToolWindow", () => ({
  default: ({ title, children }: { title: string; children: ReactNode }) => <section aria-label={title}>{children}</section>,
}));

const X = Array.from({ length: 60 }, (_, i) => i);
const DATA: DataStruct = { time: X, values: X.map((x) => [3 + 0.5 * x]), labels: ["V"], units: ["mV"], metadata: { xUnit: "s" } };
const SHEET: Dataset = { id: "d1", name: "scope", data: DATA };
const sent = () => (correctionMock.mock.calls.at(-1)![0] as { dataset: DataStruct }).dataset;
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });

beforeEach(() => {
  vi.clearAllMocks();
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {} });
  useSignalOperationSeed.setState({ op: null, nonce: 0 });
  correctionMock.mockImplementation(async ({ dataset }: { dataset: DataStruct }) => structuredClone(dataset));
  askParamsMock.mockResolvedValue(null);
  useApp.setState({
    datasets: [SHEET], activeId: "d1", selectedIds: ["d1"], xKey: null, yKeys: [0], seriesOrder: null, xLim: null, plotTool: "pointer", regionPicked: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, selection: null, signalProcessingOpen: true, history: [], future: [], analysisResults: [],
    macroSteps: [], macroRecording: true, namedRanges: [], plotWindows: [], staleDatasets: [], status: "",
  });
});

describe("a recipe saved from Signal Processing on rows 11 to 40", () => {
  it("keeps reading those rows after 5 rows are inserted above them, in the output's recipe and in the recorded step", async () => {
    render(<SignalProcessingPanel />);
    fireEvent.click(await screen.findByTestId("signal-range"));
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", "11");
    type("Row to", "40");
    await waitFor(() => expect(sent().time).toEqual(X.slice(10, 40)));
    await waitFor(() => expect(screen.getByRole("button", { name: "Create new worksheet" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Create new worksheet" }));
    await waitFor(() => expect(useApp.getState().datasets.some((d) => d.derivedFrom?.datasetId === "d1")).toBe(true));
    const out = () => useApp.getState().datasets.find((d) => d.derivedFrom?.datasetId === "d1")!;
    expect(out().analysisRecipe?.fitRange).toEqual({ rows: [10, 39] });

    useApp.getState().insertRows("d1", 0, 5); // what the worksheet's Insert rows button calls
    expect(out().analysisRecipe?.fitRange).toEqual({ rows: [15, 44] });
    const step = useApp.getState().macroSteps.find((s) => s.kind === "transform")!;
    expect((step.params as { recipe: { fitRange: unknown } }).recipe.fitRange).toEqual({ rows: [10, 39] }); // as recorded
    expect((step.params as { input: { fitRange: unknown } }).input.fitRange).toEqual({ rows: [15, 44] }); // this worksheet's rows

    await recomputeDerivedSheet(useApp.getState, out());
    expect(sent().time).toEqual(X.slice(10, 40));
    expect(sent().values.reduce((a, r) => a + r[0]!, 0)).toBeCloseTo(457.5, 9);
  });
});
