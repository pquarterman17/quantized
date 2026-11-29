// Plan item 20: the split histogram and the half / split violin keep one colour per level across a facet grid.
// The real hook is driven on the table of `tests/fixtures/wire/stat_facet_levels.json` (Python half:
// `tests/test_stat_facet_levels.py`, which reads the export's drawn colours back); the facet request it
// builds must be the fixture's, and the canvas must colour each panel's groups by those levels.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsHistogramMulti } from "../../lib/api";
import { exportStatplotFigure } from "../../lib/api/figures";
import { statsRidgeline } from "../../lib/api/statsDist2";
import type { DataStruct, Dataset } from "../../lib/types";
import { setStatPicks } from "../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../store/useApp";
import { facetLevelUniverse, withFacetLevels } from "./statFacetLevels";
import { useStatStage } from "./useStatStage";

vi.mock("../../lib/api/statsDist2", () => ({ statsMarginal: vi.fn(), statsRidgeline: vi.fn() }));
vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  statsHistogramMulti: vi.fn(),
}));
vi.mock("../../lib/api/figures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/figures")>()),
  exportStatplotFigure: vi.fn(),
}));

/* eslint-disable @typescript-eslint/no-explicit-any */
type Case = { request: { facets: { label: string; data: number[][]; color_levels: number[] }[] } & Record<string, any>; panels: { response: unknown }[] };
const here = dirname(fileURLToPath(import.meta.url));
const FIX = JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_facet_levels.json"), "utf-8")) as {
  table: { labels: string[]; rows: number[][]; cat_levels: Record<string, string[]> };
  cases: Record<string, Case>;
};
const T = FIX.table;
const col = (n: string) => T.labels.indexOf(n);
const dataset: Dataset = {
  id: "f", name: "levels.csv",
  data: {
    time: T.rows.map((_, i) => i), values: T.rows, labels: T.labels, units: T.labels.map(() => ""), metadata: {},
    cat_levels: Object.fromEntries(T.labels.flatMap((l, i) => (T.cat_levels[l] ? [[i, T.cat_levels[l]]] : []))),
  } as DataStruct,
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const stripPalette = (r: unknown) => {
  const { palette: _p, ...rest } = r as Record<string, unknown>;
  return rest;
};

function useWiredStage() {
  return useStatStage({
    active: useActiveDataset(), yKeys: null, xKey: null, seriesOrder: null, seed: null,
    onSeedConsumed: () => {}, picks: useApp((s) => s.statPicks), onPicksChange: setStatPicks,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(exportStatplotFigure).mockResolvedValue(undefined);
  const answer = (values: number[][]) => {
    for (const c of Object.values(FIX.cases)) {
      const i = c.request.facets.findIndex((f) => same(f.data, values));
      if (i >= 0) return c.panels[i].response;
    }
    throw new Error("no fixture response for these groups");
  };
  vi.mocked(statsRidgeline).mockImplementation((async (v: number[][]) => answer(v)) as never);
  vi.mocked(statsHistogramMulti).mockImplementation((async (v: number[][]) => answer(v)) as never);
  const init = useApp.getInitialState();
  useApp.setState({
    datasets: [dataset], activeId: "f", statMode: true, statPicks: {},
    plotWindows: init.plotWindows, focusedWindowId: init.focusedWindowId, history: [], future: [],
  });
});

type Hook = { result: { current: ReturnType<typeof useStatStage> } };
async function stage(setup: (s: () => ReturnType<typeof useStatStage>) => void): Promise<Hook> {
  const hook = renderHook(() => useWiredStage());
  const s = () => hook.result.current;
  act(() => {
    setup(s);
    s().setValueCol(col("value"));
    s().setGroupCol(col("grp"));
    s().setFacetCol(col("site"));
  });
  await waitFor(() => expect(s().drawFacets?.length).toBe(2));
  return hook;
}
const exported = async (hook: Hook) => {
  await act(async () => {
    await hook.result.current.exportFigure("svg");
  });
  return stripPalette(vi.mocked(exportStatplotFigure).mock.calls.at(-1)![0]);
};
const levelsOf = (hook: Hook) => hook.result.current.drawFacets!.map((f) => (f.draw as any).colorLevels);

describe("a level keeps one colour in every panel of a facet grid", () => {
  it("split histogram: screen levels and the export equal the fixture", async () => {
    const hook = await stage((s) => { s().setMode("histogram"); s().setBins("sturges"); s().setDist2({ histSplit: true }); });
    expect(levelsOf(hook)).toEqual([[0, 1, 2], [1, 2]]);
    expect(await exported(hook)).toEqual(FIX.cases.facetHistLevels.request);
  });

  it("half violin: screen levels and the export equal the fixture", async () => {
    const hook = await stage((s) => { s().setMode("sideviolin"); s().setDist2({ violinSide: "left" }); });
    expect(levelsOf(hook)).toEqual([[0, 1, 2], [1, 2]]);
    expect(await exported(hook)).toEqual(FIX.cases.facetHalfLevels.request);
  });

  it("split violin: the two sides take the nest levels' whole-plot colours", async () => {
    const hook = await stage((s) => { s().setMode("sideviolin"); s().setGroup2Col(col("sub")); s().setDist2({ violinSide: "split" }); });
    expect(levelsOf(hook)).toEqual([[0, 1], [1, 2]]);
    expect(await exported(hook)).toEqual(FIX.cases.facetSplitLevels.request);
  });
});

describe("statFacetLevels", () => {
  const groups = (names: string[]) => names.map((label) => ({ label, values: [1, 2] }));
  it("only the group-coloured variants share a level list, and only for a split histogram", () => {
    const g = groups(["a", "b"]);
    expect(facetLevelUniverse("histogram", false, "", g, null)).toBeUndefined();
    expect(facetLevelUniverse("histogram", true, "", g, null)).toEqual(["a", "b"]);
    expect(facetLevelUniverse("lollipop", true, "", g, null)).toBeUndefined();
    expect(facetLevelUniverse("sideviolin", false, "left", g, null)).toEqual(["a", "b"]);
  });
  it("a name outside the plot-wide list leaves the draw coloured by position", () => {
    const d = { mode: "histogram", edges: [0, 1], counts: [1], series: [{ label: "z", counts: [1] }], density: false, valueLabel: "v" } as any;
    expect(withFacetLevels(d, groups(["z"]), ["a", "b"])).toBe(d);
    expect((withFacetLevels(d, groups(["b"]), ["a", "b"]) as any).colorLevels).toEqual([1]);
  });
});
