import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { ROW_POLICY } from "../../../lib/analysisInputs";
import { captureAnalysisSelection } from "../../../lib/analysisSelection";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { setRangeLive } from "../../../store/rangeDragLive";
import { useApp } from "../../../store/useApp";
import AnalysisInputReview from "./AnalysisInputReview";

const dataset: Dataset = {
  id: "d1",
  name: "experiment.csv",
  data: {
    time: [0, 1, 2],
    values: [[1, 10, 0.5, 0], [2, 20, 0.6, 1], [3, 30, 0.7, 0]],
    labels: ["X", "Signal", "Sigma", "Lot"],
    units: ["s", "V", "V", ""],
    metadata: {},
  },
  channelTypes: { 3: "nominal" },
  errorRoles: [
    { channel: 2, target: 1, axis: "y", side: "-" },
    { channel: 0, target: 1, axis: "y", side: "+" },
  ],
};

beforeEach(() => {
  useApp.setState({ datasets: [dataset], activeId: "d1", selectedIds: ["d1"], xKey: 0, yKeys: [1] });
  useAnalysisSelection.setState({
    toolId: "curvefit",
    selection: captureAnalysisSelection({
      datasets: [dataset], activeId: "d1", selectedIds: ["d1"], xKey: 0, yKeys: [1],
      seriesOrder: null, errKeys: {}, selection: null, range: null,
    }, "analysis-center"),
  });
});

describe("AnalysisInputReview", () => {
  it("offers only categorical Run by columns and keeps primary plot roles in sync", () => {
    render(<AnalysisInputReview toolId="curvefit" singleY allowFactor supportsBatch />);

    const factor = screen.getByLabelText("Run by") as HTMLSelectElement;
    expect([...factor.options].map((option) => option.text)).toEqual(["No factor", "Lot"]);
    fireEvent.change(factor, { target: { value: "3" } });
    expect(useAnalysisSelection.getState().selection?.items[0].factorKeys).toEqual([3]);

    fireEvent.change(screen.getByLabelText("Y"), { target: { value: "2" } });
    expect(useApp.getState().yKeys).toEqual([2]);
    expect(useAnalysisSelection.getState().selection?.items[0].yKeys).toEqual([2]);
  });

  it("replaces conflicting asymmetric roles when a symmetric uncertainty is chosen", () => {
    render(<AnalysisInputReview toolId="curvefit" singleY allowFactor supportsBatch />);
    fireEvent.change(screen.getByLabelText("Y uncertainty"), { target: { value: "2" } });

    const item = useAnalysisSelection.getState().selection?.items[0];
    expect(item?.errorKeys).toEqual({ 1: 2 });
    expect(item?.errorBindings.filter((binding) => binding.axis === "y" && binding.target === 1)).toEqual([
      { channel: 2, target: 1, axis: "y", side: "both" },
    ]);
  });

  it("the header follows a range handle dragged on the graph, then the stored range again", () => {
    useAnalysisSelection.getState().updateItem("d1", { range: { lo: 0, hi: 2, source: "typed" }, rowRange: null }, "curvefit");
    render(<AnalysisInputReview toolId="curvefit" singleY />);
    const before = screen.getAllByRole("button")[0].textContent;
    expect(before).toContain("X 0–2");
    act(() => setRangeLive({ toolId: "curvefit", lo: 1, hi: 2 }));
    const during = screen.getAllByRole("button")[0].textContent;
    expect(during).not.toBe(before);
    expect(during).toContain("X 1–2");
    act(() => setRangeLive({ toolId: "other", lo: 0, hi: 1 })); // another tool's drag is not ours
    expect(screen.getAllByRole("button")[0].textContent).toBe(before);
    act(() => setRangeLive(null));
    expect(screen.getAllByRole("button")[0].textContent).toBe(before);
  });

  it("states in plain words what will be analysed", () => {
    render(<AnalysisInputReview toolId="curvefit" singleY />);
    // The shared input line (lib/analysisInputs) replaced "name — Y vs X".
    expect(screen.getByText("Input: experiment.csv · X: X (s) · Y: Signal (V) · 3 of 3 rows")).toBeInTheDocument();
    expect(screen.getByText(/Excluded and filtered-out rows are left out \(none at present\)\. Selected rows narrow the input when present\./)).toBeInTheDocument();
    expect(screen.queryByText(/Review inputs/)).toBeNull();
    expect(screen.queryByText(/Direct launch/)).toBeNull();
    // Columns are already chosen: the line says which, and does not ask for a choice.
    expect(screen.getByText("Analysing Signal against X (change below).")).toBeInTheDocument();
    expect(screen.queryByText("Choose the columns to analyse below.")).toBeNull();
  });

  it("asks for a column choice only while no Y is chosen", () => {
    useAnalysisSelection.setState((st) => ({
      selection: st.selection && { ...st.selection, items: st.selection.items.map((it) => ({ ...it, yKeys: [] })) },
    }));
    render(<AnalysisInputReview toolId="curvefit" singleY />);
    expect(screen.getByText("Choose the columns to analyse below.")).toBeInTheDocument();
    expect(screen.queryByText(/Analysing .* against/)).toBeNull();
  });

  it("states the host's own row policy when it does not narrow (Curve fit Global / equation modes)", () => {
    useAnalysisSelection.setState({
      toolId: "curvefit",
      selection: captureAnalysisSelection({
        datasets: [dataset], activeId: "d1", selectedIds: ["d1"], xKey: 0, yKeys: [1],
        seriesOrder: null, errKeys: {}, selection: { datasetId: "d1", rows: [0, 1] }, range: null,
      }, "tool-default"),
    });
    const { unmount } = render(<AnalysisInputReview toolId="curvefit" singleY />);
    expect(screen.getByText(/· 2 of 3 rows$/)).toBeInTheDocument();
    unmount();
    render(<AnalysisInputReview toolId="curvefit" singleY policy={ROW_POLICY.analysisView} />);
    expect(screen.getByText(/· 3 of 3 rows$/)).toBeInTheDocument();
    expect(screen.getByText(/Selected rows are not used\. The graph X range is not applied\./)).toBeInTheDocument();
    // UX10 P0-1: the target is named, and "current plot" is never claimed.
    expect(screen.getByText("Follows the focused graph (experiment.csv).")).toBeInTheDocument();
  });

  it("names an input that is not on the focused graph, never 'current graph', and Show it puts it there (UX10 P0-1)", () => {
    const other: Dataset = { ...dataset, id: "d2", name: "other.csv" };
    useApp.setState({ datasets: [dataset, other], activeId: "d1", selectedIds: ["d1"], stageTab: "worksheet" });
    useAnalysisSelection.setState({
      toolId: "curvefit",
      selection: captureAnalysisSelection({
        datasets: [dataset, other], activeId: "d1", selectedIds: ["d2"], xKey: 0, yKeys: [1],
        seriesOrder: null, errKeys: {}, selection: null, range: null,
      }, "library"),
    });
    render(<AnalysisInputReview toolId="curvefit" singleY />);
    expect(screen.getByText(/^other\.csv is not on the focused graph\./)).toBeInTheDocument();
    expect(screen.queryByText(/current graph/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show it" }));
    expect(useApp.getState().activeId).toBe("d2");
    expect(useApp.getState().stageTab).toBe("plot");
    expect(screen.queryByRole("button", { name: "Show it" })).toBeNull();
  });
});
