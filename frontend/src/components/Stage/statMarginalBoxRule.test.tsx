// The marginal box strips' quartile rule (F-603): the toolbar choice reaches the marginal request AND the export
// request (one `box_rule` field), is saved in `dist2Extra`, and a default sends nothing. The numbers themselves are
// computed server-side (`tests/test_stat_marginal_box_rule.py`).
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { statsMarginal } from "../../lib/api/statsDist2";
import { cleanDist2Extra, marginalBoxFields, mergeDist2Extra } from "../../lib/statDist2Extra";
import type { MarginalWire } from "../../lib/statMarginal";
import type { DataStruct } from "../../lib/types";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import StatDist2Controls from "./StatDist2Controls";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api/statsDist2", () => ({ statsMarginal: vi.fn(), statsRidgeline: vi.fn() }));
vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

const xs = [1, 2, 3, 4, 5, 6, 7, 8];
const DATA: DataStruct = { time: xs, values: xs.map((x) => [x, x * x]), labels: ["a", "b"], units: ["", ""], metadata: {} };
const WIRE = {
  kind: "box", n: 8, x: xs, y: xs.map((x) => x * x), domain: { x: [0, 9], y: [0, 70] },
  marginals: { x: { q1: 2.5, median: 4.5, q3: 6.5, whislo: 1, whishi: 8, fliers: [] }, y: { q1: 7, median: 20, q3: 40, whislo: 1, whishi: 64, fliers: [] } },
} as unknown as MarginalWire;

function useWiredStage() {
  return useStatStage({
    active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null,
    onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks,
  });
}
const Toolbar = () => <StatDist2Controls st={useWiredStage()} />;
const load = (picks: Record<string, unknown>) => {
  const init = useApp.getInitialState();
  useApp.setState({
    datasets: [{ id: "m", name: "m.csv", data: DATA }], activeId: "m", statMode: true, statPicks: picks as never,
    plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId, history: [], future: [],
  });
};
const lastEnc = () => vi.mocked(statsMarginal).mock.calls.at(-1)![4];
const PICKS = { mode: "marginal", marginal: "box", histCols: [0], bins: "sturges" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  vi.mocked(statsMarginal).mockResolvedValue(WIRE);
});

describe("marginal box quartile rule", () => {
  it("the toolbar choice posts box_rule, is saved, and linear returns to the default request", async () => {
    load(PICKS);
    render(<Toolbar />);
    await waitFor(() => expect(vi.mocked(statsMarginal).mock.calls.length).toBeGreaterThan(0));
    expect(lastEnc()).toEqual({}); // the default sends nothing new
    fireEvent.change(screen.getByLabelText("marginal box quartile rule"), { target: { value: "avg" } });
    await waitFor(() => expect(lastEnc()).toEqual({ box_rule: { quantile: "avg" } }));
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ boxQuantile: "avg" });
    fireEvent.change(screen.getByLabelText("marginal box quartile rule"), { target: { value: "linear" } });
    await waitFor(() => expect(lastEnc()).toEqual({}));
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();
  });

  it("only a box marginal shows the control", async () => {
    load({ ...PICKS, marginal: "histogram" });
    render(<Toolbar />);
    await waitFor(() => expect(vi.mocked(statsMarginal).mock.calls.length).toBeGreaterThan(0));
    expect(screen.queryByLabelText("marginal box quartile rule")).toBeNull();
  });

  it("the export request carries the same rule", async () => {
    load({ ...PICKS, dist2Extra: { boxQuantile: "avg" } });
    const hook = renderHook(() => useWiredStage());
    await waitFor(() => expect(hook.result.current.draw?.mode).toBe("marginal"));
    expect(lastEnc()).toEqual({ box_rule: { quantile: "avg" } });
    await act(async () => {
      await hook.result.current.exportFigure("svg");
    });
    expect(vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0].marginal).toMatchObject({ kind: "box", box_rule: { quantile: "avg" } });
  });

  it("clean and merge keep a known non-default rule and drop the rest", () => {
    expect(cleanDist2Extra({ boxQuantile: "avg" })).toEqual({ boxQuantile: "avg" });
    expect(cleanDist2Extra({ boxQuantile: "linear" })).toEqual({});
    expect(cleanDist2Extra({ boxQuantile: "bogus" })).toEqual({});
    expect(mergeDist2Extra({ boxQuantile: "avg" }, { boxQuantile: undefined })).toBeUndefined();
    expect(marginalBoxFields(undefined)).toEqual({});
    expect(marginalBoxFields({ boxQuantile: "edf" })).toEqual({ box_rule: { quantile: "edf" } });
  });
});
