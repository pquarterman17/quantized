// Plan item 20: categorical colour and size on the marginal plot, one colour per level across facet
// panels, and the ridgeline's row names inside the plot's left margin. Screen <-> export parity,
// pinned to `tests/fixtures/wire/stat_color_levels.json` (Python half: `tests/test_stat_color_levels.py`,
// which checks the numbers against pandas / numpy and draws the same requests with matplotlib).
//
// The real hook is driven on the fixture table (its `grp` / `site` text sidecars become categorical
// channels through `withTextGroupChannels`, as in `StatStage`); the bodies it posts and the export
// requests it builds must be the fixture's.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportStatplotFigure } from "../../lib/api/figures";
import { statsMarginal, statsRidgeline } from "../../lib/api/statsDist2";
import { withTextGroupChannels } from "../../lib/groupableColumns";
import { marginalGeometry, type MarginalWire } from "../../lib/statMarginal";
import type { DataStruct, Dataset } from "../../lib/types";
import { setStatPicks } from "../../store/statLevelOptions";
import { useApp } from "../../store/useApp";
import { plotRect } from "./statRender";
import { textSizes } from "../../lib/niceTicks";
import { leftMargin } from "./statTextLayout";
import { ridgeName, ridgelineLeft } from "./statRenderRidgeline";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api/statsDist2", () => ({ statsMarginal: vi.fn(), statsRidgeline: vi.fn() }));
vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

/* eslint-disable @typescript-eslint/no-explicit-any */
const here = dirname(fileURLToPath(import.meta.url));
const FIX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_color_levels.json"), "utf-8")) as {
  table: { labels: string[]; rows: number[][]; text_columns: Record<string, string[]> };
  cases: Record<string, any>;
};
const T = FIX.table;
const data: DataStruct = {
  time: T.rows.map((_, i) => i),
  values: T.rows,
  labels: T.labels,
  units: T.labels.map(() => ""),
  metadata: { text_columns: T.text_columns },
};
const dataset: Dataset = { id: "t", name: "text.csv", data };
const COL = { moment: 0, field: 1, grp: 2, site: 3 };

