// The opt-in marginal bin width and ridgeline colours / legend / x title (`lib/statDist2Extra`), screen <-> export,
// pinned to `tests/fixtures/wire/stat_dist2_extra.json` (its Python half is `tests/test_stat_dist2_extra.py`).
// Entry points driven: the toolbar's own fields (typing a width), the real stage hook, the real exporter, a real save and
// reopen, and the canvas painters. A default (no `dist2Extra`) must leave every request exactly as it was.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { statsMarginal, statsRidgeline } from "../../lib/api/statsDist2";
import { cleanDist2Extra, mergeDist2Extra, ridgeLegendRows } from "../../lib/statDist2Extra";
import { marginalGeometry, type MarginalWire } from "../../lib/statMarginal";
import type { RidgelineWire } from "../../lib/statRidgeline";
import type { DataStruct, Dataset } from "../../lib/types";
import { seriesColor } from "../../lib/uplotOpts";
import { parseWorkspace } from "../../lib/workspace";
import { serializeWorkspace } from "../../lib/workspaceSerialize";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import StatDist2Controls from "./StatDist2Controls";
import { withLegendOff } from "./statLegendWire";
import { drawRidgeline, ridgeColorFor, type RidgelineDraw } from "./statRenderRidgeline";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api/statsDist2", () => ({ statsMarginal: vi.fn(), statsRidgeline: vi.fn() }));
vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

const here = dirname(fileURLToPath(import.meta.url));
const wire = (name: string) => JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire", name), "utf-8"));
const FX = wire("stat_dist2_extra.json");
const RIDGE = wire("stat_ridgeline.json") as { request: { data: number[][] }; response: RidgelineWire };
const MREQ = FX.marginal.request as { data: number[][]; marginal: Record<string, unknown>; bins: string };
const [FXS, FYS] = MREQ.data;

const MDATA: DataStruct = {
  time: FXS.map((_, i) => i),
  values: FXS.map((x, i) => [x, FYS[i]]),
  labels: ["field", "moment"],
  units: ["", ""],
  metadata: {},
};
const nan = Number.NaN;
const [GA, GB, GC] = RIDGE.request.data;
const rows = Math.max(GA.length, GB.length, GC.length);
const RDATA: DataStruct = {
  time: Array.from({ length: rows }, (_, i) => i),
  values: Array.from({ length: rows }, (_, i) => [GA[i] ?? nan, GB[i] ?? nan, GC[i] ?? nan]),
  labels: ["A", "B", "C"],
  units: ["", "", ""],
  metadata: {},
};
const dataset = (id: string, data: DataStruct): Dataset => ({ id, name: `${id}.csv`, data });

function useWiredStage() {
  return useStatStage({
    active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null,
    onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks,
  });
}
function Toolbar() {
  return <StatDist2Controls st={useWiredStage()} />;
}

function load(id: string, data: DataStruct, statPicks: Record<string, unknown>) {
  const init = useApp.getInitialState();
  useApp.setState({
    datasets: [dataset(id, data)], activeId: id, statMode: true, statPicks: statPicks as never,
    plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId, history: [], future: [],
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  vi.mocked(statsMarginal).mockResolvedValue(FX.marginal.response as MarginalWire);
  vi.mocked(statsRidgeline).mockResolvedValue(RIDGE.response);
});

const lastMarginalWire = () => vi.mocked(statsMarginal).mock.calls.at(-1)![4];
const MARGINAL_PICKS = { mode: "marginal", marginal: "histogram", histCols: [0], bins: "sturges", cols: undefined };

describe("marginal bin width", () => {
  it("typing a width in the toolbar posts it, saves it, and a cleared field returns to the rule", async () => {
    load("m", MDATA, { mode: "marginal", marginal: "histogram", histCols: [0], bins: "sturges" });
    render(<Toolbar />);
    await waitFor(() => expect(vi.mocked(statsMarginal).mock.calls.length).toBeGreaterThan(0));
    expect(lastMarginalWire()).toEqual({}); // the default sends nothing new
    const width = screen.getByLabelText("x bin width");
    fireEvent.change(width, { target: { value: "1" } });
    fireEvent.blur(width);
    await waitFor(() => expect(lastMarginalWire()).toEqual({ bin_x: { width: 1 } }));
    expect(useApp.getState().statPicks.dist2Extra).toEqual({ binX: { width: 1 } });
    const start = screen.getByLabelText("x bin start");
    fireEvent.change(start, { target: { value: "0" } });
    fireEvent.blur(start);
    await waitFor(() => expect(lastMarginalWire()).toEqual({ bin_x: { width: 1, start: 0 } }));
    fireEvent.change(screen.getByLabelText("y bin width"), { target: { value: "2" } });
    fireEvent.blur(screen.getByLabelText("y bin width"));
    await waitFor(() => expect(lastMarginalWire()).toEqual({ bin_x: { width: 1, start: 0 }, bin_y: { width: 2 } }));
    for (const label of ["x bin width", "y bin width"]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value: "" } });
      fireEvent.blur(screen.getByLabelText(label));
    }
    await waitFor(() => expect(lastMarginalWire()).toEqual({}));
    expect(useApp.getState().statPicks.dist2Extra).toBeUndefined();
  });

  it("the export request carries the fixture's bin width and the response draws the fixture strips", async () => {
    load("m", MDATA, MARGINAL_PICKS);
    const hook = renderHook(() => useWiredStage());
    act(() => hook.result.current.setValueCol(1));
    act(() => hook.result.current.setDist2Extra({ binX: FX.marginal.request.marginal.bin_x, binY: FX.marginal.request.marginal.bin_y }));
    await waitFor(() => expect(lastMarginalWire()).toMatchObject({ bin_x: { width: 1, start: 0 }, bin_y: { width: 2 } }));
    await waitFor(() => expect(hook.result.current.draw?.mode).toBe("marginal"));
    await act(async () => {
      await hook.result.current.exportFigure("svg");
    });
    const spec = vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0];
    expect(spec.marginal).toEqual(MREQ.marginal);
    expect(spec.bins).toBe("sturges");
    // the screen's strips are the fixture's: the counts np.histogram gives on those edges (tests/test_stat_dist2_extra.py)
    const geo = marginalGeometry(FX.marginal.response);
    expect(geo.strips).toEqual(FX.marginal.geometry.strips);
  });

  it("a malformed saved width is dropped to the rule, never sent", async () => {
    load("m", MDATA, { ...MARGINAL_PICKS, dist2Extra: { binX: { width: -1 }, binY: { width: "2" }, ridgeColors: ["red"] } });
    const hook = renderHook(() => useWiredStage());
    act(() => hook.result.current.setValueCol(1));
    await waitFor(() => expect(hook.result.current.draw?.mode).toBe("marginal"));
    expect(lastMarginalWire()).toEqual({});
    expect(hook.result.current.dist2.extra).toEqual({});
  });

  it("only the histogram strips show the width fields", () => {
    load("m", MDATA, { mode: "marginal", marginal: "box" });
    render(<Toolbar />);
    expect(screen.queryByLabelText("x bin width")).toBeNull();
  });
});

