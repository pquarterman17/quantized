// A unit is read through ONE canonicaliser (lib/magUnitNames): the same spelling means the same unit in Units, Internal
// field and the backend. A column that states no unit is never assumed to be emu / Oe: Units asks, and Apply waits.

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { normalizeMagMoment } from "../../../lib/api/magnetometry";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useDemagCorrection } from "./useDemagCorrection";
import { useMagNormalization } from "./useMagNormalization";

vi.mock("../../../lib/api/magnetometry", () => ({
  subtractMagBackground: vi.fn(), subtractHysteresisBackground: vi.fn(), normalizeMagMoment: vi.fn(), demagCorrectField: vi.fn(),
}));

const realResolveDataset = useApp.getState().resolveDataset;
const curve = (xUnit: string, yUnit: string): DataStruct => ({
  time: [-1000, 0, 1000], values: [[-2], [0], [2]], labels: ["Moment"], units: [yUnit],
  metadata: { x_column_name: "Magnetic Field", x_column_unit: xUnit },
});
function load(xUnit: string, yUnit: string): void {
  useApp.setState({ datasets: [{ id: "d1", name: "x.dat", data: curve(xUnit, yUnit) }], activeId: "d1", xKey: null, yKeys: null, seriesOrder: null, status: "", savedSampleProfiles: [], resolveDataset: realResolveDataset });
}
type Body = Parameters<typeof normalizeMagMoment>[0];
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(normalizeMagMoment).mockImplementation(async (b: Body) => ({
    x: b.x, y: b.y, x_unit: b.to_field, y_unit: b.to_moment, warning: "", basis: b.basis, geometry: "", factor: 1, divisor: 1, divisor_unit: "",
    mass_g: null, area_cm2: null, volume_cm3: null, canonical: {}, equation: "eq", geometry_equation: "",
  }));
});

describe("Units reads a unit through the canonicaliser", () => {
  it("a raw moment spelled memu or 'A m^2' can be normalized (it is not 'already normalized')", () => {
    for (const unit of ["memu", "A m^2", "uemu"]) {
      load("Oe", unit);
      const { result } = renderHook(() => useMagNormalization());
      act(() => result.current.setBasis("mass"));
      expect(result.current.outputUnits, unit).toEqual(["emu/g", "A·m²/kg"]);
      expect(result.current.summary.problem, unit).toMatch(/Sample mass is required|mass/i);
      expect(result.current.summary.problem, unit).not.toMatch(/already normalized|not one this tool knows/);
    }
  });

  it("emu/cm3 and emu/cc are the one normalized unit emu/cm³, and are refused as a source with the true reason", () => {
    for (const unit of ["emu/cm3", "emu/cc", "emu cm-3"]) {
      load("Oe", unit);
      const { result } = renderHook(() => useMagNormalization());
      expect(result.current.fromMoment).toBe("emu/cm³");
      act(() => result.current.setBasis("mass"));
      expect(result.current.summary.problem).toMatch(/already normalized \(emu\/cm³\)/);
    }
  });

  it("an unknown unit is refused as unknown, never as 'already normalized'", () => {
    load("Oe", "cts");
    const { result } = renderHook(() => useMagNormalization());
    act(() => result.current.setBasis("mass"));
    expect(result.current.summary.problem).toMatch(/"cts" is not one this tool knows/);
    expect(result.current.summary.problem).not.toMatch(/already normalized/);
  });
});

describe("a column with no unit is not assumed", () => {
  it("a declared unit is not carried to the next worksheet", () => {
    load("", "");
    const { result } = renderHook(() => useMagNormalization());
    act(() => { result.current.setDeclaredMoment("memu"); result.current.setDeclaredField("T"); });
    expect(result.current.declaredMoment).toBe("memu");
    act(() => { useApp.setState({ datasets: [{ id: "d2", name: "y.dat", data: curve("", "") }], activeId: "d2" }); });
    expect(result.current.declaredMoment).toBe("");
    expect(result.current.declaredField).toBe("");
    expect(result.current.applyBlocked).toMatch(/no unit/);
  });

  it("the moment unit is chosen in the pane; Apply is disabled with the reason until then, and the choice is what is sent", async () => {
    load("Oe", "");
    const { result } = renderHook(() => useMagNormalization());
    expect(result.current.momentUnitMissing).toBe(true);
    expect(result.current.fromMoment).toBe("");
    expect(result.current.applyBlocked).toMatch(/no unit/);
    act(() => result.current.setBasis("mass"));
    act(() => result.current.setFieldText("mass", "2"));
    expect(result.current.applyBlocked).toMatch(/no unit/); // a mass alone does not decide the moment's unit
    act(() => result.current.setDeclaredMoment("memu"));
    expect(result.current.applyBlocked).toBeNull();
    await act(async () => { await result.current.apply(); });
    expect(vi.mocked(normalizeMagMoment).mock.calls[0]![0]).toMatchObject({ from_moment: "memu", to_moment: "emu/g" });
    expect(useApp.getState().datasets).toHaveLength(2);
  });

  it("declaring the unit alone (no conversion) is something to do: it writes a copy that states it", async () => {
    load("Oe", "");
    const { result } = renderHook(() => useMagNormalization());
    act(() => result.current.setDeclaredMoment("emu/cm³"));
    expect(result.current.applyBlocked).toBeNull();
    await act(async () => { await result.current.apply(); });
    expect(vi.mocked(normalizeMagMoment).mock.calls[0]![0]).toMatchObject({ from_moment: "emu/cm³", to_moment: "emu/cm³", basis: "none" });
    expect(useApp.getState().datasets[1]!.data.units).toEqual(["emu/cm³"]);
  });

  it("a field column with no unit is declared too", () => {
    load("", "emu");
    const { result } = renderHook(() => useMagNormalization());
    expect(result.current.fieldUnitMissing).toBe(true);
    expect(result.current.applyBlocked).toMatch(/field column has no unit/);
    act(() => result.current.setDeclaredField("T"));
    expect(result.current.fromField).toBe("T");
  });
});

