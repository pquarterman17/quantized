import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DatasetCompareResult as Comparison } from "../../../lib/api/globalFit";
import DatasetCompareResult from "./DatasetCompareResult";

const BASE: Comparison = {
  test: { F: 12.5, dfNum: 2, dfDen: 10, p: 0.002 },
  shared: { rss: 30, n: 14, nParams: 2, df: 12, aic: 1, aicc: 2, bic: 3 },
  separate: { rss: 10, n: 14, nParams: 4, df: 10, aic: 0, aicc: 1, bic: 2 },
  sharedParams: ["m"],
  conclusion: "separate",
  paramNames: ["m", "b"],
};

describe("DatasetCompareResult", () => {
  it("renders nothing without a comparison", () => {
    const { container } = render(<DatasetCompareResult comparison={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("states the rejection, the F(dfNum, dfDen) and both models' dof", () => {
    render(<DatasetCompareResult comparison={BASE} />);
    expect(screen.getByText(/Reject one shared value of m/)).toBeInTheDocument();
    expect(screen.getByText(/F\(2, 10\)/)).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Dataset comparison table" })).toBeInTheDocument();
  });

  it("states adequacy and names 'all parameters' when the run tested every one", () => {
    render(
      <DatasetCompareResult comparison={{ ...BASE, sharedParams: ["m", "b"], conclusion: "shared", test: { ...BASE.test, p: 0.6 } }} />,
    );
    expect(screen.getByText(/One shared value of all parameters is adequate/)).toBeInTheDocument();
  });

  it("withholds the verdict and the F-test when a fit was flagged as stalled (pass 24 U4)", () => {
    const stalled: Comparison = {
      ...BASE, sharedParams: ["m", "b"], conclusion: "shared", test: { F: 0, dfNum: 3, dfDen: 156, p: 1 },
      warnings: ["shared fit: a parameter did not move from its start", "the F-test compares a fit that did not converge"],
    };
    render(<DatasetCompareResult comparison={stalled} />);
    expect(screen.getByText(/shared fit: a parameter did not move/)).toBeInTheDocument();
    expect(screen.getByText(/No verdict/)).toBeInTheDocument();
    expect(screen.queryByText(/is adequate/)).toBeNull();
    expect(screen.queryByText(/p = 1/)).toBeNull();
    expect(screen.queryByText(/F\(3, 156\)/)).toBeNull();
    expect(screen.getByText(/F-test withheld/)).toBeInTheDocument();
  });

  it("shows each fit's own warnings under that fit's row and withholds the verdict (fit that stopped short)", () => {
    const stop = "optimizer stopped: Maximum number of iterations has been exceeded";
    const stalled: Comparison = {
      ...BASE, sharedFit: { exitFlag: 1, warnings: [] }, separateFit: { exitFlag: 0, warnings: [stop] },
    };
    render(<DatasetCompareResult comparison={stalled} />);
    const warn = screen.getByRole("alert", { name: "separate fit warnings" });
    expect(warn).toHaveTextContent(stop);
    expect(screen.queryByRole("alert", { name: "shared fit warnings" })).toBeNull();
    const rows = screen.getAllByRole("row").map((r) => r.textContent ?? "");
    expect(rows.findIndex((t) => t.includes(stop))).toBe(rows.findIndex((t) => t.startsWith("separate")) + 1);
    expect(screen.getByText(/No verdict/)).toBeInTheDocument();
    expect(screen.queryByText(/F\(2, 10\)/)).toBeNull();
  });

  it("does not repeat a warning the headline already states with its fit tag", () => {
    const w = "global parameter slot 1 never moved";
    render(
      <DatasetCompareResult
        comparison={{ ...BASE, warnings: [`shared fit: ${w}`], sharedFit: { exitFlag: 0, warnings: [w] } }}
      />,
    );
    expect(screen.getAllByText(new RegExp(w))).toHaveLength(1);
  });

  it("a converged fit with no warnings keeps its verdict", () => {
    render(<DatasetCompareResult comparison={{ ...BASE, sharedFit: { exitFlag: 1, warnings: [] }, separateFit: { exitFlag: 1, warnings: [] } }} />);
    expect(screen.getByText(/Reject one shared value of m/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows a peak-range note once even when both fits carry it", () => {
    const note = { code: "peak-centre-outside-range", peak: null, param: "x₀", value: 343, lo: 0, hi: 10, dataset: 1, text: "Dataset 2: the peak is not in the data." };
    render(<DatasetCompareResult comparison={{ ...BASE, sharedFit: { peakRangeNotes: [note] } as never, separateFit: { peakRangeNotes: [note] } as never }} />);
    expect(screen.getAllByText("Dataset 2: the peak is not in the data.")).toHaveLength(1);
    expect(screen.getByText(/Reject one shared value of m/)).toBeInTheDocument(); // the verdict is untouched
  });
});
