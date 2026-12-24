// A fit launched on a lazy book must not start on the dataset the user moved to while the book loaded.

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitEquation, validateEquation } from "../../../lib/api/curvefit";
import { quantileFit, robustFit } from "../../../lib/api/fitRobust";
import { piecewiseFit } from "../../../lib/api/fitModels";
import { compareModels, odrFit } from "../../../lib/api/fitStats";
import { scanFitModelsJob } from "../../../lib/fitscan";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useCompareModels } from "./useCompareModels";
import { useEquationFit } from "./useEquationFit";
import { useModelScan } from "./useModelScan";
import { useModelsFit } from "./useModelsFit";
import { useOdrFit } from "./useOdrFit";
import { useRobustFit } from "./useRobustFit";

vi.mock("../../../lib/api", () => ({ fetchBookData: vi.fn() }));
vi.mock("../../../lib/api/curvefit", () => ({ validateEquation: vi.fn(), fitEquation: vi.fn() }));
vi.mock("../../../lib/api/fitRobust", () => ({ quantileFit: vi.fn(), robustFit: vi.fn() }));
vi.mock("../../../lib/api/fitModels", () => ({ piecewiseFit: vi.fn() }));
vi.mock("../../../lib/api/fitStats", () => ({ odrFit: vi.fn(), yorkFit: vi.fn(), compareModels: vi.fn() }));
vi.mock("../../../lib/fitscan", () => ({ scanFitModelsJob: vi.fn() }));

const data = {
  time: [0, 1, 2, 3],
  values: [[1, 0.1, 3], [2, 0.1, 5], [3, 0.2, 7], [4, 0.1, 9]],
  labels: ["x", "ex", "y"],
  units: ["", "", ""],
  metadata: {},
};
const full = (id: string): Dataset => ({ id, name: `${id}.dat`, data, errorRoles: [{ channel: 1, target: -1, axis: "x", side: "both" }] });
const lazy: Dataset = { ...full("a"), pending: { kind: "book", token: "t", bookId: "b", rows: 4 } } as unknown as Dataset;

let load!: () => void;
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(validateEquation).mockResolvedValue({ ok: true, params: ["m"] });
  const loading = new Promise<void>((resolve) => (load = resolve));
  useApp.setState({
    datasets: [lazy, full("b")],
    activeId: "a",
    xKey: 0,
    yKeys: [2],
    seriesOrder: null,
    errKeys: {},
    fitOverlay: null,
    resolveDataset: async (id: string) => {
      await loading;
      return full(id);
    },
  });
});

/** Press the button on the lazy book `a`, move to `b`, then let the book arrive. */
async function switchWhileLoading(press: () => Promise<void>): Promise<void> {
  let run!: Promise<void>;
  act(() => void (run = press()));
  act(() => useApp.setState({ activeId: "b" }));
  await act(async () => {
    load();
    await run;
  });
}

describe("switching dataset while a lazy book loads starts no fit", () => {
  it("ODR", async () => {
    const { result } = renderHook(() => useOdrFit());
    await switchWhileLoading(() => result.current.run());
    expect(odrFit).not.toHaveBeenCalled();
  });

  it("robust", async () => {
    const { result } = renderHook(() => useRobustFit("Linear", undefined));
    await switchWhileLoading(() => result.current.go());
    expect(robustFit).not.toHaveBeenCalled();
    expect(quantileFit).not.toHaveBeenCalled();
  });

  it("piecewise / convolution / ODE", async () => {
    const { result } = renderHook(() => useModelsFit("Linear", undefined));
    await switchWhileLoading(() => result.current.go());
    expect(piecewiseFit).not.toHaveBeenCalled();
  });

  it("compare models", async () => {
    const { result } = renderHook(() => useCompareModels(["Linear", "Gaussian"], []));
    await switchWhileLoading(() => result.current.compare());
    expect(compareModels).not.toHaveBeenCalled();
  });

  it("model scan", async () => {
    const { result } = renderHook(() => useModelScan());
    await switchWhileLoading(() => result.current.scan());
    expect(scanFitModelsJob).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
  });

  it("custom equation", async () => {
    const { result } = renderHook(() => useEquationFit(null, { debounceMs: 0 }));
    act(() => result.current.setEquation("m*x"));
    await waitFor(() => expect(result.current.status).toBe("ok"));
    await switchWhileLoading(() => result.current.fit());
    expect(fitEquation).not.toHaveBeenCalled();
  });
});
