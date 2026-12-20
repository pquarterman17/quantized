import { describe, expect, it } from "vitest";

import { exportPeakOverlay } from "./exportPeakMarkers";
import type { Dataset, FitOverlay, PeakOverlay } from "./types";

const entry = (center: number, excluded = false) => ({ id: `p${center}`, center, height: 99, fwhm: 1, area: 1, bg: 0, excluded });
const ds = (over: { method?: string; excludeSecond?: boolean } = {}): Dataset => ({
  id: "d1", name: "x",
  data: { time: [0, 1, 2, 3, 4], values: [[10], [11], [12], [13], [14]], labels: ["2theta"], units: [""], metadata: {} },
  peakTable: {
    version: 1, peaks: [entry(1.1), entry(2.9, over.excludeSecond)],
    provenance: { method: over.method ?? "simultaneous", model: "Lorentzian" },
  },
}) as unknown as Dataset;
const fit = (over: Partial<FitOverlay> = {}): FitOverlay => ({
  datasetId: "d1", binding: { yKey: 0, xKey: null }, y: [1, 5, 2, 7, 1], curveFit: true, name: "fit: Lorentzian, 2 peaks", ...over,
});
const at = (o: PeakOverlay | null) => o?.y;

describe("the peak markers an exported figure can carry", () => {
  it("are the screen's own while the Peaks window is open", () => {
    const live: PeakOverlay = { datasetId: "d1", binding: { yKey: 0, xKey: null }, y: [null, 3, null, null, null] };
    expect(exportPeakOverlay(ds(), { peakOverlay: live, fitOverlay: fit() })).toBe(live);
  });

  it("stand on the fitted curve, on its own X and Y, once the window is closed", () => {
    const out = exportPeakOverlay(ds(), { peakOverlay: null, fitOverlay: fit() });
    expect(at(out)).toEqual([null, 5, null, 7, null]);
    expect(out?.binding).toEqual({ yKey: 0, xKey: null });
    // A curve fitted against a column: the peaks are placed on that column's values.
    const onColumn = ds();
    onColumn.peakTable!.peaks[0]!.center = 12.2;
    onColumn.peakTable!.peaks[1]!.center = 13.9;
    expect(at(exportPeakOverlay(onColumn, { peakOverlay: null, fitOverlay: fit({ binding: { yKey: 0, xKey: 0 } }) }))).toEqual([null, null, 2, null, 1]);
  });

  it("leave out an excluded peak and never stand on a row the curve skips", () => {
    expect(at(exportPeakOverlay(ds({ excludeSecond: true }), { peakOverlay: null, fitOverlay: fit() }))).toEqual([null, 5, null, null, null]);
    expect(at(exportPeakOverlay(ds(), { peakOverlay: null, fitOverlay: fit({ y: [1, null, 2, 7, 1] }) }))).toEqual([null, null, 2, 7, null]);
  });

  it("are none when the curve on the plot is not these peaks' joint fit", () => {
    const none = (d: Dataset, f: FitOverlay | null) => expect(exportPeakOverlay(d, { peakOverlay: null, fitOverlay: f })).toBeNull();
    none(ds(), null);
    none(ds(), fit({ datasetId: "other" }));
    none(ds(), fit({ name: "fit: Lorentzian, 3 peaks" }));
    none(ds(), fit({ curveFit: undefined }));
    none(ds({ method: "independent" }), fit());
  });
});
