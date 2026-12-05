// "Report sheet" (plan item 61, W42), through the real section, store and banner: the sheet is an
// ordinary read-only worksheet with notes, parameters with errors, statistics and ANOVA; a second
// press updates it in place; a changed fit or changed data says "out of date" and never shows old
// numbers as current.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FitReportResult } from "../../../lib/api/fitReport";
import { categoricalLevels } from "../../../lib/categorical";
import type { Dataset } from "../../../lib/types";
import { worksheetTableWire } from "../../Stage/worksheet/worksheetTable";
import ReportSheetBanner from "../../Stage/worksheet/ReportSheetBanner";
import { useApp } from "../../../store/useApp";
import FitReportSection from "./FitReportSection";

const REP: FitReportResult = {
  level: 0.95,
  parameters: [{ value: 2, error: 0.1, t: 20, prob: 1e-9, lcl: 1.8, ucl: 2.2 }, { value: 1, error: null, t: null, prob: null, lcl: null, ucl: null }],
  anova: [
    { source: "Regression", df: 1, ss: 10, ms: 10, f: 100, prob: 1e-6 },
    { source: "Residual", df: 3, ss: 0.3, ms: 0.1, f: null, prob: null },
  ],
  covariance: null,
  correlation: null,
  stats: { n: 4, dof: 3, rss: 0.3, reducedChiSq: 0.1, R2: 0.94, adjR2: 0.92, rootMSE: 0.316 },
};
vi.mock("../../../lib/api/fitReport", () => ({ fitReport: vi.fn(async () => REP) }));

const DS: Dataset = {
  id: "d1", name: "run.dat",
  data: { time: [0, 1, 2, 3], values: [[1], [3], [5], [7]], labels: ["M"], units: [""], metadata: {} },
  fitSpec: { model: "Linear", yKey: 0, params: [2, 1] },
};
const RESULT = { params: [2, 1], errors: [0.1, null], covar: null, residuals: [0, 0, 0, 0], nFree: 2 };
const FIT = { x: [0, 1, 2, 3], y: [1, 3, 5, 7], xKey: null, yKey: 0, dy: null };

const reportDs = () => useApp.getState().datasets.find((d) => d.id !== "d1");

async function openAndPress(name: string) {
  fireEvent.click(screen.getByText("Fit report"));
  const button = await screen.findByRole("button", { name });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

beforeEach(() => {
  useApp.setState({ datasets: [DS], activeId: "d1", analysisResults: [], staleDatasets: [] });
});

describe("Fit report sheet", () => {
  it("writes a read-only worksheet, updates it in place, and says when it is out of date", async () => {
    render(<><FitReportSection result={RESULT} fitData={FIT} paramNames={["m", "b"]} fileStem="s" dataset={DS} model="Linear" /><div data-testid="banner" /></>);
    await openAndPress("Report sheet");
    const sheet = reportDs()!;
    expect(sheet.protectedSheet).toBe(true);
    expect(sheet.name).toBe("run.dat — Linear fit report");
    const d = sheet.data;
    expect(d.labels).toEqual(["Section", "Item", "Text", "Value", "Error", "t-Value", "Prob>|t|", "LCL (95%)", "UCL (95%)"]);
    expect(categoricalLevels(d, 0)).toEqual(["Notes", "Parameters", "Statistics", "ANOVA"]);
    const items = categoricalLevels(d, 1)!;
    const row = (item: string) => d.values[d.values.findIndex((r) => items[r[1]!] === item)]!;
    expect(row("m").slice(3)).toEqual([2, 0.1, 20, 1e-9, 1.8, 2.2]);
    expect(row("b")[4]).toBeNaN(); // a held parameter has no error
    expect(row("R² (COD)")[3]).toBe(0.94);
    expect(row("Regression: F Value")[3]).toBe(100);
    expect(categoricalLevels(d, 2)!.some((t) => t.startsWith("y = "))).toBe(true);

    // Exports and copies write the words, not level codes (the same wire CSV, Excel and PDF use).
    const wire = worksheetTableWire(sheet, d.values.map((_, r) => r));
    const cells = (name: string) => wire.find((c) => c.name === name)!.cells;
    expect(cells("Section").slice(0, 2)).toEqual(["Notes", "Notes"]);
    expect(cells("Item")).toContain("Reduced χ²");
    expect(cells("Value")).toContain(0.94);

    // Pressing again updates the same sheet instead of adding a second one.
    expect(await screen.findByRole("button", { name: "Update report sheet" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Update report sheet" }));
    expect(useApp.getState().datasets).toHaveLength(2);
    expect(useApp.getState().analysisResults).toHaveLength(1);

    // The banner: current, then out of date after the fit changed, then after the data changed.
    render(<ReportSheetBanner ds={reportDs()!} />);
    expect(screen.getByText(/read only/)).toBeInTheDocument();
    useApp.setState((s) => ({ datasets: s.datasets.map((x) => (x.id === "d1" ? { ...x, fitSpec: { ...x.fitSpec!, params: [2.5, 1] } } : x)) }));
    expect(await screen.findByRole("alert")).toHaveTextContent("the fit was recalculated since this report");
    useApp.setState((s) => ({ staleDatasets: [...s.staleDatasets, sheet.id] }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("the data changed since this fit"));
  });

  it("a worksheet that is not a report sheet has no banner", () => {
    render(<ReportSheetBanner ds={DS} />);
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
