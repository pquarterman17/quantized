// S14 area 1: every tool that reads rows through the analysis view says how many it left out, in the shared words
// "N of M rows (a excluded rows, b filtered-out rows)". One worksheet, 20 rows: rows 0-4 filtered out (x < 5), rows 10-11 excluded by hand.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../../lib/types";
import { useResampleDialog } from "../../../store/resampleDialog";
import { useApp } from "../../../store/useApp";
import BatchIntegrateWindow from "../peaks/BatchIntegrateWindow";
import ReductionsPanel from "../reductions/ReductionsPanel";
import ReflectivityPanel from "../reflectivity/ReflectivityPanel";
import ResamplePanel from "../resample/ResamplePanel";

vi.mock("uplot", async () => ({ default: (await import("../reflectivity/reflFit.testkit")).UPlotStub }));
vi.mock("../../../lib/api/reflectivity", () => ({ reflPresets: vi.fn().mockResolvedValue({ presets: [] }), reflSimulate: vi.fn(), reflSldProfile: vi.fn(), reflFit: vi.fn() }));
vi.mock("../../../lib/api/resample", () => ({ resampleDataset: vi.fn().mockResolvedValue({ dataset: { time: [], values: [], labels: [], units: [], metadata: {} }, warnings: [], source_range: [0, 1], rows_in: 13, rows_out: 13 }) }));

const WORDS = "13 of 20 rows (2 excluded rows, 5 filtered-out rows)";
const sheet = (): Dataset => ({
  id: "d1", name: "scan.dat", excludedRows: [10, 11], filter: [{ col: -1, kind: "range", min: 5 }],
  data: { time: Array.from({ length: 20 }, (_, i) => i), values: Array.from({ length: 20 }, (_, i) => [i + 1, 100 - i]), labels: ["I", "R"], units: ["cps", ""], metadata: { x_column_name: "2-Theta", x_column_unit: "deg" } },
});

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  useApp.setState({ datasets: [sheet()], activeId: "d1", selectedIds: ["d1"], xKey: null, yKeys: [0], seriesOrder: null, analysisResults: [], history: [], future: [], status: "", folders: [] });
});

describe("tools that left rows out now say so", () => {
  it("Batch integrate", () => {
    render(<BatchIntegrateWindow seedPeaks={[]} onClose={() => {}} />);
    expect(screen.getByLabelText("Rows read").textContent).toContain(`Input: scan.dat · ${WORDS}`);
  });

  it("Resample / align", async () => {
    useResampleDialog.setState({ seed: ["d1"] });
    render(<ResamplePanel />);
    await waitFor(() => expect(screen.getByLabelText("Rows read").textContent).toContain(`Input: scan.dat · ${WORDS}`));
  });

  it("Reflectivity > Fit tab", async () => {
    render(<ReflectivityPanel />);
    (await screen.findByRole("radio", { name: "Fit" })).click();
    await waitFor(() => expect(screen.getByLabelText("Rows read").textContent).toContain(`Input: scan.dat · ${WORDS}`));
  });

  for (const method of ["fft-thickness", "reflectivity-fft", "pawley"] as const) {
    it(`Reductions > ${method}`, () => {
      useApp.setState({ reductionsOpen: true, reductionsMethod: method });
      render(<ReductionsPanel />);
      const line = screen.getByLabelText("Analysis input").textContent ?? ""; // the shared input line: count, then the sentence with both kinds
      expect(line).toContain("13 of 20 rows");
      expect(line).toContain("(2 excluded rows, 5 filtered-out rows)");
    });
  }
});
