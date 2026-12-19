// Subtracting a baseline keeps the source's bound error column unchanged and says that the baseline's own
// uncertainty is not part of it; a source with no bound error says nothing.
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { callBaselinePreview } from "./baselineCall";
import { useBaseline } from "./useBaseline";

vi.mock("./baselineCall", async (orig) => ({ ...(await orig<typeof import("./baselineCall")>()), callBaselinePreview: vi.fn() }));

const withErr: DataStruct = { time: [1, 2, 3, 4], values: [[10, 0.5], [12, 0.6], [11, 0.7], [13, 0.8]], labels: ["I", "I err"], units: ["cps", "cps"], metadata: {} };
const without: DataStruct = { time: [1, 2, 3, 4], values: [[10], [12], [11], [13]], labels: ["I"], units: ["cps"], metadata: {} };

function load(data: DataStruct, roles?: unknown) {
  useApp.setState({
    datasets: [{ id: "d1", name: "scan.dat", data, ...(roles ? { errorRoles: roles as never } : { errorRoles: [] }) }], activeId: "d1", status: "",
    baselineOverlay: null, xKey: null, yKeys: null, seriesOrder: null, analysisResults: [], history: [], future: [], staleDatasets: [], staleFits: [], recalcMode: "manual",
  });
}
async function subtract() {
  vi.mocked(callBaselinePreview).mockResolvedValue({ baseline: [1, 2, 1, 3] });
  const hook = renderHook(() => useBaseline());
  await act(async () => { await hook.result.current.compute(); });
  await act(async () => { await hook.result.current.subtract(); });
}

beforeEach(() => vi.mocked(callBaselinePreview).mockReset());

describe("Baseline subtract and the error column", () => {
  it("keeps it unchanged and says the baseline's uncertainty is not included", async () => {
    load(withErr, [{ channel: 1, target: 0, axis: "y", side: "both" }]);
    await subtract();
    const out = useApp.getState().datasets.find((d) => d.id !== "d1")!;
    expect(out.data.values.map((r) => r[1])).toEqual([0.5, 0.6, 0.7, 0.8]);
    expect(useApp.getState().status).toMatch(/error column "I err" kept unchanged \(the baseline's own uncertainty not included\)/);
  });

  it("says nothing when the source binds no error", async () => {
    load(without);
    await subtract();
    expect(useApp.getState().status).not.toMatch(/error column/);
  });
});
