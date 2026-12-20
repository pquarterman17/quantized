// Peak markers on a figure DOCUMENT's request: the export window, figure pages and reports.
import { afterEach, describe, expect, it } from "vitest";

import { EXPORT_PREF_DEFAULTS, exportPrefsSlot } from "./exportPrefs";
import { createFigureDocument } from "./figureDocument";
import { captureFit } from "./figureOverlays";
import { buildFigureSpecFromDocument } from "./figureSpec";
import { defaultPlotView } from "./plotview";
import type { Dataset, FitOverlay, PeakOverlay } from "./types";

const entry = (center: number) => ({ id: `p${center}`, center, height: 99, fwhm: 1, area: 1, bg: 0, excluded: false });
const DS = {
  id: "d1", name: "x",
  data: { time: [0, 1, 2, 3, 4], values: [[1], [4], [2], [6], [1]], labels: ["I"], units: [""], metadata: {} },
  peakTable: { version: 1, peaks: [entry(1.1), entry(2.9)], provenance: { method: "simultaneous", model: "Lorentzian" } },
} as unknown as Dataset;
const FIT: FitOverlay = { datasetId: "d1", binding: { yKey: 0, xKey: null }, y: [1, 5, 2, 7, 1], curveFit: true, name: "fit: Lorentzian, 2 peaks" };
const LIVE: PeakOverlay = { datasetId: "d1", binding: { yKey: 0, xKey: null }, y: [null, 3, null, null, null] };
const doc = (fitted: boolean) => ({
  ...createFigureDocument({ id: "f", name: "F", datasetId: "d1", view: { ...defaultPlotView(), yKeys: [0] } }),
  ...(fitted ? { overlays: captureFit(FIT, DS) } : {}),
});
const on = () => exportPrefsSlot.save({ ...EXPORT_PREF_DEFAULTS, peakMarkers: true });
const dots = (fitted: boolean, over: Parameters<typeof buildFigureSpecFromDocument>[3] = {}) => {
  const spec = buildFigureSpecFromDocument(doc(fitted), DS, "x", over);
  const k = spec.dataset.labels.indexOf("peaks");
  return k < 0 ? null : spec.dataset.values.flatMap((r, i) => (Number.isFinite(r[k]) ? [[spec.dataset.time[i], r[k]]] : []));
};

describe("peak markers on a figure document", () => {
  afterEach(() => exportPrefsSlot.reset());

  it("are left off until the option is on", () => {
    expect(dots(true)).toBeNull();
    expect(dots(true, { peakOverlay: LIVE })).toBeNull();
  });

  it("stand on the document's own saved fit", () => {
    on();
    expect(dots(true)).toEqual([[1, 5], [3, 7]]);
    expect(dots(true, { staleFits: ["d1"] })).toBeNull(); // an out-of-date fit marks nothing
  });

  it("are the screen's dots when the export window passes them, fitted or only found", () => {
    on();
    expect(dots(true, { peakOverlay: LIVE })).toEqual([[1, 3]]);
    expect(dots(false, { peakOverlay: LIVE })).toEqual([[1, 3]]);
    expect(dots(false, { peakOverlay: { ...LIVE, datasetId: "other" } })).toBeNull();
    expect(dots(false)).toBeNull();
  });
});
