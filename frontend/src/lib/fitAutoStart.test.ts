// replayStarts (pass 20, U3): a recorded fit step keeps typed starts and re-guesses the automatic ones on each replay's own data.

import { describe, expect, it, vi } from "vitest";

import { replayStarts } from "./fitAutoStart";
import { fitSpecFromStepParams } from "./fitStepDecode";
import { fitStepParams } from "./fitStepParams";
import type { FitSpec } from "./types";

const guess = (p0: number[]) => vi.fn(async () => ({ p0 }));
const SPEC: FitSpec = { model: "Linear", p0: [3, 5, 1], autoStart: [0, 1] };

describe("replayStarts", () => {
  it("re-guesses automatic entries and keeps a typed one as typed", async () => {
    const g = guess([10, 20, 30]);
    expect(await replayStarts(SPEC, [0, 1], [0, 1], g)).toEqual([10, 20, 1]);
    expect(g).toHaveBeenCalledWith("Linear", [0, 1], [0, 1]);
  });

  it("clips a guess into the recorded bounds, open side null", async () => {
    const spec: FitSpec = { ...SPEC, lower: [null, 0], upper: [4, null] };
    expect(await replayStarts(spec, [0], [0], guess([10, -7, 0]))).toEqual([4, 0, 1]);
  });

  it("keeps a held entry and an entry whose guess is not finite at the recorded value", async () => {
    const spec: FitSpec = { ...SPEC, fixed: [true, false, false] };
    expect(await replayStarts(spec, [0], [0], guess([10, Number.NaN, 0]))).toEqual([3, 5, 1]);
  });

  it("asks for no guess when nothing is automatic", async () => {
    const g = guess([9, 9, 9]);
    expect(await replayStarts({ model: "Linear", p0: [3, 5, 1] }, [0], [0], g)).toEqual([3, 5, 1]);
    expect(g).not.toHaveBeenCalled();
  });
});

describe("autoStart in a recorded step", () => {
  it("round-trips through the step params, and a held index is dropped on decode", () => {
    const spec: FitSpec = { model: "Linear", yKey: 1, xKey: null, p0: [3, 5, 1], fixed: [false, false, true], autoStart: [0, 2] };
    const params = fitStepParams("Linear", spec);
    expect(params.autoStart).toEqual([0, 2]);
    expect(fitSpecFromStepParams(params).autoStart).toEqual([0]);
    expect(fitSpecFromStepParams({ ...params, autoStart: [7, -1, 1.5, "x"] }).autoStart).toBeUndefined();
  });
});
