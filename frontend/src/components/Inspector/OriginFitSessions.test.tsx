// An imported Origin fit, through its real entry points: the provenance card's
// "Open in Curve Fit" button, then the Curve Fit panel it opens (model + start table).

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../../lib/api";
import { autoGuess, listFitModels } from "../../lib/api/curvefit";
import type { Dataset } from "../../lib/types";
import { useAnalysisSelection } from "../../store/analysisSelection";
import { useApp } from "../../store/useApp";
import CurveFitPanel from "../workshops/curvefit/CurveFitPanel";
import OriginProvenanceCard from "./OriginProvenanceCard";

vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  fitModel: vi.fn(),
  fetchBookData: vi.fn(),
  reportEmit: vi.fn(),
}));
vi.mock("../../lib/api/curvefit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/curvefit")>()),
  autoGuess: vi.fn(),
  listFitModels: vi.fn(),
  bootstrapFit: vi.fn(),
}));

const SESSION = {
  function: "Line",
  model: "Line",
  refusal: null,
  params: [{ name: "A", value: 9.5 }, { name: "B", value: -1.5 }],
  p0: [9.5, -1.5],
  xColumn: "A",
  yColumn: "B",
  yChannel: 0,
};
const REFUSED = {
  function: "MyFn (User)",
  model: null,
  refusal: "Origin fit function 'MyFn (User)' is not in the fit library",
  params: [{ name: "k", value: 2 }],
  xColumn: "A",
  yColumn: "B",
  yChannel: 0,
};
const X = [1, 2, 3, 4, 5, 6, 7, 8];
const DS: Dataset = {
  id: "d1",
  name: "FitBook",
  data: {
    time: X, values: X.map((x) => [9.5 - 1.5 * x]), labels: ["B"], units: [""],
    metadata: { origin_fit_sessions: [SESSION, REFUSED] },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listFitModels).mockResolvedValue({
    models: [
      { name: "Linear", category: "Linear", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [], ub: [] },
      { name: "Line", category: "Linear", paramNames: ["A", "B"], nParams: 2, p0: [1, 1], lb: [], ub: [] },
    ],
  });
  vi.mocked(fitModel).mockResolvedValue({} as Awaited<ReturnType<typeof fitModel>>);
  vi.mocked(autoGuess).mockResolvedValue({ p0: [1, 0] } as Awaited<ReturnType<typeof autoGuess>>);
  useAnalysisSelection.getState().clear();
  useApp.setState({
    datasets: [DS], activeId: "d1", xKey: 3, yKeys: [], seriesOrder: null, errKeys: {},
    fitOverlay: null, curveFitOpen: false, xLim: null, selection: null,
  });
});

describe("imported Origin fits", () => {
  it("names the function, and names a function the library lacks instead of offering it", async () => {
    render(<OriginProvenanceCard active={DS} />);
    fireEvent.click(screen.getByText("Origin provenance"));
    expect(await screen.findByText("Line")).toBeTruthy();
    expect(screen.getByText("A = 9.5, B = -1.5")).toBeTruthy();
    expect(screen.getByText("MyFn (User)")).toBeTruthy();
    expect(screen.getByText(/'MyFn \(User\)' is not in the fit library/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Open in Curve Fit" })).toHaveLength(1);
  });

  it("Open in Curve Fit picks the model and fills the start table with Origin's values", async () => {
    render(<OriginProvenanceCard active={DS} />);
    fireEvent.click(screen.getByText("Origin provenance"));
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Open in Curve Fit" }));
    });
    const s = useApp.getState();
    expect(s.curveFitOpen).toBe(true);
    expect(s.xKey).toBeNull();
    expect(s.yKeys).toEqual([0]);

    render(<CurveFitPanel />);
    await screen.findAllByRole("option", { name: "Line" });
    expect((screen.getByRole("combobox", { name: /model/i }) as HTMLSelectElement).value).toBe("Line");
    fireEvent.click(await screen.findByText(/Start values & bounds/));
    expect(await screen.findByDisplayValue("9.5")).toBeTruthy();
    expect(screen.getByDisplayValue("-1.5")).toBeTruthy();
  });

  it("reopens on the fit's own rows, unweighted, with its held parameter, excluding masked rows", async () => {
    const session = { ...SESSION, xChannel: null, rows: [1, 5], xEnds: [2, 6], maskedRows: [3], fixed: [false, true] };
    const ds: Dataset = { ...DS, excludedRows: [7], data: { ...DS.data, metadata: { origin_fit_sessions: [session] } } };
    useApp.setState({ datasets: [ds] });
    render(<OriginProvenanceCard active={ds} />);
    fireEvent.click(screen.getByText("Origin provenance"));
    expect(await screen.findByText("Rows 2 to 6")).toBeTruthy();
    expect(screen.getByText("Masked in Origin: rows 4. Opening excludes them.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open in Curve Fit" }));
    expect(useApp.getState().datasets[0]!.excludedRows).toEqual([3, 7]);

    render(<CurveFitPanel />);
    await screen.findAllByRole("option", { name: "Line" });
    await waitFor(() => {
      expect(useAnalysisSelection.getState().selection?.items[0]?.rowRange).toEqual({ from: 1, to: 5 });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    });
    const sent = vi.mocked(fitModel).mock.calls.at(-1)![0];
    expect(sent).toMatchObject({ model: "Line", p0: [9.5, -1.5], fixed: [false, true] });
    expect(sent.x).toEqual([2, 3, 5, 6]);
    expect(sent.dy ?? null).toBeNull();
  });

  it("offers an unproven worksheet as a choice, and nothing when the columns changed", async () => {
    const unresolved = { ...SESSION, unresolved: "The project kept no link to the worksheet." };
    const moved = { ...SESSION, function: "Line", yColumn: "Z" };
    const lost = { ...SESSION, yChannel: undefined, unresolved: "The worksheet is no longer in the project." };
    const meta = { origin_column_names: ["B"], origin_fit_sessions: [unresolved, moved, lost] };
    const ds: Dataset = { ...DS, data: { ...DS.data, metadata: meta } };
    useApp.setState({ datasets: [ds] });
    render(<OriginProvenanceCard active={ds} />);
    fireEvent.click(screen.getByText("Origin provenance"));
    expect(await screen.findByRole("button", { name: "Use this worksheet" })).toBeTruthy();
    expect(screen.getByText("The worksheet is no longer in the project.")).toBeTruthy();
    expect(screen.getByText("The worksheet's columns or rows changed since import.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open in Curve Fit" })).toBeNull();
  });
});
