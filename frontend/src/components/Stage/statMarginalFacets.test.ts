// Plan item 20: a marginal plot and a ridgeline grouped by CSV TEXT columns, and a marginal scatter on
// facet panels. Screen <-> export parity, pinned to `tests/fixtures/wire/stat_marginal_facets.json`
// (Python half: `tests/test_stat_marginal_facets.py`, which checks the numbers against pandas / scipy /
// numpy and draws the same requests with matplotlib).
//
// The table's `grp` and `site` columns are CSV text sidecars (`metadata.text_columns`): the stage reads
// them through `withTextGroupChannels`, exactly as `StatStage` does. The real hook is driven; the body it
// posts to each route and the export request it builds must be the fixture's.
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
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api/statsDist2", () => ({ statsMarginal: vi.fn(), statsRidgeline: vi.fn() }));
vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

/* eslint-disable @typescript-eslint/no-explicit-any */
const here = dirname(fileURLToPath(import.meta.url));
const FIX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_marginal_facets.json"), "utf-8")) as {
  table: { labels: string[]; rows: number[][]; text_columns: Record<string, string[]> };
  cases: {
    textSplit: { route: Record<string, any>; response: MarginalWire; geometry: any; request: Record<string, any> };
    textRidge: { route: { groups: number[][]; bw: string }; response: any; request: Record<string, any> };
    marginalFacets: { panels: { label: string; route: Record<string, any>; response: MarginalWire; geometry: any }[]; request: Record<string, any> };
  };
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
// The stage's own column indices: the real channels first, then the text columns it appends.
const COL = { moment: 0, field: 1, grp: 2, site: 3 };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  const { textSplit, marginalFacets } = FIX.cases;
  vi.mocked(statsMarginal).mockImplementation((async (x: number[], y: number[]) => {
    for (const c of [textSplit, ...marginalFacets.panels]) if (same(c.route.x, x) && same(c.route.y, y)) return c.response;
    throw new Error("no fixture response for this request");
  }) as never);
  vi.mocked(statsRidgeline).mockImplementation((async (values: number[][]) => {
    if (same(FIX.cases.textRidge.route.groups, values)) return FIX.cases.textRidge.response;
    throw new Error("no fixture response for these groups");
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

function setupMarginal() {
  const hook = renderHook(() => useWiredStage());
  const s = () => hook.result.current;
  act(() => { s().setMode("marginal"); s().setValueCol(COL.moment); s().setHistCols([COL.field]); s().setBins("sturges"); });
  return { hook, s };
}

describe("a text column groups the marginal and the ridgeline", () => {
  it("the stage offers the text columns, and split by one posts its levels by NAME", async () => {
    const { hook, s } = setupMarginal();
    expect(s().categoricalCols.map((c) => c.label)).toEqual(["grp", "site"]);
    act(() => s().setGroupCol(COL.grp));
    act(() => s().setDist2({ marginalSplit: true }));
    await waitFor(() => expect(s().draw?.mode).toBe("marginal"));
    const [x, y, kind, bins, enc] = vi.mocked(statsMarginal).mock.calls.at(-1)!;
    expect({ x, y, kind, bins, ...enc }).toEqual(FIX.cases.textSplit.route);
    expect(enc!.group_labels).toEqual(["A", "B", "C"]); // names, not the codes 0, 1, 2
    expect(stripPalette(await exported(hook))).toEqual(stripPalette(FIX.cases.textSplit.request));
  });

  it("the TS vertices equal the Python geometry, key named by level", () => {
    const g = marginalGeometry(FIX.cases.textSplit.response);
    expect(g.key?.groups?.labels).toEqual(["A", "B", "C"]);
    expect(g.points.length).toBe(24);
    expect(JSON.stringify(g.key)).toEqual(JSON.stringify(FIX.cases.textSplit.geometry.key));
  });

  it("a ridgeline grouped by a text column posts one group per level and names the ridges", async () => {
    const hook = renderHook(() => useWiredStage());
    const s = () => hook.result.current;
    act(() => { s().setMode("ridgeline"); s().setValueCol(COL.moment); });
    act(() => s().setGroupCol(COL.grp));
    await waitFor(() => expect(s().draw?.mode).toBe("ridgeline"));
    expect(vi.mocked(statsRidgeline).mock.calls.at(-1)![0]).toEqual(FIX.cases.textRidge.route.groups);
    expect(stripPalette(await exported(hook))).toEqual(stripPalette(FIX.cases.textRidge.request));
  });

  it("a saved group pick names its column; a dataset without that column fails closed", async () => {
    const { s } = setupMarginal();
    act(() => s().setGroupCol(COL.grp));
    expect(useApp.getState().statPicks.cols?.group).toEqual([COL.grp, "grp"]);
    // the same file reopened without the text column: the pick must not land on another column
    const bare: Dataset = { id: "t", name: "text.csv", data: { ...data, metadata: {} } };
    useApp.setState({ datasets: [bare] });
    const { result } = renderHook(() => useWiredStage());
    expect(result.current.categoricalCols).toEqual([]);
    expect(result.current.groupCol).toBeNull(); // the stale pick is masked, not re-pointed at another column
  });
});

describe("a marginal plot on facet panels", () => {
  async function facetted() {
    const { hook, s } = setupMarginal();
    act(() => s().setGroupCol(COL.grp));
    act(() => s().setDist2({ marginalSplit: true }));
    act(() => s().setFacetCol(COL.site));
    await waitFor(() => expect(s().drawFacets?.length).toBe(2));
    return { hook, s };
  }

  it("draws one marginal plot per facet level from that level's rows, named by level", async () => {
    const { s } = await facetted();
    const panels = FIX.cases.marginalFacets.panels;
    expect(s().drawFacets!.map((f) => f.label)).toEqual(["north", "south"]);
    s().drawFacets!.forEach((f, i) => {
      expect(f.draw.mode).toBe("marginal");
      expect(marginalGeometry((f.draw as any).wire).key).toEqual(panels[i].geometry.key);
    });
    const posted = vi.mocked(statsMarginal).mock.calls.map(([x, y, kind, bins, enc]) => ({ x, y, kind, bins, ...enc }));
    for (const p of panels) expect(posted).toContainEqual(p.route);
    expect(s().draw).toBeNull(); // faceted: the flat draw is empty
  });

  it("exports one panel per level, each as the plot drawn alone", async () => {
    const { hook } = await facetted();
    expect(stripPalette(await exported(hook))).toEqual(stripPalette(FIX.cases.marginalFacets.request));
  });

  it("clearing the facet column returns to today's flat marginal", async () => {
    const { s } = await facetted();
    act(() => s().setFacetCol(null));
    await waitFor(() => expect(s().draw?.mode).toBe("marginal"));
    expect(s().drawFacets).toBeNull();
  });

  it("a level that cannot draw is named, never drawn from other rows", async () => {
    const one: Dataset = {
      id: "t", name: "text.csv",
      data: { ...data, metadata: { text_columns: { ...T.text_columns, site: T.text_columns.site.map((v, i) => (i === 23 ? "east" : v)) } } },
    };
    useApp.setState({ datasets: [one] });
    const { s } = setupMarginal();
    act(() => s().setFacetCol(COL.site));
    await waitFor(() => expect(s().note).toMatch(/east/));
    expect(s().drawFacets!.map((f) => f.label)).not.toContain("east");
  });
});