describe("the saved options", () => {
  it("survive a real save and reopen as a gated v10 field, and a malformed saved value reads as the defaults", async () => {
    const extra = { ridgeColors: ["#515151", null], ridgeLegend: true, ridgeTitle: "Intensity" };
    const { result, unmount } = await ridgeline(extra);
    const s = useApp.getState();
    const text = serializeWorkspace({ ...s, plotWindows: s.windowsForSave() });
    expect(JSON.parse(text).version).toBe(10); // rc2 (reads 1-9) refuses the file rather than dropping the options
    unmount();
    useApp.setState({ statPicks: {}, datasets: [] });
    useApp.getState().loadWorkspace(parseWorkspace(text));
    const reopened = renderHook(() => useWiredStage()).result.current;
    expect(reopened.dist2.extra).toEqual(extra);
    expect(result.current.mode).toBe("ridgeline");
    // an older file has none; a hand-edited one with junk opens on the defaults
    expect(cleanDist2Extra(undefined)).toEqual({});
    expect(cleanDist2Extra({ ridgeColors: "red", binX: 3 })).toEqual({});
  });

  it("clean and merge: malformed parts drop, an emptied object is undefined", () => {
    expect(cleanDist2Extra(null)).toEqual({});
    expect(cleanDist2Extra([1])).toEqual({});
    expect(cleanDist2Extra({ binX: { width: 0 }, binY: { width: Infinity }, ridgeColors: Array(9).fill("#000000"), ridgeTitle: "  " })).toEqual({});
    expect(cleanDist2Extra({ ridgeColors: ["#ABCDEF", "x", 3], ridgeLegend: "yes" })).toEqual({ ridgeColors: ["#ABCDEF", null, null] });
    expect(mergeDist2Extra({ binX: { width: 1 } }, { binX: undefined })).toBeUndefined();
    expect(mergeDist2Extra(undefined, { ridgeLegend: true })).toEqual({ ridgeLegend: true });
  });
});

// The canvas painter, recorded: the fill colour of each ridge and every text drawn.
function recorder() {
  const fills: string[] = [];
  const swatches: string[] = []; // the legend's swatches (fillRect)
  const texts: string[] = [];
  let fill = "";
  const noop = () => {};
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, k: string) {
      if (k === "fill") return () => fills.push(fill);
      if (k === "fillRect") return () => swatches.push(fill);
      if (k === "fillText") return (t: string) => texts.push(t);
      if (k === "measureText") return (t: string) => ({ width: t.length * 6 });
      return noop;
    },
    set(_t, k: string, v) {
      if (k === "fillStyle") fill = String(v);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, fills, swatches, texts };
}
const RECT = { x: 60, y: 20, w: 520, h: 332 };

async function ridgeline(extra: Record<string, unknown> | undefined) {
  load("r", RDATA, { mode: "ridgeline", ridgeOverlap: 1.5, ...(extra ? { dist2Extra: extra } : {}) });
  const hook = renderHook(() => useWiredStage());
  act(() => hook.result.current.setGroupCol(null));
  await waitFor(() => expect(hook.result.current.draw?.mode).toBe("ridgeline"));
  return hook;
}

