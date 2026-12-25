// A Band deconvolution and 2-D correlation sheet holds no error column; when the source had one, the status says so.

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useApp } from "../../../store/useApp";
import { errorNote } from "../mathextras/mathExtrasErrors";
import { useSpectroExtras } from "./useSpectroExtras";

const api = vi.hoisted(() => ({ spectroFsd: vi.fn(), spectroCorr2d: vi.fn(), spectroOnset: vi.fn() }));
vi.mock("../../../lib/api/spectroExtras", () => api);

const N = 24;
const x = Array.from({ length: N }, (_, i) => i * 0.5);

function load(withErr: boolean) {
  useApp.setState({
    datasets: [{
      id: "d1", name: "spec.dat",
      data: {
        time: x, values: x.map((v, i) => (withErr ? [Math.sin(i / 3) + v, 0.05] : [Math.sin(i / 3) + v])),
        labels: withErr ? ["s0", "s0 err"] : ["s0"], units: withErr ? ["", ""] : [""], metadata: { x_column_name: "k" },
      },
      ...(withErr ? { errorRoles: [{ channel: 1, target: 0, axis: "y" as const, side: "both" as const }] } : {}),
    }],
    activeId: "d1", status: "", analysisResults: [], history: [], future: [], staleDatasets: [], staleFits: [], recalcMode: "manual",
  });
}

async function commit() {
  const hook = renderHook(() => useSpectroExtras());
  await act(async () => { await hook.result.current.run(); });
  act(() => hook.result.current.commit());
  return hook;
}

beforeEach(() => {
  vi.clearAllMocks();
  api.spectroFsd.mockImplementation(async () => ({ y: x.map((_, i) => i), info: { apodization: "triangular", hwhm: 1, k: 1.5, cutoff: 0.5, k_max: 3, fwhm_in: 2, fwhm_out: 1.3, noise_gain: 4 } }));
});

describe("Band deconvolution and 2-D correlation and the source's error column", () => {
  it("self-deconvolution says the source's error is not carried", async () => {
    load(true);
    const { result } = await commit();
    expect(result.current.done).toMatch(/error column not carried \("s0 err"\): a self-deconvolved spectrum has no simple pointwise error/);
    expect(useApp.getState().datasets[1].data.labels).toEqual(["s0 · FSD"]);
  });

  it("says nothing when the source has no error column", async () => {
    load(false);
    const { result } = await commit();
    expect(result.current.done).not.toMatch(/error/);
  });
});

describe("Area, interpolation and solver note", () => {
  it("names the curve modes only", () => {
    const ds = { id: "d", name: "d", data: { time: [0], values: [[1, 2]], labels: ["y", "y err"], units: ["", ""], metadata: {} } };
    expect(errorNote(ds, "trace")).toMatch(/^; error column not carried \("y err"\)/);
    expect(errorNote(ds, "polygon-area")).toBe("");
    expect(errorNote(undefined, "trace")).toBe("");
  });
});
