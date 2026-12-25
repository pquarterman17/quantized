import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { magneticCurieWeissDataFit } from "../../../lib/api/magnetic";
import type { CurieWeissDataFitResult } from "../../../lib/api/magnetic";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useCurieWeiss } from "./useCurieWeiss";

vi.mock("../../../lib/api/magnetic", () => ({ magneticCurieWeissDataFit: vi.fn() }));

const realResolveDataset = useApp.getState().resolveDataset;

function mt(): Dataset {
  return {
    id: "mt", name: "sample.dat",
    data: {
      time: [100, 200, 300, 400],
      values: [
        [0.04, 0.004, 1000], [0.02, 0.002, 1000],
        [0.013333, Number.NaN, 1000], [0.01, 0.001, 1000],
      ],
      labels: ["DC Moment", "Moment error", "Magnetic Field"],
      units: ["emu", "emu", "Oe"],
      metadata: { x_column_name: "Temperature", x_column_unit: "K", technique: "magnetometry.mvst" },
    },
    errorRoles: [{ channel: 1, target: 0, axis: "y", side: "+" }],
  };
}

function result(): CurieWeissDataFitResult {
  return {
    theta_cw: 50, C: 4, mu_eff: 5.6568, fit_line: [0.25, -12.5], r2: 0.999,
    inv_chi: [25, 50, 75.001875, 100],
    susceptibility_molar: [0.04, 0.02, 0.013333, 0.01],
    susceptibility_errors_molar: [[0.004, 0.002, 0, 0.001]],
    inverse_errors: [[2.5, 5, 0, 10]],
    fit_inv_chi: [12.5, 37.5, 62.5, 87.5],
    fit_mask: [true, true, true, true], n_fit: 4,
    fit_range_used: [100, 400], excluded_nonpositive: 0,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({
    datasets: [mt()], activeId: "mt", xKey: null, yKeys: null, seriesOrder: null,
    resolveDataset: realResolveDataset, status: "",
  });
  vi.mocked(magneticCurieWeissDataFit).mockResolvedValue(result());
});

