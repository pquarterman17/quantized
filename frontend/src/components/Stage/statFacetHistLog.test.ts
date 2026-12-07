// A log value axis on a facet grid of histograms: every panel asks for log-spaced bins over its own
// rows (the plot drawn alone does the same), and the grid's footnote counts what the axis left out.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsHistogramMulti } from "../../lib/api";
import type { FacetSlice } from "../../lib/facet";
import type { DataStruct } from "../../lib/types";
import { logDroppedNote, maskNonPositive } from "../../lib/statLogMask";
import { computeFacetVariantDraws, type FacetVariantOpts } from "./statFacetVariants";
import { scaleNote } from "./statScaleNote";

vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  statsHistogramMulti: vi.fn(),
}));

const table = (vals: number[]): DataStruct => ({ time: vals.map((_, i) => i), values: vals.map((v) => [v]), labels: ["v"], units: [""], metadata: {} });
const slice = (label: string, vals: number[]): FacetSlice => ({ label, data: table(vals) }) as unknown as FacetSlice;
const OPTS = { groupCol: null, group2Col: null, valueCol: 0, plotted: [0], histCols: [], splitHist: false, pairedCi: false, bins: "fd", valueLabel: "v", ridgeOverlap: 1, ridgeEach: false } as unknown as FacetVariantOpts;

describe("a facet grid of histograms on a log value axis", () => {
  beforeEach(() => {
    vi.mocked(statsHistogramMulti).mockReset();
    vi.mocked(statsHistogramMulti).mockResolvedValue({ edges: [1, 10, 100], series: [{ counts: [2, 1] }] } as never);
  });

  it("every panel asks for log-spaced bins; a linear grid does not", async () => {
    const slices = [slice("a", [1, 5, 50]), slice("b", [2, 20, 80])];
    await computeFacetVariantDraws(slices, "histogram", { ...OPTS, log: true });
    expect(vi.mocked(statsHistogramMulti).mock.calls.map((c) => c[2])).toEqual([true, true]);
    vi.mocked(statsHistogramMulti).mockClear();
    await computeFacetVariantDraws(slices, "histogram", OPTS);
    expect(vi.mocked(statsHistogramMulti).mock.calls.map((c) => c[2])).toEqual([undefined, undefined]);
  });

  it("the values at or below zero are left out before the panels are cut, and the footnote counts them once", () => {
    const m = maskNonPositive(table([0, -1, 3, 4]), [0]);
    expect(m.dropped).toBe(2);
    const panel = { mode: "histogram", logDropped: m.dropped } as never;
    expect(scaleNote([panel, panel])).toBe(logDroppedNote("histogram", 2));
  });
});
