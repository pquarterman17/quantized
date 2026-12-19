// The Units and Background tools carry the source's bound error columns
// (lib/derivedErrorCarry.ts): scale for Units, unchanged for Background, dropped (and
// said) when the meaning cannot be computed.

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { normalizeMagMoment, subtractHysteresisBackground } from "../../../lib/api/magnetometry";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useMagNormalization } from "./useMagNormalization";
import { useMagTools } from "./useMagTools";

vi.mock("../../../lib/api/magnetometry", () => ({
  subtractMagBackground: vi.fn(),
  subtractHysteresisBackground: vi.fn(),
  normalizeMagMoment: vi.fn(),
  demagCorrectField: vi.fn(),
}));

const FACTOR = 2.5e-3;
const X_FACTOR = 1e-4;

const loop = (errUnit = "emu", withXErr = false): DataStruct => ({
  time: [-15000, 0, 15000],
  values: withXErr ? [[-1, 0.1, 20], [0, 0.2, 30], [1, 0.3, 40]] : [[-1, 0.1], [0, 0.2], [1, 0.3]],
  labels: withXErr ? ["Moment", "Moment Err", "Field Err"] : ["Moment", "Moment Err"],
  units: withXErr ? ["emu", errUnit, "Oe"] : ["emu", errUnit],
  metadata: { x_column_name: "Magnetic Field", x_column_unit: "Oe" },
});

function load(data: DataStruct, errorRoles?: never[] | unknown[]): void {
  useApp.setState({
    datasets: [{ id: "d1", name: "loop.dat", data, ...(errorRoles ? { errorRoles: errorRoles as never } : {}) }],
    activeId: "d1", xKey: null, yKeys: null, seriesOrder: null, status: "", savedSampleProfiles: [],
  });
}

type Body = Parameters<typeof normalizeMagMoment>[0];
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(normalizeMagMoment).mockImplementation(async (b: Body) => ({
    x: b.x.map((v) => v * X_FACTOR), y: b.y.map((v) => v * FACTOR), x_unit: b.to_field, y_unit: b.to_moment, warning: "",
    basis: b.basis, geometry: b.geometry, factor: -FACTOR, divisor: 1, divisor_unit: "",
    mass_g: null, area_cm2: null, volume_cm3: null, canonical: {}, equation: "eq", geometry_equation: "geq",
  }));
});

describe("Units carries the bound error", () => {
  it("scales a Y and an X error by the absolute factors", async () => {
    load(loop("emu", true), [
      { channel: 1, target: 0, axis: "y", side: "both" },
      { channel: 2, target: -1, axis: "x", side: "both" },
    ]);
    const { result } = renderHook(() => useMagNormalization());
    act(() => result.current.setToMoment("A·m²"));
    act(() => result.current.setToField("T"));
    await act(async () => { await result.current.apply(); });
    const out = useApp.getState().datasets[1];
    expect(out.data.labels).toEqual(["Moment", "Moment Err", "Field Err"]);
    expect(out.data.values.map((r) => r[1])).toEqual([0.1, 0.2, 0.3].map((v) => v * FACTOR));
    expect(out.data.values.map((r) => r[2])).toEqual([20, 30, 40].map((v) => v * X_FACTOR));
    expect(out.errorRoles).toEqual([
      { channel: 1, target: 0, axis: "y", side: "both" },
      { channel: 2, target: -1, axis: "x", side: "both" },
    ]);
    expect(out.data.units.slice(1)).toEqual(["A·m²", "T"]);
    expect(useApp.getState().status).toMatch(/error columns scaled by \|factor\|/);
  });

  it("drops an error whose unit contradicts the moment, and says so", async () => {
    load(loop("K"), [{ channel: 1, target: 0, axis: "y", side: "both" }]);
    const { result } = renderHook(() => useMagNormalization());
    act(() => result.current.setToMoment("A·m²"));
    await act(async () => { await result.current.apply(); });
    const out = useApp.getState().datasets[1];
    expect(out.data.labels).toEqual(["Moment"]);
    expect(out.errorRoles).toEqual([]);
    expect(useApp.getState().status).toMatch(/error column dropped/);
    expect(result.current.warning).toMatch(/Error column dropped/);
  });
});

describe("Background keeps the point errors unchanged", () => {
  it("carries the error column as measured", async () => {
    load(loop());
    vi.mocked(subtractHysteresisBackground).mockResolvedValue({ corrected: [-1.2, 0, 1.2], slope: -3e-8, offset: 5e-5 });
    const { result } = renderHook(() => useMagTools());
    await act(async () => { await result.current.subtractBackground(); });
    const out = useApp.getState().datasets[1];
    expect(out.data.labels).toEqual(["Moment", "Moment Err"]);
    expect(out.data.values.map((r) => r[1])).toEqual([0.1, 0.2, 0.3]);
    expect(out.errorRoles).toEqual([{ channel: 1, target: 0, axis: "y", side: "both" }]);
    expect(useApp.getState().status).toMatch(/kept unchanged/);
  });
});
