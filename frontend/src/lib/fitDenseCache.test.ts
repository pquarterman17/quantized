import { describe, expect, it } from "vitest";

import { buildDense } from "./fitDense";
import { recallDense, rememberDense } from "./fitDenseCache";
import { captureFit, fitFromDocument } from "./figureOverlays";
import type { Dataset, FitOverlay } from "./types";

const X = Array.from({ length: 30 }, (_v, i) => 1 + i * 0.3);
const model = (x: number) => 2 * Math.exp(-x / 3) + 0.1;
const DS: Dataset = { id: "dd", name: "s", data: { time: X, values: X.map((x) => [model(x)]), labels: ["y"], units: [""], metadata: {} } };

async function live(): Promise<FitOverlay> {
  const y = X.map(model);
  const dense = await buildDense(X, y, undefined, async (g) => ({ y: g.map(model) }));
  return { datasetId: "dd", binding: { yKey: 0, xKey: null }, y, curveFit: true, dense: dense! };
}

describe("fitDenseCache", () => {
  it("returns the grid only for the very same curve", async () => {
    const o = await live();
    rememberDense(o);
    expect(recallDense("dd", o.binding, [...o.y], 0)).toBe(o.dense);
    expect(recallDense("dd", o.binding, o.y.map((v) => (v as number) + 1e-12), 0)).toBeUndefined(); // a refit
    expect(recallDense("other", o.binding, o.y, 0)).toBeUndefined();
    expect(recallDense("dd", { yKey: 1, xKey: null }, o.y, 0)).toBeUndefined();
  });
  it("drops edges a curve has not, and refuses a curve with edges the grid has not", async () => {
    const o = await live();
    rememberDense({ ...o, dense: { ...o.dense!, edges: [{ y: o.dense!.y, rowY: o.y }] } });
    expect(recallDense("dd", o.binding, o.y, 0)?.edges).toBeUndefined();
    expect(recallDense("dd", o.binding, o.y, 1)?.edges).toHaveLength(1);
    expect(recallDense("dd", o.binding, o.y, 2)).toBeUndefined();
  });
  it("a figure document's captured fit draws smooth again (the grid itself is never saved)", async () => {
    const o = await live();
    const section = captureFit(o, DS);
    expect(JSON.stringify(section)).not.toContain("dense");
    const restored = fitFromDocument(section, DS);
    expect(restored?.dense).toBe(o.dense);
    const refit = captureFit({ ...o, y: o.y.map((v) => (v as number) * 1.01), dense: undefined }, DS);
    expect(fitFromDocument(refit, DS)?.dense).toBeUndefined();
  });
});
