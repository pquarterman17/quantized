// The marginal's right strip may have its own kind (F-899): the toolbar's "right" pick reaches the marginal request
// and the export request (`kind_right`), is saved in `dist2Extra`, and unset (or equal to the top strip) sends nothing.
// The vertices are pinned to `tests/fixtures/wire/stat_marginal_kinds.json`, whose Python half is
// `tests/test_stat_marginal_kind_right.py`.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { statsMarginal } from "../../lib/api/statsDist2";
import { cleanDist2Extra, marginalKindFields, rightStripKind } from "../../lib/statDist2Extra";
import { marginalGeometry, type MarginalGeometry, type MarginalWire } from "../../lib/statMarginal";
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

const here = dirname(fileURLToPath(import.meta.url));
const FX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_marginal_kinds.json"), "utf-8")).cases as Record<
  "box_hist" | "hist_box", { response: MarginalWire; geometry: MarginalGeometry }
>;
/** `v` with every number matched to 9 places (two libms may differ in the last digits). */
const loose = (v: unknown): unknown =>
  typeof v === "number" ? expect.closeTo(v, 9) : Array.isArray(v) ? v.map(loose) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, loose(x)])) : v;

const xs = [1, 2, 3, 4, 5, 6, 7, 8];
const DATA: DataStruct = { time: xs, values: xs.map((x) => [x, x * x]), labels: ["a", "b"], units: ["", ""], metadata: {} };
const WIRE = {
  kind: "box", kind_right: "histogram", n: 8, x: xs, y: xs.map((x) => x * x), domain: { x: [0, 9], y: [0, 70] },
  marginals: { x: { q1: 2.5, median: 4.5, q3: 6.5, whislo: 1, whishi: 8, fliers: [] }, y: { edges: [0, 35, 70], counts: [6, 2] } },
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
const lastCall = () => vi.mocked(statsMarginal).mock.calls.at(-1)!;
const PICKS = { mode: "marginal", marginal: "box", histCols: [0], bins: "sturges" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  vi.mocked(statsMarginal).mockResolvedValue(WIRE);
});

describe("marginal right strip kind", () => {
  it("the toolbar pick posts kind_right, is saved, and `same as top` returns to the default request", async () => {
    load(PICKS);
    render(<Toolbar />);
    await waitFor(() => expect(vi.mocked(statsMarginal).mock.calls.length).toBeGreaterThan(0));
    expect(lastCall()[4]).toEqual({}); // the default sends nothing new
    fireEvent.change(screen.getByLabelText("right margin kind"), { target: { value: "histogram" } });
    await waitFor(() => expect(lastCall()[4]).toEqual({ kind_right: "histogram" }));
    expect(lastCall()[2]).toBe("box"); // `kind` stays the top strip's
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ kindRight: "histogram" });
    fireEvent.change(screen.getByLabelText("right margin kind"), { target: { value: "same" } });
    await waitFor(() => expect(lastCall()[4]).toEqual({}));
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();
  });

  it("a right kind equal to the top's sends nothing; bin and box controls follow the strips that use them", async () => {
    load({ ...PICKS, dist2Extra: { kindRight: "box" } });
    render(<Toolbar />);
    await waitFor(() => expect(vi.mocked(statsMarginal).mock.calls.length).toBeGreaterThan(0));
    expect(lastCall()[4]).toEqual({});
    expect(screen.getByLabelText("marginal box quartile rule")).toBeTruthy();
    expect(screen.queryByLabelText("x bin width")).toBeNull();
    fireEvent.change(screen.getByLabelText("right margin kind"), { target: { value: "histogram" } });
    await waitFor(() => expect(screen.queryByLabelText("y bin width")).not.toBeNull());
    expect(screen.queryByLabelText("x bin width")).toBeNull(); // the top strip is a box: no x bins
    expect(screen.getByLabelText("marginal box quartile rule")).toBeTruthy(); // the top box still reads its rule
  });

  it("the export request carries kind_right with the top kind", async () => {
    load({ ...PICKS, dist2Extra: { kindRight: "histogram" } });
    const hook = renderHook(() => useWiredStage());
    await waitFor(() => expect(hook.result.current.draw?.mode).toBe("marginal"));
    await act(async () => {
      await hook.result.current.exportFigure("svg");
    });
    expect(vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0].marginal).toMatchObject({ kind: "box", kind_right: "histogram" });
  });

  it("clean keeps a known kind and drops the rest; the helpers read it", () => {
    expect(cleanDist2Extra({ kindRight: "histogram" })).toEqual({ kindRight: "histogram" });
    expect(cleanDist2Extra({ kindRight: "bogus" })).toEqual({});
    expect(cleanDist2Extra({ kindRight: 3 })).toEqual({});
    expect(marginalKindFields("box", undefined)).toEqual({});
    expect(marginalKindFields("box", { kindRight: "box" })).toEqual({});
    expect(marginalKindFields("box", { kindRight: "rug" })).toEqual({ kind_right: "rug" });
    expect(rightStripKind("box", {})).toBe("box");
    expect(rightStripKind("box", { kindRight: "histogram" })).toBe("histogram");
  });
});

describe("marginal geometry with a kind per strip", () => {
  it.each(["box_hist", "hist_box"] as const)("%s: the canvas vertices are the export's (wire fixture)", (name) => {
    expect(loose(marginalGeometry(FX[name].response))).toEqual(loose(FX[name].geometry));
  });
  it("a group split draws each axis in its own kind", () => {
    const grouped = {
      ...FX.hist_box.response, group: FX.hist_box.response.x.map((_, i) => i % 2), n_groups: 2, group_labels: ["a", "b"],
      marginals: {
        ...FX.hist_box.response.marginals,
        groups: {
          x: [0, 1].map(() => ({ edges: FX.hist_box.response.marginals.x.edges, counts: FX.hist_box.response.marginals.x.counts })),
          y: [0, 1].map(() => ({ q1: 1, median: 2, q3: 3, whislo: 0, whishi: 4, fliers: [] })),
        },
      },
    } as unknown as MarginalWire;
    const geo = marginalGeometry(grouped);
    expect(geo.group_strips!.x.map((s) => s?.kind)).toEqual(["histogram", "histogram"]);
    expect(geo.group_strips!.y.map((s) => s?.kind)).toEqual(["box", "box"]);
  });
});
