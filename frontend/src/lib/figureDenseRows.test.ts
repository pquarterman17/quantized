import { describe, expect, it } from "vitest";

import type { FigureSpec } from "./api/figures";
import { buildDense } from "./fitDense";
import { withAnalysisOverlays, type OverlaySources, type OverlayView } from "./figureSpecOverlays";
import type { Dataset } from "./types";
import { SINGLE_X } from "../test/overlayBinding";

const model = (x: number): number => 3 * Math.exp(-x / 2.5) + 0.4;
const X = Array.from({ length: 40 }, (_v, i) => 0.2 + i * 0.25);
const DS: Dataset = { id: "d1", name: "decay", data: { time: X, values: X.map((x) => [model(x) + 0.02]), labels: ["I"], units: [""], metadata: {} } };

const VIEW: OverlayView = {
  plotTemplate: "screen", xKey: null, yKeys: null, seriesOrder: null, hiddenChannels: [], seriesStyles: {}, waterfall: 0, waterfallDx: 0,
  xScale: "linear", yScale: "linear", y2Scale: null, y2Keys: null, facetKey: null, stackMode: false, polarMode: false, statMode: false, groupKey: null,
};
const spec = (): FigureSpec => ({ dataset: DS.data, y_keys: [0], series_styles: [{ color: "#111111", width: 1.5 }], fmt: "svg" });

async function sources(withDense: boolean, hole = false): Promise<OverlaySources> {
  const y: (number | null)[] = X.map((x, i) => (hole && i === 20 ? null : model(x)));
  const dense = withDense ? await buildDense(X, y, undefined, async (g) => ({ y: g.map(model) })) : null;
  return { fitOverlay: { datasetId: "d1", binding: SINGLE_X, y, curveFit: true, ...(dense ? { dense } : {}) }, baselineOverlay: null, peakOverlay: null };
}

describe("the fit's smooth curve in the figure request", () => {
  it("rides as appended rows: blank fit on the data rows, the model on the grid, data blank there", async () => {
    const out = withAnalysisOverlays(spec(), DS, VIEW, await sources(true));
    const n = X.length;
    expect(out.dataset.values.length).toBeGreaterThan(800);
    expect(out.dataset.time.length).toBe(out.dataset.values.length);
    out.dataset.values.slice(0, n).forEach((r) => expect(Number.isNaN(r[1])).toBe(true)); // no polyline through the rows as well
    const grid = out.dataset.values.slice(n).map((r, i) => [out.dataset.time[n + i]!, r[0]!, r[1]!]);
    const finite = grid.filter(([, , f]) => Number.isFinite(f));
    expect(finite.length).toBeGreaterThan(800);
    finite.forEach(([x, d, f]) => { expect(Number.isNaN(d)).toBe(true); expect(Math.abs(f - model(x))).toBeLessThan(1e-9); });
    expect(out.y_keys).toEqual([0, 1]);
  });
  it("breaks the curve where the rows break", async () => {
    const out = withAnalysisOverlays(spec(), DS, VIEW, await sources(true, true));
    const fit = out.dataset.values.slice(X.length).map((r) => r[1]!);
    expect(fit.filter((v) => Number.isNaN(v)).length).toBeGreaterThanOrEqual(2); // a separator after each of the two runs
    const hole = fit.findIndex((v, i) => i > 0 && Number.isNaN(v) && Number.isFinite(fit[i - 1]!) && Number.isFinite(fit[i + 1] ?? Number.NaN));
    expect(hole).toBeGreaterThan(0);
  });
  it("goes on across an excluded row (a row that is only empty still breaks it: the test above)", async () => {
    const pruned = (rows: number[]): FigureSpec => ({ ...spec(), dataset: { ...DS.data, time: rows.map((r) => X[r]!), values: rows.map((r) => DS.data.values[r]!) } });
    const rows = X.map((_x, i) => i).filter((i) => i !== 20);
    const excluded: Dataset = { ...DS, excludedRows: [20] };
    const out = withAnalysisOverlays(pruned(rows), excluded, VIEW, await sources(true, true));
    const fit = out.dataset.values.slice(rows.length).map((r) => r[1]!);
    expect(fit.length).toBeGreaterThan(800);
    expect(fit.filter((v) => Number.isNaN(v))).toHaveLength(1); // ONE run: only the separator that ends it
    const across = out.dataset.time.slice(rows.length).filter((x, i) => Number.isFinite(fit[i]!) && x > X[19]! && x < X[21]!);
    expect(across.length).toBeGreaterThan(5); // the model is drawn over the excluded row's x
  });
  it("is exactly the old request when the overlay has no grid", async () => {
    const out = withAnalysisOverlays(spec(), DS, VIEW, await sources(false));
    expect(out.dataset.values).toHaveLength(X.length);
    expect(out.dataset.values.map((r) => r[1])).toEqual(X.map(model));
  });
  it("keeps the rows when the overlay is not the curve the grid was derived for", async () => {
    const s = await sources(true);
    const bent = { ...s, fitOverlay: { ...s.fitOverlay!, y: s.fitOverlay!.y.map((v) => (v as number) ** 2) } };
    expect(withAnalysisOverlays(spec(), DS, VIEW, bent).dataset.values).toHaveLength(X.length);
  });
  it("applies the decade offset to the grid as to the rows", async () => {
    const view: OverlayView = { ...VIEW, seriesStyles: { 0: { logOffset: 2 } }, yScale: "log" };
    const out = withAnalysisOverlays(spec(), DS, view, await sources(true));
    const first = out.dataset.values[X.length]!;
    expect(first[1]).toBeCloseTo(model(X[0]!) * 100, 6);
  });
});