describe("useCurieWeiss", () => {
  it("derives molar susceptibility from loaded MPMS-style moment and creates a plot-ready dataset", async () => {
    const { result: hook } = renderHook(() => useCurieWeiss());
    act(() => {
      hook.current.setSampleMass(100);
      hook.current.setMolarMass(200);
    });
    expect(hook.current.problem).toBeNull();
    await act(async () => { await hook.current.fit(); });

    expect(magneticCurieWeissDataFit).toHaveBeenCalledWith(expect.objectContaining({
      response_basis: "total_moment", field: [1000, 1000, 1000, 1000],
      field_unit: "Oe", sample_mass_g: 0.1, molar_mass_g_mol: 200,
      fit_range: [200, 400], response_errors: [[0.004, 0.002, 0, 0.001]],
    }));
    const output = useApp.getState().datasets[1];
    expect(output.data.labels).toEqual([
      "Inverse molar susceptibility", "Curie–Weiss fit", "Inverse susceptibility uncertainty -",
    ]);
    expect(output.data.values[2][2]).toBeNaN();
    expect(output.errorRoles).toEqual([{ channel: 2, target: 0, axis: "y", side: "-" }]);
    expect(output.data.metadata.curie_weiss_fit).toEqual(expect.objectContaining({
      source_dataset_id: "mt", response_basis: "total_moment", n_fit: 4,
    }));
    expect(output.derivedFrom).toEqual({ datasetId: "mt", pipeline: "curie-weiss" });
    expect(hook.current.theta).toBe(50);
  });

  function withFieldError(side: "both" | "+" = "both", unit = "Oe"): Dataset {
    const d = mt();
    d.data = {
      ...d.data,
      values: d.data.values.map((r, i) => [...r, i === 3 ? Number.NaN : 5]),
      labels: [...d.data.labels, "Field error"],
      units: [...d.data.units, unit],
    };
    d.errorRoles = [...(d.errorRoles ?? []), { channel: 3, target: 2, axis: "y", side }];
    return d;
  }

  it("propagates symmetric applied-field uncertainty as field_errors and gaps rows where it is missing", async () => {
    useApp.setState({ datasets: [withFieldError()] });
    const { result: hook } = renderHook(() => useCurieWeiss());
    act(() => { hook.current.setSampleMass(100); hook.current.setMolarMass(200); });
    await act(async () => { await hook.current.fit(); });
    expect(magneticCurieWeissDataFit).toHaveBeenCalledWith(expect.objectContaining({
      response_errors: [[0.004, 0.002, 0, 0.001]], field_errors: [[5, 5, 5, 0]],
    }));
    const output = useApp.getState().datasets[1];
    expect(output.data.values[3][2]).toBeNaN(); // last row: field error is a gap
    expect(output.data.metadata.curie_weiss_fit).toEqual(expect.objectContaining({ field_uncertainty_propagated: true }));
  });

  it("fails closed on asymmetric or wrong-unit applied-field uncertainty", async () => {
    for (const [d, re] of [[withFieldError("+"), /asymmetric/], [withFieldError("both", "T"), /not the field unit Oe/]] as const) {
      vi.mocked(magneticCurieWeissDataFit).mockClear();
      useApp.setState({ datasets: [d] });
      const { result: hook } = renderHook(() => useCurieWeiss());
      act(() => { hook.current.setSampleMass(100); hook.current.setMolarMass(200); });
      await act(async () => { await hook.current.fit(); });
      expect(hook.current.error).toMatch(re);
      expect(magneticCurieWeissDataFit).not.toHaveBeenCalled();
    }
  });

  it("abandons an in-flight fit when the source data is replaced", async () => {
    let finish!: (value: CurieWeissDataFitResult) => void;
    let started!: () => void;
    const signal = new Promise<void>((resolve) => { started = resolve; });
    vi.mocked(magneticCurieWeissDataFit).mockImplementationOnce(async () => {
      started();
      return await new Promise((resolve) => { finish = resolve; });
    });
    const { result: hook } = renderHook(() => useCurieWeiss());
    act(() => { hook.current.setSampleMass(100); hook.current.setMolarMass(200); });
    let run!: Promise<void>;
    act(() => { run = hook.current.fit(); });
    await signal;
    act(() => useApp.setState({ datasets: [{ ...mt(), data: { ...mt().data, time: [1, 2, 3, 4] } }] }));
    await act(async () => { finish(result()); await run; });
    expect(useApp.getState().datasets).toHaveLength(1);
  });

  it("honors excluded rows and leaves them as gaps in the derived worksheet", async () => {
    useApp.setState({ datasets: [{ ...mt(), excludedRows: [1] }] });
    vi.mocked(magneticCurieWeissDataFit).mockResolvedValueOnce({
      ...result(), inv_chi: [25, 75.001875, 100],
      susceptibility_molar: [0.04, 0.013333, 0.01],
      susceptibility_errors_molar: [[0.004, 0, 0.001]],
      inverse_errors: [[2.5, 0, 10]], fit_inv_chi: [12.5, 62.5, 87.5],
      fit_mask: [true, true, true], n_fit: 3,
    });
    const { result: hook } = renderHook(() => useCurieWeiss());
    act(() => { hook.current.setSampleMass(100); hook.current.setMolarMass(200); });
    await act(async () => { await hook.current.fit(); });
    expect(magneticCurieWeissDataFit).toHaveBeenCalledWith(expect.objectContaining({
      temperature: [100, 300, 400], response: [0.04, 0.013333, 0.01],
    }));
    const output = useApp.getState().datasets[1];
    expect(output.data.time).toEqual([100, 200, 300, 400]);
    expect(output.data.values[1].every(Number.isNaN)).toBe(true);
    expect((output.data.metadata.curie_weiss_fit as { fit_rows: number[] }).fit_rows).toEqual([0, 2, 3]);
  });

  it("does not apply a result after the user changes the fit range", async () => {
    let finish!: (value: CurieWeissDataFitResult) => void;
    let started!: () => void;
    const signal = new Promise<void>((resolve) => { started = resolve; });
    vi.mocked(magneticCurieWeissDataFit).mockImplementationOnce(async () => {
      started();
      return await new Promise((resolve) => { finish = resolve; });
    });
    const { result: hook } = renderHook(() => useCurieWeiss());
    act(() => { hook.current.setSampleMass(100); hook.current.setMolarMass(200); });
    let run!: Promise<void>;
    act(() => { run = hook.current.fit(); });
    await signal;
    act(() => hook.current.setFitMin(250));
    await act(async () => { finish(result()); await run; });
    expect(useApp.getState().datasets).toHaveLength(1);
    expect(hook.current.error).toMatch(/inputs changed/);
  });

  it("guards a same-render repeated click before React paints busy", async () => {
    const { result: hook } = renderHook(() => useCurieWeiss());
    act(() => { hook.current.setSampleMass(100); hook.current.setMolarMass(200); });
    await act(async () => {
      await Promise.all([hook.current.fit(), hook.current.fit()]);
    });
    expect(magneticCurieWeissDataFit).toHaveBeenCalledTimes(1);
    expect(useApp.getState().datasets).toHaveLength(2);
  });

  it("does not copy the source's descriptive header rows onto the derived columns", async () => {
    const d = mt();
    d.data.metadata = { ...d.data.metadata, label_rows: [{ index: 0, role: "label", name: "Temperature", x: "Temperature", cells: ["300 K", "", "50 K"] }] };
    useApp.setState({ datasets: [d] });
    const { result: hook } = renderHook(() => useCurieWeiss());
    act(() => { hook.current.setSampleMass(100); hook.current.setMolarMass(200); });
    await act(async () => { await hook.current.fit(); });
    expect(useApp.getState().datasets[1].data.metadata.label_rows).toBeUndefined();
  });
});