const stripPalette = (r: unknown) => {
  const { palette: _p, ...rest } = r as Record<string, unknown>;
  return rest;
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function useWiredStage() {
  const active = useApp((s) => s.datasets.find((d) => d.id === s.activeId) ?? null);
  return useStatStage({
    active: active ? withTextGroupChannels(active) : null, yKeys: null, xKey: null, seriesOrder: null, seed: null,
    onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  const c = FIX.cases;
  const marginals = [c.colorLevels, c.sizeLevels, ...c.facetSplit.panels, ...c.facetColor.panels];
  // a panel body is told apart by its x AND its encodings (two cases share the same rows)
  vi.mocked(statsMarginal).mockImplementation((async (x: number[], y: number[], _k: string, _b: string, enc: any) => {
    for (const m of marginals) {
      const { x: rx, y: ry, kind: _kind, bins: _bins, ...renc } = m.route;
      if (same(rx, x) && same(ry, y) && same(renc, enc)) return m.response;
    }
    throw new Error("no fixture response for this request");
  }) as never);
  vi.mocked(statsRidgeline).mockImplementation((async (values: number[][]) => {
    for (const p of c.ridgeFacets.panels) if (same(p.groups, values)) return p.response;
    return c.ridgeFacets.panels[0].response; // the flat plot's three groups: north's three densities stand in
  }) as never);
  const init = useApp.getInitialState();
  useApp.setState({
    datasets: [dataset], activeId: "t", statMode: true, statPicks: {},
    plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId, history: [], future: [],
  });
});

const exported = async (hook: { result: { current: ReturnType<typeof useStatStage> } }) => {
  await act(async () => {
    await hook.result.current.exportFigure("svg");
  });
  return vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0];
};
const posted = () => vi.mocked(statsMarginal).mock.calls.map(([x, y, kind, bins, enc]) => ({ x, y, kind, bins, ...enc }));

function setupMarginal() {
  const hook = renderHook(() => useWiredStage());
  const s = () => hook.result.current;
  act(() => { s().setMode("marginal"); s().setValueCol(COL.moment); s().setHistCols([COL.field]); s().setBins("sturges"); });
  return { hook, s };
}

describe("a text-coded colour or size column is categorical, not a magnitude", () => {
  it("colour by a text column posts level ids with the level names, and exports the same", async () => {
    const { hook, s } = setupMarginal();
    act(() => s().setDist2({ marginalColor: COL.grp }));
    await waitFor(() => expect(s().draw?.mode).toBe("marginal"));
    expect(posted().at(-1)).toEqual(FIX.cases.colorLevels.route);
    expect(stripPalette(await exported(hook))).toEqual(stripPalette(FIX.cases.colorLevels.request));
  });

  it("size by a text column posts level ids with the level names, and exports the same", async () => {
    const { hook, s } = setupMarginal();
    act(() => s().setDist2({ marginalSize: COL.grp }));
    await waitFor(() => expect(s().draw?.mode).toBe("marginal"));
    expect(posted().at(-1)).toEqual(FIX.cases.sizeLevels.route);
    expect(stripPalette(await exported(hook))).toEqual(stripPalette(FIX.cases.sizeLevels.request));
  });

  it("a numeric column still posts its values (gradient), never levels", async () => {
    const { s } = setupMarginal();
    act(() => s().setDist2({ marginalColor: COL.field }));
    await waitFor(() => expect(posted().at(-1)?.color).toBeDefined()); // no fixture response: the post is what is pinned
    const enc = vi.mocked(statsMarginal).mock.calls.at(-1)![4]!;
    expect(enc.color_levels).toBeUndefined();
    expect(enc.color).toEqual(T.rows.map((r) => r[1]));
  });

  it("the TS vertices equal the Python geometry: ids per point, key names the levels", () => {
    const c = FIX.cases.colorLevels;
    const g = marginalGeometry(c.response as MarginalWire);
    expect(g.fills).toBeUndefined();
    expect(g.point_color).toEqual(c.geometry.point_color);
    expect(JSON.stringify(g.key)).toEqual(JSON.stringify(c.geometry.key));
    const z = marginalGeometry(FIX.cases.sizeLevels.response as MarginalWire);
    z.diameters!.forEach((d, i) => expect(d).toBeCloseTo(FIX.cases.sizeLevels.geometry.diameters[i], 9));
    expect(z.key!.size!.labels).toEqual(["A", "B", "C"]);
    const want = FIX.cases.sizeLevels.geometry.key.size.marks as [number, number][];
    expect(z.key!.size!.marks.map(([, d]) => d)).toEqual(want.map(([, d]) => d));
  });
});

describe("a level keeps one colour in every panel of a facet grid", () => {
  async function facetted(setup: (s: () => ReturnType<typeof useStatStage>) => void) {
    const { hook, s } = setupMarginal();
    act(() => setup(s));
    act(() => s().setFacetCol(COL.site));
    await waitFor(() => expect(s().drawFacets?.length).toBe(2));
    return { hook, s };
  }

  it("split by a text column: panel `south` has no B, yet C keeps id 2 (labels are the whole grid's)", async () => {
    const { hook, s } = await facetted((st) => { st().setGroupCol(COL.grp); st().setDist2({ marginalSplit: true }); });
    for (const p of FIX.cases.facetSplit.panels) expect(posted()).toContainEqual(p.route);
    s().drawFacets!.forEach((f, i) => {
      expect(marginalGeometry((f.draw as any).wire).key).toEqual(FIX.cases.facetSplit.panels[i].geometry.key);
    });
    expect(stripPalette(await exported(hook))).toEqual(stripPalette(FIX.cases.facetSplit.request));
  });

  it("colour by a text column: the same level ids in every panel, exported per panel", async () => {
    const { hook } = await facetted((st) => st().setDist2({ marginalColor: COL.grp }));
    for (const p of FIX.cases.facetColor.panels) expect(posted()).toContainEqual(p.route);
    expect(stripPalette(await exported(hook))).toEqual(stripPalette(FIX.cases.facetColor.request));
  });

  it("ridgeline by a text column: each panel's ridges carry the colour level of their name", async () => {
    const hook = renderHook(() => useWiredStage());
    const s = () => hook.result.current;
    act(() => { s().setMode("ridgeline"); s().setValueCol(COL.moment); });
    act(() => s().setGroupCol(COL.grp));
    act(() => s().setFacetCol(COL.site));
    await waitFor(() => expect(s().drawFacets?.length).toBe(2));
    expect(s().drawFacets!.map((f) => (f.draw as any).colorLevels)).toEqual([[0, 1, 2], [0, 2]]);
    expect(stripPalette(await exported(hook))).toEqual(stripPalette(FIX.cases.ridgeFacets.request));
  });

  it("the flat ridgeline keeps colouring by position (no levels sent)", async () => {
    const hook = renderHook(() => useWiredStage());
    const s = () => hook.result.current;
    act(() => { s().setMode("ridgeline"); s().setValueCol(COL.moment); });
    act(() => s().setGroupCol(COL.grp));
    await waitFor(() => expect(s().draw?.mode).toBe("ridgeline"));
    expect((s().draw as any).colorLevels).toBeUndefined();
  });
});

describe("the ridgeline's row names fit the plot's left margin", () => {
  const labels = ["ctl", "low", "high"];

  it("the margin grows to hold the longest name whole, so the last label is not clipped", () => {
    const tick = textSizes(800).tick;
    const base = leftMargin(textSizes(800));
    const left = ridgelineLeft({ labels }, 800, base, tick);
    const wide = ridgelineLeft({ labels: ["x".repeat(20)] }, 800, base, tick);
    expect(left).toBeGreaterThanOrEqual(0.6 * tick * "high".length + 7);
    expect(wide).toBeGreaterThan(left);
    // the painter's own rect: plotRect hands the same left to the name drawing
    const rect = plotRect(800, 400, { mode: "ridgeline", labels } as never);
    expect(rect.x).toBe(left);
    for (const l of labels) expect(ridgeName(l, rect.x, tick)).toBe(l);
  });

  it("a name too long for a third of the canvas is cut so its box stays inside the figure", () => {
    const long = "a very long group name indeed, much too long";
    const left = ridgelineLeft({ labels: [long] }, 400, 60);
    expect(left).toBe(140); // a third-ish cap: 0.35 x 400
    const cut = ridgeName(long, left);
    expect(cut.endsWith("…")).toBe(true);
    expect(6 * cut.length + 7).toBeLessThanOrEqual(left); // box left edge >= 0
  });
});
