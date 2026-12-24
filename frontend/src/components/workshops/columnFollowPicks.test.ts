// Workshops that reset their picks per worksheet id must still follow a column
// by label when one is removed under them (./useFollowColumnPicks.ts); before,
// the stored index slid onto the neighbouring column.

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ComputedColumn, DataStruct } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { useFftThickness } from "./reductions/useFftThickness";
import { usePawley } from "./reductions/usePawley";
import { useReflectivityFft } from "./reductions/useReflectivityFft";
import { useSans } from "./sans/useSans";
import { useSpectroExtras } from "./spectroextras/useSpectroExtras";
import { useStatsTests } from "./statstests/useStatsTests";
import { useTabulate } from "./tabulate/useTabulate";
import { useTernary } from "./ternary/useTernary";

vi.mock("../../store/toasts", () => ({ toast: vi.fn() }));

const formulas: ComputedColumn[] = [
  { name: "F1", expr: "A * 1", deps: ["A"] },
  { name: "F2", expr: "A * 2", deps: ["A"] },
  { name: "F3", expr: "A * 3", deps: ["A"] },
];
const rows = [1, 2, 3, 4, 5, 6].map((a) => [a, a, 2 * a, 3 * a]);
const data: DataStruct = {
  time: rows.map((_, i) => i),
  values: rows,
  labels: ["A", "F1", "F2", "F3"],
  units: ["", "", "", ""],
  metadata: {},
};

const labelOf = (i: number) => useApp.getState().datasets[0].data.labels[i];
const removeF1 = () => act(() => useApp.getState().removeFormula("a", 0));

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  useApp.setState({
    datasets: [{ id: "a", name: "a", data, formulas }],
    activeId: "a",
    plotWindows: [],
    editableFigures: [],
    figureDocs: [],
    savedPlotSpecs: [],
    ternaryFigures: {},
  });
});

describe("a pick follows its column when another is removed", () => {
  it.each([
    ["FFT thickness", useFftThickness],
    ["Reflectivity FFT", useReflectivityFft],
    ["Pawley", usePawley],
  ] as const)("%s", (_name, hook) => {
    const { result } = renderHook(() => hook());
    act(() => result.current.setCol(2));
    removeF1();
    expect(labelOf(result.current.col)).toBe("F2");
  });

  it("Spectroscopy extras keeps the ticked column", () => {
    const { result } = renderHook(() => useSpectroExtras());
    act(() => [0, 1, 3].forEach((i) => result.current.toggle(i)));
    removeF1();
    expect(result.current.picked.map(labelOf)).toEqual(["F2"]);
  });

  it("Small-angle scattering keeps I on F2", () => {
    const { result } = renderHook(() => useSans());
    act(() => result.current.setPicks({ q: -1, i: 2, di: 3, dql: null, dq: null }));
    removeF1();
    expect(labelOf(result.current.picks.i)).toBe("F2");
    expect(labelOf(result.current.picks.di!)).toBe("F3");
  });

  it("Statistical tests keeps the first column on F2", () => {
    const { result } = renderHook(() => useStatsTests());
    act(() => result.current.setSel({ x: 2, cols: [2, 3] }));
    removeF1();
    expect(labelOf(result.current.sel.x)).toBe("F2");
    expect(result.current.sel.cols.map(labelOf)).toEqual(["F2", "F3"]);
  });

  it("Tabulate keeps its group and value columns", () => {
    const { result } = renderHook(() => useTabulate());
    act(() => result.current.applyLayout({ groupCols: [0], valueCols: [2], statKeys: ["mean"], grandTotal: false }));
    removeF1();
    expect(result.current.valueCols.map(labelOf)).toEqual(["F2"]);
  });

  it("Ternary keeps A on F2 and saves it", () => {
    const { result } = renderHook(() => useTernary());
    act(() => result.current.setPick("a", 2));
    removeF1();
    expect(labelOf(result.current.picks.a)).toBe("F2");
    expect(labelOf(useApp.getState().ternaryFigures["a"].picks.a)).toBe("F2");
  });
});
