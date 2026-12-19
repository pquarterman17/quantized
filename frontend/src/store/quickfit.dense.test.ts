// The quick-fit gadget's curve is drawn smooth across its region: the overlay carries a dense grid answered by the backend's
// model evaluator at the fitted parameters, never by a copy of the model maths here (lib/fitDense.ts).

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { fitBands } from "../lib/api/fitStats";
import type { Dataset } from "../lib/types";
import { useApp } from "./useApp";

vi.mock("../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../lib/api")>()), fitModel: vi.fn() }));
vi.mock("../lib/api/fitStats", () => ({ fitBands: vi.fn() }));

import { fitModel } from "../lib/api";

const DS: Dataset = {
  id: "a", name: "a",
  data: { time: [0, 1, 2, 3, 4, 5], values: [[0], [2], [4], [6], [8], [10]], labels: ["I"], units: [""], metadata: {} },
};

beforeAll(async () => {
  await useApp.getState().runQuickFit();
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fitModel).mockResolvedValue({ params: [2, 0], R2: 1, yFit: [2, 4, 6] });
  vi.mocked(fitBands).mockImplementation(async (req) => ({ yFit: req.x.map((x) => req.params[0]! * x + req.params[1]!) } as never));
  useApp.setState({ datasets: [DS], activeId: "a", yKeys: null, xKey: null, qfitRoi: [1, 3], qfitModel: "Linear", qfitResult: null, fitOverlay: null });
});

describe("quick-fit curve on a dense grid", () => {
  it("evaluates the model at the fitted parameters across the region and keeps the rows' curve", async () => {
    await useApp.getState().runQuickFit();
    expect(vi.mocked(fitBands).mock.calls[0]![0]).toMatchObject({ model: "Linear", params: [2, 0], covar: null });
    const overlay = useApp.getState().fitOverlay!;
    expect(overlay.y).toEqual([null, 2, 4, 6, null, null]);
    const dense = overlay.dense!;
    expect(dense.x[0]).toBe(1);
    expect(dense.x[dense.x.length - 1]).toBe(3);
    expect(dense.x.length).toBeGreaterThan(100);
    dense.y.forEach((v, i) => expect(v).toBeCloseTo(2 * dense.x[i]!, 9));
  });
  it("keeps the rows' curve when the evaluator cannot answer", async () => {
    vi.mocked(fitBands).mockRejectedValue(new Error("offline"));
    await useApp.getState().runQuickFit();
    expect(useApp.getState().fitOverlay!.y).toEqual([null, 2, 4, 6, null, null]);
    expect(useApp.getState().fitOverlay!.dense).toBeUndefined();
  });
});
