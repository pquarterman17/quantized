// The Peak analyzer's find sends a powder XRD scan where the Peaks workshop's Find peaks sends it, by the same
// `planFind` rule (YIG_Py_S3.raw: Find peaks listed 7, the wizard's plain find 1, the substrate's tall peak
// setting the 3 % prominence floor over a film five decades weaker).

import { beforeEach, describe, expect, it, vi } from "vitest";

import { findPeaks, findXrdPeaks } from "../../../lib/api/peaks";
import { DEFAULT_RECIPE } from "../../../lib/peakwizard";
import type { Dataset } from "../../../lib/types";
import { usePeakKa2Pref } from "../../../store/peakKa2Pref";
import { usePeakXrdSearch } from "../../../store/peakXrdSearch";
import { planFind } from "../peaks/peakXrd";
import { findSourceOf } from "./findSource";
import { recipeFind, recipeFindAll } from "./recipeSteps";

vi.mock("../../../lib/api/peaks", () => ({
  findPeaks: vi.fn(async () => ({ peaks: [{ center: 1 }], background: [] })),
  findXrdPeaks: vi.fn(async () => ({ peaks: [{ center: 2 }, { center: 3 }], background: [], rejected: [] })),
}));

const ds = (md: Record<string, unknown>): Dataset => ({
  id: "d1", name: "scan", data: { time: [1, 2, 3], values: [[1], [2], [3]], labels: ["I"], units: ["counts"], metadata: md },
});
const POWDER = { technique: "xrd.powder", x_column_long: "2Theta", x_column_unit: "deg" };

beforeEach(() => {
  vi.clearAllMocks();
  usePeakXrdSearch.setState({ byId: {} });
  usePeakKa2Pref.setState({ on: true, anode: "Cu" });
});

describe("recipeFind follows planFind", () => {
  it("sends a powder scan to the XRD search, with the settings that differ from the route's defaults", async () => {
    const src = findSourceOf(ds(POWDER));
    const found = await recipeFind([1, 2, 3], [4, 5, 6], DEFAULT_RECIPE.find, src);
    expect(found.map((p) => p.center)).toEqual([2, 3]);
    expect(findPeaks).not.toHaveBeenCalled();
    const body = vi.mocked(findXrdPeaks).mock.calls[0][0] as Record<string, unknown>;
    // the same extras the Peaks workshop would send for these settings (no strict flag: the search always is)
    const plan = planFind(POWDER, { snr_threshold: 3, min_prominence: 0.03, max_peaks: 9 }, src!.prefs);
    expect(plan.path).toBe("/api/peaks/find-xrd");
    // asked for every peak it can find (the cap is applied here, strongest first, and the rest are kept)
    expect(body).toEqual({ x: [1, 2, 3], y: [4, 5, 6], ...plan.extras, max_peaks: 50 });
    expect(body).not.toHaveProperty("strict_prominence");
    expect(body).toMatchObject({ anode: "Cu", max_peaks: 50 });
  });

  it("keeps the strongest max_peaks when the search returns more (it adds weak neighbours after its cap)", async () => {
    const peaks = Array.from({ length: 12 }, (_, i) => ({ center: i + 1, prominence: i === 5 ? 1 : 100 + i }));
    vi.mocked(findXrdPeaks).mockResolvedValueOnce({ peaks, background: [], rejected: [] } as never);
    const found = await recipeFind([1], [2], { ...DEFAULT_RECIPE.find, max_peaks: 9 }, findSourceOf(ds(POWDER)));
    expect(found).toHaveLength(9);
    expect(found.map((p) => p.center)).toEqual([...found.map((p) => p.center)].sort((a, b) => a - b)); // by position again
    expect(found.some((p) => p.prominence === 1)).toBe(false); // the weakest went
  });

  it("hands back the peaks it left out, so the fit can keep their flanks out of the fitted ones", async () => {
    const peaks = Array.from({ length: 12 }, (_, i) => ({ center: i + 1, fwhm: 0.1, prominence: i === 5 ? 1 : 100 + i }));
    vi.mocked(findXrdPeaks).mockResolvedValueOnce({ peaks, background: [], rejected: [] } as never);
    const { peaks: fit, rest, setAside } = await recipeFindAll([1], [2], { ...DEFAULT_RECIPE.find, max_peaks: 9 }, findSourceOf(ds(POWDER)));
    expect(fit).toHaveLength(9);
    expect(setAside).toBe(false); // nothing refused
    expect(rest.map((p) => p.prominence).sort((a, b) => a - b)).toEqual([1, 100, 101]);
    expect(await recipeFindAll([1], [2], DEFAULT_RECIPE.find)).toMatchObject({ rest: [], setAside: false }); // the plain find reports none
  });

  it("says when the search refused features that are still in the data", async () => {
    vi.mocked(findXrdPeaks).mockResolvedValueOnce({ peaks: [{ center: 2 }], background: [], rejected: [{ center: 8, kind: "broad" }] } as never);
    expect(await recipeFindAll([1], [2], DEFAULT_RECIPE.find, findSourceOf(ds(POWDER)))).toMatchObject({ rest: [], setAside: true });
  });

  it("takes the plain find for other data, for a powder search switched off, and without a source", async () => {
    await recipeFind([1], [2], DEFAULT_RECIPE.find, findSourceOf(ds({ x_column_long: "Field", x_column_unit: "Oe" })));
    usePeakXrdSearch.setState({ byId: { d1: false } });
    await recipeFind([1], [2], DEFAULT_RECIPE.find, findSourceOf(ds({ ...POWDER, technique: "other" })));
    await recipeFind([1], [2], DEFAULT_RECIPE.find);
    expect(findXrdPeaks).not.toHaveBeenCalled();
    expect(findPeaks).toHaveBeenCalledTimes(3);
  });

  it("uses the anode the user chose, and none when the picker says none", async () => {
    usePeakKa2Pref.setState({ on: true, anode: "Co" });
    await recipeFind([1], [2], DEFAULT_RECIPE.find, findSourceOf(ds(POWDER)));
    expect(vi.mocked(findXrdPeaks).mock.calls[0][0]).toMatchObject({ anode: "Co" });
    usePeakKa2Pref.setState({ on: true, anode: "off" });
    await recipeFind([1], [2], DEFAULT_RECIPE.find, findSourceOf(ds(POWDER)));
    expect(vi.mocked(findXrdPeaks).mock.calls[1][0]).not.toHaveProperty("anode");
  });
});
