// "Peaks point" from the Peaks panel holds in Batch integrate: Down/Up apply to every dataset and are said so,
// Automatic stays per dataset, and the direction each dataset was read in is recorded in the output.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { integratePeaksBatch } from "../../../lib/api/peaks";
import type { DataStruct } from "../../../lib/types";
import { analysisResultsReset } from "./batchIntegrateTestSetup";
import { useApp } from "../../../store/useApp";
import BatchIntegrateWindow from "./BatchIntegrateWindow";

vi.mock("../../../lib/api/peaks", () => ({ integratePeaksBatch: vi.fn() }));
vi.mock("../../../lib/download", () => ({ saveBlob: vi.fn() }));

const scan = (label: string): DataStruct => ({
  time: [0, 1, 2, 3, 4, 5], values: [[1], [5], [2], [6], [2], [1]], labels: [label], units: [""], metadata: { technique: "spectroscopy" },
});

beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({
    datasets: [{ id: "d1", name: "t", data: scan("Transmittance") }, { id: "d2", name: "a", data: scan("Transmittance") }],
    activeId: "d1", selectedIds: ["d1", "d2"], xKey: null, yKeys: null, seriesOrder: null, ...analysisResultsReset,
  });
  vi.mocked(integratePeaksBatch).mockImplementation(async (body) => ({
    regions: body.regions, n_spectra: body.spectra.length, n_regions: 1, aligned: false, reference: 0, baseline: "linear", n_failed: 0,
    results: body.spectra.map((_, i) => ({ index: i, label: body.labels?.[i] ?? "", ok: true, shift_samples: 0, shift_x: 0, total_area: 1,
      peaks: [{ region: body.regions[0]!, area: 1, area_pct: 100, centroid: 1, height: 1, position: 1, fwhm: 1 }] })),
  }));
});

const run = async (point: "auto" | "up" | "down") => {
  render(<BatchIntegrateWindow seedPeaks={[{ center: 1, fwhm: 0.5 }]} point={point} onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Integrate" }));
  await screen.findByRole("region", { name: "batch integration results" });
  return vi.mocked(integratePeaksBatch).mock.calls.map((c) => c[0].direction);
};

describe("Batch integrate under the Peaks panel's Peaks point", () => {
  it("Automatic reads a transmittance column as dips and says it goes by each dataset", async () => {
    expect(await run("auto")).toEqual(["down"]);
    expect(screen.getByText(/Automatic, each dataset by its own Y column/)).toBeInTheDocument();
  });
  it("Up holds for every dataset, and is said", async () => {
    expect(await run("up")).toEqual([undefined]); // peaks: the request it always was
    expect(screen.getByText(/Peaks point: Up, as set in the Peaks panel, for every dataset/)).toBeInTheDocument();
  });
  it("Down holds too, and each source's direction lands in the trend's record", async () => {
    useApp.setState({ datasets: [{ id: "d1", name: "t", data: scan("Absorbance") }, { id: "d2", name: "a", data: scan("Absorbance") }] });
    expect(await run("down")).toEqual(["down"]);
    fireEvent.click(screen.getByRole("button", { name: "Add trend dataset" }));
    const trend = useApp.getState().datasets.find((d) => d.data.metadata.source === "peak-batch-integrate");
    expect(trend?.data.metadata.peakIntegrateBatch).toMatchObject({ point: "down", sources: [{ direction: "down" }, { direction: "down" }] });
  });
});
