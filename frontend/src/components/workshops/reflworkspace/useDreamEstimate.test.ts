// The DREAM time estimate is sized from the points sent: leaving rows out of a
// bound sheet must ask again (the request's own key does not change).

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { reflDreamEstimate } from "../../../lib/api/reflectivity";
import type { Dataset } from "../../../lib/types";
import { DEFAULT_SETTINGS } from "../reflectivity/reflFitData";
import { xrrDataset } from "../reflectivity/reflFit.testkit";
import { useDreamEstimate } from "./useDreamEstimate";
import type { ReflWsRunPlan } from "./useReflWsRun";

vi.mock("../../../lib/api/reflectivity", () => ({ reflDreamEstimate: vi.fn() }));

const bind = { datasetId: "xrr", rCol: 0, drCol: 1, dqCol: null, dqIsFwhm: false, spin: "none" as const };
const plan = {
  request: { parameters: [], channels: [{}] },
  bindings: [bind],
  settings: { ...DEFAULT_SETTINGS },
} as unknown as ReflWsRunPlan;
const settings = { samples: 1000, burn: 100, pop: 10, seed: null };
const resolve = async (): Promise<Dataset | undefined> => undefined;

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(reflDreamEstimate).mockReset().mockResolvedValue({ seconds: 1 } as never);
});
afterEach(() => vi.useRealTimers());

describe("useDreamEstimate", () => {
  it("asks again when a bound sheet's rows change", async () => {
    const full = xrrDataset();
    const { rerender } = renderHook(
      ({ datasets }) => useDreamEstimate({ enabled: true, plan, weighting: "dr", datasets, resolve: async () => datasets[0] ?? resolve(), settings }),
      { initialProps: { datasets: [full] } },
    );
    await act(async () => void (await vi.advanceTimersByTimeAsync(500)));
    expect(reflDreamEstimate).toHaveBeenCalledTimes(1);
    const points = () => vi.mocked(reflDreamEstimate).mock.calls.at(-1)![0].channels[0].q.length;
    const before = points();
    rerender({ datasets: [{ ...full, excludedRows: [0, 1] }] });
    await act(async () => void (await vi.advanceTimersByTimeAsync(500)));
    expect(reflDreamEstimate).toHaveBeenCalledTimes(2);
    expect(points()).toBe(before - 2);
  });
});
