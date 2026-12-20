// The Library's "Export PDF" of a saved Smith chart, through the real path: a Smith request (Gamma of the true rows, the grid, the
// caption), never an XY plot of the same two columns; and a saved chart survives the workspace sanitizer.

import { beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => ({ specs: [] as unknown[] }));
vi.mock("../lib/api/figureBatch", () => ({ exportFigureBatch: vi.fn(async (specs: unknown[]) => { sent.specs = specs; }) }));

import { readChartView } from "../lib/chartView";
import { createFigureDocument } from "../lib/figureDocument";
import { defaultPlotView } from "../lib/plotview";
import { sanitizePlotView } from "../lib/plotviewRead";
import type { Dataset } from "../lib/types";
import { exportSavedFiguresPdf } from "./exportSavedFigures";
import { useApp } from "./useApp";

const ds: Dataset = { id: "d1", name: "s11.dat", data: { time: [1, 2, 3], values: [[50, 0], [100, 0], [-5, 1]], labels: ["R", "X"], units: ["ohm", "ohm"], metadata: {} } };

beforeEach(() => {
  sent.specs = [];
  useApp.setState({
    datasets: [ds],
    editableFigures: [createFigureDocument({ id: "sm", name: "sm", datasetId: "d1", view: { ...defaultPlotView(), polarMode: true, chart: { kind: "smith", admittance: true } } })],
  });
});

describe("a saved Smith chart", () => {
  it("exports as a Smith request with its grid and the count of the point outside the unit circle", async () => {
    await exportSavedFiguresPdf(["sm"]);
    const [spec] = sent.specs as { polar?: { smith?: { gamma: unknown[]; caption: string; note: string } } }[];
    expect(spec.polar?.smith?.gamma).toHaveLength(3);
    expect(spec.polar?.smith?.gamma[2]).toBeNull();
    expect(spec.polar?.smith?.caption).toContain("admittance grid");
    expect(spec.polar?.smith?.note).toMatch(/1 point outside the unit circle/);
  });
  it("is kept by the view sanitizer, and an unknown kind is dropped", () => {
    expect(sanitizePlotView({ polarMode: true, chart: { kind: "smith", z0: 75 } }).chart).toEqual({ kind: "smith", z0: 75 });
    expect(readChartView({ kind: "wind" })).toBeUndefined();
  });
});
