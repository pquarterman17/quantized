// A parameter held WITHOUT typing a start fits at the model default, so the saved template
// records that default; replayed as a pipeline step it must not refuse ("a held parameter needs a start").

import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { rowsFromModel } from "../../../lib/fitParams";
import { templateFitRequest } from "../../../lib/fitTemplateReplay";
import type { Dataset, FitModel } from "../../../lib/types";
import { useFitTemplateBinding } from "./useFitTemplateBinding";

const LIN: FitModel = { name: "Linear", category: "Polynomial", paramNames: ["m", "b"], nParams: 2, p0: [1, 0.5], lb: [null, null], ub: [null, null] };
const DS: Dataset = {
  id: "d1", name: "run",
  data: { time: [0, 1, 2, 3], values: [[1], [3], [5], [7]], labels: ["y"], units: [""], metadata: {} },
};

describe("fit template with a held, untyped parameter", () => {
  it("records the model default and replays through templateFitRequest at that default", async () => {
    const rows = rowsFromModel(LIN).map((r, i) => (i === 1 ? { ...r, fixed: true } : r));
    const { result } = renderHook(() => useFitTemplateBinding({
      active: DS, models: [LIN], modelName: "Linear", setModelName: vi.fn(), weightMode: "none" as const, setWeightMode: vi.fn(),
      manualKey: null, setManualKey: vi.fn(), scaleErrors: true, setScaleErrors: vi.fn(), paramRows: rows, replaceParamRows: vi.fn(),
    }));
    const saved = result.current.current;
    expect(saved.rows[1]).toMatchObject({ name: "b", start: "0.5", fixed: true });
    expect(saved.rows[0]!.start).toBe(""); // the free row stays automatic
    const guess = vi.fn().mockResolvedValue({ p0: [1.9, 9] });
    const { request } = await templateFitRequest(DS, saved, guess);
    expect(request.p0).toEqual([1.9, 0.5]);
    expect(request.fixed).toEqual([false, true]);
  });
});
