// A fit launched on a lazy book must not start on the dataset the user moved to while the book loaded.

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ellipseFit, surfaceFit, surfaceGuess, taucFit } from "../../../lib/api/analysisExtras";
import { fitStandardCurve } from "../../../lib/api/standardCurve";
import { fitEquation, validateEquation } from "../../../lib/api/curvefit";
import { quantileFit, robustFit } from "../../../lib/api/fitRobust";
import { piecewiseFit } from "../../../lib/api/fitModels";
import { compareModels, odrFit } from "../../../lib/api/fitStats";
import { scanFitModelsJob } from "../../../lib/fitscan";
import type { Dataset } from "../../../lib/types";
import { useToolReopen } from "../../../store/toolReopen";
import { useApp } from "../../../store/useApp";
import { useEllipseFit } from "../implicitfit/useEllipseFit";
import { useOpticalGap } from "../opticalgap/useOpticalGap";
import { useSurfaceFit } from "../surfacefit/useSurfaceFit";
import { useCompareModels } from "./useCompareModels";
import { useEquationFit } from "./useEquationFit";
import { useModelScan } from "./useModelScan";
import { useModelsFit } from "./useModelsFit";
import { useOdrFit } from "./useOdrFit";
import { useRobustFit } from "./useRobustFit";
import { useStandardCurve } from "./useStandardCurve";

vi.mock("../../../lib/api/standardCurve", () => ({ fitStandardCurve: vi.fn() }));
vi.mock("../../../lib/api/analysisExtras", () => ({
  surfaceModels: vi.fn(async () => [{ name: "Plane", param_names: ["a", "b", "c"], description: "z" }]),
  surfaceGuess: vi.fn(async () => ({ param_names: ["a", "b", "c"], p0: [1, 1, 1] })),
  surfaceFit: vi.fn(), ellipseFit: vi.fn(), taucFit: vi.fn(),
}));
vi.mock("../../../lib/api", () => ({ fetchBookData: vi.fn(() => new Promise(() => {})) }));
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
      if (id === "a") await loading; // only the lazy book has anything to wait for
      return full(id);
    },
  });
});

/** Press the button on the lazy book `a`, move to `b`, then let the book arrive. */
async function switchWhileLoading(press: () => Promise<void>): Promise<void> {
  let run!: Promise<void>;
  act(() => void (run = press()));
  await act(async () => useApp.setState({ activeId: "b" })); // b's own reads settle first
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

  it("standard curve", async () => {
    const { result } = renderHook(() => useStandardCurve());
    act(() => result.current.setResponses("4"));
    await switchWhileLoading(() => result.current.run());
    expect(fitStandardCurve).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
  });

  // These three also drop a settings change; the default picks do not change with the dataset.
  it("surface fit", async () => {
    // A fit needs start values, which a loading book has none of until they are typed. The new dataset's guess stays
    // in flight: its arrival would change the settings and hide the switch.
    vi.mocked(surfaceGuess).mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useSurfaceFit());
    await waitFor(() => expect(result.current.model?.name).toBe("Plane"));
    for (const i of [0, 1, 2]) act(() => result.current.setBound("p0", i, "1"));
    await switchWhileLoading(() => result.current.fit());
    expect(surfaceFit).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
  });

  it("surface fit reopened from a result, whose recorded start values survive the switch", async () => {
    const session = { nonce: 1, sourceId: "a", sourceIds: ["a"], seed: { model: "Plane", xCol: -1, yCol: 0, zCol: 1 }, extra: { p0: ["1", "1", "1"] } };
    useToolReopen.setState({ sessions: { "surface-fit": session } } as never);
    const { result } = renderHook(() => useSurfaceFit());
    await waitFor(() => expect(result.current.model?.name).toBe("Plane"));
    await switchWhileLoading(() => result.current.fit());
    expect(surfaceFit).not.toHaveBeenCalled();
    useToolReopen.setState({ sessions: {} });
  });

  it("ellipse fit", async () => {
    const { result } = renderHook(() => useEllipseFit());
    await switchWhileLoading(() => result.current.fit());
    expect(ellipseFit).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
  });

  it("optical gap", async () => {
    const { result } = renderHook(() => useOpticalGap());
    await switchWhileLoading(() => result.current.fit());
    expect(taucFit).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
  });
});