describe("ridgeline colours, legend and x title", () => {
  const OPTS = FX.ridgeline.request.ridgeline as { colors: (string | null)[]; legend: boolean };

  it("a default draws and exports exactly as before: no colours, no legend, the value column's title", async () => {
    const { result } = await ridgeline(undefined);
    await act(async () => {
      await result.current.exportFigure("svg");
    });
    const spec = vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0];
    expect(spec.ridgeline).toEqual({ overlap: 1.5, bw: "scott" });
    expect(spec.x_label).toBe("value");
    const draw = result.current.draw as RidgelineDraw;
    expect(draw.colors).toBeUndefined();
    expect(draw.legend).toBeUndefined();
  });

  it("the stage exports the fixture's colours, legend and x title; the canvas paints the same colours and rows", async () => {
    const { result } = await ridgeline({ ridgeColors: OPTS.colors, ridgeLegend: true, ridgeTitle: "Intensity" });
    await act(async () => {
      await result.current.exportFigure("svg");
    });
    const spec = vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0];
    expect(spec.ridgeline).toEqual({ ...FX.ridgeline.request.ridgeline, overlap: 1.5 });
    expect(spec.x_label).toBe("Intensity");

    const draw = result.current.draw as RidgelineDraw;
    expect(draw.valueLabel).toBe("Intensity");
    // the replaced entries are the fixture's; an unreplaced one keeps the palette's colour on screen
    const want = [FX.ridgeline.colors_final[0], seriesColor(1), FX.ridgeline.colors_final[2]];
    expect(draw.labels.map((_, k) => ridgeColorFor(draw, k))).toEqual(want);
    const rows = ridgeLegendRows(draw.labels, (k) => ridgeColorFor(draw, k));
    const fixtureRows = FX.ridgeline.legend_rows as string[][];
    expect(rows.map((r) => r.label)).toEqual(fixtureRows.map((r) => r[0]));
    expect([rows[0].color, rows[2].color]).toEqual([fixtureRows[0][1], fixtureRows[2][1]]);
    // an empty group name is "group k" on screen and in the export alike (the Python half pins the same rows)
    const blank = FX.ridgeline.legend_rows_blank_label as { labels: string[]; colors: (string | null)[]; rows: string[][] };
    const blankRows = ridgeLegendRows(blank.labels, (k) => blank.colors[k] ?? `C${k % 10}`);
    expect(blankRows.map((r) => [r.label, r.color])).toEqual(blank.rows);

    const { ctx, fills, swatches, texts } = recorder();
    drawRidgeline(ctx, RECT, { ...draw, showLegend: true }, "#000", "#888");
    expect(fills).toEqual(want); // the three ridges' fills ...
    expect(swatches).toEqual(want); // ... and the legend's swatches are the same colours
    expect(texts.slice(-3)).toEqual(["A", "B", "C"]);
  });

  it("the graph's legend setting switches the legend off on screen and in the request", async () => {
    const { result } = await ridgeline({ ridgeLegend: true });
    const draw = result.current.draw as RidgelineDraw;
    const { ctx, fills, swatches } = recorder();
    drawRidgeline(ctx, RECT, { ...draw, showLegend: false }, "#000", "#888");
    expect([fills.length, swatches.length]).toEqual([3, 0]); // ridges only
    await act(async () => {
      await result.current.exportFigure("svg");
    });
    const spec = vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0];
    expect(spec.ridgeline?.legend).toBe(true);
    expect(withLegendOff(spec).ridgeline?.legend).toBe(false);
    // and a facet panel's own options
    const panel = { label: "p", kind: "ridgeline" as const, data: [[1, 2]], dist3: { type: "ridgeline" as const, overlap: 1, bw: "scott" as const, legend: true } };
    const off = withLegendOff({ ...spec, facets: [panel] } as never);
    expect((off.facets![0].dist3 as { legend?: boolean }).legend).toBe(false);
  });

  it("the toolbar's own controls: a colour, the legend box and the title reach the saved picks and the draw", async () => {
    load("r", RDATA, { mode: "ridgeline" });
    render(<Toolbar />);
    await waitFor(() => expect(screen.getByLabelText("B colour")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("B colour"), { target: { value: "#00ff00" } });
    await waitFor(() => expect(useApp.getState().statPicks.dist2Extra).toEqual({ ridgeColors: [null, "#00ff00"] }));
    fireEvent.click(screen.getByLabelText("legend"));
    fireEvent.change(screen.getByLabelText("x axis title"), { target: { value: "Intensity" } });
    fireEvent.blur(screen.getByLabelText("x axis title"));
    await waitFor(() => expect(useApp.getState().statPicks.dist2Extra).toEqual({ ridgeColors: [null, "#00ff00"], ridgeLegend: true, ridgeTitle: "Intensity" }));
    fireEvent.click(screen.getByLabelText("B colour: back to the palette"));
    await waitFor(() => expect(useApp.getState().statPicks.dist2Extra).toEqual({ ridgeLegend: true, ridgeTitle: "Intensity" }));
  });
});
