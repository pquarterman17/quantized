// U3 through the recalc path: rows deleted above a saved Curve Fit's rows no longer make its recalculation fail, and the
// refit reads the same data rows. Rows the fit read that are deleted still refuse, with the reason.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../lib/api";
import { fitRowXFingerprint } from "../lib/fitRowFingerprint";
import type { Dataset } from "../lib/types";
import { recomputeStaleFits } from "./recalcFits";
import { useApp } from "./useApp";

vi.mock("../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../lib/api")>()), fitModel: vi.fn() }));

const N = 60;
const xs = Array.from({ length: N }, (_, i) => i);
const fitted = Array.from({ length: 30 }, (_, i) => 10 + i);

beforeEach(() => {
  vi.mocked(fitModel).mockReset();
  vi.mocked(fitModel).mockImplementation((async (req: { x: number[] }) => ({
    params: [3, 0.5], errors: [0.1, 0.2], R2: 1, RMSE: 0, nPoints: req.x.length, nFree: 2, yFit: req.x.map((x) => 3 + 0.5 * x),
  })) as never);
  const ds = {
    id: "d", name: "s.csv", data: { time: xs, values: xs.map((x) => [3 + 0.5 * x]), labels: ["y"], units: [""], metadata: {} },
    fitSpec: { model: "Linear", xKey: null, yKey: 0, params: [3, 0.5], rowIds: fitted, sourceRowCount: N, nPoints: 30,
      rowXFingerprint: fitRowXFingerprint(fitted), fitRange: { rows: [10, 39], rowIds: fitted } },
  } as Dataset;
  useApp.setState({ datasets: [ds], activeId: "d", selectedIds: ["d"], xKey: null, yKeys: [0], analysisResults: [], history: [], future: [], staleFits: [], fitOverlay: null, status: "" });
});

describe("recalculating a saved fit after rows were deleted", () => {
  it("rows deleted above: the refit reads x 10..39 and says nothing failed", async () => {
    useApp.getState().deleteRows("d", [0, 1, 2, 3, 4]);
    useApp.setState({ staleFits: ["d"] });
    await recomputeStaleFits(useApp.setState, useApp.getState);
    expect(useApp.getState().status).not.toMatch(/failed/);
    expect(vi.mocked(fitModel)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fitModel).mock.calls[0][0].x).toEqual(fitted);
    expect(useApp.getState().datasets[0].fitSpec).toMatchObject({ rowIds: Array.from({ length: 30 }, (_, i) => 5 + i), sourceRowCount: 55 });
  });
  it("a fitted row deleted: no refit on other rows, and the status gives the reason", async () => {
    useApp.getState().deleteRows("d", [20]);
    useApp.setState({ staleFits: ["d"] });
    await recomputeStaleFits(useApp.setState, useApp.getState);
    expect(vi.mocked(fitModel)).not.toHaveBeenCalled();
    expect(useApp.getState().status).toMatch(/recalc fit failed: .*59 rows now, 60 when fitted.*fit again/);
  });
});
