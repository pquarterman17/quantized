// "Subtract background" keeps the source's bound error columns (a shift leaves
// each point's own error as measured), on the same rows as the corrected moment:
// a gap or a row outside the fit range has no error either.

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { hysteresisAnalysis, subtractHysteresisBackground } from "../../../lib/api/magnetometry";
import type { DataStruct } from "../../../lib/types";
import { seedAnalysisSelection, useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import { useHysteresis } from "./useHysteresis";

vi.mock("../../../lib/api/magnetometry", () => ({
  hysteresisAnalysis: vi.fn(), hysteresisLoops: vi.fn(async () => ({ loops: [], notes: [] })),
  subtractHysteresisBackground: vi.fn(),
}));

// An up sweep then a down sweep: 22 + 22 rows.
const UP = Array.from({ length: 22 }, (_, i) => -5 + (10 * i) / 21);
const H = [...UP, ...[...UP].reverse()];
const M = H.map((h, i) => Math.tanh(h) + (i < 22 ? -0.05 : 0.05));
const SIGMA = H.map((_, i) => 0.02 + 0.001 * i);
const XSIGMA = H.map((_, i) => 0.5 + 0.01 * i);

function loop(moment: number[] = M, withX = false): DataStruct {
  return {
    time: H,
    values: H.map((_, i) => (withX ? [moment[i], SIGMA[i], XSIGMA[i]] : [moment[i], SIGMA[i]])),
    labels: withX ? ["Moment", "Moment Err", "Field Err"] : ["Moment", "Moment Err"],
    units: withX ? ["emu", "emu", "Oe"] : ["emu", "emu"],
    metadata: { x_column_name: "Magnetic Field", x_column_unit: "Oe" },
  };
}

const ROLES = [{ channel: 1, target: 0, axis: "y", side: "both" }] as const;
const ROLES_X = [...ROLES, { channel: 2, target: -1, axis: "x", side: "both" }] as const;

function load(data: DataStruct, roles: readonly unknown[] = ROLES, extra: Record<string, unknown> = {}): void {
  useApp.setState({
    datasets: [{ id: "d1", name: "loop.dat", data, errorRoles: roles as never, ...extra }],
    activeId: "d1", selectedIds: [], xKey: null, yKeys: null, seriesOrder: null, status: "",
    resolveDataset: async (id: string) => useApp.getState().datasets.find((d) => d.id === id),
  });
}

async function subtract() {
  const hook = renderHook(() => useHysteresis());
  await waitFor(() => expect(hook.result.current.result).not.toBeNull());
  await act(async () => { await hook.result.current.subtractBackground(); });
  return hook;
}

beforeEach(() => {
  vi.clearAllMocks();
  useAnalysisSelection.getState().clear();
  vi.mocked(hysteresisAnalysis).mockResolvedValue({ Hc: 0.1, Mr: 0.2, Ms: 1.0 });
  vi.mocked(subtractHysteresisBackground).mockImplementation(async (b: { h: number[]; m: number[] }) => ({
    corrected: b.m.map((v, i) => v - 0.1 * b.h[i] - 0.02), slope: 0.1, offset: 0.02,
  }));
});

describe("hysteresis background subtraction keeps the error column", () => {
  it("carries every point's own sigma unchanged and says the fit uncertainty is not included", async () => {
    load(loop(), ROLES);
    await subtract();
    const out = useApp.getState().datasets[1];
    expect(out.data.labels).toEqual(["Moment", "Moment Err"]);
    expect(out.data.values.map((r) => r[1])).toEqual(SIGMA);
    expect(out.errorRoles).toEqual([{ channel: 1, target: 0, axis: "y", side: "both" }]);
    expect(out.data.values.map((r) => r[0])).toEqual(M.map((v, i) => v - 0.1 * H[i] - 0.02));
    expect(useApp.getState().status).toMatch(/error column kept unchanged \(background fit uncertainty not included\)/);
  });

  it("takes the absolute value of a signed error and carries a bound X error unchanged", async () => {
    const data = loop(M, true);
    data.values = data.values.map((r, i) => (i === 3 ? [r[0], -r[1], r[2]] : r));
    load(data, ROLES_X);
    await subtract();
    const out = useApp.getState().datasets[1];
    expect(out.data.values.map((r) => r[1])).toEqual(SIGMA);
    expect(out.data.values.map((r) => r[2])).toEqual(XSIGMA);
    expect(out.errorRoles).toEqual([
      { channel: 1, target: 0, axis: "y", side: "both" },
      { channel: 2, target: -1, axis: "x", side: "both" },
    ]);
  });

  it("leaves the error blank on a gap row and keeps the other rows aligned", async () => {
    const gapped = [...M];
    gapped[5] = Number.NaN;
    load(loop(gapped), ROLES);
    await subtract();
    const out = useApp.getState().datasets[1];
    const sigma = out.data.values.map((r) => r[1]);
    expect(Number.isNaN(out.data.values[5][0])).toBe(true);
    expect(Number.isNaN(sigma[5])).toBe(true);
    expect(sigma.filter((_, i) => i !== 5)).toEqual(SIGMA.filter((_, i) => i !== 5));
  });

  it("drops the error of an excluded row's neighbours' positions correctly (excluded rows leave the view)", async () => {
    load(loop(), ROLES, { excludedRows: [2] });
    await subtract();
    const out = useApp.getState().datasets[1];
    // The view has 43 rows; each error is the one of ITS row.
    expect(out.data.time).toEqual(H.filter((_, i) => i !== 2));
    expect(out.data.values.map((r) => r[1])).toEqual(SIGMA.filter((_, i) => i !== 2));
  });

  it("under a fit range writes the error only on the rows the corrected moment is on", async () => {
    load(loop(), ROLES);
    const sel = seedAnalysisSelection("hysteresis", "library");
    useAnalysisSelection.getState().setSelection("hysteresis", {
      ...sel, items: sel.items.map((item) => ({ ...item, rowRange: { from: 3, to: 42 } })),
    });
    await subtract();
    const out = useApp.getState().datasets[1];
    const moment = out.data.values.map((r) => r[0]);
    const sigma = out.data.values.map((r) => r[1]);
    expect(moment.filter(Number.isFinite)).toHaveLength(40);
    sigma.forEach((s, i) => {
      if (Number.isFinite(moment[i])) expect(s).toBe(SIGMA[i]);
      else expect(Number.isNaN(s)).toBe(true);
    });
    const blank = sigma.flatMap((s, i) => (Number.isNaN(s) ? [i] : []));
    expect(blank).toEqual([0, 1, 2, 43]); // exactly the rows outside the range
  });

  it("writes no error column and no note when the source has none", async () => {
    const data = loop();
    data.values = data.values.map((r) => [r[0]]);
    data.labels = ["Moment"];
    data.units = ["emu"];
    load(data, []);
    await subtract();
    const out = useApp.getState().datasets[1];
    expect(out.data.labels).toEqual(["Moment"]);
    expect(useApp.getState().status).not.toMatch(/error column/);
  });
});