describe("useCurieWeiss: commit contract (lane RL4)", () => {
  const fresh = () => useApp.setState({ analysisResults: [], history: [], future: [], staleDatasets: [], recalcMode: "manual" });
  async function fitOnce(hook: { current: ReturnType<typeof useCurieWeiss> }) {
    await act(async () => { await hook.current.fit(); });
  }

  it("a repeat fit creates no duplicate and keeps the derived link (fail-before: a second worksheet)", async () => {
    fresh();
    const { result: hook } = renderHook(() => useCurieWeiss());
    act(() => { hook.current.setSampleMass(100); hook.current.setMolarMass(200); });
    await fitOnce(hook);
    expect(useApp.getState().datasets[1].derivedFrom).toEqual({ datasetId: "mt", pipeline: "curie-weiss" });
    act(() => useApp.getState().setActive("mt"));
    await fitOnce(hook);
    expect(useApp.getState().datasets).toHaveLength(2);
    expect(useApp.getState().analysisResults).toHaveLength(1);
    expect(useApp.getState().status).toContain("already added");
  });

  it("is one undo step, adds again after Undo, and is marked stale when the source changes", async () => {
    fresh();
    const { result: hook } = renderHook(() => useCurieWeiss());
    act(() => { hook.current.setSampleMass(100); hook.current.setMolarMass(200); });
    await fitOnce(hook);
    const out = useApp.getState().datasets[1].id;
    act(() => useApp.getState().touchDataset("mt"));
    expect(useApp.getState().staleDatasets).toContain(out);
    useApp.setState({ staleDatasets: [] });
    act(() => useApp.getState().undo());
    expect(useApp.getState().datasets).toHaveLength(1);
    expect(useApp.getState().analysisResults).toHaveLength(0);
    act(() => useApp.getState().setActive("mt"));
    await fitOnce(hook);
    expect(useApp.getState().datasets).toHaveLength(2);
  });

  it("takes mass, molar mass and the field column from the file header, and lets the user overwrite them", async () => {
    const ds = mt();
    ds.data = { ...ds.data, metadata: { ...ds.data.metadata, instrument: { SAMPLE_MASS: "7.2", SAMPLE_MOLECULAR_WEIGHT: "839.24", MOMENT_UNITS: "0" } } };
    useApp.setState({ datasets: [ds] });
    const { result: hook } = renderHook(() => useCurieWeiss());
    expect(hook.current.sampleMass).toBe(7.2);
    expect(hook.current.massUnit).toBe("mg");
    expect(hook.current.molarMass).toBe(839.24);
    expect(hook.current.headerNote).toMatch(/sample mass 7\.2 mg.*molar mass 839\.24 g\/mol/);
    await act(async () => { await hook.current.fit(); });
    const body = vi.mocked(magneticCurieWeissDataFit).mock.calls[0]![0];
    expect(body.sample_mass_g).toBeCloseTo(0.0072, 12);
    expect(body.molar_mass_g_mol).toBe(839.24);
    act(() => { hook.current.setSampleMass(9); });
    expect(hook.current.headerNote).not.toMatch(/sample mass/);
  });

  it("asks for the temperature-independent term only when switched on, and shows its errors", async () => {
    const { result: hook } = renderHook(() => useCurieWeiss());
    act(() => { hook.current.setSampleMass(100); hook.current.setMolarMass(200); });
    await act(async () => { await hook.current.fit(); });
    expect(vi.mocked(magneticCurieWeissDataFit).mock.calls[0]![0]).not.toHaveProperty("include_chi0");
    vi.mocked(magneticCurieWeissDataFit).mockResolvedValue({ ...result(), chi0_used: true, chi0: 1e-3, chi0_err: 1e-4, theta_err: 2, C_err: 0.1 });
    act(() => { useApp.setState({ activeId: "mt" }); });
    act(() => { hook.current.setIncludeChi0(true); });
    await act(async () => { await hook.current.fit(); });
    expect(vi.mocked(magneticCurieWeissDataFit).mock.calls[1]![0]).toMatchObject({ include_chi0: true });
    expect(hook.current.chi0).toBe(1e-3);
    expect(hook.current.thetaErr).toBe(2);
  });
});

