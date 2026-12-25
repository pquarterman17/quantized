// The Fit button names the batch when several worksheets are in scope (UX9-C).

import { fireEvent, render, screen } from "@testing-library/react";
import { openModelPicker } from "../../../test/pickModel";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { captureAnalysisSelection } from "../../../lib/analysisSelection";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import AnalysisInputReview from "../analysisselection/AnalysisInputReview";
import CurveFitFooter from "./CurveFitFooter";
import CurveFitHeader, { CurveFitModelPicker } from "./CurveFitHeader";

const sheet = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [0, 1], values: [[1], [2]], labels: ["Y"], units: [""], metadata: {} },
});
const seed = (ids: string[]) => {
  const datasets = ids.map(sheet);
  useAnalysisSelection.setState({
    toolId: "curvefit",
    selection: captureAnalysisSelection({
      datasets, activeId: ids[0]!, selectedIds: ids, xKey: null, yKeys: [0],
      seriesOrder: null, errKeys: {}, selection: null, range: null,
    }, "library"),
  });
};
const fit = () => ({
  hasData: true, busy: false, fitting: false, refit: false, onGuess: vi.fn(), onFit: vi.fn(), onOpenBatch: vi.fn(),
  status: { text: "", tone: "dim" as const },
});

beforeEach(() => useAnalysisSelection.setState({ toolId: null, selection: null }));

describe("CurveFitFooter", () => {
  it("reads 'Fit N worksheets' and opens the batch for a multi-worksheet scope", () => {
    seed(["a", "b", "c", "d", "e"]);
    const f = fit();
    render(<CurveFitFooter {...f} />);
    fireEvent.click(screen.getByRole("button", { name: "Fit 5 worksheets" }));
    expect(f.onOpenBatch).toHaveBeenCalledOnce();
    expect(f.onFit).not.toHaveBeenCalled();
  });

  it("keeps a plain Fit for one worksheet", () => {
    seed(["a"]);
    const f = fit();
    const { rerender } = render(<CurveFitFooter {...f} />);
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    expect(f.onFit).toHaveBeenCalled();
    rerender(<CurveFitFooter {...f} refit />);
    expect(screen.getByRole("button", { name: "Refit" })).toBeEnabled();
  });

  it("offers 'Fit active only' beside the batch button, and neither can be pressed while busy", () => {
    seed(["a", "b"]);
    const f = fit();
    const { rerender } = render(<CurveFitFooter {...f} />);
    fireEvent.click(screen.getByRole("button", { name: "Fit active only" }));
    expect(f.onFit).toHaveBeenCalledOnce();
    expect(f.onOpenBatch).not.toHaveBeenCalled();
    rerender(<CurveFitFooter {...f} busy fitting />);
    expect(screen.getByRole("button", { name: "Fitting\u2026" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Fit active only" })).toBeDisabled();
  });

  it("has no 'Fit active only' for a single worksheet", () => {
    seed(["a"]);
    render(<CurveFitFooter {...fit()} />);
    expect(screen.queryByRole("button", { name: "Fit active only" })).toBeNull();
  });

  it("has exactly one model search above the Setup tab's input review (the model's own search is in its popover)", () => {
    seed(["a"]);
    const groups = [{ group: "Linear", options: [{ value: "Linear", label: "Linear" }] }];
    render(
      <>
        <CurveFitHeader modelPicker={<CurveFitModelPicker groups={groups} custom={[]} value="Linear" onChange={vi.fn()} globalMode={false} onGlobalMode={vi.fn()} />} />
        <AnalysisInputReview toolId="curvefit" singleY />
      </>,
    );
    expect(screen.queryByPlaceholderText(/search/i)).toBeNull();
    openModelPicker();
    expect(screen.getAllByPlaceholderText(/search/i)).toHaveLength(1);
  });
});