describe("Internal field reads the same spellings and refuses a missing or unknown unit truthfully", () => {
  const problemFor = (xUnit: string, yUnit: string): string | null => {
    load(xUnit, yUnit);
    const { result } = renderHook(() => useDemagCorrection());
    act(() => result.current.setShape("Sphere"));
    return result.current.problem;
  };
  it.each(["emu/cm3", "emu/cc", "emu cm-3", "kA/m", "A/m", "MA/m"])("%s is volume-normalized", (unit) => {
    expect(problemFor("Oe", unit)).toBeNull();
  });
  it("refuses blank, unknown and not-volume units, each with its own reason", () => {
    expect(problemFor("Oe", "")).toMatch(/magnetization column has no unit/);
    expect(problemFor("", "emu/cm³")).toMatch(/field column has no unit/);
    expect(problemFor("Oe", "cts")).toMatch(/"cts" is not one this tool knows/);
    expect(problemFor("Oe", "memu")).toMatch(/must be volume-normalized; memu is not/);
  });
});

describe("the metadata notice belongs to the basis it was made for", () => {
  it("'Filled from metadata: Sample mass…' is gone once the basis changes, and the Volume basis fills no mass", () => {
    useApp.setState({
      datasets: [{ id: "d1", name: "x.dat", data: { ...curve("Oe", "emu"), metadata: { x_column_name: "Magnetic Field", x_column_unit: "Oe", instrument: { SAMPLE_MASS: "7.2", SAMPLE_VOLUME: "22.7", MOMENT_UNITS: "0" } } } }],
      activeId: "d1", xKey: null, yKeys: null, seriesOrder: null, status: "", savedSampleProfiles: [], resolveDataset: realResolveDataset,
    });
    const { result } = renderHook(() => useMagNormalization());
    act(() => result.current.setBasis("mass"));
    act(() => result.current.fillFromMetadata());
    expect(result.current.notice).toMatch(/Filled from metadata: Sample mass 7\.2 mg/);
    act(() => result.current.setBasis("volume"));
    expect(result.current.notice).toBeNull(); // not the volume form's
    act(() => result.current.fillFromMetadata());
    expect(result.current.notice).toMatch(/SAMPLE_VOLUME 22\.7 .* no unit/);
    expect(result.current.notice).not.toMatch(/Sample mass/);
  });
});

describe("a declared unit belongs to one column, by position and by name", () => {
  const two = (labels: string[]): DataStruct => ({
    time: [-1000, 0, 1000], values: [[-2, -2], [0, 0], [2, 2]], labels, units: ["", ""],
    metadata: { x_column_name: "Magnetic Field", x_column_unit: "" },
  });
  const sheet = (labels: string[]) => [{ id: "d1", name: "x.dat", data: two(labels) }];
  const declare = () => {
    useApp.setState({ datasets: sheet(["M1", "M2"]), activeId: "d1", xKey: null, yKeys: [0], seriesOrder: null, resolveDataset: realResolveDataset });
    const hook = renderHook(() => useMagNormalization());
    act(() => { hook.result.current.setDeclaredMoment("memu"); hook.result.current.setDeclaredField("T"); });
    return hook.result;
  };

  it("the moment unit is dropped when another column is plotted", () => {
    const result = declare();
    act(() => useApp.setState({ yKeys: [1] }));
    expect(result.current.declaredMoment).toBe("");
  });

  it("the moment unit is dropped when the column is renamed", () => {
    const result = declare();
    act(() => useApp.setState({ datasets: sheet(["Other", "M2"]) }));
    expect(result.current.declaredMoment).toBe("");
  });

  it("the field unit is dropped when another X column is chosen", () => {
    const result = declare();
    act(() => useApp.setState({ xKey: 1, yKeys: [0] }));
    expect(result.current.declaredField).toBe("");
  });

  it("the field unit is dropped when the X column is renamed", () => {
    useApp.setState({ datasets: sheet(["M1", "H"]), activeId: "d1", xKey: 1, yKeys: [0], seriesOrder: null, resolveDataset: realResolveDataset });
    const hook = renderHook(() => useMagNormalization());
    act(() => hook.result.current.setDeclaredField("T"));
    expect(hook.result.current.declaredField).toBe("T");
    act(() => useApp.setState({ datasets: sheet(["M1", "H2"]) }));
    expect(hook.result.current.declaredField).toBe("");
  });
});