describe("useCurieWeiss inputs belong to their file", () => {
  const withHeader = (id: string, mass?: number): Dataset => {
    const d = mt();
    d.id = id;
    d.data = { ...d.data, metadata: { ...d.data.metadata, instrument: { TITLE: id, ...(mass ? { SAMPLE_MASS: String(mass) } : {}) } } };
    return d;
  };
  const open = (id: string): void => act(() => { useApp.setState({ activeId: id }); });

  it("drops a header's mass on a file that states none, and keeps a typed one for its own file", () => {
    useApp.setState({ datasets: [withHeader("a", 10), withHeader("b")], activeId: "a" });
    const { result: hook } = renderHook(() => useCurieWeiss());
    expect(hook.current.sampleMass).toBe(10);
    open("b");
    expect(hook.current.sampleMass).toBe(0);
    open("a");
    act(() => { hook.current.setSampleMass(12); hook.current.setFitMin(150); });
    open("b");
    expect(hook.current.sampleMass).toBe(0); // never another file's typed mass
    expect(hook.current.fitMin).not.toBe(150);
    open("a");
    expect(hook.current.fitMin).toBe(150);
    expect(hook.current.sampleMass).toBe(12);
  });

  it("keeps a typed fit range through a rename or a row exclusion", () => {
    const { result: hook } = renderHook(() => useCurieWeiss());
    act(() => hook.current.setFitMin(150));
    act(() => { useApp.setState({ datasets: [{ ...mt(), name: "renamed", excluded: [1] } as Dataset] }); });
    expect(hook.current.fitMin).toBe(150);
  });

  it("drops a typed range when the X column changes, and restores it on the way back", () => {
    const { result: hook } = renderHook(() => useCurieWeiss());
    act(() => hook.current.setFitMin(150));
    act(() => { useApp.setState({ xKey: 2, yKeys: [0] }); });
    expect(hook.current.fitMin).toBe(1000); // the field column's own extent
    act(() => { useApp.setState({ xKey: null, yKeys: null }); });
    expect(hook.current.fitMin).toBe(150);
  });

  it("drops a typed range when the data is replaced by another temperature extent", () => {
    const { result: hook } = renderHook(() => useCurieWeiss());
    act(() => { hook.current.setFitMin(150); hook.current.setFitMax(350); });
    act(() => { useApp.setState({ datasets: [{ ...mt(), data: { ...mt().data, time: [2, 8, 14, 20] } }] }); });
    expect([hook.current.fitMin, hook.current.fitMax]).toEqual([8, 20]); // the default: at least three rows
  });
});
