// An imported Origin fit, through its real entry points: the provenance card's
// "Open in Curve Fit" button, then the Curve Fit panel it opens (model + start table).

import { act, fireEvent, render, screen } from "@testing-library/react";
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
});
